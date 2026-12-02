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

## Key choices

- **ExactOut with ExactIn fallback**: Guarantees the seller receives the exact invoiced USDC/EURC amount when supported by Jupiter; falls back to ExactIn with a transparent 1.5% buffer otherwise.
- **Non-custodial settlement**: The Worker builds unsigned transactions for the payer's Wallet Standard extension or Blink wallet; funds move directly from payer to seller.
