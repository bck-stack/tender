import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat } from "../pricing/format.js";

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** 1200x630 link preview for /pay/:id: what it is for, the amount, and how to pay. */
export function renderPayCardSvg(inv: InvoiceRecord): string {
  const fiat = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const paid = inv.status === "paid";
  const expired = inv.status === "expired";
  const amountSize = fiat.length > 12 ? 104 : 136;
  const badge = paid
    ? `<rect x="900" y="64" width="236" height="64" rx="32" fill="#0f7a45"/><text x="1018" y="107" font-family="Inter" font-weight="700" font-size="30" fill="#ffffff" text-anchor="middle">PAID</text>`
    : expired
      ? `<rect x="870" y="64" width="266" height="64" rx="32" fill="#8a8f96"/><text x="1003" y="107" font-family="Inter" font-weight="700" font-size="30" fill="#ffffff" text-anchor="middle">EXPIRED</text>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f7f6f2"/>
  <rect x="40" y="40" width="1120" height="550" fill="#ffffff" stroke="#161a1d" stroke-width="3"/>
  <text x="96" y="112" font-family="Inter" font-weight="700" font-size="34" fill="#161a1d">Tender</text>
  <text x="96" y="152" font-family="Inter" font-size="26" fill="#555e67">Payment request</text>
  ${badge}
  <text x="96" y="250" font-family="Inter" font-size="40" fill="#161a1d">${esc(clip(inv.description || "Payment", 42))}</text>
  <text x="96" y="${250 + amountSize + 10}" font-family="Inter" font-weight="700" font-size="${amountSize}" fill="#161a1d">${esc(fiat)}</text>
  <text x="96" y="500" font-family="Inter" font-weight="700" font-size="34" fill="#0f7a45">${
    paid ? "Paid on Solana" : expired ? "This price has expired" : "Pay with any Solana token"
  }</text>
  <text x="96" y="548" font-family="Inter" font-size="24" fill="#555e67">Settles as ${esc(inv.settlementAsset)} to the seller · Data by CoinGecko API</text>
</svg>`;
}
