import { renderPaymentQrSvg, type InvoiceShareLinks } from "../invoices/links.js";
import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatSettlement } from "../pricing/format.js";

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * The QR library draws a fixed 220x220 SVG with no viewBox and puts the code in its top-left
 * corner, so CSS can enlarge the frame but not the code. Give it a viewBox around the dark
 * modules (with a quiet zone) and drop the XML prolog, so the code fills the counter screen.
 */
export function scalableSvg(svg: string): string {
  // Drop the XML prolog and the root tag's fixed size; keep every rect's own size.
  const body = svg
    .replace(/<\?xml[^>]*\?>\s*/, "")
    .replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(width|height)="[\d.]+"/g, ""));
  if (/viewBox=/.test(body)) return body;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of body.matchAll(/<rect\s+x="([\d.]+)"\s+y="([\d.]+)"\s+width="([\d.]+)"\s+height="([\d.]+)"([^>]*)>/g)) {
    if (/fill:#ffffff/i.test(r[5])) continue;
    const [x, y, w, h] = [Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4])];
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  }
  if (!Number.isFinite(minX)) return body;
  const size = Math.max(maxX - minX, maxY - minY);
  const pad = size * 0.06;
  const vb = [minX - pad, minY - pad, size + 2 * pad, size + 2 * pad].map((v) => v.toFixed(2)).join(" ");
  return body.replace("<svg", `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet"`);
}

const SPEAKER_ON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const SPEAKER_OFF =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/**
 * Counter screen for a shop, made to face the customer on a tablet or a second monitor: the
 * amount in the local currency, a large QR code, what the shop receives and how long the price
 * holds. It polls the invoice and turns the whole screen green, with a chime, when it is paid.
 */
