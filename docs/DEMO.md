# Demo Script (3 minutes)

## 0:00 – 0:10 | Hook
A freelancer in Europe wants €120 for a logo design. Their customer only holds BONK or JUP on Solana. With Tender, the seller creates a link in 10 seconds with zero crypto jargon.

## 0:10 – 0:45 | Seller Flow
1. Open `http://localhost:8787`, enter `120`, `EUR`, `Logo design`, and a Solana address.
2. Click **Create payment link** -> Tender converts €120 to USDC via CoinGecko (`Data by CoinGecko API`) and outputs the link, QR code, dial.to Blink URL, and WhatsApp/Telegram message.

## 0:45 – 1:45 | Payer Flow & Liquidity Guard
1. Open `/pay/<id>` and click **Preview token liquidity check** (or connect Phantom/Solflare/Backpack).
2. Show the live token assessment: JUP/USDC marked **Can pay**, while a thin meme token shows **"This token's market is too thin to pay €120 without losing about X%. Pick another token."**
3. Click **Quote with JUP** -> shows exact JUP amount, route, CoinGecko price gap (<3%), and 30-second countdown.

## 1:45 – 2:30 | Blinks & Dashboard
1. Show `/api/actions/pay/<id>` returning Solana Actions v2.2 metadata and `/actions.json`.
2. Open `/dashboard` and `/receipt/<id>` -> shows payment status, historical fiat value at payment time from CoinGecko `/coins/{id}/history`, and one-click CSV export.

## 2:30 – 3:00 | Close
Summarize: Data by CoinGecko API, non-custodial single-transaction Solana settlement, and Solana Actions/Blinks.
