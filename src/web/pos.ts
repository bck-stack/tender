import { renderPaymentQrSvg, type InvoiceShareLinks } from "../invoices/links.js";
import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat } from "../pricing/format.js";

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

/**
 * Counter screen for a shop: the amount in the local currency and a large QR code facing the
 * customer. It polls the invoice and turns the whole screen green, with a chime, when it is paid.
 */
export function renderPosPage(inv: InvoiceRecord, links: InvoiceShareLinks): string {
  const fiat = formatFiat(inv.fiatAmount, inv.fiatCurrency);
  const qrSvg = scalableSvg(renderPaymentQrSvg(links.payUrl));
  const initial = inv.status;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(fiat)} · Tender counter</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f7f6f2; color: #161a1d;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; padding: 16px; transition: background 0.4s ease;
    }
    .what { font-size: clamp(1rem, 3vw, 1.4rem); color: #555e67; margin: 0 0 4px; }
    .amount { font-size: clamp(2.6rem, 10vw, 5.5rem); font-weight: 800; margin: 0 0 14px; font-variant-numeric: tabular-nums; }
    .qr { background: #fff; border: 2px solid #161a1d; padding: 14px; width: min(78vw, 58vh, 440px); }
    .qr svg { width: 100%; height: auto; display: block; }
    .hint { margin: 14px 0 0; font-size: clamp(1rem, 2.6vw, 1.25rem); }
    .sub { color: #555e67; font-size: 0.9rem; margin: 6px 0 0; }
    .sound { position: fixed; top: 12px; right: 12px; background: #fff; border: 1px solid #c9c4b8; padding: 8px 12px; font-size: 0.9rem; cursor: pointer; }
    .done { display: none; flex-direction: column; align-items: center; }
    body.paid { background: #0f7a45; color: #fff; }
    body.paid .waiting { display: none; }
    body.paid .done { display: flex; }
    body.paid .sound { display: none; }
    body.expired .qr, body.expired .hint { opacity: 0.25; }
    .check { width: min(46vw, 46vh); height: min(46vw, 46vh); }
    .check circle { stroke: #fff; stroke-width: 6; fill: none; stroke-dasharray: 302; stroke-dashoffset: 302; animation: draw 0.6s ease-out forwards; }
    .check path { stroke: #fff; stroke-width: 8; fill: none; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 80; stroke-dashoffset: 80; animation: draw 0.4s 0.5s ease-out forwards; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    .paid-amount { font-size: clamp(2.4rem, 9vw, 5rem); font-weight: 800; margin: 8px 0 0; }
    .paid-with { font-size: clamp(1rem, 2.6vw, 1.3rem); margin: 6px 0 0; opacity: 0.9; }
    .paid-link { color: #fff; margin-top: 14px; }
    @media (prefers-reduced-motion: reduce) { .check circle, .check path { animation: none; stroke-dashoffset: 0; } }
  </style>
</head>
<body class="${esc(initial)}">
  <button class="sound" id="sound" type="button">Tap to turn on the chime</button>
  <div class="waiting">
    <p class="what">${esc(inv.description)}</p>
    <p class="amount">${esc(fiat)}</p>
    <div class="qr" aria-label="Payment QR code">${qrSvg}</div>
    <p class="hint" id="hint">${
      initial === "expired" ? "This price has expired. Create a new one." : "Scan with your phone camera to pay with any Solana token"
    }</p>
    <p class="sub">Settles as ${esc(inv.settlementAsset)} to the shop's wallet · Data by CoinGecko API</p>
  </div>
  <div class="done" role="status" aria-live="assertive">
    <svg class="check" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48"/><path d="M28 52 L44 67 L73 36"/></svg>
    <p class="paid-amount">Paid ${esc(fiat)}</p>
    <p class="paid-with" id="paid-with"></p>
    <a class="paid-link" id="receipt-link" href="/receipt/${encodeURIComponent(inv.id)}">Open receipt</a>
  </div>
  <script>
    const ID = ${JSON.stringify(inv.id)};
    let audio = null;
    document.getElementById("sound").addEventListener("click", function () {
      try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (_e) {}
      this.textContent = audio ? "Chime on" : "No sound on this device";
    });
    function chime() {
      if (!audio) return;
      [880, 1318.5].forEach(function (f, i) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = f; o.type = "sine";
        g.gain.setValueAtTime(0.0001, audio.currentTime + i * 0.18);
        g.gain.exponentialRampToValueAtTime(0.35, audio.currentTime + i * 0.18 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + i * 0.18 + 0.5);
        o.connect(g).connect(audio.destination);
        o.start(audio.currentTime + i * 0.18); o.stop(audio.currentTime + i * 0.18 + 0.55);
      });
    }
    function showPaid(inv) {
      if (document.body.classList.contains("paid")) return;
      document.body.className = "paid";
      if (inv && inv.payerSymbol && inv.payerAmount) {
        document.getElementById("paid-with").textContent = "with " + inv.payerAmount + " " + inv.payerSymbol;
      }
      chime();
      if (navigator.vibrate) navigator.vibrate(200);
    }
    async function poll() {
      try {
        const r = await fetch("/api/invoices/" + encodeURIComponent(ID) + "/poll", { cache: "no-store" });
        if (r.ok) {
          const j = await r.json();
          if (j.paid) return showPaid(j.invoice);
          if (j.invoice && j.invoice.status === "expired") {
            document.body.className = "expired";
            document.getElementById("hint").textContent = "This price has expired. Create a new one.";
            return;
          }
        }
      } catch (_e) {}
      setTimeout(poll, 2500);
    }
    if (document.body.classList.contains("paid")) showPaid(null); else if (!document.body.classList.contains("expired")) poll();
  </script>
</body>
</html>`;
}
