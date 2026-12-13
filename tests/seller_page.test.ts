import { describe, expect, it } from "vitest";
import { renderSellerPage } from "../src/web/seller";

describe("Seller page sample wallet", () => {
  it("offers a sample wallet only when a valid public address is configured", () => {
    const addr = "So11111111111111111111111111111111111111112";
    const withSample = renderSellerPage({ sampleSellerAddress: addr });
    expect(withSample).toContain("Use a sample wallet");
    expect(withSample).toContain(JSON.stringify(addr));

    expect(renderSellerPage()).not.toContain("Use a sample wallet");
    expect(renderSellerPage({ sampleSellerAddress: "not an address" })).not.toContain("Use a sample wallet");
  });

  it("renders Currency as a closed select with USD selected by default", () => {
    const html = renderSellerPage();
    expect(html).toMatch(/<select[^>]*id="currency-input"/);
    expect(html).toContain('<option value="USD" selected>USD — US Dollar</option>');
    expect(html).toContain("selectCurrencyIfPresent");
  });
});

describe("Seller page replay of a real payment", () => {
  const paid = {
    id: "inv_c807e48015",
    createdAt: "2026-12-06T20:45:00.000Z",
    expiresAt: "2026-12-06T21:15:00.000Z",
    fiatAmount: 0.5,
    fiatCurrency: "PHP",
    settlementAsset: "USDC" as const,
    settlementAmount: 0.007808,
    usdAmount: 0.01,
    description: "Calamansi juice",
    sellerAddress: "HrpmL7EYtaW7UAG6ix1WbpnaTZpmj2BVtVyBRAhJ7kYg",
    status: "paid" as const,
    paidAt: "2026-12-06T20:50:08.954Z",
    txSignature: "PuZUcd9YyrX4hAnVwYubMyeLRMbzd4qmUMrqs5KWDxYoXyPF8J34PCzRjrTRkqTMRPtkdkZ51tJWFqqHMToxmve",
    payerMint: "So11111111111111111111111111111111111111112",
    payerSymbol: "SOL",
    payerAmount: 0.000125781,
    historicalFiatValue: 0.5,
    priceSourceUrl: "https://pro-api.coingecko.com/api/v3/simple/price",
    priceFetchedAt: "2026-12-06T20:45:00.000Z",
  };
  const addr = "So11111111111111111111111111111111111111112";

  it("plays back a paid invoice with what the customer spent and what the shop received", () => {
    const html = renderSellerPage({ sampleSellerAddress: addr, replay: { invoice: paid as any, qrSvg: "<svg></svg>" } });
    expect(html).toContain("A real payment on Solana, played back");
    expect(html).toContain("₱0.50");
    expect(html).toContain("0.0001258 SOL");
    expect(html).toContain("0.007808 USDC");
    expect(html).toContain("swapped in the same transaction");
    expect(html).toContain("https://solscan.io/tx/PuZUcd9Y");
    expect(html).toContain('href="/receipt/inv_c807e48015"');
    expect(html).toContain("Open a live counter screen");
    // The form stays on the page, below the replay.
    expect(html.indexOf('id="replay"')).toBeLessThan(html.indexOf('id="invoice-form"'));
  });

  it("leaves the replay out for an invoice the chain has not confirmed", () => {
    const pending = { ...paid, status: "pending" as const, txSignature: null, paidAt: null };
    expect(renderSellerPage({ replay: { invoice: pending as any, qrSvg: "" } })).not.toContain('id="replay"');
    expect(renderSellerPage()).not.toContain('id="replay"');
  });

  it("offers the live counter only when a sample wallet is configured", () => {
    const html = renderSellerPage({ replay: { invoice: paid as any, qrSvg: "" } });
    expect(html).toContain('id="replay"');
    expect(html).not.toContain("Open a live counter screen");
  });
});

describe("Seller page split option", () => {
  it("sends a split from the form to /api/bills, not from the live counter button", () => {
    const html = renderSellerPage({ sampleSellerAddress: "So11111111111111111111111111111111111111112" });
    const submit = html.indexOf('getElementById("invoice-form").addEventListener("submit"');
    expect(submit).toBeGreaterThan(0);
    const split = html.indexOf('getElementById("split-input").value');
    expect(split).toBeGreaterThan(submit);
    expect(html.indexOf('fetch("/api/bills"')).toBeGreaterThan(submit);
    expect(html).toContain('<option value="4">Split between 4 people</option>');
  });

  it("offers a collapsed newcomer wallet guide on the seller form with Phantom and Solflare links", () => {
    const html = renderSellerPage();
    expect(html).toContain('id="seller-no-wallet"');
    expect(html).toContain("No crypto wallet yet?");
    expect(html).toContain("https://phantom.com/download");
    expect(html).toContain("https://solflare.com/download");
    expect(html).not.toMatch(/<details[^>]*id="seller-no-wallet"[^>]*open/);
  });
});
