import type { InvoiceRecord } from "../invoices/store.js";
import {
  CURRENCY_SYMBOLS,
  DEFAULT_CURRENCIES,
  REGION_TO_CURRENCY,
  formatFiat,
  formatHumanDateUtc,
  formatSettlement,
  formatTokenAmount,
} from "../pricing/format.js";

/** Shared client-side helpers for phone detection and Phantom/Solflare universal links. */
export const MOBILE_WALLET_HELPERS_SCRIPT = `
    function isPhoneBrowser() {
      return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    }
    function walletUniversalLinks(href, origin) {
      const here = encodeURIComponent(href);
      const ref = encodeURIComponent(origin);
      return {
        phantom: "https://phantom.app/ul/browse/" + here + "?ref=" + ref,
        solflare: "https://solflare.com/ul/v1/browse/" + here + "?ref=" + ref,
      };
    }
`;

export const TENDER_SHARED_CSS = `
/* The hidden attribute must win over component display rules (.actions, button). */
[hidden] { display: none !important; }
:root {
  --bg: #f6f5f1;
  --surface: #ffffff;
  --ink: #161a1d;
  --muted: #59626b;
  --border: #e4e0d6;
  --field: #cdc8bd;
  --brand: #114b3c;
  --brand-hover: #0c3a2e;
  --brand-soft: #e7f3ef;
  --warn-bg: #fdf1dc;
  --warn-fg: #8a5300;
  --err-bg: #fdecec;
  --err-fg: #b42318;
  --radius: 16px;
  --shadow: 0 1px 2px rgba(22,26,29,0.05), 0 8px 28px rgba(22,26,29,0.06);
}
* { box-sizing: border-box; }
body {
  margin: 0; background: var(--bg); color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  line-height: 1.55; -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
}
a { color: var(--brand); text-underline-offset: 3px; }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible {
  outline: 3px solid rgba(17,75,60,0.35); outline-offset: 2px;
}
.wrap { max-width: 820px; margin: 0 auto; padding: 20px 20px 56px; }
.brandbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 28px; }
.brandbar .brand { display: inline-flex; align-items: center; gap: 10px; color: var(--ink); text-decoration: none; font-weight: 800; font-size: 1.1rem; letter-spacing: -0.01em; }
.brandbar .mark { width: 30px; height: 30px; border-radius: 8px; background: var(--brand); color: #fff; display: grid; place-items: center; font-size: 0.95rem; }
.brandbar nav { display: flex; gap: 6px; flex-wrap: wrap; }
.brandbar nav a { color: var(--muted); text-decoration: none; font-size: 0.92rem; font-weight: 600; padding: 6px 12px; border-radius: 999px; }
.brandbar nav a:hover { background: #ece9e1; color: var(--ink); }
header { padding-bottom: 4px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 10px; }
header > a, header nav { font-size: 0.92rem; }
h1 { font-size: clamp(1.6rem, 4vw, 2.1rem); line-height: 1.15; margin: 0; letter-spacing: -0.025em; }
h2 { letter-spacing: -0.01em; }
.sub { margin: 6px 0 0; color: var(--muted); font-size: 1rem; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; word-break: break-word; }
.num { font-variant-numeric: tabular-nums; }
code { overflow-wrap: anywhere; word-break: break-word; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); padding: clamp(18px, 3vw, 26px); margin-bottom: 18px; }
.field { margin-bottom: 16px; }
label { display: block; font-weight: 600; font-size: 0.94rem; margin-bottom: 6px; }
.hint { font-size: 0.86rem; color: var(--muted); margin-top: 6px; }
input, select {
  width: 100%; padding: 11px 13px; font: inherit;
  border: 1px solid var(--field); border-radius: 10px; background: #fff; color: var(--ink);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
input:focus, select:focus { border-color: var(--brand); box-shadow: 0 0 0 3px rgba(17,75,60,0.15); outline: none; }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media (max-width: 600px) { .row { grid-template-columns: 1fr; } }
.actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 16px; }
button, .button {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  background: var(--brand); color: #fff; border: 1px solid var(--brand); border-radius: 12px;
  padding: 11px 18px; font: inherit; font-weight: 650; cursor: pointer; text-decoration: none;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.05s ease;
}
button:hover, .button:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
button:active { transform: translateY(1px); }
button.secondary, .button.secondary { background: #fff; color: var(--ink); border-color: var(--field); }
button.secondary:hover, .button.secondary:hover { background: #f3f1ec; border-color: #b9b3a6; }
button.big, .button.big { padding: 15px 22px; font-size: 1.05rem; border-radius: 14px; }
button:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }
.notice { padding: 12px 14px; border: 1px solid var(--border); border-radius: 12px; background: #fff; margin-bottom: 14px; }
.notice.error { border-color: #f3c3be; background: var(--err-bg); color: var(--err-fg); }
.notice.warn { border-color: #f0d39c; background: var(--warn-bg); color: var(--warn-fg); }
.notice.ok { border-color: #bfdcd2; background: var(--brand-soft); color: var(--brand); }
#wallet-connect-note .notice { margin: 10px 0 0; }
.badge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.03em; border-radius: 999px; vertical-align: middle; }
.badge::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.badge-pending { background: var(--warn-bg); color: var(--warn-fg); }
.badge-paid { background: var(--brand-soft); color: var(--brand); }
.badge-expired { background: var(--err-bg); color: var(--err-fg); }
table { border-collapse: collapse; width: 100%; }
th { text-align: left; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); font-weight: 700; }
th, td { padding: 10px 8px; border-bottom: 1px solid var(--border); }
footer { margin-top: 32px; padding-top: 14px; border-top: 1px solid var(--border); font-size: 0.85rem; color: var(--muted); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; }
footer a { color: var(--muted); }
`;

