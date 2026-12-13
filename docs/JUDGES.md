# Tender on one page: each judging criterion and where to check it

## Try it in 3 minutes

| Minute | Do this | You should see |
|---|---|---|
| 0–1 | Open https://tender-invoice.vercel.app, pick a currency and an amount, paste a Solana wallet, press **Create payment link** | A payment link, a QR code, a Blink, a printable price tag and a counter screen |
| 1–2 | Open the link and press **Preview token liquidity check** | The tokens that can pay this amount, each with a live quote and a warning when its pool is too thin or its mint can still be changed |
| 2–3 | Open the **Counter screen**, or the paid example https://tender-invoice.vercel.app/pos/inv_fde6f11e56 | The customer-facing screen: amount and QR while waiting, full green "Paid" when the payment lands |

Real payment on Solana mainnet (4 Dec 2026, 22:55 UTC): a ₱0.50 invoice settled as 0.007811 USDC in one transaction signed in Phantom from the live pay page: [transaction](https://solscan.io/tx/32zNRadaJhXYbPv9FA7phEAmyNZdceH5LURbnvsM93NzKrbz7CizdJuRmSq22yQsY7rjcny9Ty3KBgVqV7YYZynh), [receipt](https://tender-invoice.vercel.app/receipt/inv_fde6f11e56).

## Judging criteria

| Criterion | What Tender shows | Where |
|---|---|---|
| Usefulness | A shop or freelancer prices in pesos, naira or euros and is paid in exact USDC by customers holding any Solana token; monthly CSV for the books | [Live app](https://tender-invoice.vercel.app), [dashboard](https://tender-invoice.vercel.app/dashboard) |
| CoinGecko data at work | Local currency to USDC/EURC from `/simple/price` with a staleness check; the payer's token priced and its pool depth checked on-chain; mint and freeze authority warnings; the fiat value at payment time from `/coins/{id}/history` on every receipt | README "How Coingecko API is used" |
| Execution | Works end to end on mainnet (transaction above); 156 offline tests; four mainnet `simulateTransaction` proofs for USDC, SOL, JUP and BONK | [`docs/EVIDENCE.md`](EVIDENCE.md), README "Try it in 2 minutes" |
| Solana integration | One atomic non-custodial transaction (Jupiter swap, token account, Memo); Solana Actions and Blinks; wallet balance reading; the receipt links the transaction | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) |
| Design and demo | One form to create a link; a counter screen for the shop; a printable A6 price tag; a 1200×630 preview card for chat apps | [`docs/DEMO.md`](DEMO.md) |
| Track lens: someone new to crypto without help | The seller types a price in their own currency and a wallet; the customer scans and pays with what they hold; no token names needed on either side | Pay page and counter screen |

## Tested with first-time crypto users

- Tested on phones on 13 Dec 2026 with **3 first-time crypto users** (no real payment): **3 of 3 finished on their own** (`0` help requests).
- **2 sellers** created a `€50` link and opened the counter screen in **43 s** and **16 s** (median **29.5 s**); **1 buyer** reached the wallet install screen in **42 s**.
- What the test surfaced and fixed: phone **Connect wallet** on the seller form now opens Phantom/Solflare universal links and the three-step guide instead of a desktop extension error, and **Currency** is a closed `<select>` dropdown.

## Built from 1 Dec 2026

The whole project was built during the hackathon (first commit 2 Dec 2026).
