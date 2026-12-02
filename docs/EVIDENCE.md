# Evidence & Reproducibility

Every external market figure and Solana settlement path in **Tender** comes from recorded API responses (`fixtures/`) and live Solana mainnet `simulateTransaction` runs. Zero numbers are invented or hardcoded.

## 1. Recorded CoinGecko Pro & Jupiter API Fixtures (`fixtures/`)

Each JSON file under `fixtures/` records `request_url`, `recorded_at`, `status_code`, and unmodified `body`:

| Fixture File | Endpoint | Recorded Timestamp (UTC) | Purpose |
| --- | --- | --- | --- |
| `fixtures/fiat_8_currencies.json` | `/api/v3/simple/price?ids=usd-coin,euro-coin,solana&vs_currencies=usd,eur,gbp,cad,aud,myr,ngn,php` | `2026-12-02T18:22:12.248Z` | Local-currency conversion into exact USDC / EURC |
| `fixtures/supported_vs_currencies.json` | `/api/v3/simple/supported_vs_currencies` | `2026-12-02T18:22:12.468Z` | Searchable currency catalog (`/api/currencies`) |
| `fixtures/history_usdc.json` | `/api/v3/coins/usd-coin/history` | `2026-12-02T18:22:12.683Z` | Historical fiat value recorded on receipt & CSV export |
| `fixtures/token_{sol,usdc,jup,bonk,buffett,micro}.json` | `/api/v3/onchain/networks/solana/tokens/{address}` | `2026-12-02T18:22:12Z..18Z` | Spot USD price + total DEX reserve |
| `fixtures/token_{sol,usdc,jup,bonk,buffett,micro}_pools.json` | `/api/v3/onchain/networks/solana/tokens/{address}/pools` | `2026-12-02T18:22:13Z..18Z` | Top-pool reserve depth (`Market too thin` check) |
| `fixtures/token_{sol,usdc,jup,bonk,buffett,micro}_info.json` | `/api/v3/onchain/networks/solana/tokens/{address}/info` | `2026-12-02T18:22:13Z..18Z` | Mint & freeze authority flags (`Risky token` check) |
| `fixtures/jupiter_quote_jup_usdc_exact_out.json` | Jupiter `ExactOut` swap quote (`JUP -> USDC`) | `2026-12-02T18:22:19.612Z` | Exact-output settlement route verification |

## 2. Mainnet `simulateTransaction` Proofs (`fixtures/simulations/simulate_summary.json`)

Generated on `2026-12-02T20:17:44.302Z` against `https://api.mainnet-beta.solana.com` with `scripts/simulate-payment.ts` settling `5.40 USDC` (`memo: "tender:inv_sim_r2"`):

| Token Paid | Mode | Tx Version | Size (bytes) | Units Consumed | Price Gap vs CoinGecko | RPC Error |
| --- | --- | --- | --- | --- | --- | --- |
| `USDC` | `direct` | `legacy` | `438` | `36,163` CU | `0.00%` | `null` (`ok: true`) |
| `SOL` | `exact_out` | `v0` (ALT) | `860` | `112,753` CU | `0.62%` | `null` (`ok: true`) |
| `JUP` | `exact_out` | `v0` (ALT) | `743` | `74,576` CU | `0.20%` | `null` (`ok: true`) |
| `BONK` | `exact_out` | `v0` (ALT) | `1,083` | `170,666` CU | `0.00%` | `null` (`ok: true`) |

Every simulated transaction stays well under Solana's 1,232-byte packet limit and includes `ATokenGPv...` idempotent ATA setup, exact `5.40 USDC` settlement to the seller, and the `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr` memo instruction.

## 3. Re-Verify Locally

```bash
npm install
npm run typecheck
npm test
```

To re-run live mainnet simulations (requires outbound Solana RPC + Jupiter + CoinGecko access, sends zero on-chain transactions):

```bash
npx tsx scripts/simulate-payment.ts
```

To spin up the local Worker + D1 database:

```bash
npx wrangler d1 execute tender-db --local --file=migrations/0001_invoices.sql
npm run dev
```
