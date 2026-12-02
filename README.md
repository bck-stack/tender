# Tender

A shop owner or freelancer types an amount in their own currency (`EUR`, `USD`, `GBP`, `CAD`, `AUD`, `MYR`, `NGN`, `PHP`, and more) and gets a payment link, QR code, and Solana Blink; the customer pays with any Solana token they hold, and the seller receives exact USDC (or EURC) in one transaction.

Live app: pending deployment (run locally with `npm run dev`).

## Quick start

```bash
npm install
cp .env.example .env
npm test
npm run dev
```

Open `http://localhost:8787`, create a payment link, open `/pay/<id>` to preview payer token liquidity checks and quotes, or open `/dashboard` to view payments and export CSV.

## How Coingecko API is used

Tender uses CoinGecko (`src/coingecko/client.ts` and `src/pricing/converter.ts`) in `pro` mode (with `public` GeckoTerminal/CoinGecko fallback for local dev):
- `/simple/supported_vs_currencies` and `/simple/price` — convert the seller's local currency (`EUR`, `GBP`, `PHP`, `NGN`, etc.) into exact USDC/EURC settlement amounts with staleness checks.
- `/onchain/networks/solana/tokens/{address}`, `/pools`, and `/info` — price the payer's token, check pool reserves (`reserve_in_usd`) to warn when a token's market is too thin for the invoice size, and surface mint/freeze authority warnings.
- `/coins/{id}/history` — record the historical fiat value of the settled USDC/EURC at payment time for the seller dashboard and CSV export.

Every price display carries the `Data by CoinGecko API` attribution.

## How Solana is used

1. **Exact-output single-transaction settlement (`src/solana/settlement.ts`)**: builds a Jupiter `ExactOut` swap (falling back to `ExactIn` with a shown 1.5% buffer when ExactOut is unsupported on a route), creates the seller's USDC/EURC ATA idempotently if needed, transfers to the seller, and attaches a `MemoSq4gq...` instruction (`tender:<invoiceId>`). Direct USDC/EURC payments skip the swap.
2. **CoinGecko price guard**: blocks any swap quote whose implied rate deviates by more than 3% from CoinGecko's onchain reference price; quotes expire after 30 seconds.
3. **Solana Actions & Blinks (`src/solana/actions.ts`)**: exposes `/actions.json` and `/api/actions/pay/<id>` (`GET` metadata + `POST` transaction) so any payment link works natively as a Solana Blink.

## Screenshots

- [Seller form (desktop)](docs/screenshots/seller-desktop.png)
- [Seller form (mobile 375px)](docs/screenshots/seller-mobile.png)
- [Payer checkout (desktop)](docs/screenshots/payer-desktop.png)
- [Payer checkout (mobile 375px)](docs/screenshots/payer-mobile.png)
- [Seller dashboard (desktop)](docs/screenshots/dashboard-desktop.png)
- [Seller dashboard (mobile 375px)](docs/screenshots/dashboard-mobile.png)
- [Payment receipt (mobile 375px)](docs/screenshots/receipt-mobile.png)
