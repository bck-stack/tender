import { Keypair, Transaction } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CoinGeckoPricingClient } from "../src/coingecko/client.js";
import type { InvoiceRecord } from "../src/invoices/store.js";
import { SETTLEMENT_MINTS } from "../src/pricing/converter.js";
import {
  buildPaymentQuote,
  buildSettlementTransaction,
  MEMO_PROGRAM_ID,
  SettlementError,
} from "../src/solana/settlement.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

function loadBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

function makeInvoice(): InvoiceRecord {
  return {
    id: "inv_test01",
    createdAt: "2026-12-02T18:00:00Z",
    expiresAt: "2026-12-02T19:00:00Z",
    fiatAmount: 9.22,
    fiatCurrency: "EUR",
    settlementAsset: "USDC",
    settlementAmount: 10.0,
    usdAmount: 10.0,
    description: "Logo design",
    sellerAddress: Keypair.generate().publicKey.toBase58(),
    status: "pending",
    paidAt: null,
    txSignature: null,
    payerMint: null,
    payerSymbol: null,
    payerAmount: null,
    historicalFiatValue: null,
    priceSourceUrl: "https://pro-api.coingecko.com/api/v3/simple/price",
    priceFetchedAt: "2026-12-02T18:00:00Z",
  };
}

describe("Settlement", () => {
  it("builds direct USDC transfer + ATA + Memo without swap", async () => {
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes(`/tokens/${SETTLEMENT_MINTS.USDC.mint}/pools`)) {
        return new Response(JSON.stringify(loadBody("token_usdc_pools.json")), { status: 200 });
      }
      if (url.includes(`/tokens/${SETTLEMENT_MINTS.USDC.mint}`)) {
        return new Response(JSON.stringify(loadBody("token_usdc.json")), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const cg = new CoinGeckoPricingClient({ mode: "pro", apiKey: "k", fetchFn });
    const inv = makeInvoice();
    const payer = Keypair.generate().publicKey.toBase58();
    const nowMs = Date.parse("2026-12-02T18:05:00Z");

    const quote = await buildPaymentQuote({
      invoice: inv,
      payerMint: SETTLEMENT_MINTS.USDC.mint,
      cgClient: cg,
      nowMs,
    });
    expect(quote.mode).toBe("direct");

    const built = await buildSettlementTransaction({
      invoice: inv,
      quote,
      payerAddress: payer,
      recentBlockhash: "11111111111111111111111111111111",
      nowMs: nowMs + 5000,
    });
    expect(built.memoText).toBe("tender:inv_test01");
    const parsedTx = Transaction.from(Buffer.from(built.transactionBase64, "base64"));
    expect(parsedTx.instructions.length).toBe(3); // createAta + transferChecked + memo
    expect(parsedTx.instructions[2].programId.toBase58()).toBe(MEMO_PROGRAM_ID.toBase58());
  });

  it("uses recorded Jupiter ExactOut quote, enforces 3% price guard, and blocks expired quotes", async () => {
    const jupQuote = loadBody("jupiter_quote_jup_usdc_exact_out.json");
    let badPrice = false;

    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes(`/tokens/${JUP}/pools`)) return new Response(JSON.stringify(loadBody("token_jup_pools.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}/info`)) return new Response(JSON.stringify(loadBody("token_jup_info.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}`)) return new Response(JSON.stringify(loadBody("token_jup.json")), { status: 200 });
      if (url.includes("/quote")) {
        const clone = { ...jupQuote };
        if (badPrice) clone.inAmount = "95000000"; // terrible implied price > 50% gap
        return new Response(JSON.stringify(clone), { status: 200 });
      }
      if (url.includes("/swap-instructions")) {
        return new Response(
          JSON.stringify({
            setupInstructions: [],
            swapInstruction: {
              programId: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
              accounts: [],
              data: Buffer.from([1, 2, 3]).toString("base64"),
            },
            cleanupInstruction: null,
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    };

    const cg = new CoinGeckoPricingClient({ mode: "pro", apiKey: "k", fetchFn });
    const inv = makeInvoice();
    const payer = Keypair.generate().publicKey.toBase58();
    const nowMs = Date.parse("2026-12-02T18:05:00Z");

    const quote = await buildPaymentQuote({
      invoice: inv,
      payerMint: JUP,
      cgClient: cg,
      fetchFn,
      nowMs,
    });
    expect(quote.mode).toBe("exact_out");
    expect(quote.priceGapPct).toBeLessThan(3.0);

    const built = await buildSettlementTransaction({
      invoice: inv,
      quote,
      payerAddress: payer,
      recentBlockhash: "11111111111111111111111111111111",
      fetchFn,
      nowMs: nowMs + 10_000,
    });
    const parsedTx = Transaction.from(Buffer.from(built.transactionBase64, "base64"));
    expect(parsedTx.instructions.length).toBe(4); // swap + createAta + transferChecked + memo
    expect(parsedTx.instructions[1].programId.toBase58()).toBe("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

    // Expired quote (>30s) must throw QUOTE_EXPIRED
    await expect(
      buildSettlementTransaction({
        invoice: inv,
        quote,
        payerAddress: payer,
        recentBlockhash: "11111111111111111111111111111111",
        fetchFn,
        nowMs: nowMs + 31_000,
      })
    ).rejects.toMatchObject({ code: "QUOTE_EXPIRED" });

    // Price guard blocks >3% gap
    badPrice = true;
    await expect(
      buildPaymentQuote({
        invoice: inv,
        payerMint: JUP,
        cgClient: cg,
        fetchFn,
        nowMs,
      })
    ).rejects.toThrow(SettlementError);
  });

  it("verifies recorded mainnet simulateTransaction results for USDC, SOL, JUP, and BONK", () => {
    const sim = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "fixtures/simulations/simulate_summary.json"), "utf8")
    ) as {
      results: Array<{ symbol: string; simOk: boolean; err: unknown; unitsConsumed: number; quoteMode: string }>;
    };
    expect(sim.results.map((r) => r.symbol)).toEqual(["USDC", "SOL", "JUP", "BONK"]);
    for (const r of sim.results) {
      expect(r.simOk).toBe(true);
      expect(r.err).toBeNull();
      expect(r.unitsConsumed).toBeGreaterThan(0);
    }
  });
});
