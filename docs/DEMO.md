# Demo Script (3 minutes)

**Landing-to-link timing:** **1.95s automated (`~8–10s` with human typing)** measured locally against `wrangler dev` + live CoinGecko Pro API (`0.98s` initial page load -> `0.08s` automated fill / ~`6–8s` manual typing -> `0.89s` live CoinGecko pricing + QR/Blink link output).

## 0:00 – 0:10 | Hook (10s)
> "A freelancer wants **$120.00** (or **€120.00** in Europe — currency auto-detects via `Intl.Locale`) for a logo design. Their customer only holds `BONK` or `JUP` on Solana. With Tender, you get a link in under 10 seconds (`1.95s` load + live API round-trip) and receive exact `USDC`, while the customer pays from whatever token is in their wallet."

## 0:10 – 0:40 | The Wow Moment (30s)
1. **Create invoice (`1.95s` system time, ~8–10s interactive):** Open `http://localhost:8787`, enter `120.00`, keep auto-detected `USD` (or pick any CoinGecko currency from searchable `<datalist>`), enter `"Logo design"`, paste/connect your wallet, and click **Create payment link**. Point out `"120.08 USDC"` backed by live CoinGecko data, the `220x220` QR code, **Pay from the timeline (Solana Blink)** callout, **Printable A6 price tag** (`/tag/<id>`), and **Share to WhatsApp / Telegram / X**.
2. **Pay with BONK:** Open `/pay/<id>` on mobile or desktop, show token checks (`Can pay`, `Not enough`, `Market too thin (you would lose ~9%)`, and `Risky token (mint can still be changed)` for tokens whose team can still mint; issuer-run stablecoins such as USDC, EURC, USDT and PYUSD are not flagged), select `BONK` -> quote reads `"You pay … BONK (≈ $120.00). Seller receives 120.08 USDC."` with live 30s countdown and CoinGecko 3% price guard.
3. **Seller sees "Paid $120.00":** Confirm settlement -> live polling flips both the payer view and the seller page immediately to **`Paid $120.00`** without reloading.

## 0:40 – 1:45 | Non-Custodial Single Transaction & Blinks (1m)
1. Show `scripts/simulate-payment.ts` results (`fixtures/simulations/simulate_summary.json`): Jupiter swaps (`SOL`, `JUP`, `BONK`) + seller ATA creation + SPL transfer + `Memo(tender:<id>)` execute inside one atomic Solana v0 transaction (`swapped on Jupiter inside the same transaction; Tender never holds your money`).
2. Show `/actions.json` and `/api/actions/pay/<id>` returning Solana Actions v2.2 metadata for X timeline Blinks (`Pay from the timeline`) and `/tag/<id>` for countertop A6 print tags.

## 1:45 – 2:30 | Dashboard, Receipts & CSV Export (45s)
1. Open `/receipt/<id>` to show the requested fiat, Coins/rates used (`Data by CoinGecko API` + UTC timestamp), paid token, historical fiat value, and Explorer signature.
2. Open `/dashboard`, enter the seller wallet, pick a month, and click **Download this month** (`/api/dashboard/export.csv?month=YYYY-MM`) with exact payment-time historical fiat values.

## 2:30 – 3:00 | Close
Summarize: newcomer-friendly currency-first UX, real CoinGecko pricing + liquidity/risk guards, and non-custodial Solana settlement + Blinks.
