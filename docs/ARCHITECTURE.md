# Architecture

```mermaid
flowchart LR
  Seller["Seller Form (/)"] -->|Fiat + Asset| Pricing["CoinGecko Pricing (/simple/price)"]
  Pricing --> D1["D1 Invoice Store (/api/invoices)"]
  D1 --> Share["Pay Link + QR SVG + Blink (/pay/:id)"]
  Share --> Tokens["CoinGecko Pool & Security Check (/tokens)"]
  Tokens -->|Can pay| Quote["Jupiter ExactOut + 3% Price Guard"]
  Quote --> Tx["Single Solana Tx (Swap + ATA + Transfer + Memo)"]
  Tx --> Dash["Seller Dashboard + CSV + Receipt (/dashboard, /receipt/:id)"]
```

## Production hosting

The code is a Cloudflare Worker and runs unchanged under `wrangler dev` (local D1). The public app at [tender-invoice.vercel.app](https://tender-invoice.vercel.app) runs the same handler on Vercel: [`vercel/entry.ts`](../vercel/entry.ts) bridges Vercel's Node.js request to the Worker's `fetch(Request)`, [`vercel/d1.ts`](../vercel/d1.ts) provides the D1 calls the invoice store uses on top of a Turso (libSQL, SQLite-compatible) database with the same `migrations/`, and [`vercel/build.mjs`](../vercel/build.mjs) bundles it with esbuild. `/actions.json`, the Action endpoints and their CORS headers are served by the same handler, so Blink clients see the same Solana Action on either host.

## Key choices

- **ExactOut with ExactIn fallback**: Guarantees the seller receives the exact invoiced USDC/EURC amount when supported by Jupiter; falls back to ExactIn with a transparent 1.5% buffer otherwise.
- **Non-custodial settlement**: The Worker builds unsigned transactions for the payer's Wallet Standard extension or Blink wallet; funds move directly from payer to seller.