export function renderPosPage(inv: InvoiceRecord, links: InvoiceShareLinks): string {
  const fiat = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const settle = formatSettlement(inv.settlementAmount, inv.settlementAsset);
  const qrSvg = scalableSvg(renderPaymentQrSvg(links.payUrl));
  const initial = inv.status;
  const receiptHref = `/receipt/${encodeURIComponent(inv.id)}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#f7f6f2" />
  <title>${esc(fiat)} · Tender counter</title>
  <style>
    :root {
      --bg: #f7f6f2; --surface: #fff; --ink: #161a1d; --muted: #59626b; --line: #e3dfd5;
      --brand: #114b3c; --brand-soft: #e7f3ef; --wait: #b26b00; --wait-soft: #fdf1dc;
      --err: #b42318; --err-soft: #fdecec; --paid: #0f7a45;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg); color: var(--ink); -webkit-font-smoothing: antialiased;
    }
    .screen { min-height: 100%; display: grid; grid-template-rows: auto 1fr auto; padding: clamp(14px, 2.4vw, 32px) clamp(16px, 3.2vw, 48px); gap: clamp(12px, 2vh, 24px); }

    /* Top bar */
    .bar, .stage, .foot { max-width: 1320px; width: 100%; margin: 0 auto; }
    .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 1.15rem; letter-spacing: -0.01em; }
    .brand .mark { width: 30px; height: 30px; border-radius: 8px; background: var(--brand); color: #fff; display: grid; place-items: center; font-size: 1rem; }
    .brand small { font-weight: 500; color: var(--muted); font-size: 0.95rem; }
    .sound { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--muted); border-radius: 999px; padding: 8px 14px 8px 10px; font: inherit; font-size: 0.92rem; cursor: pointer; }
    .sound svg { width: 20px; height: 20px; }
    .sound[aria-pressed="true"] { color: var(--brand); border-color: var(--brand); background: var(--brand-soft); }
    .sound:focus-visible, a:focus-visible { outline: 3px solid var(--brand); outline-offset: 2px; }

    /* Stage: amount on the left, QR on the right; stacked on narrow or portrait screens */
    .stage { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: clamp(24px, 5vw, 88px); }
    .info { min-width: 0; width: 100%; container-type: inline-size; }
    .state { display: inline-flex; align-items: center; gap: 10px; margin: 0 0 clamp(14px, 3vh, 28px); padding: 7px 14px 7px 12px; border-radius: 999px; background: var(--wait-soft); color: var(--wait); font-weight: 700; font-size: clamp(0.95rem, 1.4vw, 1.1rem); }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: currentColor; position: relative; }
    .dot::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; border: 2px solid currentColor; opacity: 0; animation: ping 1.6s ease-out infinite; }
    @keyframes ping { 0% { transform: scale(0.5); opacity: 0.8; } 100% { transform: scale(1.6); opacity: 0; } }
    .what { margin: 0; font-size: clamp(1.15rem, 2.2vw, 1.75rem); color: var(--muted); font-weight: 500; overflow-wrap: anywhere; }
    /* Sized to the amount: a long IDR or VND figure shrinks to fit its column instead of running under the QR. */
    .amount { margin: 2px 0 0; font-size: min(8rem, 10vw, calc(100cqi / (var(--chars) * 0.6))); line-height: 1; font-weight: 800; letter-spacing: -0.035em; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .settle { margin: clamp(12px, 2.4vh, 22px) 0 0; font-size: clamp(1rem, 1.6vw, 1.25rem); color: var(--muted); }
    .settle strong { color: var(--ink); font-variant-numeric: tabular-nums; }
    .steps { list-style: none; margin: clamp(22px, 5vh, 48px) 0 0; padding: 0; display: grid; gap: 12px; }
    .steps li { display: flex; align-items: center; gap: 14px; font-size: clamp(1rem, 1.6vw, 1.2rem); }
    .steps b { flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: var(--surface); border: 1px solid var(--line); font-size: 0.95rem; }
    .timer { margin: clamp(22px, 5vh, 44px) 0 0; font-size: 0.95rem; color: var(--muted); font-variant-numeric: tabular-nums; }
    .timer strong { color: var(--ink); }

    .pay { display: flex; flex-direction: column; align-items: center; }
    .qr-card { position: relative; background: var(--surface); border-radius: 24px; padding: clamp(14px, 2vw, 26px); box-shadow: 0 1px 2px rgba(22,26,29,0.06), 0 12px 40px rgba(22,26,29,0.10); }
    .qr { width: min(64vh, 42vw, 600px); aspect-ratio: 1; }
    .qr svg { width: 100%; height: 100%; display: block; }
    .hint { margin: clamp(14px, 2.4vh, 22px) 0 0; font-size: clamp(1rem, 1.6vw, 1.2rem); font-weight: 600; text-align: center; max-width: min(64vh, 42vw, 600px); }
    .wallets { margin: 6px 0 0; font-size: 0.92rem; color: var(--muted); text-align: center; }
    .void { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 14px; border-radius: 24px; background: rgba(255,255,255,0.86); text-align: center; padding: 24px; }
    .void strong { font-size: clamp(1.4rem, 2.6vw, 2rem); color: var(--err); }
    .void a { background: var(--brand); color: #fff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 999px; }

    .foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px 20px; font-size: 0.85rem; color: var(--muted); border-top: 1px solid var(--line); padding-top: 12px; }
    .foot a { color: var(--muted); }

    @media (max-width: 860px), (orientation: portrait) {
      .stage { grid-template-columns: 1fr; justify-items: center; text-align: center; gap: clamp(18px, 3vh, 32px); }
      .info { display: flex; flex-direction: column; align-items: center; }
      .amount { font-size: min(6rem, 15vw, calc(100cqi / (var(--chars) * 0.62))); }
      .steps { display: none; }
      .timer { margin-top: 10px; }
      .qr { width: min(80vw, 46vh, 560px); }
      .hint { max-width: min(80vw, 46vh, 560px); }
      .pay { order: 2; }
    }

    /* Expired */
    body.expired .state { background: var(--err-soft); color: var(--err); }
    body.expired .dot::after { animation: none; }
    body.expired .void { display: flex; }
    body.expired .timer, body.expired .steps { visibility: hidden; }

    /* Paid: the whole screen turns green */
    .done { position: fixed; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: var(--paid); color: #fff; padding: 24px; }
    body.paid .done { display: flex; }
    body.paid .screen { visibility: hidden; }
    .check { width: min(34vw, 34vh); height: min(34vw, 34vh); }
    .check circle { stroke: #fff; stroke-width: 5; fill: none; stroke-dasharray: 302; stroke-dashoffset: 302; animation: draw 0.6s ease-out forwards; }
    .check path { stroke: #fff; stroke-width: 7; fill: none; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 80; stroke-dashoffset: 80; animation: draw 0.4s 0.5s ease-out forwards; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    .paid-what { margin: clamp(16px, 3vh, 28px) 0 0; font-size: clamp(1.1rem, 2.2vw, 1.6rem); opacity: 0.85; }
    .paid-amount { margin: 4px 0 0; font-size: min(7.5rem, calc(92vw / (var(--chars) * 0.6))); line-height: 1; font-weight: 800; letter-spacing: -0.035em; font-variant-numeric: tabular-nums; }
    .paid-with { margin: 14px 0 0; font-size: clamp(1rem, 2vw, 1.35rem); opacity: 0.92; font-variant-numeric: tabular-nums; min-height: 1.4em; }
    .paid-actions { margin-top: clamp(22px, 4vh, 40px); display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
    .paid-actions a { color: #fff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 999px; border: 2px solid rgba(255,255,255,0.75); }
    .paid-actions a.primary { background: #fff; color: var(--paid); border-color: #fff; }

    @media (prefers-reduced-motion: reduce) {
      .dot::after { animation: none; }
      .check circle, .check path { animation: none; stroke-dashoffset: 0; }
    }
  </style>
</head>
<body class="${esc(initial)}">
  <div class="screen">
    <header class="bar">
      <div class="brand"><span class="mark" aria-hidden="true">T</span>Tender <small>· counter</small></div>
      <button class="sound" id="sound" type="button" aria-pressed="false">${SPEAKER_OFF}<span>Sound off</span></button>
    </header>

    <main class="stage">
      <section class="info">
        <p class="state" id="state"><span class="dot" aria-hidden="true"></span><span id="state-text">${
          initial === "expired" ? "Price expired" : "Waiting for payment"
        }</span></p>
        ${inv.description ? `<p class="what">${esc(inv.description)}</p>` : ""}
        <p class="amount" style="--chars:${fiat.length}">${esc(fiat)}</p>
        <p class="settle">The shop receives <strong>${esc(settle)}</strong></p>
        <ol class="steps">
          <li><b>1</b>Scan the code with your phone camera</li>
          <li><b>2</b>Pick any token in your Solana wallet</li>
          <li><b>3</b>Approve once. It is swapped and paid in one step</li>
        </ol>
        <p class="timer" id="timer" hidden>This price holds for <strong id="left"></strong></p>
      </section>

      <section class="pay">
        <div class="qr-card">
          <div class="qr" aria-label="Payment QR code">${qrSvg}</div>
          <div class="void"><strong>This price has expired</strong><a href="/">Create a new price</a></div>
        </div>
        <p class="hint" id="hint">${
          initial === "expired" ? "This price has expired. Create a new one." : "Scan with your phone camera to pay with any Solana token"
        }</p>
        <p class="wallets">Phantom · Solflare · Backpack</p>
      </section>
    </main>

    <footer class="foot">
      <span>Settles as ${esc(inv.settlementAsset)} straight to the shop's wallet. Tender never holds the money.</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>

  <div class="done" role="status" aria-live="assertive">
    <svg class="check" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48"/><path d="M28 52 L44 67 L73 36"/></svg>
    ${inv.description ? `<p class="paid-what">${esc(inv.description)}</p>` : ""}
    <p class="paid-amount" style="--chars:${fiat.length + 5}">Paid ${esc(fiat)}</p>
    <p class="paid-with" id="paid-with">${
      inv.status === "paid" && inv.payerSymbol && inv.payerAmount
        ? `with ${esc(String(Number(inv.payerAmount.toPrecision(6))))} ${esc(inv.payerSymbol)} · the shop got ${esc(settle)}`
        : `The shop got ${esc(settle)}`
    }</p>
    <div class="paid-actions">
      <a class="primary" id="receipt-link" href="${receiptHref}">Open receipt</a>
      <a href="/">New sale</a>
    </div>
  </div>

  <script>
    const ID = ${JSON.stringify(inv.id)};
    const EXPIRES = Date.parse(${JSON.stringify(inv.expiresAt)});
    const SETTLE = ${JSON.stringify(settle)};
    const ON = ${JSON.stringify(SPEAKER_ON)};
    const OFF = ${JSON.stringify(SPEAKER_OFF)};
    let audio = null;
    const soundBtn = document.getElementById("sound");
    soundBtn.addEventListener("click", function () {
      if (audio) {
        audio.close(); audio = null;
      } else {
        try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (_e) { audio = null; }
      }
      soundBtn.setAttribute("aria-pressed", audio ? "true" : "false");
      soundBtn.innerHTML = (audio ? ON : OFF) + "<span>" + (audio ? "Sound on" : "Sound off") + "</span>";
      if (audio) chime(0.12);
    });
    function chime(volume) {
      if (!audio) return;
      [880, 1318.5].forEach(function (f, i) {
        const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.18;
        o.frequency.value = f; o.type = "sine";
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(volume || 0.35, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g).connect(audio.destination);
        o.start(t); o.stop(t + 0.55);
      });
    }
    function setExpired() {
      document.body.className = "expired";
      document.getElementById("state-text").textContent = "Price expired";
      document.getElementById("hint").textContent = "This price has expired. Create a new one.";
    }
    function showPaid(inv) {
      if (document.body.classList.contains("paid")) return;
      document.body.className = "paid";
      if (inv && inv.payerSymbol && inv.payerAmount) {
        document.getElementById("paid-with").textContent =
          "with " + Number(Number(inv.payerAmount).toPrecision(6)) + " " + inv.payerSymbol + " · the shop got " + SETTLE;
      }
      chime(0.35);
      if (navigator.vibrate) navigator.vibrate(200);
    }
    const timer = document.getElementById("timer"), left = document.getElementById("left");
    function tick() {
      if (!document.body.classList.contains("pending")) return;
      const ms = EXPIRES - Date.now();
      if (!(ms > 0)) return setExpired();
      const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
      left.textContent = h > 0 ? h + " h " + m + " min" : m + ":" + String(r).padStart(2, "0");
      timer.hidden = false;
      setTimeout(tick, 1000);
    }
    async function poll() {
      try {
        const r = await fetch("/api/invoices/" + encodeURIComponent(ID) + "/poll", { cache: "no-store" });
        if (r.ok) {
          const j = await r.json();
          if (j.paid) return showPaid(j.invoice);
          if (j.invoice && j.invoice.status === "expired") return setExpired();
        }
      } catch (_e) {}
      if (document.body.classList.contains("pending")) setTimeout(poll, 2500);
    }
    if (document.body.classList.contains("pending")) { tick(); poll(); }
  </script>
</body>
</html>`;
}
