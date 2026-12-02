import fs from "node:fs";
import path from "node:path";
import { CoinGeckoPricingClient } from "../src/coingecko/client.js";
import type { InvoiceRecord } from "../src/invoices/store.js";
import {
  buildPaymentQuote,
  buildSettlementTransaction,
  simulateTransactionOnRpc,
} from "../src/solana/settlement.js";

function loadDotEnv(): Record<string, string> {
  const fp = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(fp)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(fp, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const eq = trimmed.indexOf("=");
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

const TOKEN_SCENARIOS = [
  {
    symbol: "USDC",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    holder: "7VHUFJHWu2CuExkJcJrzhQPJ2oygupTWkL2A2For4BmE",
  },
  {
    symbol: "SOL",
    mint: "So11111111111111111111111111111111111111112",
    holder: "7VHUFJHWu2CuExkJcJrzhQPJ2oygupTWkL2A2For4BmE",
  },
  {
    symbol: "JUP",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    holder: "EXJHiMkj6NRFDfhWBMKccHNwdSpCT7tdvQeRf87yHm6T",
  },
  {
    symbol: "BONK",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    holder: "51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j",
  },
] as const;

async function main() {
  const env = loadDotEnv();
  const cgKey = (process.env.COINGECKO_API_KEY || env.COINGECKO_API_KEY || "").trim();
  const rpcUrl = (process.env.SOLANA_RPC_URL || env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com").trim();
  const sellerAddress = (
    process.env.SOLANA_SELLER_ADDRESS ||
    env.SOLANA_SELLER_ADDRESS ||
    "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"
  ).trim();

  const bhRes = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [{ commitment: "confirmed" }] }),
  });
  const bhJson = (await bhRes.json()) as { result: { value: { blockhash: string } } };
  const recentBlockhash = bhJson.result.value.blockhash;

  const cgClient = new CoinGeckoPricingClient({
    mode: cgKey ? "pro" : "public",
    apiKey: cgKey,
  });

  const nowIso = new Date().toISOString();
  const invoice: InvoiceRecord = {
    id: "inv_sim_r2",
    createdAt: nowIso,
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    fiatAmount: 5.0,
    fiatCurrency: "EUR",
    settlementAsset: "USDC",
    settlementAmount: 5.4,
    usdAmount: 5.4,
    description: "Design milestone simulation",
    sellerAddress,
    status: "pending",
    paidAt: null,
    txSignature: null,
    payerMint: null,
    payerSymbol: null,
    payerAmount: null,
    historicalFiatValue: null,
    priceSourceUrl: "https://pro-api.coingecko.com/api/v3/simple/price",
    priceFetchedAt: nowIso,
  };

  const results = [];
  for (const s of TOKEN_SCENARIOS) {
    const quote = await buildPaymentQuote({
      invoice,
      payerMint: s.mint,
      cgClient,
      maxGapPct: 3.0,
    });
    const built = await buildSettlementTransaction({
      invoice,
      quote,
      payerAddress: s.holder,
      recentBlockhash,
      rpcUrl,
    });
    const sim = await simulateTransactionOnRpc({
      transactionBase64: built.transactionBase64,
      rpcUrl,
    });
    console.log(
      `${s.symbol}: ok=${sim.ok} mode=${built.mode} version=${built.version} cu=${sim.unitsConsumed} bytes=${Buffer.from(built.transactionBase64, "base64").length} err=${JSON.stringify(sim.err)}`
    );
    results.push({
      symbol: s.symbol,
      mint: s.mint,
      holder: s.holder,
      quoteMode: built.mode,
      txVersion: built.version,
      txBytes: Buffer.from(built.transactionBase64, "base64").length,
      inAmountUi: quote.inAmountUi,
      settlementAmountUi: quote.settlementAmountUi,
      priceGapPct: quote.priceGapPct,
      memoText: built.memoText,
      simOk: sim.ok,
      unitsConsumed: sim.unitsConsumed,
      err: sim.err,
      logs: sim.logs.slice(0, 12),
    });
  }

  fs.mkdirSync("fixtures/simulations", { recursive: true });
  fs.writeFileSync(
    "fixtures/simulations/simulate_summary.json",
    JSON.stringify({ recorded_at: new Date().toISOString(), rpcUrl: "https://api.mainnet-beta.solana.com", results }, null, 2)
  );
  if (results.some((r) => !r.simOk)) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
