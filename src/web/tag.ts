import { renderPaymentQrSvg, type InvoiceShareLinks } from "../invoices/links.js";
import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatSettlement } from "../pricing/format.js";

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Renders a print-ready A6 counter price tag whose QR code points to /pay/:id
 * so each customer scan quotes live CoinGecko + Jupiter rates on Solana.
 */
export function renderPrintableTagPage(inv: InvoiceRecord, links: InvoiceShareLinks): string {
  const fiatDisplay = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const settleDisplay = formatSettlement(inv.settlementAmount, inv.settlementAsset);
  const qrSvg = renderPaymentQrSvg(links.payUrl);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(fiatDisplay)} — ${esc(inv.description)} | Tender Price Tag</title>
  <style>
    @page { size: A6 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 18px;
      background: #f7f6f2;
      color: #161a1d;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
    }
    .tag {
      width: 100%;
      max-width: 340px;
      background: #ffffff;
      border: 2px solid #161a1d;
      padding: 20px 18px;
      text-align: center;
    }
    .brand {
      font-size: 0.78rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #555e67;
      margin: 0 0 6px;
    }
    .item {
      font-size: 1.15rem;
      font-weight: 700;
      margin: 0 0 10px;
    }
    .price {
      font-size: 2.35rem;
      font-weight: 800;
      letter-spacing: -0.03em;
      margin: 0 0 6px;
      font-variant-numeric: tabular-nums;
    }
    .sub {
      font-size: 0.85rem;
      color: #555e67;
      margin: 0 0 14px;
    }
    .qr-box {
      display: inline-block;
      padding: 8px;
      border: 1px solid #d7d3c8;
      background: #ffffff;
      margin-bottom: 10px;
    }
    .qr-box svg { display: block; width: 190px; height: 190px; }
    .scan {
      font-size: 0.88rem;
      font-weight: 600;
      margin: 0 0 6px;
    }
    .foot {
      font-size: 0.72rem;
      color: #555e67;
      margin: 8px 0 0;
    }
    .no-print {
      margin-top: 16px;
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      justify-content: center;
    }
    button {
      background: #114b3c;
      color: #fff;
      border: 1px solid #114b3c;
      padding: 10px 16px;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { background: #ffffff; padding: 0; min-height: auto; }
      .tag { border-width: 1.5px; max-width: none; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <article class="tag" aria-label="Printable price tag">
    <p class="brand">Tender · Pay with any Solana token</p>
    <h1 class="item">${esc(inv.description)}</h1>
    <p class="price">${esc(fiatDisplay)}</p>
    <p class="sub">Settles ~${esc(settleDisplay)} · Re-quoted live on scan</p>
    <div class="qr-box">${qrSvg}</div>
    <p class="scan">Scan to pay from Phantom, Solflare, or Backpack</p>
    <p class="foot">Reference: ${esc(inv.id)} · Data by CoinGecko API</p>
  </article>
  <div class="no-print">
    <button type="button" onclick="window.print()">Print A6 price tag</button>
    <a href="/pay/${esc(inv.id)}" style="padding:10px 14px;">Open live checkout</a>
  </div>
</body>
</html>`;
}
