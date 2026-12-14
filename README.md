# Tender

[![CI](https://github.com/bck-stack/tender/actions/workflows/ci.yml/badge.svg)](https://github.com/bck-stack/tender/actions/workflows/ci.yml)

**Get paid in crypto, receive dollars.** Type a local-currency price (`EUR`, `USD`, `GBP`, `NGN`, `PHP`, and 50+ others) and get a payment link, QR code, and Solana Blink. Customers pay with any liquid Solana token they hold; you receive exact USDC (or EURC) in one atomic non-custodial transaction.

## For the judges

- **3-line summary**: Invoices are priced from CoinGecko Pro into exact USDC/EURC settlement amounts, checked for wallet & pool depth safety, settled in a single Jupiter + ATA + Memo Solana transaction (or Solana Blink), and recorded with historical CoinGecko fiat values for receipts and CSV accounting.
- **Live app**: [tender-invoice.vercel.app](https://tender-invoice.vercel.app) (create a link, open it, and press **Preview token liquidity check** to see the payer view with a sample wallet). **Demo video**: [Watch on YouTube (1:55)](https://youtu.be/cZ8fdRAOo7A) ([script](docs/DEMO.md)); live CoinGecko Pro + mainnet `simulateTransaction` proofs in [`docs/EVIDENCE.md`](docs/EVIDENCE.md).
- **Try it in 2 minutes (non-dev)**: Open the live app, pick currency + amount + your wallet address (no wallet? press **Just trying it? Use a sample wallet**), click **Create payment link**, then open the link to see which tokens can pay and the live quote guardrails. Press **Counter screen** to get the shop view: a big QR facing the customer that turns green when the payment lands ([a paid example](https://tender-invoice.vercel.app/pos/inv_fde6f11e56)). Paste the payment link in WhatsApp, Telegram or X to see its preview card.
- **Split the bill**: choose "Split between N people" and Tender makes one bill link instead: everyone opens it, picks a share and pays it with whatever token they hold; each share is its own invoice, confirmed from the chain, and the bill fills a bar and turns green when the shop has been paid in full ([`src/web/bill.ts`](src/web/bill.ts)).
- **The home page opens on a real payment**: a ₱0.50 mainnet payment made in SOL, played back on a counter screen, next to the transaction and receipt; **Open a live counter screen** makes a real one in your currency in one click.
- Every judging criterion with its evidence on one page: [`docs/JUDGES.md`](docs/JUDGES.md).
- **Try it in 2 minutes (copy-paste)**:

```bash
git clone https://github.com/bck-stack/tender.git && cd tender
npm install && cp .env.example .env
npm run typecheck && npm test
```

Latest verified test output:

```text
Test Files  22 passed (22)
     Tests  156 passed (156)
```

## Quick start

```bash
npm install
cp .env.example .env
npm test
npm run dev
```

Without a key Tender prices from CoinGecko's public API; with one, set `COINGECKO_API_KEY` in `.env` (a free Demo key: also `COINGECKO_API_MODE=demo`). Open `http://localhost:8787`, create a payment link, open `/pay/<id>` to preview payer token liquidity checks and quotes, or open `/dashboard?seller=<your wallet>` to view that wallet's payments and export CSV (the dashboard lists nothing until a wallet address is entered).

## How Coingecko API is used

Tender uses CoinGecko (`src/coingecko/client.ts` and `src/pricing/converter.ts`) in `pro` mode (with `public` GeckoTerminal/CoinGecko fallback for local dev):
- `/simple/supported_vs_currencies` and `/simple/price` — convert the seller's local currency (`EUR`, `GBP`, `PHP`, `NGN`, etc.) into exact USDC/EURC settlement amounts with staleness checks.
- `/onchain/networks/solana/tokens/{address}`, `/pools`, and `/info` — price the payer's token, check pool reserves (`reserve_in_usd`) to warn when a token's market is too thin for the invoice size, and surface mint/freeze authority warnings.
- `/coins/{id}/history` — record the historical fiat value of the settled USDC/EURC at payment time for the seller dashboard and CSV export.

Every price display carries the `Data by CoinGecko API` attribution.

## How Solana is used

1. **Exact-output single-transaction settlement (`src/solana/settlement.ts`)**: builds a Jupiter `ExactOut` swap (falling back to `ExactIn` with a shown 1.5% buffer when ExactOut is unsupported on a route), creates the seller's USDC/EURC ATA idempotently if needed, transfers to the seller, and attaches a `MemoSq4gq...` instruction (`tender:<invoiceId>`). Direct USDC/EURC payments skip the swap.
2. **Payment confirmation read from the chain (`src/solana/verifyPayment.ts`)**: an invoice turns paid only after the server reads the transaction from Solana and sees that it succeeded, carries the memo `tender:<invoiceId>`, landed after the invoice was made, and raised the seller's USDC/EURC balance by at least the invoice amount. What the customer spent (for example 0.000126 SOL) is read from the same transaction, and one transaction can never pay two invoices. A payment made outside the payment page (a Blink, another wallet) is found by that memo on the seller's account, so the counter screen still turns green.
3. **CoinGecko price guard**: blocks any swap quote whose implied rate deviates by more than 3% from CoinGecko's onchain reference price; quotes expire after 30 seconds.
4. **Solana Actions & Blinks (`src/solana/actions.ts`)**: exposes `/actions.json` and `/api/actions/pay/<id>` (`GET` metadata + `POST` transaction) so a payment link can be opened as a Blink by Blink-aware wallets and clients (**Pay from the timeline**). Endpoints follow Actions v2.2 (`X-Action-Version: 2.2`, `X-Blockchain-Ids: solana:5eykt4…`, open CORS). Every invoice also has a plain payment page (`/pay/<id>`) that works in any browser with Phantom, Solflare or Backpack.
   A customer without a wallet is not stuck: on a phone the payment page leads with **Open in Phantom** / **Open in Solflare** (the wallets' universal links open the same page inside the wallet app, where it connects), and a three-step guide says how to get a wallet and pay.
5. **Tax-ready CSV & Printable A6 Price Tags (`src/web/dashboard.ts`, `src/web/tag.ts`)**: filter by month (`?month=YYYY-MM`) with one-click **Download this month** export recording CoinGecko payment-time fiat value + Solana tx signature, and print countertop QR price tags at `/tag/<id>` (`@page { size: A6 portrait; }`) that re-quote live on scan.

## Tested with first-time crypto users

On 13 Dec 2026, I tested Tender on phones with 3 first-time crypto users (no real payment; the buyer stopped at the wallet install screen):
- **3 of 3 finished on their own** (`0` help requests, `0` dropouts).
- **Seller role (`2` users):** created a `€50` payment link and opened the counter screen in **43 s** and **16 s** (median **29.5 s**).
- **Buyer role (`1` user):** opened the link, read the `€50` total, found the three-step guide, and reached the Phantom/Solflare install screen in **42 s**.
- **Fixes from the test:** on phone browsers, the seller form's **Connect wallet** button now points to Phantom/Solflare universal links and expands the three-step guide instead of showing a desktop extension message; **Currency** is now a closed dropdown (`<select>`) backed by one currency list.

## Payment on Solana Mainnet

- Paid on Solana mainnet on 4 Dec 2026, 22:55 UTC: a ₱0.50 invoice (priced in Philippine pesos from CoinGecko) settled as 0.007811 USDC in one transaction, signed in Phantom from the live payment page.
- Transaction: [`32zNRada…YYZynh`](https://solscan.io/tx/32zNRadaJhXYbPv9FA7phEAmyNZdceH5LURbnvsM93NzKrbz7CizdJuRmSq22yQsY7rjcny9Ty3KBgVqV7YYZynh) · Receipt: [tender-invoice.vercel.app/receipt/inv_fde6f11e56](https://tender-invoice.vercel.app/receipt/inv_fde6f11e56)
- Paid in SOL on 6 Dec 2026, 20:50 UTC: a ₱0.50 invoice paid with 0.0001258 SOL, swapped to USDC by Jupiter inside the same transaction; the seller received 0.007808 USDC.
- Transaction: [`PuZUcd9Y…Toxmve`](https://solscan.io/tx/PuZUcd9YyrX4hAnVwYubMyeLRMbzd4qmUMrqs5KWDxYoXyPF8J34PCzRjrTRkqTMRPtkdkZ51tJWFqqHMToxmve)

## Screenshots

![Seller form (desktop)](docs/screenshots/seller-desktop.png)
![Payer checkout (mobile 375px)](docs/screenshots/payer-mobile.png)
![Seller dashboard (desktop)](docs/screenshots/dashboard-desktop.png)
![Counter screen — paid (desktop)](docs/screenshots/counter-paid-desktop.png)
![Split the bill (desktop)](docs/screenshots/bill-split-desktop.png)

- [Seller form (desktop)](docs/screenshots/seller-desktop.png)
- [Seller form (mobile 375px)](docs/screenshots/seller-mobile.png)
- [Payer checkout (desktop)](docs/screenshots/payer-desktop.png)
- [Payer checkout (mobile 375px)](docs/screenshots/payer-mobile.png)
- [Seller dashboard (desktop)](docs/screenshots/dashboard-desktop.png)
- [Seller dashboard (mobile 375px)](docs/screenshots/dashboard-mobile.png)
- [Payment receipt (mobile 375px)](docs/screenshots/receipt-mobile.png)
- [Counter screen — paid (desktop)](docs/screenshots/counter-paid-desktop.png)
- [Split the bill (desktop)](docs/screenshots/bill-split-desktop.png)

## Honest Limits

- **No autonomous mainnet spend**: On-chain execution paths are proved with four real Solana mainnet `simulateTransaction` calls (`USDC`, `SOL`, `JUP`, `BONK`) archived in [`fixtures/simulations/simulate_summary.json`](fixtures/simulations/simulate_summary.json); no live broadcast transaction is signed without an explicit human wallet in Phantom/Solflare/Backpack.
- **Quote expiry (30s)**: Swap quotes expire after 30 seconds (`QUOTE_EXPIRED`) so volatile tokens cannot settle at stale exchange rates.
- **Liquidity & authority checks**: Tokens with thin pools relative to the invoice size (`reserve < 10x` invoice or modeled impact > `3%`) or active mint/freeze authority trigger explicit warnings rather than blind routing.
- **Storage**: Cloudflare D1 under `wrangler dev`, Turso (libSQL, same SQL) on the public Vercel deployment, and `MemoryInvoiceStore` in Vitest runs.
- **Blink previews on X**: X only unfurls Blinks listed in Dialect's Actions registry, which was offline when we checked on 5 Dec 2026; links shared on X open the payment page instead.
