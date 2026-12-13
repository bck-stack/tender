import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatPricedUtc, formatSettlement } from "../pricing/format.js";
import { TENDER_SHARED_CSS, tenderBrandBar } from "./seller.js";
import { billIdOf } from "./bill.js";

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function shortAddress(address: string, head = 4, tail = 4): string {
  const clean = String(address || "").trim();
  if (clean.length <= head + tail + 3) return clean;
  return `${clean.slice(0, head)}…${clean.slice(-tail)}`;
}

export const COPY_ADDR_CSS = `.copy-addr { background: #fff; color: var(--brand); border: 1px solid var(--field); border-radius: 999px; padding: 2px 9px; font-size: 0.76rem; font-weight: 650; line-height: 1.4; }
    .copy-addr:hover { background: var(--brand-soft); border-color: var(--brand); color: var(--brand); }`;

export const COPY_ADDR_SCRIPT = `const copySellerBtn = document.getElementById("copy-seller-btn");
    if (copySellerBtn) {
      copySellerBtn.addEventListener("click", async () => {
        const full = copySellerBtn.getAttribute("data-addr") || "";
        try {
          await navigator.clipboard.writeText(full);
          copySellerBtn.textContent = "Copied";
          setTimeout(() => { copySellerBtn.textContent = "Copy"; }, 1800);
        } catch {}
      });
    }`;

