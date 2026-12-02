import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatSettlement } from "../pricing/format.js";
import { TENDER_SHARED_CSS } from "./seller.js";

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderPayerPage(inv: InvoiceRecord): string {
  const fiatDisplay = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const settleDisplay = formatSettlement(inv.settlementAmount, inv.settlementAsset);
  const statusBadge = `<span class="badge badge-${esc(inv.status)}">${esc(inv.status.toUpperCase())}</span>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pay ${esc(fiatDisplay)} — Tender</title>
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
        <p class="hint" style="margin:4px 0 0;">Data by CoinGecko API (${esc(inv.priceFetchedAt)})</p>
      </section>

      ${
        inv.status === "paid"
          ? `<section class="card"><div class="notice ok">Paid! Receipt: <a href="/receipt/${esc(inv.id)}">/receipt/${esc(inv.id)}</a></div></section>`
          : inv.status === "expired"
            ? `<section class="card"><div class="notice error">This payment link has expired. Ask the seller for a new link.</div></section>`
            : `<section class="card" aria-label="Connect wallet and select token">
                <div id="wallet-box">
                  <p style="margin-top:0;">Connect your Solana wallet to check which tokens in your wallet can pay this request.</p>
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
      <span>One signature. Direct to seller ${esc(inv.settlementAsset)} account.</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>

  <script>
    const INVOICE_ID = ${JSON.stringify(inv.id)};
    const statusEl = document.getElementById("payer-status");
    const listEl = document.getElementById("token-list");
    const quoteEl = document.getElementById("quote-box");
    const connectBtn = document.getElementById("connect-btn");
    const previewBtn = document.getElementById("demo-tokens-btn");
    let connectedAddress = null;
    let activeProvider = null;
    let quoteTimer = null;

    function esc(s) {
      return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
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
        statusEl.innerHTML = "";
        const items = data.tokens || [];
        if (!items.length) {
          listEl.innerHTML = '<div class="notice warn">No supported Solana tokens found in this wallet.</div>';
          return;
        }
        listEl.innerHTML = items.map((t) => {
          const can = t.eligibility === "can_pay";
          const label = t.eligibility === "can_pay" ? "Can pay" : t.eligibility === "not_enough" ? "Not enough balance" : "Market too thin";
          return '<div class="token-item ' + (can ? '' : 'disabled') + '">' +
            '<div>' +
              '<strong>' + esc(t.symbol) + '</strong> <span class="mono" style="color:var(--muted)">(' + esc(t.balanceUi ?? "check") + ')</span>' +
              '<div class="hint">' + esc(t.statusMessage) + '</div>' +
            '</div>' +
            '<div>' +
              (can
                ? '<button type="button" class="pick-token-btn" data-mint="' + esc(t.mint) + '">Quote with ' + esc(t.symbol) + '</button>'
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
        quoteEl.innerHTML =
          '<div class="card" style="margin-bottom:0;">' +
            '<p class="mono" style="margin-top:0;">You pay <strong>' + esc(q.inAmountUi) + ' ' + esc(q.payerSymbol) + '</strong>. Seller receives <strong>' + esc(q.settlementAmountUi) + ' USDC</strong>.</p>' +
            '<p class="hint">Route: ' + esc((q.routeLabels || []).join(" -> ")) + ' | CoinGecko price gap: ' + esc(q.priceGapPct) + '% | <span id="q-ttl">30s</span></p>' +
            '<div class="actions">' +
              '<button type="button" id="sign-pay-btn"' + (connectedAddress ? '' : ' disabled') + '>Sign and pay</button>' +
              '<button type="button" id="refresh-quote-btn" class="secondary">Refresh quote</button>' +
            '</div>' +
            (connectedAddress ? '' : '<p class="hint">Connect a Solana wallet above to sign this transaction.</p>') +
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
              statusEl.innerHTML = '<div class="notice">Transaction ready (' + esc(txData.memoText) + '). Sign in your wallet prompt to finalize.</div>';
            } catch {
              statusEl.innerHTML = '<div class="notice error">Signing cancelled or failed.</div>';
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
        const provider = window.solana || window.phantom?.solana || window.solflare || window.backpack;
        if (!provider || typeof provider.connect !== "function") {
          statusEl.innerHTML = '<div class="notice warn">No Solana browser wallet detected. Install Phantom, Solflare, or Backpack, or use Preview below.</div>';
          return;
        }
        try {
          const res = await provider.connect();
          connectedAddress = res?.publicKey?.toString() || provider.publicKey?.toString();
          activeProvider = provider;
          statusEl.innerHTML = '<div class="notice ok">Connected: <span class="mono">' + esc(connectedAddress) + '</span></div>';
          await assessTokens(null);
        } catch {
          statusEl.innerHTML = '<div class="notice error">Wallet connection rejected.</div>';
        }
      });
    }

    if (previewBtn) {
      previewBtn.addEventListener("click", () => {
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
