import { Keypair } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MemoryInvoiceStore } from "../src/invoices/store.js";
import { createTenderApp } from "../src/index.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");

function loadBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

describe("Seller dashboard and receipts", () => {
  it("confirms payment with historical CoinGecko rate, exports CSV, and renders receipt", async () => {
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/supported_vs_currencies")) return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      if (url.includes("/simple/price")) return new Response(JSON.stringify(loadBody("fiat_8_currencies.json")), { status: 200 });
      if (url.includes("/history")) return new Response(JSON.stringify(loadBody("history_usdc.json")), { status: 200 });
      return new Response("not found", { status: 404 });
    };

    const seller = Keypair.generate().publicKey.toBase58();
    const app = createTenderApp({ store: new MemoryInvoiceStore(), fetchFn, verifyPayment: async () => ({ ok: true as const, payerAddress: "Payer111", payerMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", payerAmount: 545.2, blockTime: null }) });

    const createRes = await app(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          fiatAmount: 120,
          fiatCurrency: "EUR",
          description: "Brand kit",
          sellerAddress: seller,
        }),
      }),
      {}
    );
    const { invoice } = (await createRes.json()) as { invoice: { id: string } };

    const confirmRes = await app(
      new Request(`http://localhost/api/invoices/${invoice.id}/confirm`, {
        method: "POST",
        body: JSON.stringify({
          txSignature: "5KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK",
          payerMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
          payerSymbol: "JUP",
        }),
      }),
      {}
    );
    expect(confirmRes.status).toBe(200);
    const confirmed = (await confirmRes.json()) as {
      invoice: { status: string; historicalFiatValue: number };
    };
    expect(confirmed.invoice.status).toBe("paid");
    expect(confirmed.invoice.historicalFiatValue).toBeGreaterThan(100);

    const dashRes = await app(new Request(`http://localhost/dashboard?seller=${seller}`), {});
    expect(dashRes.status).toBe(200);
    const dashHtml = await dashRes.text();
    expect(dashHtml).toContain("Brand kit");
    expect(dashHtml).toContain("Data by CoinGecko API");
    expect(dashHtml).toMatch(/Priced \d{2}:\d{2} UTC/);

    const csvRes = await app(new Request(`http://localhost/api/dashboard/export.csv?seller=${seller}`), {});
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("Content-Type")).toContain("text/csv");
    const csv = await csvRes.text();
    expect(csv).toContain("5KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK");

    const recRes = await app(new Request(`http://localhost/receipt/${invoice.id}`), {});
    expect(recRes.status).toBe(200);
    const recHtml = await recRes.text();
    expect(recHtml).toContain("5KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK");
    expect(recHtml).toMatch(/Priced \d{2}:\d{2} UTC · Data by CoinGecko API/);
    expect(recHtml).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(recHtml).toContain("swapped on Jupiter inside the same transaction; Tender never holds your money");
  });

  it("formats receipt seller address and tx signature cleanly with Copy and Explorer link, keeps dashboard tx nowrap, and supports hideExpired", async () => {
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/supported_vs_currencies")) return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      if (url.includes("/simple/price")) return new Response(JSON.stringify(loadBody("fiat_8_currencies.json")), { status: 200 });
      if (url.includes("/history")) return new Response(JSON.stringify(loadBody("history_usdc.json")), { status: 200 });
      return new Response("not found", { status: 404 });
    };
    const seller = Keypair.generate().publicKey.toBase58();
    const store = new MemoryInvoiceStore();
    let now = Date.parse("2026-12-10T10:00:00Z");
    const app = createTenderApp({
      store,
      fetchFn,
      nowFn: () => now,
      verifyPayment: async () => ({ ok: true as const, payerAddress: "Payer111", payerMint: "So11111111111111111111111111111111111111112", payerAmount: 0.1, blockTime: null }),
    });
    const mk = async (desc: string) => {
      const r = await app(new Request("http://localhost/api/invoices", { method: "POST", body: JSON.stringify({ fiatAmount: 10, fiatCurrency: "USD", description: desc, sellerAddress: seller }) }), {});
      return ((await r.json()) as { invoice: { id: string } }).invoice.id;
    };
    const expiredId = await mk("Old coffee");
    now += 60 * 60 * 1000; // expire first invoice
    const paidId = await mk("Fresh coffee");
    const sig = "5KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK";
    await app(new Request(`http://localhost/api/invoices/${paidId}/confirm`, { method: "POST", body: JSON.stringify({ txSignature: sig, payerMint: "So11111111111111111111111111111111111111112", payerSymbol: "SOL" }) }), {});

    const recHtml = await (await app(new Request(`http://localhost/receipt/${paidId}`), {})).text();
    expect(recHtml).toContain(`${seller.slice(0, 4)}…${seller.slice(-4)}`);
    expect(recHtml).toContain(`title="${seller}"`);
    expect(recHtml).toContain("copy-seller-btn");
    expect(recHtml).toContain(`${sig.slice(0, 8)}…${sig.slice(-8)}`);
    expect(recHtml).toContain("View on Solana Explorer");

    const dashAll = await (await app(new Request(`http://localhost/dashboard?seller=${seller}`), {})).text();
    expect(dashAll).toContain("Old coffee");
    expect(dashAll).toContain("Fresh coffee");
    expect(dashAll).toContain("Hide expired");
    expect(dashAll).toContain("white-space:nowrap");
    expect(dashAll).toContain(`${sig.slice(0, 10)}…`);

    const dashHidden = await (await app(new Request(`http://localhost/dashboard?seller=${seller}&hideExpired=1`), {})).text();
    expect(dashHidden).not.toContain("Old coffee");
    expect(dashHidden).toContain("Fresh coffee");
    expect(dashHidden).toMatch(/name="hideExpired"[^>]*checked/);
    expect(dashHidden).toContain(`value="${seller}"`);
  });

  it("renders newcomer seller onboarding with searchable currencies & Data by CoinGecko API", async () => {
    const fetchFn: typeof fetch = async (input) => {
      if (String(input).includes("/supported_vs_currencies")) {
        return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };
    const app = createTenderApp({ store: new MemoryInvoiceStore(), fetchFn });

    const homeHtml = await (await app(new Request("http://localhost/"), {})).text();
    const taglineMatches = homeHtml.match(/Get paid in crypto, receive dollars\./g) ?? [];
    expect(taglineMatches.length).toBe(1);
    expect(homeHtml).toContain("Intl.Locale");
    expect(homeHtml).toContain("USDC is a digital dollar: 1 USDC ≈ $1. You'll receive exactly the amount you ask for.");
    expect(homeHtml).toContain('<select id="currency-input" name="currency"');
    expect(homeHtml).toContain("Share to WhatsApp");

    const curJson = (await (await app(new Request("http://localhost/api/currencies"), {})).json()) as {
      currencies: string[];
    };
    expect(curJson.currencies).toContain("EUR");
    expect(curJson.currencies).toContain("USD");
  });
});
