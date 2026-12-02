import type { InvoiceRecord } from "../invoices/store.js";
import { SETTLEMENT_MINTS } from "../pricing/converter.js";
import { formatFiat, formatSettlement } from "../pricing/format.js";

export const SOLANA_MAINNET_CAIP2 = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

export const ACTIONS_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding",
  "X-Action-Version": "2.2",
  "X-Blockchain-Ids": SOLANA_MAINNET_CAIP2,
};

export function renderActionsJson(): Record<string, unknown> {
  return {
    rules: [
      { pathPattern: "/pay/*", apiPath: "/api/actions/pay/*" },
      { pathPattern: "/api/actions/pay/*", apiPath: "/api/actions/pay/*" },
    ],
  };
}

export function renderActionIconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="64" fill="#114b3c"/>
  <rect x="64" y="64" width="384" height="384" rx="32" fill="#f7f6f2"/>
  <text x="256" y="245" text-anchor="middle" font-family="system-ui, sans-serif" font-size="76" font-weight="700" fill="#114b3c">TENDER</text>
  <text x="256" y="315" text-anchor="middle" font-family="monospace" font-size="30" fill="#161a1d">PAY WITH ANY TOKEN</text>
</svg>`;
}

export function buildActionGetMetadata(inv: InvoiceRecord, origin: string): Record<string, unknown> {
  const baseHref = `${origin}/api/actions/pay/${encodeURIComponent(inv.id)}`;
  if (inv.status !== "pending") {
    return {
      type: "action",
      icon: `${origin}/api/actions/icon.svg`,
      title: `Tender: ${formatFiat(inv.fiatAmount, inv.fiatCurrency)} (${inv.status.toUpperCase()})`,
      description: `${inv.description} — Data by CoinGecko API.`,
      label: inv.status === "paid" ? "Already Paid" : "Link Expired",
      disabled: true,
    };
  }

  return {
    type: "action",
    icon: `${origin}/api/actions/icon.svg`,
    title: `Pay ${formatFiat(inv.fiatAmount, inv.fiatCurrency)} — ${inv.description}`,
    description: `Seller receives ${formatSettlement(inv.settlementAmount, inv.settlementAsset)}. Priced live — Data by CoinGecko API.`,
    label: `Pay ${formatSettlement(inv.settlementAmount, inv.settlementAsset)}`,
    links: {
      actions: [
        {
          type: "transaction",
          label: `Pay with ${inv.settlementAsset}`,
          href: `${baseHref}?mint=${encodeURIComponent(SETTLEMENT_MINTS[inv.settlementAsset].mint)}`,
        },
        {
          type: "transaction",
          label: "Pay with SOL",
          href: `${baseHref}?mint=So11111111111111111111111111111111111111112`,
        },
        {
          type: "transaction",
          label: "Pay with JUP",
          href: `${baseHref}?mint=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`,
        },
        {
          type: "transaction",
          label: "Pay with custom token",
          href: `${baseHref}?mint={mint}`,
          parameters: [
            {
              name: "mint",
              label: "Solana token mint address",
              required: true,
            },
          ],
        },
      ],
    },
  };
}
