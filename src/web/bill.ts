import { renderPaymentQrSvg } from "../invoices/links.js";
import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatSettlement } from "../pricing/format.js";
import { scalableSvg } from "./pos.js";
import { TENDER_SHARED_CSS, tenderBrandBar } from "./seller.js";

function esc(raw: string): string {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** A bill's shares are invoices named `<billId>-<n>`; this reads the bill id back from one. */
export function billIdOf(invoiceId: string): string | null {
  const m = invoiceId.match(/^(bill_[a-f0-9]{10})-\d{1,2}$/);
  return m ? m[1] : null;
}

export function shareInvoiceId(billId: string, n: number): string {
  return `${billId}-${n}`;
}

/** "Dinner · share 2 of 4" -> "Dinner". */
export function billDescription(share: InvoiceRecord): string {
  return share.description.replace(/ · share \d+ of \d+$/, "");
}

/**
 * Splits a total into equal shares in cents; the last share takes the rounding remainder, so
 * the shares always add up to the total exactly.
 */
export function splitAmounts(total: number, shares: number): number[] {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / shares);
  return Array.from({ length: shares }, (_, i) => (i === shares - 1 ? cents - base * (shares - 1) : base) / 100);
}

/**
 * One link for a group: everyone opens it, picks a share and pays it with whatever Solana token
 * they hold. Each share is an ordinary Tender invoice, so each is confirmed from the chain the
 * same way; the page fills a bar as shares are paid and turns green when the bill is settled.
 */
