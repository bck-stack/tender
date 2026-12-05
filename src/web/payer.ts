import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatPricedUtc, formatSettlement } from "../pricing/format.js";
import { TENDER_SHARED_CSS } from "./seller.js";

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderPayerPage(inv: InvoiceRecord, origin = ""): string {
  const fiatDisplay = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const settleDisplay = formatSettlement(inv.settlementAmount, inv.settlementAsset);
  const statusBadge = `<span id="status-badge" class="badge badge-${esc(inv.status)}">${esc(inv.status.toUpperCase())}</span>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pay ${esc(fiatDisplay)} — Tender</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Pay ${esc(fiatDisplay)}${inv.description ? ` · ${esc(inv.description)}` : ""}" />
  <meta property="og:description" content="Pay with any Solana token. Settles as ${esc(inv.settlementAsset)} to the seller." />
  ${origin ? `<meta property="og:url" content="${esc(origin)}/pay/${esc(encodeURIComponent(inv.id))}" />
  <meta property="og:image" content="${esc(origin)}/pay/${esc(encodeURIComponent(inv.id))}/card.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${esc(origin)}/pay/${esc(encodeURIComponent(inv.id))}/card.png" />` : ""}
  <style>
    ${TENDER_SHARED_CSS}
    .token-item { border: 1px solid var(--border); padding: 12px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .token-item.disabled { opacity: 0.72; background: #faf9f5; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Pay ${esc(fiatDisplay)}</h1>
        <p class="sub">${esc(inv.description)} ${statusBadge}</p>
      </div>
      <a href="/">Create a link</a>
    </header>

    <main>
      <section class="card">
        <p class="mono" style="font-size:1.1rem;margin:0 0 6px;">
          Seller receives: <strong>${esc(settleDisplay)}</strong> (≈ ${esc(fiatDisplay)})
        </p>
        <p class="hint" style="margin:0;">Recipient: <span class="mono">${esc(inv.sellerAddress)}</span></p>
        <p class="hint" style="margin:4px 0 0;">${esc(formatPricedUtc(inv.priceFetchedAt))} · Data by CoinGecko API</p>
      </section>

      ${
        inv.status === "paid"
          ? `<section class="card" id="paid-banner"><div class="notice ok"><strong>Paid ${esc(fiatDisplay)}</strong> · Receipt: <a href="/receipt/${esc(inv.id)}">/receipt/${esc(inv.id)}</a></div></section>`
          : inv.status === "expired"
            ? `<section class="card"><div class="notice error">This payment link has expired. Ask the seller for a new link.</div></section>`
            : `<section class="card" id="checkout-card" aria-label="Connect wallet and select token">
                <div id="wallet-box">
                  <p style="margin-top:0;">Connect Phantom, Solflare, or Backpack (Wallet Standard) to see which tokens in your wallet can pay ${esc(fiatDisplay)}.</p>
                  <div class="actions">
                    <button id="connect-btn" type="button">Connect Solana wallet</button>
                    <button id="demo-tokens-btn" type="button" class="secondary">Preview token liquidity check</button>
                  </div>
                </div>
                <div id="payer-status" aria-live="polite" style="margin-top:12px;"></div>
                <div id="token-list" style="margin-top:14px;"></div>
                <div id="quote-box" style="margin-top:14px;"></div>
              </section>`
      }
    </main>

    <footer>
      <span>Swapped on Jupiter inside the same transaction; Tender never holds your money.</span>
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
        card.innerHTML = '<div class="notice ok"><strong>Paid ' + esc(FIAT_DISPLAY) + '</strong> · Your payment landed in the seller\\'s account. <a href="' + esc(receiptUrl) + '">View receipt</a></div>';
      }
    }

    function startPaymentPoll(sig) {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(async () => {
        try {
          const url = "/api/invoices/" + encodeURIComponent(INVOICE_ID) + "/poll" + (sig ? "?sig=" + encodeURIComponent(sig) : "");
          const r = await fetch(url);
          if (!r.ok) return;
          const j = await r.json();
          if (j.paid) showPaidState("/receipt/" + encodeURIComponent(INVOICE_ID));
        } catch {}
      }, 2500);
    }

    async function assessTokens(balances) {
      if (!statusEl) return;
      statusEl.innerHTML = '<div class="notice">Checking token prices and pool liquidity via CoinGecko...</div>';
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
            '<div>' +
              '<strong>' + esc(t.symbol) + '</strong> <span class="mono" style="color:var(--muted)">(' + esc(t.balanceUi == null ? "check" : Number(t.balanceUi).toLocaleString("en-US", { maximumFractionDigits: 6 })) + esc(valStr) + ')</span>' +
              '<div class="hint">' + esc(t.statusMessage) + '</div>' +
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
          '<div class="card" style="margin-bottom:0;">' +
            '<p class="mono" style="font-size:1.08rem;margin-top:0;">You pay <strong>' + esc(payStr) + ' (≈ ' + esc(FIAT_DISPLAY) + ')</strong>. Seller receives <strong>' + esc(recStr) + '</strong>.</p>' +
            '<p class="hint">Checked against CoinGecko live price (difference: ' + esc(q.priceGapPct) + '% — inside 3% safety guard) and pool liquidity · <span id="q-ttl">30s</span></p>' +
            '<div class="actions">' +
              '<button type="button" id="sign-pay-btn"' + (connectedAddress ? '' : ' disabled') + '>Sign and pay</button>' +
              '<button type="button" id="refresh-quote-btn" class="secondary">Refresh quote</button>' +
            '</div>' +
            (connectedAddress ? '' : '<p class="hint">Connect a Solana wallet above to sign this one-step settlement.</p>') +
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
              startPaymentPoll(signature);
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

    if (connectBtn) {
      connectBtn.addEventListener("click", async () => {
        const provider = window.phantom?.solana || window.solflare || window.backpack || window.solana;
        if (!provider || typeof provider.connect !== "function") {
          statusEl.innerHTML = '<div class="notice warn">No Solana browser wallet detected (Phantom, Solflare, or Backpack). Use Preview below to test token checks.</div>';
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
