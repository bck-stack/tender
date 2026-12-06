import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import type { InvoiceRecord } from "../src/invoices/store.js";
import { renderPayerPage } from "../src/web/payer.js";

const invoice: InvoiceRecord = {
  id: "inv_test0001",
  createdAt: "2026-12-04T22:47:00.000Z",
  expiresAt: "2026-12-04T23:17:00.000Z",
  fiatAmount: 0.5,
  fiatCurrency: "PHP",
  settlementAsset: "USDC",
  settlementAmount: 0.00851,
  usdAmount: 0.01,
  description: "Test",
  sellerAddress: "11111111111111111111111111111111",
  status: "pending",
  paidAt: null,
  txSignature: null,
  payerMint: null,
  payerSymbol: null,
  payerAmount: null,
  historicalFiatValue: null,
  priceSourceUrl: "https://example.com",
  priceFetchedAt: "2026-12-04T22:47:00.000Z",
};

const script = () => {
  const html = renderPayerPage(invoice);
  return html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
};

describe("pay page signing", () => {
  it("hands the built transaction to the wallet and polls with the returned signature", () => {
    const js = script();
    // Before 5 Dec 2026 the button built the transaction and never asked the wallet to sign it.
    expect(js).toContain("await signAndSend(txData.transaction || txData.transactionBase64)");
    expect(js).toContain('"solana:signAndSendTransaction"');
    expect(js).toContain('method: "signAndSendTransaction"');
    expect(js).toContain("startPaymentPoll(signature, { mint: mint, symbol: q.payerSymbol })");
  });

  it("flips the header badge to PAID when the payment lands", () => {
    const html = renderPayerPage(invoice);
    expect(html).toContain('id="status-badge"');
    expect(script()).toContain('badge.textContent = "PAID"');
  });

  it("encodes signatures and transactions in base58 exactly like bs58", () => {
    const js = script();
    const start = js.indexOf("const B58 =");
    const end = js.indexOf("function fromBase64");
    const base58 = new Function(`${js.slice(start, end)}; return base58;`)() as (b: Uint8Array) => string;
    const samples = [
      new Uint8Array([0, 0, 1, 2, 3]),
      new Uint8Array(64).map((_, i) => (i * 37 + 11) % 256),
      new Uint8Array([255, 254, 0, 7]),
    ];
    for (const bytes of samples) expect(base58(bytes)).toBe(bs58.encode(bytes));
  });
});
