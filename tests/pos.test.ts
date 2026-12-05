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

describe("Link preview card (/pay/:id/card.png)", () => {
  it("serves a 1200x630 PNG and the pay page points previews at it", async () => {
    const store = new MemoryInvoiceStore();
    await store.create(invoice({ id: "inv_og1" }));
    const app = createTenderApp({ store });

    const png = await app(new Request("https://tender.example/pay/inv_og1/card.png"), {});
    expect(png.status).toBe(200);
    expect(png.headers.get("Content-Type")).toBe("image/png");
    const bytes = new Uint8Array(await png.arrayBuffer());
    expect(Array.from(bytes.slice(1, 4))).toEqual([0x50, 0x4e, 0x47]);
    const view = new DataView(bytes.buffer);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);

    const page = await (await app(new Request("https://tender.example/pay/inv_og1"), {})).text();
    expect(page).toContain('<meta property="og:image" content="https://tender.example/pay/inv_og1/card.png" />');
    expect(page).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(page).toContain('og:title" content="Pay ₱120.00 · Halo-halo"');

    expect((await app(new Request("https://tender.example/pay/missing/card.png"), {})).status).toBe(404);
  });

  it("marks a paid invoice as PAID on the card", async () => {
    const { renderPayCardSvg } = await import("../src/web/ogCard.js");
    expect(renderPayCardSvg(invoice({ status: "paid" }))).toContain(">PAID<");
    expect(renderPayCardSvg(invoice())).toContain("Pay with any Solana token");
  });
});

describe("Card amount", () => {
  it("keeps symbols the card font has and uses the ISO code for the rest", async () => {
    const { cardAmount } = await import("../src/web/ogCard.js");
    expect(cardAmount(0.5, "PHP")).toBe("PHP 0.50");
    expect(cardAmount(18.5, "EUR")).toBe("€18.50");
    expect(cardAmount(4, "USD")).toBe("$4.00");
  });
});

describe("Counter screen QR", () => {
  it("scales: the fixed-size QR gets a viewBox and loses the XML prolog", async () => {
    const { scalableSvg } = await import("../src/web/pos.js");
    // The library's shape: a white background rect, then modules in the top-left part of the canvas.
    const out = scalableSvg(
      '<?xml version="1.0" standalone="yes"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="220" height="220">' +
        '<rect x="0" y="0" width="220" height="220" style="fill:#ffffff;"/>' +
        '<rect x="10" y="10" width="5" height="5" style="fill:#000000;"/>' +
        '<rect x="155" y="155" width="5" height="5" style="fill:#000000;"/></svg>'
    );
    expect(out.startsWith("<svg")).toBe(true);
    // Fits the modules (10..160) plus a 6% quiet zone, not the 220 canvas.
    expect(out).toContain('viewBox="1.00 1.00 168.00 168.00"');
    expect(out).not.toMatch(/<svg[^>]*\swidth="220"/);
    const store = new MemoryInvoiceStore();
    await store.create(invoice({ id: "inv_qr1" }));
    const html = await (await createTenderApp({ store })(new Request("https://tender.example/pos/inv_qr1"), {})).text();
    expect(html).toMatch(/<svg viewBox="[\d. ]+" preserveAspectRatio/);
    expect(html).not.toContain("<?xml");
  });
});