export function renderBillPage(billId: string, shares: InvoiceRecord[], origin: string): string {
  const first = shares[0];
  const total = shares.reduce((s, x) => s + x.fiatAmount, 0);
  const totalSettle = shares.reduce((s, x) => s + x.settlementAmount, 0);
  const paid = shares.filter((s) => s.status === "paid");
  const desc = billDescription(first);
  const billUrl = `${origin}/bill/${encodeURIComponent(billId)}`;
  const qr = scalableSvg(renderPaymentQrSvg(billUrl));
  const each = shares.every((s) => s.fiatAmount === first.fiatAmount)
    ? `${formatFiat(first.fiatAmount, first.fiatCurrency)} each`
    : `about ${formatFiat(first.fiatAmount, first.fiatCurrency)} each`;
  const rows = shares
    .map((s, i) => {
      const isPaid = s.status === "paid";
      const expired = s.status === "expired";
      return `<li class="share ${isPaid ? "is-paid" : ""}" data-id="${esc(s.id)}" data-status="${esc(s.status)}" data-fiat="${s.fiatAmount}">
          <span class="share-n">${i + 1}</span>
          <span class="share-amt">${esc(formatFiat(s.fiatAmount, s.fiatCurrency))}</span>
          <span class="share-state">${isPaid ? "Paid" : expired ? "Price expired" : `<a class="button" href="/pay/${encodeURIComponent(s.id)}">Pay share ${i + 1}</a>`}</span>
        </li>`;
    })
    .join("");
  const allPaid = paid.length === shares.length;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(desc)} · split ${shares.length} ways · Tender</title>
  <meta property="og:title" content="${esc(`${desc}: ${formatFiat(total, first.fiatCurrency)} split ${shares.length} ways`)}" />
  <meta property="og:description" content="Pick your share and pay it with any Solana token. The bill turns green when everyone has paid." />
  <meta property="og:image" content="${esc(origin)}/og.png" />
  <style>${TENDER_SHARED_CSS}
    .bill { display: grid; grid-template-columns: minmax(0, 1fr) 220px; gap: 24px; align-items: start; }
    .bill-total { margin: 4px 0 0; font-size: 2.4rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .bar { height: 14px; border-radius: 999px; background: #ece9e1; overflow: hidden; margin: 18px 0 6px; }
    .bar > span { display: block; height: 100%; background: #0f7a45; width: 0; transition: width 0.5s ease; }
    .bar-label { font-size: 0.95rem; color: var(--muted); font-variant-numeric: tabular-nums; }
    .shares { list-style: none; margin: 18px 0 0; padding: 0; display: grid; gap: 10px; }
    .share { display: grid; grid-template-columns: 36px 1fr auto; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 12px; background: #fff; }
    .share-n { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-soft); color: var(--brand); font-weight: 700; }
    .share-amt { font-weight: 700; font-variant-numeric: tabular-nums; }
    .share.is-paid { background: #eef7f2; border-color: #bfdcd2; }
    .share.is-paid .share-n { background: #0f7a45; color: #fff; }
    .share.is-paid .share-state { color: #0f7a45; font-weight: 700; }
    .share .button { padding: 8px 14px; }
    .bill-qr { width: 220px; aspect-ratio: 1; background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 8px; }
    .bill-qr svg { width: 100%; height: 100%; display: block; }
    .done { display: none; }
    body.all-paid .card.bill-card { background: #0f7a45; color: #fff; border-color: #0f7a45; }
    body.all-paid .bill-card .bar-label, body.all-paid .bill-card .hint { color: #e3f3ea; }
    body.all-paid .bill-card .done { display: block; }
    body.all-paid .bill-card .bar { background: rgba(255,255,255,0.25); }
    body.all-paid .bill-card .bar > span { background: #fff; }
    @media (max-width: 640px) { .bill { grid-template-columns: 1fr; } .bill-qr { margin: 0 auto; } }
  </style>
</head>
<body class="${allPaid ? "all-paid" : ""}">
  <div class="wrap">
    ${tenderBrandBar([["/", "Make a link"]])}
    <main>
      <section class="card bill-card" aria-live="polite">
        <div class="bill">
          <div>
            <p class="hint" style="margin:0;">${esc(desc)} · split ${shares.length} ways · ${esc(each)}</p>
            <p class="bill-total">${esc(formatFiat(total, first.fiatCurrency))}</p>
            <p class="done" style="margin:8px 0 0;font-weight:700;">Everyone has paid. The shop received ${esc(formatSettlement(totalSettle, first.settlementAsset))}.</p>
            <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${shares.length}" aria-valuenow="${paid.length}"><span id="bar" style="width:${Math.round((paid.length / shares.length) * 100)}%"></span></div>
            <p class="bar-label" id="bar-label">${paid.length} of ${shares.length} shares paid</p>
          </div>
          <div>
            <div class="bill-qr">${qr}</div>
            <p class="hint" style="text-align:center;">Scan to pick your share</p>
          </div>
        </div>
      </section>
      <section class="card">
        <h2 style="margin:0;font-size:1.1rem;">Pick your share</h2>
        <p class="hint" style="margin-top:4px;">Agree who takes which number, then pay it from any Solana wallet with whatever token you hold. Each share settles as ${esc(first.settlementAsset)} to the shop in one transaction.</p>
        <ul class="shares" id="shares">${rows}</ul>
      </section>
    </main>
    <footer>
      <span>Payments go straight from each wallet to the shop's on Solana. Tender never holds money.</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>
  <script>
    (function () {
      const items = Array.from(document.querySelectorAll("#shares .share"));
      const total = items.length;
      function render() {
        const paid = items.filter((li) => li.dataset.status === "paid").length;
        document.getElementById("bar").style.width = Math.round((paid / total) * 100) + "%";
        document.getElementById("bar-label").textContent = paid + " of " + total + " shares paid";
        document.querySelector(".bar").setAttribute("aria-valuenow", String(paid));
        document.body.classList.toggle("all-paid", paid === total);
        return paid;
      }
      let turn = 0;
      async function tick() {
        const pending = items.filter((li) => li.dataset.status === "pending");
        if (pending.length === 0) return;
        const li = pending[turn++ % pending.length];
        try {
          const r = await fetch("/api/invoices/" + encodeURIComponent(li.dataset.id) + "/poll");
          if (r.ok) {
            const j = await r.json();
            if (j.paid) {
              li.dataset.status = "paid";
              li.classList.add("is-paid");
              li.querySelector(".share-state").textContent = "Paid";
              render();
            } else if (j.invoice && j.invoice.status === "expired") {
              li.dataset.status = "expired";
              li.querySelector(".share-state").textContent = "Price expired";
            }
          }
        } catch (_e) {}
        setTimeout(tick, 2500);
      }
      render();
      setTimeout(tick, 1500);
    })();
  </script>
</body>
</html>`;
}