/** Brand row shown at the top of every Tender page. */
export function tenderBrandBar(links: Array<[string, string]> = []): string {
  const nav = links.map(([href, label]) => `<a href="${href}">${label}</a>`).join("");
  return `<div class="brandbar"><a class="brand" href="/"><span class="mark" aria-hidden="true">T</span>Tender</a>${
    nav ? `<nav aria-label="Tender">${nav}</nav>` : ""
  }</div>`;
}

export interface SellerPageOptions {
  /** Public address of a test seller wallet. When set, "Use a sample wallet" is shown. */
  sampleSellerAddress?: string;
  /** Public origin (https://host) for the absolute share-card URL. */
  origin?: string;
  /** A real paid invoice and its QR code, replayed at the top of the page. */
  replay?: { invoice: InvoiceRecord; qrSvg: string };
}

function escHtml(raw: string): string {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** The replay only uses an invoice the chain confirmed: paid, with a signature and what the customer spent. */
export function replayableInvoice(inv: InvoiceRecord | null | undefined): inv is InvoiceRecord {
  return Boolean(
    inv && inv.status === "paid" && inv.txSignature && inv.paidAt && inv.payerSymbol && typeof inv.payerAmount === "number" && inv.payerAmount > 0
  );
}

/**
 * Top of the home page: a real mainnet payment played back on a counter screen (waiting, then
 * green), next to the three things that happened in it, read from the stored invoice.
 */
export function renderReplay(inv: InvoiceRecord, qrSvg: string, canTryLive: boolean): string {
  const fiat = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const settle = formatSettlement(inv.settlementAmount, inv.settlementAsset);
  const spent = formatTokenAmount(inv.payerAmount as number, inv.payerSymbol as string);
  const sig = inv.txSignature as string;
  const when = formatHumanDateUtc(inv.paidAt);
  const year = new Date(Date.parse(inv.paidAt as string)).getUTCFullYear();
  const swapped = (inv.payerSymbol as string).toUpperCase() !== inv.settlementAsset.toUpperCase();
  return `<section class="replay" id="replay" aria-label="A real payment, played back">
      <div class="till" id="till" aria-hidden="true">
        <div class="till-wait">
          <p class="till-state"><span class="till-dot"></span>Waiting for payment</p>
          <p class="till-what">${escHtml(inv.description)}</p>
          <p class="till-amount">${escHtml(fiat)}</p>
          <div class="till-qr">${qrSvg}</div>
        </div>
        <div class="till-paid">
          <svg class="till-check" viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" fill="none" stroke="#fff" stroke-width="3"/><path d="M15 27l7 7 15-16" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <p class="till-paid-amount">Paid ${escHtml(fiat)}</p>
          <p class="till-paid-sub">with ${escHtml(spent)} · the shop got ${escHtml(settle)}</p>
        </div>
      </div>
      <div class="replay-text">
        <p class="replay-label">A real payment on Solana, played back</p>
        <ol class="replay-steps">
          <li data-step="1"><b>1</b><span>The shop priced it at <strong>${escHtml(fiat)}</strong>, in its own currency.</span></li>
          <li data-step="2"><b>2</b><span>The customer paid <strong>${escHtml(spent)}</strong> from their wallet${swapped ? ", the token they had" : ""}.</span></li>
          <li data-step="3"><b>3</b><span>The shop received exactly <strong>${escHtml(settle)}</strong>${swapped ? ", swapped in the same transaction" : ""}. The counter turned green.</span></li>
        </ol>
        <p class="replay-proof">${escHtml(when)} ${year} · <a href="https://solscan.io/tx/${encodeURIComponent(sig)}" target="_blank" rel="noreferrer">Transaction ${escHtml(sig.slice(0, 8))}…</a> · <a href="/receipt/${encodeURIComponent(inv.id)}">Receipt</a></p>
        <div class="actions">
          ${canTryLive ? `<button id="live-counter-btn" type="button">Open a live counter screen</button>` : ""}
          <button id="replay-btn" type="button" class="secondary">Play again</button>
        </div>
        ${canTryLive ? `<p class="hint" id="live-counter-hint">Opens a real counter screen for about $1 in your currency. Pay it from any Solana wallet and watch it turn green.</p>` : ""}
      </div>
    </section>`;
}

export function renderSellerPage(opts: SellerPageOptions = {}): string {
  const sample = (opts.sampleSellerAddress || "").trim();
  const sampleValid = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(sample);
  const replay = opts.replay && replayableInvoice(opts.replay.invoice) ? renderReplay(opts.replay.invoice, opts.replay.qrSvg, sampleValid) : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Tender — Create Payment Link</title>
  ${opts.origin ? `<meta name="description" content="Set a price in your own currency, share one link, get paid in any Solana token and receive exact USDC." />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${opts.origin}/" />
  <meta property="og:title" content="Tender: get paid in crypto, receive dollars" />
  <meta property="og:description" content="Set a price in your own currency, share one link, get paid in any Solana token and receive exact USDC." />
  <meta property="og:image" content="${opts.origin}/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${opts.origin}/og.png" />` : ""}
  <style>${TENDER_SHARED_CSS}
    .share-grid { display: grid; grid-template-columns: auto 1fr; gap: 26px; align-items: start; }
    .share-qr img { display: block; width: 220px; height: 220px; border-radius: 14px; border: 1px solid var(--border); padding: 8px; background: #fff; }
    .share-main h2 { margin: 10px 0 0; font-size: 1rem; color: var(--muted); font-weight: 600; }
    .share-amount { margin: 2px 0 0; font-size: 2.2rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .linkbox { display: flex; gap: 8px; margin-top: 16px; }
    .linkbox input { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.86rem; background: #faf9f6; }
    .linkbox button { flex: none; }
    .share-to { margin: 16px 0 0; font-size: 0.9rem; color: var(--muted); display: flex; gap: 14px; flex-wrap: wrap; align-items: center; }
    .share-to a { font-weight: 600; font-size: 0.88rem; text-decoration: none; padding: 7px 12px; border-radius: 999px; background: var(--brand-soft); }
    .share-to a:hover { background: #d6ebe3; }
    @media (max-width: 640px) { .share-grid { grid-template-columns: 1fr; justify-items: center; } .share-main { width: 100%; } }
    .replay { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: clamp(20px, 4vw, 40px); align-items: center; margin: 0 0 22px; }
    .till { position: relative; aspect-ratio: 3 / 4; border-radius: 22px; background: #fff; border: 1px solid var(--border); box-shadow: var(--shadow); overflow: hidden; }
    .till-wait, .till-paid { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 18px; transition: opacity 0.45s ease; }
    .till-paid { background: #0f7a45; color: #fff; opacity: 0; }
    .till.paid .till-paid { opacity: 1; }
    .till.paid .till-wait { opacity: 0; }
    .till-state { display: inline-flex; align-items: center; gap: 8px; margin: 0; padding: 4px 11px 4px 9px; border-radius: 999px; background: var(--warn-bg); color: var(--warn-fg); font-weight: 700; font-size: 0.8rem; }
    .till-dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
    .till-what { margin: 12px 0 0; color: var(--muted); font-size: 0.95rem; }
    .till-amount { margin: 0; font-size: 2.6rem; font-weight: 800; letter-spacing: -0.035em; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .till-qr { width: 62%; aspect-ratio: 1; margin-top: 12px; }
    .till-qr svg { width: 100%; height: 100%; display: block; }
    .till-check { width: 72px; height: 72px; }
    .till.paid .till-check { animation: pop 0.5s ease; }
    @keyframes pop { 0% { transform: scale(0.6); } 70% { transform: scale(1.08); } 100% { transform: scale(1); } }
    .till-paid-amount { margin: 14px 0 0; font-size: 2.3rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .till-paid-sub { margin: 8px 0 0; font-size: 0.92rem; opacity: 0.92; font-variant-numeric: tabular-nums; }
    .replay-label { margin: 0 0 10px; font-size: 0.8rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--brand); }
    .replay-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
    .replay-steps li { display: flex; gap: 12px; align-items: flex-start; opacity: 0.35; transition: opacity 0.35s ease; }
    .replay-steps li.on { opacity: 1; }
    .replay-steps b { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-soft); color: var(--brand); font-size: 0.85rem; }
    .replay-steps li.on b { background: var(--brand); color: #fff; }
    .replay-steps strong { font-variant-numeric: tabular-nums; }
    .replay-proof { margin: 14px 0 0; font-size: 0.88rem; color: var(--muted); }
    .replay .actions { margin-top: 14px; }
    .replay .hint { margin-top: 8px; }
    @media (max-width: 640px) { .replay { grid-template-columns: 1fr; } .till { width: min(100%, 250px); margin: 0 auto; } .till-amount { font-size: 2.1rem; } }
    @media (prefers-reduced-motion: reduce) { .till-wait, .till-paid, .replay-steps li { transition: none; } .till.paid .till-check { animation: none; } }
  </style>
</head>
<body>
  <div class="wrap">
    ${tenderBrandBar([["/dashboard", "Seller dashboard"]])}
    <header>
      <div>
        <h1>Get paid in crypto, receive dollars.</h1>
        <p class="sub">Set a price in your own currency and share one link or QR code. Your customer pays with any Solana token; you receive exactly that amount in USDC.</p>
      </div>
    </header>

    <main>
      ${replay}
      <section class="card" id="create" aria-label="Create payment request">
        <h2 style="margin-top:0;font-size:1.2rem;">Create a payment link</h2>
        <form id="invoice-form">
          <div class="row">
            <div class="field">
              <label for="amount-input">Amount</label>
              <input id="amount-input" name="amount" type="number" step="0.01" min="0.01" placeholder="120.00" required />
            </div>
            <div class="field">
              <label for="currency-input">Currency</label>
              <select id="currency-input" name="currency" required>
                ${DEFAULT_CURRENCIES.map((c) => `<option value="${c.code}"${c.code === "USD" ? " selected" : ""}>${escHtml(c.label)}</option>`).join("\n                ")}
              </select>
            </div>
          </div>

          <div class="row">
            <div class="field">
              <label for="desc-input">What it's for</label>
              <input id="desc-input" name="description" type="text" maxlength="120" placeholder="Logo design" required />
            </div>
            <div class="field">
              <label for="shop-name-input">Shop name (optional)</label>
              <input id="shop-name-input" name="sellerName" type="text" maxlength="60" placeholder="e.g. Harbor Coffee" />
              <p class="hint">Shown as "Pay &lt;shop name&gt;" on the payment page.</p>
            </div>
          </div>

          <div class="field">
            <label for="split-input">Split the bill</label>
            <select id="split-input" name="shares">
              <option value="1">One payer</option>
              ${Array.from({ length: 19 }, (_, i) => `<option value="${i + 2}">Split between ${i + 2} people</option>`).join("")}
            </select>
            <p class="hint">Everyone opens one link, picks a share and pays it with any token.</p>
          </div>

          <div class="row">
            <div class="field">
              <label for="seller-input">Receiving wallet</label>
              <input id="seller-input" name="sellerAddress" type="text" placeholder="Paste Solana wallet or Connect wallet" required />
              <div class="actions" style="margin-top:8px;">
                <button id="connect-wallet-btn" type="button" class="secondary">Connect wallet</button>
                ${sampleValid ? `<button id="sample-wallet-btn" type="button" class="secondary">Just trying it? Use a sample wallet</button>` : ""}
              </div>
              <div id="wallet-connect-note" aria-live="polite"></div>
              <details id="seller-no-wallet" style="margin-top:10px;">
                <summary><strong>No crypto wallet yet?</strong> Get a receiving address in three steps</summary>
                <ol class="hint" style="margin:8px 0 0 18px;padding:0;line-height:1.6;">
                  <li>Install <a href="https://phantom.com/download" target="_blank" rel="noreferrer">Phantom</a> or <a href="https://solflare.com/download" target="_blank" rel="noreferrer">Solflare</a> on your phone or browser (free, two minutes).</li>
                  <li>Open the app, tap <strong>Receive</strong>, and copy your Solana address.</li>
                  <li>Paste that address into the box above and create your payment link. Payments arrive straight in your wallet as USDC or EURC.</li>
                </ol>
              </details>
            </div>
            <div class="field">
              <label for="asset-input">Receive as</label>
              <select id="asset-input" name="settlementAsset">
                <option value="USDC">USDC (Digital dollar)</option>
                <option value="EURC">EURC (Digital euro)</option>
              </select>
              <p class="hint">USDC is a digital dollar: 1 USDC ≈ $1. You'll receive exactly the amount you ask for.</p>
            </div>
          </div>

          <div class="actions">
            <button id="create-btn" type="submit" class="big">Create payment link</button>
          </div>
        </form>
      </section>

      <div id="status-area" aria-live="polite"></div>
      <section id="output-area" aria-label="Created payment link"></section>

      <section class="card" aria-label="How Tender works">
        <h2 style="margin-top:0;font-size:1.1rem;">How it works</h2>
        <ol style="margin:0;padding-left:1.2rem;line-height:1.6;">
          <li><strong>You set a price in your own currency.</strong> Tender turns it into an exact amount of USDC (a digital dollar) or EURC (a digital euro) at today's rate from CoinGecko.</li>
          <li><strong>You share one link</strong> by message, as a QR code, a printable price tag, or a post on X.</li>
          <li><strong>Your customer pays with whatever Solana token they hold.</strong> Tender only offers tokens with enough market depth to swap without a big loss, and swaps them inside the same payment, so you always receive the exact amount you asked for.</li>
        </ol>
        <p class="hint" style="margin:10px 0 0;">You need a Solana wallet address to get paid (Phantom, Solflare or Backpack). The payment goes from your customer's wallet to yours in one transaction; Tender never holds the money. Your dashboard keeps each payment's value in your currency at the moment it arrived, ready to export for your accounts.</p>
      </section>
    </main>

    <footer>
      <span>Payments go straight from your customer's wallet to yours on Solana. Tender never holds money.</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>

  <script>
    (function () {
      const till = document.getElementById("till");
      if (!till) return;
      const steps = Array.from(document.querySelectorAll(".replay-steps li"));
      const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let timers = [];
      function show(n) {
        steps.forEach((li, i) => li.classList.toggle("on", i < n));
        till.classList.toggle("paid", n >= 3);
      }
      function play() {
        timers.forEach(clearTimeout);
        if (reduce) { show(3); return; }
        show(1);
        timers = [setTimeout(() => show(2), 1400), setTimeout(() => show(3), 2800)];
      }
      document.getElementById("replay-btn")?.addEventListener("click", play);
      play();
    })();
  </script>
  <script>
    const REGION_CURRENCY = ${JSON.stringify(REGION_TO_CURRENCY)};
    const CURRENCY_SYMBOLS = ${JSON.stringify(CURRENCY_SYMBOLS)};
    const curSel = document.getElementById("currency-input");
    let userChangedCurrency = false;
    function detectCurrencyFromBrowser() {
      try {
        const tag = String(navigator.language || "en-US").trim();
        const cuMatch = tag.match(/-u-(?:[a-z0-9-]+-)*cu-([a-z]{3})(?:-|$)/i);
        if (cuMatch) return cuMatch[1].toUpperCase();
        const region = new Intl.Locale(tag).maximize().region;
        return (region && REGION_CURRENCY[region]) || "USD";
      } catch {
        return "USD";
      }
    }
    function selectCurrencyIfPresent(code) {
      if (!curSel || !code) return false;
      const upper = String(code).trim().toUpperCase();
      const match = Array.from(curSel.options).find(o => o.value === upper);
      if (match) { curSel.value = upper; return true; }
      return false;
    }
    const detectedCurrency = detectCurrencyFromBrowser();
    if (!selectCurrencyIfPresent(detectedCurrency)) {
      curSel.value = "USD";
    }
    curSel.addEventListener("change", () => { userChangedCurrency = true; });
    fetch("/api/currencies").then(r => r.ok ? r.json() : null).then(d => {
      if (!d || !Array.isArray(d.currencies) || !curSel) return;
      const existing = new Set(Array.from(curSel.options).map(o => o.value));
      // CoinGecko's list also holds crypto (BTC, SOL), metals (XAU), SATS/BITS and retired codes (VEF).
      // The form asks for the seller's own currency, so only add national currencies, with their names.
      let names = null;
      try { names = new Intl.DisplayNames(["en"], { type: "currency" }); } catch (_e) { return; }
      for (const raw of d.currencies) {
        const code = String(raw || "").trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(code) || code[0] === "X" || existing.has(code)) continue;
        let name = "";
        try { name = names.of(code) || ""; } catch (_e) { continue; }
        if (!name || name === code || name.includes("(")) continue;
        const opt = document.createElement("option");
        opt.value = code;
        opt.textContent = code + " — " + name;
        curSel.appendChild(opt);
        existing.add(code);
      }
      if (!userChangedCurrency) selectCurrencyIfPresent(detectedCurrency);
    }).catch(() => {});

    ${MOBILE_WALLET_HELPERS_SCRIPT}

    const statusArea = document.getElementById("status-area");
    // Wallet messages sit right under the Connect button, so a phone user sees them without scrolling.
    const walletNote = document.getElementById("wallet-connect-note");
    const outputArea = document.getElementById("output-area");
    const sellerInput = document.getElementById("seller-input");

    // Lets someone without a Solana wallet try the whole flow. Payments to this
    // address go to the project's own test wallet.
    document.getElementById("sample-wallet-btn")?.addEventListener("click", () => {
      sellerInput.value = ${JSON.stringify(sampleValid ? sample : "")};
      walletNote.innerHTML = '<div class="notice">Using a sample wallet so you can try the flow. Put your own address here to get paid.</div>';
    });

    document.getElementById("connect-wallet-btn").addEventListener("click", async () => {
      const provider = window.solana || window.phantom?.solana || window.solflare || window.backpack;
      if (!provider || typeof provider.connect !== "function") {
        if (isPhoneBrowser()) {
          const ul = walletUniversalLinks(location.href, location.origin);
          walletNote.innerHTML =
            '<div class="notice warn">' +
              '<div>On a phone, open this page in Phantom or Solflare to connect, or paste your address above.</div>' +
              '<div class="actions" style="margin-top:10px;">' +
                '<a class="button" href="' + ul.phantom + '" rel="noreferrer">Open in Phantom</a>' +
                '<a class="button secondary" href="' + ul.solflare + '" rel="noreferrer">Open in Solflare</a>' +
              '</div>' +
            '</div>';
          const guide = document.getElementById("seller-no-wallet");
          if (guide) guide.open = true;
          return;
        }
        walletNote.innerHTML = '<div class="notice warn">No browser wallet extension found. Paste any valid Solana address above.</div>';
        return;
      }
      try {
        const res = await provider.connect();
        const pk = res?.publicKey?.toString() || provider.publicKey?.toString();
        if (pk) {
          sellerInput.value = pk;
          walletNote.innerHTML = '<div class="notice ok">Connected wallet: <span class="mono">' + pk + '</span></div>';
        }
      } catch (_err) {
        walletNote.innerHTML = '<div class="notice error">Wallet connection was cancelled.</div>';
      }
    });

    // About one US dollar in each listed currency, so a live counter is cheap to pay.
    const LIVE_AMOUNTS = { USD: 1, EUR: 1, GBP: 1, CHF: 1, CAD: 1.5, AUD: 1.5, SGD: 1.5, MYR: 5, BRL: 5, PHP: 60, INR: 85, JPY: 150, NGN: 1500 };
    document.getElementById("live-counter-btn")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      const hint = document.getElementById("live-counter-hint");
      const code = detectCurrencyFromBrowser();
      const currency = LIVE_AMOUNTS[code] ? code : "USD";
      btn.disabled = true;
      if (hint) hint.textContent = "Pricing it with live CoinGecko data...";
      try {
        const res = await fetch("/api/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fiatAmount: LIVE_AMOUNTS[currency], fiatCurrency: currency, description: "Live counter demo", sellerAddress: ${JSON.stringify(sampleValid ? sample : "")}, settlementAsset: "USDC" }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.invoice) throw new Error("create failed");
        window.location.href = "/pos/" + encodeURIComponent(data.invoice.id);
      } catch (_err) {
        if (hint) hint.textContent = "Could not open a live counter right now. You can still make a link below.";
        btn.disabled = false;
      }
    });

    function esc(s) {
      return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    }

    function formatPricedUtc(iso) {
      const ms = Date.parse(String(iso || ""));
      if (!Number.isFinite(ms)) return "Priced recently";
      const d = new Date(ms);
      return "Priced " + String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0") + " UTC";
    }

    document.getElementById("invoice-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      statusArea.innerHTML = '<div class="notice">Pricing invoice with live CoinGecko data...</div>';
      outputArea.innerHTML = "";
      const btn = document.getElementById("create-btn");
      btn.disabled = true;

      const shopName = (document.getElementById("shop-name-input")?.value || "").trim();
      const payload = {
        fiatAmount: Number(document.getElementById("amount-input").value),
        fiatCurrency: curSel.value,
        description: document.getElementById("desc-input").value.trim(),
        ...(shopName ? { sellerName: shopName } : {}),
        sellerAddress: sellerInput.value.trim(),
        settlementAsset: document.getElementById("asset-input").value,
      };

      const shares = Number(document.getElementById("split-input").value || "1");
      if (shares > 1) {
        try {
          const res = await fetch("/api/bills", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, shares }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            statusArea.innerHTML = '<div class="notice error" role="alert">' + esc(data.error || "Unable to create the bill.") + '</div>';
            return;
          }
          statusArea.innerHTML = "";
          const sym = CURRENCY_SYMBOLS[data.fiatCurrency] || (data.fiatCurrency + " ");
          const money = (n) => sym + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const msg = "Our bill: " + money(data.fiatAmount) + " split " + shares + " ways. Pick your share and pay with any Solana token: " + data.billUrl;
          outputArea.innerHTML =
            '<div class="card share">' +
              '<div class="share-grid">' +
                '<div class="share-qr"><img src="' + esc(data.qrSvgUrl) + '" alt="Bill QR code" width="220" height="220" /></div>' +
                '<div class="share-main">' +
                  '<p class="badge badge-pending">0 of ' + shares + ' paid</p>' +
                  '<h2>Bill ready to share</h2>' +
                  '<p class="share-amount">' + esc(money(data.fiatAmount)) + '</p>' +
                  '<p class="hint" style="margin-top:4px;">' + shares + ' shares of about ' + esc(money(data.shares[0].fiatAmount)) + ' · ' + esc(formatPricedUtc(data.priceFetchedAt)) + ' · Data by CoinGecko API</p>' +
                  '<div class="linkbox"><input id="pay-link" readonly value="' + esc(data.billUrl) + '" aria-label="Bill link" /><button type="button" id="copy-link-btn">Copy link</button></div>' +
                  '<div class="actions"><a class="button" href="' + esc(data.billUrl) + '" target="_blank" rel="noreferrer">Open the bill</a></div>' +
                  '<p class="share-to"><a href="https://wa.me/?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noreferrer">Share to WhatsApp</a><a href="https://t.me/share/url?url=' + encodeURIComponent(data.billUrl) + '&text=' + encodeURIComponent(msg) + '" target="_blank" rel="noreferrer">Telegram</a></p>' +
                '</div>' +
              '</div>' +
            '</div>';
          document.getElementById("copy-link-btn").addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(data.billUrl); document.getElementById("copy-link-btn").textContent = "Copied!"; } catch {}
          });
        } catch (_err) {
          statusArea.innerHTML = '<div class="notice error">Network error creating the bill. Please retry.</div>';
        } finally {
          btn.disabled = false;
        }
        return;
      }

      try {
        const res = await fetch("/api/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          statusArea.innerHTML = '<div class="notice error" role="alert">' + esc(data.error || "Unable to create invoice.") + '</div>';
          return;
        }
        statusArea.innerHTML = "";
        const inv = data.invoice;
        const links = data.links;
        const symMap = CURRENCY_SYMBOLS;
        const fiatSym = symMap[inv.fiatCurrency] || (inv.fiatCurrency + " ");
        const fiatStr = fiatSym + Number(inv.fiatAmount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        // Sub-cent settlements keep their digits: a ₱0.50 link settles 0.007811 USDC, not "0.01".
        const settleAbs = Math.abs(Number(inv.settlementAmount));
        const settleStr = Number(inv.settlementAmount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: settleAbs > 0 && settleAbs < 0.01 ? 6 : 2 }) + " " + inv.settlementAsset;
        const waUrl = "https://wa.me/?text=" + encodeURIComponent(links.shareMessage);
        const tgUrl = "https://t.me/share/url?url=" + encodeURIComponent(links.payUrl) + "&text=" + encodeURIComponent(links.shareMessage);
        const xUrl = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(links.shareMessage);
        outputArea.innerHTML =
          '<div class="card share" id="seller-live-status">' +
            '<div class="share-grid">' +
              '<div class="share-qr"><img src="' + esc(links.qrSvgUrl) + '" alt="Payment QR code" width="220" height="220" /></div>' +
              '<div class="share-main">' +
                '<p id="seller-paid-pill" class="badge badge-pending">Waiting for payment</p>' +
                '<h2>Ready to share</h2>' +
                '<p class="share-amount">' + esc(fiatStr) + '</p>' +
                '<p class="hint" style="margin-top:4px;">' + esc(inv.description) + ' · you receive <strong class="num">' + esc(settleStr) + '</strong></p>' +
                '<p class="hint" style="margin-top:2px;">' + esc(formatPricedUtc(inv.priceFetchedAt)) + ' · Data by CoinGecko API</p>' +
                '<div class="linkbox"><input id="pay-link" readonly value="' + esc(links.payUrl) + '" aria-label="Payment link" /><button type="button" id="copy-link-btn">Copy link</button></div>' +
                '<div class="actions">' +
                  '<a class="button" href="/pos/' + encodeURIComponent(inv.id) + '" target="_blank" rel="noreferrer">Counter screen</a>' +
                  '<a class="button secondary" href="/tag/' + encodeURIComponent(inv.id) + '" target="_blank" rel="noreferrer">Printable A6 price tag</a>' +
                '</div>' +
                '<p class="share-to"><a href="' + esc(waUrl) + '" target="_blank" rel="noreferrer">Share to WhatsApp</a><a href="' + esc(tgUrl) + '" target="_blank" rel="noreferrer">Telegram</a><a href="' + esc(xUrl) + '" target="_blank" rel="noreferrer">X (Blink)</a></p>' +
              '</div>' +
            '</div>' +
            '<div class="notice ok" style="margin:18px 0 0;"><strong>Pay from the timeline (Solana Blink):</strong> post the payment link on X: in wallets that show Blinks (Phantom, Backpack) a Pay button appears right in the post. Anyone else can pay with the link itself.</div>' +
            '<p style="margin:14px 0 0;"><a href="/dashboard?seller=' + encodeURIComponent(inv.sellerAddress) + '">View in seller dashboard</a></p>' +
          '</div>';
        document.getElementById("copy-link-btn").addEventListener("click", async () => {
          try { await navigator.clipboard.writeText(links.payUrl); document.getElementById("copy-link-btn").textContent = "Copied!"; } catch {}
        });
        const sellerPoll = setInterval(async () => {
          try {
            const pr = await fetch("/api/invoices/" + encodeURIComponent(inv.id) + "/poll");
            if (!pr.ok) return;
            const pj = await pr.json();
            if (pj.paid) {
              clearInterval(sellerPoll);
              const pill = document.getElementById("seller-paid-pill");
              if (pill) { pill.className = "badge badge-paid"; pill.textContent = pj.paidLabel || ("Paid " + fiatStr); }
            }
          } catch {}
        }, 3000);
      } catch (_err) {
        statusArea.innerHTML = '<div class="notice error">Network error creating invoice. Please retry.</div>';
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}
