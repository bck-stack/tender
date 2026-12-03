import { Keypair, PublicKey } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CoinGeckoPricingClient } from "../src/coingecko/client.js";
import { buildInvoiceShareLinks, renderPaymentQrSvg } from "../src/invoices/links.js";
import { MemoryInvoiceStore, validateSellerWalletAddress, type InvoiceRecord } from "../src/invoices/store.js";
import { createTenderApp } from "../src/index.js";
import { buildPaymentQuote, buildSettlementTransaction } from "../src/solana/settlement.js";
import { invoicesToCsv } from "../src/web/dashboard.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");

function loadBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

function makeInvoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: "inv_deep01",
    createdAt: "2026-12-02T18:00:00Z",
    expiresAt: "2026-12-02T19:00:00Z",
    fiatAmount: 120,
    fiatCurrency: "EUR",
    settlementAsset: "USDC",
    settlementAmount: 130.15,
    usdAmount: 130.15,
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
    ...overrides,
  };
}

describe("Seller wallet validation", () => {
  const nonWalletAddresses: Array<[string, string]> = [
    ["System Program", "11111111111111111111111111111111"],
    ["SPL Token Program", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"],
    ["SPL Token-2022 Program", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"],
    ["Associated Token Program", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"],
    ["Memo Program", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"],
    ["Wrapped SOL mint", "So11111111111111111111111111111111111111112"],
    ["USDC mint", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
    ["EURC mint", "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr"],
    ["JUP mint", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"],
    ["BONK mint", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"],
    ["WIF mint", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"],
  ];

  for (const [label, addr] of nonWalletAddresses) {
    it(`rejects ${label} (${addr.slice(0, 8)}...)`, async () => {
      const res = await validateSellerWalletAddress(addr);
      expect(res.ok).toBe(false);
    });
  }

  it("rejects off-curve PDA addresses", async () => {
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from("tender_pda")], new PublicKey("11111111111111111111111111111111"));
    const res = await validateSellerWalletAddress(pda.toBase58());
    expect(res.ok).toBe(false);
  });

  it("rejects malformed base58 addresses", async () => {
    const res = await validateSellerWalletAddress("not_a_solana_wallet");
    expect(res.ok).toBe(false);
  });

  it("rejects RPC accounts that are executable programs", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const fetchFn: typeof fetch = async () =>
      new Response(JSON.stringify({ result: { value: { executable: true, owner: "BPFLoader2111111111111111111111111111111111" } } }), {
        status: 200,
      });
    const res = await validateSellerWalletAddress(wallet, { rpcUrl: "https://rpc.example", fetchFn });
    expect(res.ok).toBe(false);
  });

  it("rejects RPC accounts owned by SPL Token instead of System Program", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const fetchFn: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          result: { value: { executable: false, owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" } },
        }),
        { status: 200 }
      );
    const res = await validateSellerWalletAddress(wallet, { rpcUrl: "https://rpc.example", fetchFn });
    expect(res.ok).toBe(false);
  });

  it("accepts unfunded on-curve wallets (RPC returns value: null)", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const fetchFn: typeof fetch = async () =>
      new Response(JSON.stringify({ result: { value: null } }), { status: 200 });
    const res = await validateSellerWalletAddress(wallet, { rpcUrl: "https://rpc.example", fetchFn });
    expect(res.ok).toBe(true);
  });

  it("accepts funded System-Program-owned wallets", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const fetchFn: typeof fetch = async () =>
      new Response(
        JSON.stringify({ result: { value: { executable: false, owner: "11111111111111111111111111111111" } } }),
        { status: 200 }
      );
    const res = await validateSellerWalletAddress(wallet, { rpcUrl: "https://rpc.example", fetchFn });
    expect(res.ok).toBe(true);
  });
});

describe("Memory store & CSV export", () => {
  it("lists newest invoices first and filters cleanly by seller", async () => {
    const store = new MemoryInvoiceStore();
    const sellerA = Keypair.generate().publicKey.toBase58();
    const sellerB = Keypair.generate().publicKey.toBase58();
    await store.create(makeInvoice({ id: "inv_a1", sellerAddress: sellerA, createdAt: "2026-12-01T10:00:00Z" }));
    await store.create(makeInvoice({ id: "inv_b1", sellerAddress: sellerB, createdAt: "2026-12-01T11:00:00Z" }));
    await store.create(makeInvoice({ id: "inv_a2", sellerAddress: sellerA, createdAt: "2026-12-01T12:00:00Z" }));

    const listA = await store.listBySeller(sellerA, Date.parse("2026-12-01T12:05:00Z"));
    expect(listA.map((i) => i.id)).toEqual(["inv_a2", "inv_a1"]);
  });

  it("marks pending invoice expired once past expiresAt", async () => {
    const store = new MemoryInvoiceStore();
    await store.create(makeInvoice({ id: "inv_exp", expiresAt: "2026-12-02T18:10:00Z" }));
    const fetched = await store.get("inv_exp", Date.parse("2026-12-02T18:10:01Z"));
    expect(fetched?.status).toBe("expired");
  });

  it("escapes CSV commas, quotes, and newlines per RFC-4180", () => {
    const csv = invoicesToCsv([
      makeInvoice({
        id: "inv_csv1",
        description: 'Web, "App" &\nLogo',
        status: "paid",
        paidAt: "2026-12-02T18:05:00Z",
        txSignature: "5sig",
        payerSymbol: "JUP",
        payerAmount: 42,
        historicalFiatValue: 120.5,
      }),
    ]);
    const lines = csv.split("\n");
    expect(lines[0]).toContain("historical_fiat_value");
    expect(csv).toContain('"Web, ""App"" &\nLogo"');
    expect(csv).toContain("120.5");
  });

  it("produces empty header row when invoice list is empty", () => {
    const csv = invoicesToCsv([]);
    expect(csv.split("\n")).toHaveLength(1);
    expect(csv).toContain("tx_signature");
  });
});

describe("Share links, poll endpoint, and API routes", () => {
  it("generates the Solana Action URI, QR SVG, and share text", () => {
    const inv = makeInvoice({ id: "inv_share99", fiatAmount: 45, fiatCurrency: "USD", description: "Coffee" });
    const links = buildInvoiceShareLinks(inv, "https://tender.example");
    expect(links.payUrl).toBe("https://tender.example/pay/inv_share99");
    expect(links.blinkUrl).toBe(`solana-action:${links.actionUrl}`);
    expect(links.shareMessage).toContain("$45.00");
    const svg = renderPaymentQrSvg(links.payUrl);
    expect(svg).toContain("<svg");
    expect(svg).toContain('width="220"');
  });

  it("serves /api/health, /api/currencies, and /api/invoices/:id/poll", async () => {
    const store = new MemoryInvoiceStore();
    const inv = makeInvoice({ id: "inv_poll1", status: "paid", paidAt: "2026-12-02T18:05:00Z", txSignature: "sig1" });
    await store.create(inv);
    const app = createTenderApp({
      store,
      fetchFn: async () => new Response(JSON.stringify(["usd", "eur", "jpy"]), { status: 200 }),
    });

    const health = await app(new Request("http://localhost/api/health"), {});
    expect(health.status).toBe(200);

    const currencies = await app(new Request("http://localhost/api/currencies"), {});
    const curJson = (await currencies.json()) as { currencies: string[] };
    expect(curJson.currencies).toContain("JPY");

    const poll = await app(new Request("http://localhost/api/invoices/inv_poll1/poll"), {});
    const pollJson = (await poll.json()) as { paid: boolean; paidLabel: string };
    expect(pollJson.paid).toBe(true);
    expect(pollJson.paidLabel).toContain("€120.00");
  });

  it("escapes untrusted XSS payloads in dashboard seller query", async () => {
    const store = new MemoryInvoiceStore();
    const app = createTenderApp({ store });
    const res = await app(new Request('http://localhost/dashboard?seller="><script>alert(1)</script>'), {});
    const html = await res.text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("returns 404 JSON on unknown invoice poll", async () => {
    const store = new MemoryInvoiceStore();
    const app = createTenderApp({ store });
    const res = await app(new Request("http://localhost/api/invoices/missing_id/poll"), {});
    expect(res.status).toBe(404);
  });
});

describe("Settlement error & guard coverage", () => {
  it("blocks settlement swap when implied Jupiter price deviates > maxGapPct", async () => {
    const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes(`/tokens/${JUP}/pools`)) return new Response(JSON.stringify(loadBody("token_jup_pools.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}`)) return new Response(JSON.stringify(loadBody("token_jup.json")), { status: 200 });
      if (url.includes("/swap/v1/quote")) {
        const badQuote = {
          ...loadBody("jupiter_quote_jup_usdc_exact_out.json").quoteResponse,
          inAmount: "500000000",
          outAmount: "10000000",
        };
        return new Response(JSON.stringify(badQuote), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };
    const cg = new CoinGeckoPricingClient({ mode: "pro", apiKey: "k", fetchFn });
    const inv = makeInvoice({ settlementAmount: 10, usdAmount: 10 });
    await expect(
      buildPaymentQuote({ invoice: inv, payerMint: JUP, cgClient: cg, maxGapPct: 3.0, fetchFn })
    ).rejects.toMatchObject({ code: "PRICE_GUARD" });
  });

  it("falls back to ExactIn with 1.5% buffer when ExactOut quote rejects", async () => {
    const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
    const jupFixture = loadBody("jupiter_quote_jup_usdc_exact_out.json").quoteResponse;
    const jupTokenPrice = Number(loadBody("token_jup.json").data.attributes.price_usd);
    const inApprox = Math.round((10 / jupTokenPrice) * 1e6);
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes(`/tokens/${JUP}/pools`)) return new Response(JSON.stringify(loadBody("token_jup_pools.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}`)) return new Response(JSON.stringify(loadBody("token_jup.json")), { status: 200 });
      if (url.includes("swapMode=ExactOut")) return new Response("unsupported ExactOut", { status: 400 });
      if (url.includes("swapMode=ExactIn")) {
        return new Response(
          JSON.stringify({
            ...jupFixture,
            swapMode: "ExactIn",
            inAmount: String(inApprox),
            outAmount: "10150000",
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    };
    const cg = new CoinGeckoPricingClient({ mode: "pro", apiKey: "k", fetchFn });
    const inv = makeInvoice({ settlementAmount: 10, usdAmount: 10 });
    const q = await buildPaymentQuote({ invoice: inv, payerMint: JUP, cgClient: cg, maxGapPct: 5.0, fetchFn });
    expect(q.mode).toBe("exact_in_buffer");
  });

  it("rejects expired quote (>30s) when building settlement transaction", async () => {
    const inv = makeInvoice({ id: "inv_expired_q", expiresAt: "2026-12-02T20:00:00Z" });
    const payer = Keypair.generate().publicKey.toBase58();
    const blockhash = Keypair.generate().publicKey.toBase58();
    const expiredQuote = {
      quoteId: "q_old",
      invoiceId: "inv_expired_q",
      mode: "direct" as const,
      payerMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      payerSymbol: "USDC",
      payerDecimals: 6,
      inAmountAtomic: "10000000",
      inAmountUi: 10,
      settlementMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      settlementAmountUi: 10,
      outAmountAtomic: "10000000",
      cgReferencePriceUsd: 1,
      impliedPriceUsd: 1,
      priceGapPct: 0,
      estimatedImpactPct: 0,
      routeLabels: ["Direct"],
      securityWarnings: [],
      createdAtMs: 1000,
      expiresAtMs: 31000,
      rawJupiterQuote: null,
    };
    await expect(
      buildSettlementTransaction({ invoice: inv, quote: expiredQuote, payerAddress: payer, recentBlockhash: blockhash, nowMs: 40000 })
    ).rejects.toMatchObject({ code: "QUOTE_EXPIRED" });
  });

  it("rejects invalid payer public key before transaction serialization", async () => {
    const inv = makeInvoice({ id: "inv_bad_payer", expiresAt: "2026-12-02T20:00:00Z" });
    const blockhash = Keypair.generate().publicKey.toBase58();
    const quote = {
      quoteId: "q_ok",
      invoiceId: "inv_bad_payer",
      mode: "direct" as const,
      payerMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      payerSymbol: "USDC",
      payerDecimals: 6,
      inAmountAtomic: "10000000",
      inAmountUi: 10,
      settlementMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      settlementAmountUi: 10,
      outAmountAtomic: "10000000",
      cgReferencePriceUsd: 1,
      impliedPriceUsd: 1,
      priceGapPct: 0,
      estimatedImpactPct: 0,
      routeLabels: ["Direct"],
      securityWarnings: [],
      createdAtMs: 1000,
      expiresAtMs: 31000,
      rawJupiterQuote: null,
    };
    await expect(
      buildSettlementTransaction({ invoice: inv, quote, payerAddress: "invalid_key", recentBlockhash: blockhash, nowMs: 2000 })
    ).rejects.toThrow(/Non-base58|Invalid public key/);
  });
});
