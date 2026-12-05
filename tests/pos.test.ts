import { Keypair } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { createTenderApp } from "../src/index.js";
import { MemoryInvoiceStore, type InvoiceRecord } from "../src/invoices/store.js";

function invoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: "inv_pos1",
    createdAt: "2026-12-05T08:00:00Z",
    expiresAt: "2099-01-01T00:00:00Z",
    fiatAmount: 120,
    fiatCurrency: "PHP",
    settlementAsset: "USDC",
    settlementAmount: 2.05,
    usdAmount: 2.05,
    description: "Halo-halo",
    sellerAddress: Keypair.generate().publicKey.toBase58(),
    status: "pending",
    paidAt: null,
    txSignature: null,
    payerMint: null,
    payerSymbol: null,
    payerAmount: null,
    historicalFiatValue: null,
    priceSourceUrl: "https://pro-api.coingecko.com/api/v3/simple/price",
    priceFetchedAt: "2026-12-05T08:00:00Z",
    ...overrides,
  };
}

describe("Counter screen (/pos/:id)", () => {
  it("shows the local amount and a QR to the pay page, and polls until paid", async () => {
    const store = new MemoryInvoiceStore();
    await store.create(invoice());
    const app = createTenderApp({ store });

    const res = await app(new Request("https://tender.example/pos/inv_pos1"), {});
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<body class="pending">');
    expect(html).toContain("Halo-halo");
    expect(html).toMatch(/₱\s?120/);
    expect(html).toContain("<svg");
    expect(html).toContain("Scan with your phone camera to pay with any Solana token");
    expect(html).toContain('"/api/invoices/" + encodeURIComponent(ID) + "/poll"');
    expect(html).toContain("Data by CoinGecko API");
    expect(html).toContain('href="/receipt/inv_pos1"');

    expect((await app(new Request("https://tender.example/pos/missing"), {})).status).toBe(404);
  });

  it("opens straight on the paid screen for an invoice that is already paid", async () => {
    const store = new MemoryInvoiceStore();
    await store.create(invoice({ id: "inv_pos2" }));
    await store.markPaid({
      id: "inv_pos2",
      paidAt: "2026-12-05T08:05:00Z",
      txSignature: "sigPos",
      payerMint: "So11111111111111111111111111111111111111112",
      payerSymbol: "SOL",
      payerAmount: 0.0123,
      historicalFiatValue: 120,
    });
    const app = createTenderApp({ store });
    const html = await (await app(new Request("https://tender.example/pos/inv_pos2"), {})).text();
    expect(html).toContain('<body class="paid">');
    expect(html).toMatch(/Paid ₱\s?120/);
  });

  it("links the counter screen from the seller page", async () => {
    const app = createTenderApp({ store: new MemoryInvoiceStore() });
    const html = await (await app(new Request("https://tender.example/"), {})).text();
    expect(html).toContain("Counter screen");
  });
});
