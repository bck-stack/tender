import { Keypair } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { MemoryInvoiceStore, type InvoiceRecord } from "../src/invoices/store.js";
import { createTenderApp } from "../src/index.js";
import { filterInvoicesByMonth } from "../src/web/dashboard.js";

function makeInvoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: "inv_n01",
    createdAt: "2026-12-02T18:00:00Z",
    expiresAt: "2026-12-02T19:00:00Z",
    fiatAmount: 4.5,
    fiatCurrency: "EUR",
    settlementAsset: "USDC",
    settlementAmount: 4.88,
    usdAmount: 4.88,
    description: "Iced Latte",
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

describe("Timeline Blink, monthly tax export and price tag features", () => {
  it("filters dashboard and CSV export by YYYY-MM month and renders Download this month CTA", async () => {
    const store = new MemoryInvoiceStore();
    const SELLER = Keypair.generate().publicKey.toBase58();
    await store.create(
      makeInvoice({
        id: "inv_nov",
        sellerAddress: SELLER,
        createdAt: "2026-11-18T10:00:00Z",
        status: "paid",
        paidAt: "2026-11-18T10:05:00Z",
        txSignature: "sigNov",
        payerSymbol: "SOL",
        payerAmount: 0.03,
        historicalFiatValue: 4.5,
      })
    );
    await store.create(
      makeInvoice({
        id: "inv_dec",
        sellerAddress: SELLER,
        createdAt: "2026-12-02T10:00:00Z",
        status: "paid",
        paidAt: "2026-12-02T10:05:00Z",
        txSignature: "sigDec",
        payerSymbol: "BONK",
        payerAmount: 180000,
        historicalFiatValue: 4.49,
      })
    );

    expect(filterInvoicesByMonth(await store.listBySeller(), "2026-12").map((i) => i.id)).toEqual(["inv_dec"]);

    const app = createTenderApp({ store, nowFn: () => Date.parse("2026-12-02T20:00:00Z") });
    const dashRes = await app(new Request(`http://localhost/dashboard?seller=${SELLER}`), {});
    const dashHtml = await dashRes.text();
    expect(dashHtml).toContain("Download this month (2026-12)");
    expect(dashHtml).toContain(`/api/dashboard/export.csv?seller=${SELLER}&amp;month=2026-12`);

    const csvRes = await app(new Request(`http://localhost/api/dashboard/export.csv?seller=${SELLER}&month=2026-12`), {});
    expect(csvRes.headers.get("Content-Disposition")).toContain("tender-payments-2026-12.csv");
    const csv = await csvRes.text();
    expect(csv).toContain("inv_dec");
    expect(csv).not.toContain("inv_nov");
    expect(csv).toContain("4.49");
    expect(csv).toContain("sigDec");
  });

  it("never lists payment links without a wallet address", async () => {
    const store = new MemoryInvoiceStore();
    await store.create(makeInvoice({ id: "inv_private", description: "Private order" }));
    const app = createTenderApp({ store });
    const html = await (await app(new Request("http://localhost/dashboard"), {})).text();
    expect(html).not.toContain("inv_private");
    expect(html).not.toContain("Private order");
    expect(html).toContain("Paste the Solana wallet you receive payments to");
    expect(html).not.toContain("Export CSV");
    expect((await app(new Request("http://localhost/api/dashboard"), {})).status).toBe(400);
    expect((await app(new Request("http://localhost/api/dashboard/export.csv"), {})).status).toBe(400);
    expect((await app(new Request("http://localhost/api/dashboard?seller=not-an-address"), {})).status).toBe(400);
  });

  it("serves printable A6 price tag page with QR code and Data by CoinGecko API attribution", async () => {
    const store = new MemoryInvoiceStore();
    await store.create(makeInvoice({ id: "inv_tag99", fiatAmount: 18.5, fiatCurrency: "EUR", description: "Flat white" }));
    const app = createTenderApp({ store });

    const tagRes = await app(new Request("https://tender.example/tag/inv_tag99"), {});
    expect(tagRes.status).toBe(200);
    const html = await tagRes.text();
    expect(html).toContain("@page { size: A6 portrait;");
    expect(html).toContain("€18.50");
    expect(html).toContain("Flat white");
    expect(html).toContain("Re-quoted live on scan");
    expect(html).toContain("<svg");
    expect(html).toContain("Data by CoinGecko API");
    expect(html).toContain("Print A6 price tag");

    const notFound = await app(new Request("https://tender.example/tag/missing_tag"), {});
    expect(notFound.status).toBe(404);
  });

  it("includes Blink timeline share box and printable A6 tag button on seller page template", async () => {
    const app = createTenderApp();
    const res = await app(new Request("http://localhost/"), {});
    const html = await res.text();
    expect(html).toContain("Pay from the timeline (Solana Blink)");
    expect(html).toContain("Printable A6 price tag");
  });
});