export function renderPayerPage(inv: InvoiceRecord, origin = ""): string {
  const fiatDisplay = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const settleDisplay = formatSettlement(inv.settlementAmount, inv.settlementAsset);
  const shopName = (inv.sellerName || "").trim();
  const shortSeller = shortAddress(inv.sellerAddress);
  const headingVerb = inv.status === "paid" ? "Paid" : "Pay";
  const headingPre = shopName ? `${headingVerb} ${shopName}` : headingVerb;
  const pageTitle = shopName ? `Pay ${shopName} · ${fiatDisplay} — Tender` : `Pay ${fiatDisplay} — Tender`;
  const ogTitle = shopName
    ? `Pay ${shopName} · ${fiatDisplay}${inv.description ? ` · ${inv.description}` : ""}`
    : `Pay ${fiatDisplay}${inv.description ? ` · ${inv.description}` : ""}`;
  const statusBadge = `<span id="status-badge" class="badge badge-${esc(inv.status)}">${esc(inv.status.toUpperCase())}</span>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(pageTitle)}</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(ogTitle)}" />
  <meta property="og:description" content="Pay with any Solana token. Converted to ${esc(inv.settlementAsset)} automatically." />
  ${origin ? `<meta property="og:url" content="${esc(origin)}/pay/${esc(encodeURIComponent(inv.id))}" />
  <meta property="og:image" content="${esc(origin)}/pay/${esc(encodeURIComponent(inv.id))}/card.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${esc(origin)}/pay/${esc(encodeURIComponent(inv.id))}/card.png" />` : ""}
  <style>
    ${TENDER_SHARED_CSS}
    .wrap { max-width: 560px; }
    .pay-hero { text-align: center; padding-top: clamp(24px, 5vw, 34px); padding-bottom: clamp(22px, 4vw, 30px); }
    .pay-hero .what { margin: 6px 0 0; color: var(--muted); font-size: 1.05rem; overflow-wrap: anywhere; }
    .pay-hero h1 { margin: 14px 0 0; font-size: clamp(2.6rem, 11vw, 3.6rem); font-weight: 800; letter-spacing: -0.035em; font-variant-numeric: tabular-nums; }
    .pay-hero h1 .pre { display: block; font-size: 0.95rem; font-weight: 600; letter-spacing: 0; color: var(--muted); margin-bottom: 2px; }
    .facts { margin: 20px 0 0; border-top: 1px solid var(--border); padding-top: 14px; display: grid; gap: 8px; text-align: left; }
    .facts div { display: flex; justify-content: space-between; gap: 16px; font-size: 0.92rem; }
    .facts dt { color: var(--muted); }
    .facts dd { margin: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; min-width: 0; overflow-wrap: anywhere; }
    .facts dd.addr { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 500; font-size: 0.85rem; display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; flex-wrap: wrap; }
    .facts dd.addr .shop { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-weight: 600; }
    ${COPY_ADDR_CSS}
    .tech-details { margin-top: 12px; font-size: 0.84rem; color: var(--muted); }
    .tech-details summary { cursor: pointer; font-weight: 600; color: var(--muted); }
    .priced { margin: 12px 0 0; font-size: 0.8rem; color: var(--muted); text-align: center; }
    .checkout h2 { margin: 0; font-size: 1.1rem; }
    .checkout .lead { margin: 6px 0 0; color: var(--muted); font-size: 0.95rem; }
    .checkout .actions { flex-direction: column; align-items: stretch; }
    .checkout .actions button { width: 100%; }
    .linkish { background: none; border: none; color: var(--brand); padding: 6px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    .linkish:hover { background: none; color: var(--brand-hover); }
    .token-item { border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; background: #fff; }
    .token-item .tok { display: flex; gap: 12px; align-items: center; min-width: 0; flex: 1 1 220px; }
    .token-item .avatar { flex: none; width: 38px; height: 38px; border-radius: 50%; background: var(--brand-soft); color: var(--brand); display: grid; place-items: center; font-weight: 800; font-size: 0.8rem; }
    .token-item.disabled { background: #faf9f5; }
    .token-item.disabled .avatar { background: #eeece6; color: #8a9097; }
    .token-item .hint { margin-top: 2px; }
    .quote { border: 1px solid #bfdcd2; background: var(--brand-soft); border-radius: 14px; padding: 16px; }
    .quote .you-pay { margin: 0; font-size: 1.15rem; }
    .quote .actions { flex-direction: row; }
    .quote .actions button { width: auto; flex: 1 1 auto; }
    .paid-card { text-align: center; }
    .paid-card .tick { width: 64px; height: 64px; border-radius: 50%; background: var(--brand); color: #fff; display: grid; place-items: center; margin: 0 auto 10px; }
  </style>
</head>
<body>
  <div class="wrap">
    ${billIdOf(inv.id) ? tenderBrandBar([[`/bill/${encodeURIComponent(billIdOf(inv.id) as string)}`, "Back to the bill"]]) : tenderBrandBar()}
    <main>
      <section class="card pay-hero">
        ${statusBadge}
        <h1><span class="pre">${esc(headingPre)}</span>${esc(fiatDisplay)}</h1>
        ${inv.description ? `<p class="what">${esc(inv.description)}</p>` : ""}
        <dl class="facts">
          <div><dt>Seller receives</dt><dd>${esc(settleDisplay)}</dd></div>
          <div><dt>Pay with</dt><dd>Any Solana token</dd></div>
          <div><dt>To</dt><dd class="addr" title="${esc(inv.sellerAddress)}">${shopName ? `<span class="shop">${esc(shopName)}</span> ` : ""}<span>${esc(shortSeller)}</span><button type="button" id="copy-seller-btn" class="copy-addr" data-addr="${esc(inv.sellerAddress)}" aria-label="Copy full wallet address">Copy</button></dd></div>
        </dl>
        <p class="priced">${esc(formatPricedUtc(inv.priceFetchedAt))} · Data by CoinGecko API</p>
      </section>

      ${
        inv.status === "paid"
          ? `<section class="card paid-card" id="paid-banner"><div class="tick" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div><h2 style="margin:0;">Paid ${esc(fiatDisplay)}</h2><p class="hint">The payment landed in the seller's wallet.</p><a class="button" href="/receipt/${esc(inv.id)}">View receipt</a></section>`
          : inv.status === "expired"
            ? `<section class="card"><div class="notice error" style="margin:0;">This payment link has expired. Ask the seller for a new link.</div></section>`
            : `<section class="card checkout" id="checkout-card" aria-label="Connect wallet and select token">
                <div id="wallet-box">
                  <h2>Pay from your wallet</h2>
                  <p class="lead">Connect Phantom, Solflare, or Backpack to see which tokens in your wallet can pay ${esc(fiatDisplay)}. Any token is converted to ${esc(inv.settlementAsset)} automatically when you pay.</p>
                  <div class="actions">
                    <button id="connect-btn" type="button" class="big">Connect Solana wallet</button>
                    <button id="demo-tokens-btn" type="button" class="linkish">Preview with a sample wallet</button>
                  </div>
                  <div id="open-in-wallet" class="actions" hidden style="margin-top:10px;">
                    <a id="open-phantom" class="button" href="https://phantom.com/download" rel="noreferrer">Open in Phantom</a>
                    <a id="open-solflare" class="button secondary" href="https://solflare.com/download" rel="noreferrer">Open in Solflare</a>
                  </div>
                  <details id="no-wallet" style="margin-top:12px;">
                    <summary><strong>No crypto wallet yet?</strong> Pay in three steps</summary>
                    <ol class="hint" style="margin:10px 0 0 18px;padding:0;line-height:1.6;">
                      <li>Install <a href="https://phantom.com/download" rel="noreferrer">Phantom</a> or <a href="https://solflare.com/download" rel="noreferrer">Solflare</a> on your phone (free, two minutes).</li>
                      <li>Put a little money in it: buy SOL or USDC inside the app with a card, or receive any Solana token from a friend.</li>
                      <li>Come back to this link and tap <strong>Open in Phantom</strong> (or Solflare). The wallet shows exactly what you pay; you approve once and the seller gets ${esc(fiatDisplay)}.</li>
                    </ol>
                    <p class="hint" style="margin-top:8px;">On a computer? Scan the QR code on the seller's screen or price tag with your phone instead.</p>
                  </details>
                </div>
                <div id="payer-status" aria-live="polite" style="margin-top:12px;"></div>
                <div id="token-list" style="margin-top:6px;"></div>
                <div id="quote-box" style="margin-top:6px;"></div>
              </section>`
      }
    </main>

    <details class="tech-details">
      <summary>Details</summary>
      <p class="hint" style="margin:8px 0 0;">Non-custodial Solana settlement via Jupiter ExactOut swap, ATA creation if needed, and on-chain Memo receipt (<span class="mono">tender:${esc(inv.id)}</span>). Compatible with Wallet Standard wallets; quotes expire in 30s with a 3% slippage/price guard against CoinGecko.</p>
    </details>

    <footer>
      <span>Converted to ${esc(inv.settlementAsset)} automatically when you pay. Tender never holds your money.</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>

  <script>
    const INVOICE_ID = ${JSON.stringify(inv.id)};
    const FIAT_DISPLAY = ${JSON.stringify(fiatDisplay)};
    const SETTLE_ASSET = ${JSON.stringify(inv.settlementAsset)};
    const statusEl = document.getElementById("payer-status");
    const listEl = document.getElementById("token-list");
    const quoteEl = document.getElementById("quote-box");
    const connectBtn = document.getElementById("connect-btn");
    const previewBtn = document.getElementById("demo-tokens-btn");
    let connectedAddress = null;
    let activeProvider = null;

    // Wallets announce themselves through the Wallet Standard; collect them for signing raw bytes.
    const standardWallets = [];
    const registerApi = { register: (...ws) => { standardWallets.push(...ws); return () => {}; } };
    window.addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail(registerApi); } catch {} });
    try { window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: registerApi })); } catch {}

    const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    function base58(bytes) {
      let digits = [0];
      for (const byte of bytes) {
        let carry = byte;
        for (let i = 0; i < digits.length; i++) { carry += digits[i] << 8; digits[i] = carry % 58; carry = (carry / 58) | 0; }
        while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
      }
      let out = "";
      for (const byte of bytes) { if (byte === 0) out += "1"; else break; }
      for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
      return out;
    }
    function fromBase64(b64) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }

    /** Asks the connected wallet to sign and send the server-built transaction; returns the signature. */
    async function signAndSend(transactionBase64) {
      const bytes = fromBase64(transactionBase64);
      const wallet = standardWallets.find((w) =>
        w.features && w.features["solana:signAndSendTransaction"] &&
        (w.accounts || []).some((a) => a.address === connectedAddress)
      );
      if (wallet) {
        const account = wallet.accounts.find((a) => a.address === connectedAddress);
        const [result] = await wallet.features["solana:signAndSendTransaction"].signAndSendTransaction({
          account, transaction: bytes, chain: "solana:mainnet",
        });
        return base58(result.signature);
      }
      if (activeProvider && typeof activeProvider.request === "function") {
        const res = await activeProvider.request({ method: "signAndSendTransaction", params: { message: base58(bytes) } });
        return res && res.signature;
      }
      throw new Error("This wallet cannot sign the payment. Try Phantom, Solflare or Backpack.");
    }
    let quoteTimer = null;
    let pollTimer = null;

    function esc(s) {
      return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    }

    // Cents for normal amounts; sub-cent amounts keep their real digits (0.007811, not 0.01).
    function fmtStable(n) {
      const abs = Math.abs(n);
      return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: abs > 0 && abs < 0.01 ? 6 : 2 });
    }

    function fmtTokenUi(amt, sym) {
      const n = Number(amt || 0);
      const u = String(sym || "").toUpperCase();
      if (u === "USDC" || u === "EURC") return fmtStable(n) + " " + u;
      const d = Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 1 ? 3 : 5;
      return n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: d }) + " " + sym;
    }

    function showPaidState(receiptUrl) {
      if (quoteTimer) clearInterval(quoteTimer);
      if (pollTimer) clearInterval(pollTimer);
      const badge = document.getElementById("status-badge");
      if (badge) { badge.className = "badge badge-paid"; badge.textContent = "PAID"; }
      const card = document.getElementById("checkout-card");
      if (card) {
        card.className = "card paid-card";
        card.innerHTML = '<div class="tick" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
          '<h2 style="margin:0;">Paid ' + esc(FIAT_DISPLAY) + '</h2><p class="hint">Your payment landed in the seller\\'s wallet.</p>' +
          '<a class="button" href="' + esc(receiptUrl) + '">View receipt</a>';
      }
    }

    function startPaymentPoll(sig, quoted) {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(async () => {
        try {
          let url = "/api/invoices/" + encodeURIComponent(INVOICE_ID) + "/poll";
          if (sig) {
            url += "?sig=" + encodeURIComponent(sig);
            if (quoted && quoted.mint) url += "&mint=" + encodeURIComponent(quoted.mint) + "&symbol=" + encodeURIComponent(quoted.symbol || "");
          }
          const r = await fetch(url);
          if (!r.ok) return;
          const j = await r.json();
          if (j.paid) showPaidState("/receipt/" + encodeURIComponent(INVOICE_ID));
          else if (sig && j.error) {
            clearInterval(pollTimer);
            statusEl.innerHTML = '<div class="notice error">' + esc(j.error) + '</div>';
          }
        } catch {}
      }, 2500);
    }

    async function assessTokens(balances) {
      if (!statusEl) return;
      statusEl.innerHTML = '<div class="notice">Checking your tokens with live CoinGecko prices...</div>';
      listEl.innerHTML = "";
      quoteEl.innerHTML = "";
      try {
        const res = await fetch("/api/invoices/" + encodeURIComponent(INVOICE_ID) + "/tokens", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ walletAddress: connectedAddress, balances }),
        });
        const data = await res.json();
        if (!res.ok) {
          statusEl.innerHTML = '<div class="notice error">' + esc(data.error || "Unable to load tokens.") + '</div>';
          return;
        }
        statusEl.innerHTML = assessTokens.sampleNote ? '<div class="notice">' + esc(assessTokens.sampleNote) + '</div>' : "";
        assessTokens.sampleNote = "";
        const items = data.tokens || [];
        if (!items.length) {
          listEl.innerHTML = '<div class="notice warn">No supported Solana tokens found in this wallet.</div>';
          return;
        }
        listEl.innerHTML = items.map((t) => {
          const can = t.eligibility === "can_pay";
          const label = t.statusLabel || (can ? "Can pay" : t.eligibility === "not_enough" ? "Not enough" : t.eligibility === "risky_token" ? "Risky token (mint can still be changed)" : "Market too thin");
          const valStr = t.balanceUsd != null ? " · ≈ $" + Number(t.balanceUsd).toFixed(2) : "";
          return '<div class="token-item ' + (can ? '' : 'disabled') + '">' +
            '<div class="tok">' +
              '<span class="avatar" aria-hidden="true">' + esc(String(t.symbol || "?").slice(0, 4)) + '</span>' +
              '<div style="min-width:0;">' +
                '<strong>' + esc(t.symbol) + '</strong> <span class="num" style="color:var(--muted);font-size:0.9rem;">' + esc(t.balanceUi == null ? "" : Number(t.balanceUi).toLocaleString("en-US", { maximumFractionDigits: 6 })) + esc(valStr) + '</span>' +
                '<div class="hint">' + esc(t.statusMessage) + '</div>' +
              '</div>' +
            '</div>' +
            '<div>' +
              (can
                ? '<button type="button" class="pick-token-btn" data-mint="' + esc(t.mint) + '">Pay with ' + esc(t.symbol) + '</button>'
                : '<span class="badge badge-expired">' + esc(label) + '</span>') +
            '</div>' +
          '</div>';
        }).join("");

        document.querySelectorAll(".pick-token-btn").forEach((btn) => {
          btn.addEventListener("click", () => fetchQuote(btn.getAttribute("data-mint")));
        });
      } catch {
        statusEl.innerHTML = '<div class="notice error">Network error checking tokens. Please retry.</div>';
      }
    }

    async function fetchQuote(mint) {
      if (quoteTimer) clearInterval(quoteTimer);
      quoteEl.innerHTML = '<div class="notice">Fetching live quote...</div>';
      try {
        const res = await fetch("/api/invoices/" + encodeURIComponent(INVOICE_ID) + "/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payerMint: mint }),
        });
        const data = await res.json();
        if (!res.ok) {
          quoteEl.innerHTML = '<div class="notice error">' + esc(data.error || "Quote failed.") + '</div>';
          return;
        }
        const q = data.quote;
        let secondsLeft = 30;
        const payStr = fmtTokenUi(q.inAmountUi, q.payerSymbol);
        const recStr = fmtStable(Number(q.settlementAmountUi)) + " " + SETTLE_ASSET;
        quoteEl.innerHTML =
          '<div class="quote">' +
            '<p class="you-pay num">You pay <strong>' + esc(payStr) + '</strong> (≈ ' + esc(FIAT_DISPLAY) + ')</p>' +
            '<p class="hint" style="margin-top:4px;">Seller receives <strong class="num">' + esc(recStr) + '</strong></p>' +
            '<p class="hint">Checked against CoinGecko live price (difference: ' + esc(q.priceGapPct) + '% — inside 3% safety limit) · <span id="q-ttl">30s</span></p>' +
            '<div class="actions">' +
              '<button type="button" id="sign-pay-btn" class="big"' + (connectedAddress ? '' : ' disabled') + '>Confirm and pay</button>' +
              '<button type="button" id="refresh-quote-btn" class="secondary">Refresh quote</button>' +
            '</div>' +
            (connectedAddress ? '' : '<p class="hint">Connect a Solana wallet above to pay.</p>') +
          '</div>';

        const ttlEl = document.getElementById("q-ttl");
        quoteTimer = setInterval(() => {
          secondsLeft--;
          if (secondsLeft <= 0) {
            clearInterval(quoteTimer);
            fetchQuote(mint);
          } else if (ttlEl) {
            ttlEl.textContent = secondsLeft + "s";
          }
        }, 1000);

        document.getElementById("refresh-quote-btn").addEventListener("click", () => fetchQuote(mint));
        const payBtn = document.getElementById("sign-pay-btn");
        if (payBtn && connectedAddress && activeProvider) {
          payBtn.addEventListener("click", async () => {
            payBtn.disabled = true;
            statusEl.innerHTML = '<div class="notice">Waiting for wallet signature...</div>';
            try {
              const txRes = await fetch("/api/invoices/" + encodeURIComponent(INVOICE_ID) + "/build-tx", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ quoteId: q.quoteId, payerAddress: connectedAddress }),
              });
              const txData = await txRes.json();
              if (!txRes.ok) {
                statusEl.innerHTML = '<div class="notice error">' + esc(txData.error || "Could not build transaction.") + '</div>';
                return;
              }
              statusEl.innerHTML = '<div class="notice">Approve the payment in your wallet...</div>';
              const signature = await signAndSend(txData.transaction || txData.transactionBase64);
              if (!signature) throw new Error("The wallet returned no signature.");
              statusEl.innerHTML = '<div class="notice">Sent (' + esc(String(signature).slice(0, 8)) + '...). Waiting for Solana to confirm...</div>';
              startPaymentPoll(signature, { mint: mint, symbol: q.payerSymbol });
            } catch (err) {
              const msg = err && err.message ? err.message : "";
              statusEl.innerHTML = '<div class="notice error">' + (/reject|cancel|denied/i.test(msg) ? "Payment cancelled in the wallet." : "Signing failed: " + esc(msg || "unknown error")) + '</div>';
            } finally {
              payBtn.disabled = false;
            }
          });
        }
      } catch {
        quoteEl.innerHTML = '<div class="notice error">Network error fetching quote.</div>';
      }
    }

    // Phone browsers have no wallet extension; the wallets' universal links open this page inside
    // the wallet app, where the same Connect button works.
    function showOpenInWallet() {
      const box = document.getElementById("open-in-wallet");
      if (!box) return;
      const here = encodeURIComponent(location.href);
      const ref = encodeURIComponent(location.origin);
      document.getElementById("open-phantom").href = "https://phantom.app/ul/browse/" + here + "?ref=" + ref;
      document.getElementById("open-solflare").href = "https://solflare.com/ul/v1/browse/" + here + "?ref=" + ref;
      box.hidden = false;
    }
    const hasInjectedWallet = Boolean(window.phantom?.solana || window.solflare || window.backpack || window.solana);
    if (!hasInjectedWallet && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      showOpenInWallet();
      // A phone browser cannot connect a wallet; opening the page in the wallet app is the way.
      const connect = document.getElementById("connect-btn");
      if (connect) connect.hidden = true;
      const lead = document.querySelector("#wallet-box .lead");
      if (lead) lead.textContent = "Open this page in Phantom or Solflare to see which tokens in your wallet can pay " + FIAT_DISPLAY + ". Any token is converted to " + SETTLE_ASSET + " automatically when you pay.";
    }

    ${COPY_ADDR_SCRIPT}

    if (connectBtn) {
      connectBtn.addEventListener("click", async () => {
        const provider = window.phantom?.solana || window.solflare || window.backpack || window.solana;
        if (!provider || typeof provider.connect !== "function") {
          statusEl.innerHTML = '<div class="notice warn">This browser has no Solana wallet. On your phone, tap Open in Phantom or Open in Solflare: the page opens inside the wallet and you pay from there. No wallet yet? See the three steps below.</div>';
          showOpenInWallet();
          const guide = document.getElementById("no-wallet");
          if (guide) guide.open = true;
          return;
        }
        try {
          const res = await provider.connect();
          connectedAddress = res?.publicKey?.toString() || provider.publicKey?.toString();
          activeProvider = provider;
          statusEl.innerHTML = '<div class="notice ok">Connected: <span class="mono">' + esc(connectedAddress) + '</span></div>';
          await assessTokens(null);
          startPaymentPoll(null);
        } catch {
          statusEl.innerHTML = '<div class="notice error">Wallet connection rejected.</div>';
        }
      });
    }

    if (previewBtn) {
      previewBtn.addEventListener("click", () => {
        assessTokens.sampleNote = "Sample wallet with 500 USDC, 1,000 JUP and 500,000 BUFFETT. Connect your own wallet to see your tokens.";
        assessTokens([
          { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", balanceUi: 500 },
          { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", balanceUi: 1000 },
          { mint: "GeGrjnLfeHs5snvTRrVZMcHjtKbceiZ5iLa2m8Uvpump", balanceUi: 500000 },
        ]);
      });
    }
  </script>
</body>
</html>`;
}
