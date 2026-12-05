import { CURRENCY_SYMBOLS, REGION_TO_CURRENCY } from "../pricing/format.js";

export const TENDER_SHARED_CSS = `
:root {
  --bg: #f7f6f2;
  --surface: #ffffff;
  --ink: #161a1d;
  --muted: #555e67;
  --border: #d7d3c8;
  --brand: #114b3c;
  --brand-soft: #e7f3ef;
  --warn-bg: #fef6e0;
  --warn-fg: #8a5300;
  --err-bg: #fdecec;
  --err-fg: #b42318;
}
* { box-sizing: border-box; }
body {
  margin: 0; background: var(--bg); color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  line-height: 1.5;
  overflow-x: hidden;
}
a { color: var(--brand); }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible {
  outline: 3px solid var(--brand); outline-offset: 2px;
}
.wrap { max-width: 820px; margin: 0 auto; padding: 24px 16px 56px; }
header { border-bottom: 2px solid var(--ink); padding-bottom: 12px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 10px; }
h1 { font-size: 1.5rem; margin: 0; letter-spacing: -0.02em; }
.sub { margin: 4px 0 0; color: var(--muted); font-size: 0.94rem; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; word-break: break-word; }
code { overflow-wrap: anywhere; word-break: break-word; }
.card { background: var(--surface); border: 1px solid var(--border); padding: 18px; margin-bottom: 18px; }
.field { margin-bottom: 14px; }
label { display: block; font-weight: 600; margin-bottom: 6px; }
.hint { font-size: 0.85rem; color: var(--muted); margin-top: 4px; }
input, select {
  width: 100%; padding: 10px 12px; font: inherit;
  border: 1px solid #9aa1ac; background: #fff; color: var(--ink);
}
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
@media (max-width: 600px) { .row { grid-template-columns: 1fr; } }
.actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 14px; }
button {
  background: var(--brand); color: #fff; border: 1px solid var(--brand);
  padding: 10px 16px; font: inherit; font-weight: 600; cursor: pointer;
}
button.secondary { background: #fff; color: var(--ink); border-color: #9aa1ac; }
button:disabled { opacity: 0.55; cursor: not-allowed; }
.notice { padding: 12px 14px; border: 1px solid var(--border); background: #fff; margin-bottom: 16px; }
.notice.error { border-color: var(--err-fg); background: var(--err-bg); color: var(--err-fg); }
.notice.warn { border-color: var(--warn-fg); background: var(--warn-bg); color: var(--warn-fg); }
.notice.ok { border-color: var(--brand); background: var(--brand-soft); color: var(--brand); }
.badge { display: inline-block; padding: 2px 8px; font-size: 0.78rem; font-weight: 700; border-radius: 3px; }
.badge-pending { background: var(--warn-bg); color: var(--warn-fg); }
.badge-paid { background: var(--brand-soft); color: var(--brand); }
.badge-expired { background: var(--err-bg); color: var(--err-fg); }
footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid var(--border); font-size: 0.85rem; color: var(--muted); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
`;

export interface SellerPageOptions {
  /** Public address of a test seller wallet. When set, "Use a sample wallet" is shown. */
  sampleSellerAddress?: string;
}

export function renderSellerPage(opts: SellerPageOptions = {}): string {
  const sample = (opts.sampleSellerAddress || "").trim();
  const sampleValid = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(sample);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Tender — Create Payment Link</title>
  <style>${TENDER_SHARED_CSS}</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Tender</h1>
        <p class="sub">Get paid in crypto, receive dollars.</p>
      </div>
      <nav style="display:flex;gap:14px;font-size:0.94rem;">
        <a href="/dashboard">Seller dashboard</a>
      </nav>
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
            <button id="create-btn" type="submit">Create payment link</button>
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
        const fiatStr = fiatSym + Number(inv.fiatAmount).toFixed(2);
        const settleStr = Number(inv.settlementAmount).toFixed(2) + " " + inv.settlementAsset;
        const waUrl = "https://wa.me/?text=" + encodeURIComponent(links.shareMessage);
        const tgUrl = "https://t.me/share/url?url=" + encodeURIComponent(links.payUrl) + "&text=" + encodeURIComponent(links.shareMessage);
        const xUrl = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(links.shareMessage);
        outputArea.innerHTML =
          '<div class="card" id="seller-live-status">' +
            '<h2 style="margin-top:0;">Ready to share</h2>' +
            '<p class="mono"><strong>' + esc(fiatStr) + '</strong> = <strong>' + esc(settleStr) + '</strong> (' + esc(inv.description) + ')</p>' +
            '<p class="hint">' + esc(formatPricedUtc(inv.priceFetchedAt)) + ' · Data by CoinGecko API</p>' +
            '<div style="margin:14px 0;"><img src="' + esc(links.qrSvgUrl) + '" alt="Payment QR code" width="220" height="220" style="border:1px solid var(--border);" /></div>' +
            '<p><strong>Payment link:</strong> <a href="' + esc(links.payUrl) + '">' + esc(links.payUrl) + '</a></p>' +
            '<div class="notice ok" style="margin:10px 0;"><strong>Pay from the timeline (Solana Blink):</strong> post the payment link on X: in wallets that show Blinks (Phantom, Backpack) a Pay button appears right in the post. Anyone else can pay with the link itself.</div>' +
            '<p id="seller-paid-pill" class="notice warn" style="margin:10px 0;">Waiting for payment...</p>' +
            '<div class="actions">' +
              '<button type="button" id="copy-link-btn">Copy link</button>' +
              '<a class="badge badge-paid" style="padding:10px 14px;text-decoration:none;" href="' + esc(waUrl) + '" target="_blank" rel="noreferrer">Share to WhatsApp</a>' +
              '<a class="badge badge-paid" style="padding:10px 14px;text-decoration:none;" href="' + esc(tgUrl) + '" target="_blank" rel="noreferrer">Telegram</a>' +
              '<a class="badge badge-paid" style="padding:10px 14px;text-decoration:none;" href="' + esc(xUrl) + '" target="_blank" rel="noreferrer">X (Blink)</a>' +
              '<a class="badge badge-pending" style="padding:10px 14px;text-decoration:none;" href="/pos/' + encodeURIComponent(inv.id) + '" target="_blank" rel="noreferrer">Counter screen</a>' +
              '<a class="badge badge-pending" style="padding:10px 14px;text-decoration:none;" href="/tag/' + encodeURIComponent(inv.id) + '" target="_blank" rel="noreferrer">Printable A6 price tag</a>' +
              '<a href="/dashboard?seller=' + encodeURIComponent(inv.sellerAddress) + '">View in seller dashboard</a>' +
            '</div>' +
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
              if (pill) { pill.className = "notice ok"; pill.textContent = pj.paidLabel || ("Paid " + fiatStr); }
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
