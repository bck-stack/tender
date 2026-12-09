import { CURRENCY_SYMBOLS, REGION_TO_CURRENCY } from "../pricing/format.js";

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
}

export function renderSellerPage(opts: SellerPageOptions = {}): string {
  const sample = (opts.sampleSellerAddress || "").trim();
  const sampleValid = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(sample);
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
      <section class="card" aria-label="Create payment request">
        <h2 style="margin-top:0;font-size:1.2rem;">Create a payment link</h2>
        <form id="invoice-form">
          <div class="row">
            <div class="field">
              <label for="amount-input">Amount</label>
              <input id="amount-input" name="amount" type="number" step="0.01" min="0.01" placeholder="120.00" required />
            </div>
            <div class="field">
              <label for="currency-input">Currency</label>
              <input id="currency-input" name="currency" list="currency-list" value="USD" placeholder="Search currency (USD, EUR, GBP...)" required />
              <datalist id="currency-list">
                <option value="USD">USD — US Dollar</option>
                <option value="EUR">EUR — Euro</option>
                <option value="GBP">GBP — British Pound</option>
                <option value="CAD">CAD — Canadian Dollar</option>
                <option value="AUD">AUD — Australian Dollar</option>
                <option value="MYR">MYR — Malaysian Ringgit</option>
                <option value="NGN">NGN — Nigerian Naira</option>
                <option value="PHP">PHP — Philippine Peso</option>
                <option value="JPY">JPY — Japanese Yen</option>
                <option value="CHF">CHF — Swiss Franc</option>
                <option value="SGD">SGD — Singapore Dollar</option>
                <option value="BRL">BRL — Brazilian Real</option>
                <option value="INR">INR — Indian Rupee</option>
              </datalist>
            </div>
          </div>

          <div class="field">
            <label for="desc-input">What it's for</label>
            <input id="desc-input" name="description" type="text" maxlength="120" placeholder="Logo design" required />
          </div>

          <div class="row">
            <div class="field">
              <label for="seller-input">Receiving wallet</label>
              <input id="seller-input" name="sellerAddress" type="text" placeholder="Paste Solana wallet or Connect wallet" required />
              <div class="actions" style="margin-top:8px;">
                <button id="connect-wallet-btn" type="button" class="secondary">Connect wallet</button>
                ${sampleValid ? `<button id="sample-wallet-btn" type="button" class="secondary">Just trying it? Use a sample wallet</button>` : ""}
              </div>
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
    const REGION_CURRENCY = ${JSON.stringify(REGION_TO_CURRENCY)};
    const CURRENCY_SYMBOLS = ${JSON.stringify(CURRENCY_SYMBOLS)};
    const curSel = document.getElementById("currency-input");
    const curList = document.getElementById("currency-list");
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
    curSel.value = detectCurrencyFromBrowser();
    // Typing a currency replaces the detected one instead of being appended to it
    // ("USD" + "EUR" used to become "USDEUR").
    curSel.addEventListener("focus", () => setTimeout(() => curSel.select(), 0));
    curSel.addEventListener("blur", () => {
      const code = curSel.value.trim().toUpperCase();
      curSel.value = code || detectCurrencyFromBrowser();
    });
    fetch("/api/currencies").then(r => r.ok ? r.json() : null).then(d => {
      if (!d || !Array.isArray(d.currencies) || !curList) return;
      const existing = new Set(Array.from(curList.options).map(o => o.value));
      for (const code of d.currencies) {
        if (!existing.has(code)) {
          const opt = document.createElement("option");
          opt.value = code;
          curList.appendChild(opt);
        }
      }
    }).catch(() => {});

    const statusArea = document.getElementById("status-area");
    const outputArea = document.getElementById("output-area");
    const sellerInput = document.getElementById("seller-input");

    // Lets someone without a Solana wallet try the whole flow. Payments to this
    // address go to the project's own test wallet.
    document.getElementById("sample-wallet-btn")?.addEventListener("click", () => {
      sellerInput.value = ${JSON.stringify(sampleValid ? sample : "")};
      statusArea.innerHTML = '<div class="notice">Using a sample wallet so you can try the flow. Put your own address here to get paid.</div>';
    });

    document.getElementById("connect-wallet-btn").addEventListener("click", async () => {
      const provider = window.solana || window.phantom?.solana || window.solflare || window.backpack;
      if (!provider || typeof provider.connect !== "function") {
        statusArea.innerHTML = '<div class="notice warn">No browser wallet extension found. Paste any valid Solana address above.</div>';
        return;
      }
      try {
        const res = await provider.connect();
        const pk = res?.publicKey?.toString() || provider.publicKey?.toString();
        if (pk) {
          sellerInput.value = pk;
          statusArea.innerHTML = '<div class="notice ok">Connected wallet: <span class="mono">' + pk + '</span></div>';
        }
      } catch (_err) {
        statusArea.innerHTML = '<div class="notice error">Wallet connection was cancelled.</div>';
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

      const payload = {
        fiatAmount: Number(document.getElementById("amount-input").value),
        fiatCurrency: curSel.value,
        description: document.getElementById("desc-input").value.trim(),
        sellerAddress: sellerInput.value.trim(),
        settlementAsset: document.getElementById("asset-input").value,
      };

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
