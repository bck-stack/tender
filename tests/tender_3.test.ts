import { describe, expect, it } from "vitest";
import { createTenderApp } from "../src/index.js";
import { DEFAULT_CURRENCY_CODES } from "../src/pricing/format.js";
import { renderPayerPage } from "../src/web/payer.js";
import { MOBILE_WALLET_HELPERS_SCRIPT, renderSellerPage } from "../src/web/seller.js";

function pngDimensions(buf: Uint8Array): { width: number; height: number } {
  // PNG signature is 8 bytes, IHDR chunk length (4) + type (4) = offset 16 for width, 20 for height
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
}

describe("tender-3 issue proofs", () => {
  it("1. seller Connect wallet reuses mobile detection and universal links helper with payer page and opens the guide on phone", () => {
    const html = renderSellerPage();
    expect(html).toContain(MOBILE_WALLET_HELPERS_SCRIPT.trim());
    expect(html).toContain("On a phone, open this page in Phantom or Solflare to connect, or paste your address above.");
    expect(html).toContain("walletUniversalLinks(location.href, location.origin)");
    expect(html).toContain('getElementById("seller-no-wallet")');
    expect(html).toContain("No browser wallet extension found. Paste any valid Solana address above.");
    // The wallet message lands right under the Connect button (between it and the guide), not at the form's foot.
    const btnAt = html.indexOf('id="connect-wallet-btn"');
    const noteAt = html.indexOf('<div id="wallet-connect-note"');
    const guideAt = html.indexOf('<details id="seller-no-wallet"');
    expect(btnAt).toBeGreaterThan(-1);
    expect(noteAt).toBeGreaterThan(btnAt);
    expect(guideAt).toBeGreaterThan(noteAt);
    const handler = html.slice(html.indexOf('getElementById("connect-wallet-btn").addEventListener'));
    const handlerBody = handler.slice(0, handler.indexOf("// About one US dollar"));
    expect(handlerBody).toContain("walletNote.innerHTML");
    expect(handlerBody).not.toContain("statusArea.innerHTML");

    const payerHtml = renderPayerPage({
      id: "inv_test123456",
      createdAt: "2026-12-13T00:00:00.000Z",
      expiresAt: "2026-12-13T00:30:00.000Z",
      fiatAmount: 50,
      fiatCurrency: "EUR",
      settlementAsset: "USDC",
      settlementAmount: 54,
      usdAmount: 54,
      description: "Coffee",
      sellerAddress: "So11111111111111111111111111111111111111112",
      status: "pending",
      paidAt: null,
      txSignature: null,
      payerMint: null,
      payerSymbol: null,
      payerAmount: null,
      historicalFiatValue: null,
      priceSourceUrl: "https://api.coingecko.com",
      priceFetchedAt: "2026-12-13T00:00:00.000Z",
    });
    expect(payerHtml).toContain(MOBILE_WALLET_HELPERS_SCRIPT.trim());
  });

  it("2. seller Currency field is a closed <select> populated from the single DEFAULT_CURRENCY_CODES list (shared with /api/currencies fallback)", async () => {
    const html = renderSellerPage();
    expect(html).toMatch(/<select[^>]*id="currency-input"[^>]*name="currency"/);
    expect(html).not.toMatch(/<input[^>]*id="currency-input"/);
    expect(html).not.toContain("<datalist");
    // Extra codes from CoinGecko are filtered to named national currencies (no BTC, SOL, XAU, SATS in the list).
    expect(html).toContain('new Intl.DisplayNames(["en"], { type: "currency" })');
    expect(html).toContain('code[0] === "X"');
    expect(html).toContain('<option value="USD" selected>USD');
    for (const code of DEFAULT_CURRENCY_CODES) {
      expect(html).toContain(`<option value="${code}"`);
    }

    // Verify /api/currencies fallback uses the exact same single source of truth
    const app = createTenderApp({
      fetchFn: async () => {
        throw new Error("offline");
      },
    });
    const res = await app(new Request("http://localhost/api/currencies"), {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { currencies: string[] };
    expect(body.currencies).toEqual([...DEFAULT_CURRENCY_CODES]);
  });

  it("3. serves 180x180 PNG for both /apple-touch-icon.png and /apple-touch-icon-precomposed.png", async () => {
    const app = createTenderApp();
    for (const path of ["/apple-touch-icon.png", "/apple-touch-icon-precomposed.png"]) {
      const res = await app(new Request(`http://localhost${path}`), {});
      expect(res.status, path).toBe(200);
      expect(res.headers.get("Content-Type"), path).toBe("image/png");
      const bytes = new Uint8Array(await res.arrayBuffer());
      // PNG magic header
      expect(bytes[0]).toBe(0x89);
      expect(bytes[1]).toBe(0x50);
      expect(pngDimensions(bytes)).toEqual({ width: 180, height: 180 });
    }
  });
});
