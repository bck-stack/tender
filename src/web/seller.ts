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
}
a { color: var(--brand); }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible {
  outline: 3px solid var(--brand); outline-offset: 2px;
}
.wrap { max-width: 820px; margin: 0 auto; padding: 24px 16px 56px; }
header { border-bottom: 2px solid var(--ink); padding-bottom: 12px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 10px; }
h1 { font-size: 1.5rem; margin: 0; letter-spacing: -0.02em; }
.sub { margin: 4px 0 0; color: var(--muted); font-size: 0.94rem; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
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

export function renderSellerPage(): string {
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
        <p class="sub">Price in your own currency. Get paid in USDC or EURC from any Solana token.</p>
      </div>
      <nav style="display:flex;gap:14px;font-size:0.94rem;">
        <a href="/dashboard">Seller dashboard</a>
      </nav>
    </header>

    <main>
      <section class="card" aria-label="Create payment request">
        <form id="invoice-form">
          <div class="row">
            <div class="field">
              <label for="amount-input">Amount</label>
              <input id="amount-input" name="amount" type="number" step="0.01" min="0.01" placeholder="120.00" required />
            </div>
            <div class="field">
              <label for="currency-input">Currency</label>
              <select id="currency-input" name="currency">
                <option value="EUR">EUR — Euro</option>
                <option value="USD">USD — US Dollar</option>
                <option value="GBP">GBP — British Pound</option>
                <option value="CAD">CAD — Canadian Dollar</option>
                <option value="AUD">AUD — Australian Dollar</option>
                <option value="MYR">MYR — Malaysian Ringgit</option>
                <option value="NGN">NGN — Nigerian Naira</option>
                <option value="PHP">PHP — Philippine Peso</option>
                <option value="JPY">JPY — Japanese Yen</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label for="desc-input">What is this payment for?</label>
            <input id="desc-input" name="description" type="text" maxlength="120" placeholder="Logo design" required />
          </div>

          <div class="row">
            <div class="field">
              <label for="seller-input">Your Solana address</label>
              <input id="seller-input" name="sellerAddress" type="text" placeholder="Paste Solana address or connect wallet" required />
              <div class="actions" style="margin-top:8px;">
                <button id="connect-wallet-btn" type="button" class="secondary">Connect Solana wallet</button>
              </div>
            </div>
            <div class="field">
              <label for="asset-input">Receive as</label>
              <select id="asset-input" name="settlementAsset">
                <option value="USDC">USDC (Digital dollar)</option>
                <option value="EURC">EURC (Digital euro)</option>
              </select>
              <p class="hint">USDC is a digital dollar; 1 USDC ≈ $1. EURC tracks €1.</p>
            </div>
          </div>

          <div class="actions">
            <button id="create-btn" type="submit">Create payment link</button>
          </div>
        </form>
      </section>

      <div id="status-area" aria-live="polite"></div>
      <section id="output-area" aria-label="Created payment link"></section>
    </main>

    <footer>
      <span>Non-custodial Solana settlement via Jupiter &amp; SPL Transfer.</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>

  <script>
    const curSel = document.getElementById("currency-input");
    const lang = (navigator.language || "").toUpperCase();
    if (lang.includes("GB")) curSel.value = "GBP";
    else if (lang.includes("US")) curSel.value = "USD";
    else if (lang.includes("CA")) curSel.value = "CAD";
    else if (lang.includes("AU")) curSel.value = "AUD";
    else if (lang.includes("PH")) curSel.value = "PHP";
    else if (lang.includes("MY")) curSel.value = "MYR";

    const statusArea = document.getElementById("status-area");
    const outputArea = document.getElementById("output-area");
    const sellerInput = document.getElementById("seller-input");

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
        const symMap = { EUR: "€", USD: "$", GBP: "£", CAD: "CA$", AUD: "A$", MYR: "RM", NGN: "₦", PHP: "₱", JPY: "¥" };
        const fiatSym = symMap[inv.fiatCurrency] || (inv.fiatCurrency + " ");
        const fiatStr = fiatSym + Number(inv.fiatAmount).toFixed(2);
        const settleStr = Number(inv.settlementAmount).toFixed(2) + " " + inv.settlementAsset;
        outputArea.innerHTML =
          '<div class="card" id="seller-live-status">' +
            '<h2 style="margin-top:0;">Ready to share</h2>' +
            '<p class="mono"><strong>' + esc(fiatStr) + '</strong> = <strong>' + esc(settleStr) + '</strong> (' + esc(inv.description) + ')</p>' +
            '<p class="hint">Data by CoinGecko API (' + esc(inv.priceFetchedAt) + ')</p>' +
            '<div style="margin:14px 0;"><img src="' + esc(links.qrSvgUrl) + '" alt="Payment QR code" width="180" height="180" style="border:1px solid var(--border);" /></div>' +
            '<p><strong>Payment link:</strong> <a href="' + esc(links.payUrl) + '">' + esc(links.payUrl) + '</a></p>' +
            '<p><strong>Solana Blink URL:</strong> <a href="' + esc(links.blinkUrl) + '" target="_blank" rel="noreferrer">Open on dial.to</a></p>' +
            '<p id="seller-paid-pill" class="notice warn" style="margin:10px 0;">Waiting for payment...</p>' +
            '<div class="actions">' +
              '<button type="button" id="copy-link-btn">Copy link</button>' +
              '<button type="button" id="copy-wa-btn" class="secondary">Share to WhatsApp / Telegram</button>' +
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
        document.getElementById("copy-wa-btn").addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(links.shareMessage);
            document.getElementById("copy-wa-btn").textContent = "Copied!";
          } catch {
            prompt("Copy message:", links.shareMessage);
          }
        });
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
