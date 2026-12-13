import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatHumanDateUtc, formatPricedUtc, formatSettlement, formatTokenAmount } from "../pricing/format.js";
import { TENDER_SHARED_CSS, tenderBrandBar } from "./seller.js";
import { COPY_ADDR_CSS, COPY_ADDR_SCRIPT, shortAddress } from "./payer.js";

function esc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvCell(val: string | number | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function invoicesToCsv(invoices: InvoiceRecord[]): string {
  const header = [
    "id",
    "created_at",
    "status",
    "description",
    "fiat_amount",
    "fiat_currency",
    "settlement_asset",
    "settlement_amount",
    "historical_fiat_value",
    "paid_at",
    "tx_signature",
    "payer_symbol",
    "payer_amount",
  ].join(",");

  const rows = invoices.map((inv) =>
    [
      csvCell(inv.id),
      csvCell(inv.createdAt),
      csvCell(inv.status),
      csvCell(inv.description),
      csvCell(inv.fiatAmount),
      csvCell(inv.fiatCurrency),
      csvCell(inv.settlementAsset),
      csvCell(inv.settlementAmount),
      csvCell(inv.historicalFiatValue),
      csvCell(inv.paidAt),
      csvCell(inv.txSignature),
      csvCell(inv.payerSymbol),
      csvCell(inv.payerAmount),
    ].join(",")
  );
  return [header, ...rows].join("\n");
}

export function filterInvoicesByMonth(invoices: InvoiceRecord[], month: string): InvoiceRecord[] {
  const m = month.trim();
  if (!/^\d{4}-\d{2}$/.test(m)) return invoices;
  return invoices.filter((inv) => {
    const stamp = inv.paidAt || inv.createdAt || "";
    return stamp.startsWith(m);
  });
}

/** Totals above the table: paid count and what the seller received, per settlement asset. */
function renderStats(invoices: InvoiceRecord[]): string {
  const paid = invoices.filter((inv) => inv.status === "paid");
  const pending = invoices.filter((inv) => inv.status === "pending").length;
  const received = new Map<string, number>();
  for (const inv of paid) {
    received.set(inv.settlementAsset, (received.get(inv.settlementAsset) ?? 0) + inv.settlementAmount);
  }
  const receivedText = received.size
    ? Array.from(received, ([asset, sum]) => formatSettlement(sum, asset)).join(" · ")
    : "—";
  return `<div class="stats">
      <div class="stat"><span>Received</span><strong>${esc(receivedText)}</strong></div>
      <div class="stat"><span>Paid</span><strong>${paid.length}</strong></div>
      <div class="stat"><span>Waiting</span><strong>${pending}</strong></div>
      <div class="stat"><span>Links</span><strong>${invoices.length}</strong></div>
    </div>`;
}

export function renderDashboardPage(
  invoices: InvoiceRecord[],
  sellerFilter: string,
  monthFilter = "",
  defaultMonth = "",
  hideExpired = false
): string {
  const activeMonth = /^\d{4}-\d{2}$/.test(monthFilter.trim())
    ? monthFilter.trim()
    : defaultMonth || new Date().toISOString().slice(0, 7);
  const baseParams = new URLSearchParams();
  if (sellerFilter) baseParams.set("seller", sellerFilter);
  if (monthFilter.trim()) baseParams.set("month", monthFilter.trim());
  const exportHref = baseParams.toString()
    ? `/api/dashboard/export.csv?${baseParams.toString()}`
    : "/api/dashboard/export.csv";

  const monthParams = new URLSearchParams();
  if (sellerFilter) monthParams.set("seller", sellerFilter);
  monthParams.set("month", activeMonth);
  const downloadMonthHref = `/api/dashboard/export.csv?${monthParams.toString()}`;

  const visibleInvoices = hideExpired
    ? invoices.filter((inv) => inv.status !== "expired")
    : invoices;

  const rowsHtml = visibleInvoices
    .map((inv) => {
      const hist =
        inv.historicalFiatValue != null
          ? formatFiat(inv.historicalFiatValue, inv.fiatCurrency)
          : "—";
      const txCell = inv.txSignature
        ? `<a class="mono" style="white-space:nowrap;" href="https://explorer.solana.com/tx/${esc(inv.txSignature)}" target="_blank" rel="noreferrer">${esc(inv.txSignature.slice(0, 10))}…</a>`
        : "—";
      return `<tr>
        <td><a class="mono" href="/receipt/${esc(inv.id)}">${esc(inv.id)}</a></td>
        <td>${esc(inv.description)}</td>
        <td><span class="badge badge-${esc(inv.status)}">${esc(inv.status.toUpperCase())}</span></td>
        <td class="mono">${esc(formatFiat(inv.fiatAmount, inv.fiatCurrency))}<div class="hint">${esc(formatPricedUtc(inv.priceFetchedAt))}</div></td>
        <td class="mono">${esc(formatSettlement(inv.settlementAmount, inv.settlementAsset))}</td>
        <td class="mono">${esc(hist)}</td>
        <td style="white-space:nowrap;">${txCell}</td>
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Seller Dashboard — Tender</title>
  <style>
    ${TENDER_SHARED_CSS}
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }
    th { font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.03em; color: var(--muted); }
    .table-wrap { overflow-x: auto; }
    tbody tr:hover { background: #faf9f6; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 18px; }
    .stat { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px; }
    .stat span { display: block; font-size: 0.8rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; font-weight: 700; }
    .stat strong { display: block; margin-top: 4px; font-size: 1.45rem; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .sub .mono { font-size: 0.86rem; }
    .hide-exp { display: inline-flex; align-items: center; gap: 6px; font-size: 0.9rem; font-weight: 600; color: var(--muted); white-space: nowrap; padding: 0 4px; margin: 0; }
    .hide-exp input { width: auto; margin: 0; }
  </style>
</head>
<body>
  <div class="wrap" style="max-width:1000px;">
    ${tenderBrandBar([["/", "New payment link"]])}
    <header>
      <div>
        <h1>Seller dashboard</h1>
        <p class="sub">${sellerFilter ? `Payment links for <span class="mono">${esc(sellerFilter)}</span>` : "Enter the wallet you get paid to"}</p>
      </div>
      ${
        sellerFilter
          ? `<nav style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <a class="button" href="${esc(downloadMonthHref)}">Download this month (${esc(activeMonth)})</a>
        <a class="button secondary" href="${esc(exportHref)}">Export CSV</a>
      </nav>`
          : ""
      }
    </header>
    ${sellerFilter && invoices.length ? renderStats(invoices) : ""}

    <main>
      <section class="card">
        <form method="get" action="/dashboard" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;align-items:center;">
          <label for="seller-filter" style="position:absolute;left:-9999px;">Filter by seller Solana address</label>
          <input id="seller-filter" name="seller" type="text" value="${esc(sellerFilter)}" placeholder="Your Solana wallet address" style="flex:1;min-width:200px;" />
          <label for="month-filter" style="position:absolute;left:-9999px;">Filter by month (YYYY-MM)</label>
          <input id="month-filter" name="month" type="month" value="${esc(monthFilter)}" style="width:170px;" />
          <label class="hide-exp"><input id="hide-expired" name="hideExpired" type="checkbox" value="1"${hideExpired ? " checked" : ""} /> Hide expired</label>
          <button type="submit">Filter</button>
        </form>

        ${
          !sellerFilter
            ? `<div class="notice">Paste the Solana wallet you receive payments to and press Filter to see its payment links, what each payment was worth when it landed, and a CSV for your accounts. Payments on Solana are public, so anyone with the address can look it up on a block explorer too.</div>`
            : visibleInvoices.length === 0
            ? `<div class="notice">${invoices.length > 0 && hideExpired ? "No active or paid payment links match this filter (expired links are hidden)." : `No payment links for this wallet yet. <a href="/">Create your first payment link</a>.`}</div>`
            : `<div class="table-wrap"><table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Description</th>
                    <th>Status</th>
                    <th>Requested</th>
                    <th>Settlement</th>
                    <th>Value at payment</th>
                    <th>Solana Tx</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table></div>`
        }
      </section>
    </main>

    <footer>
      <span>Historical fiat valuations powered by CoinGecko API.</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>
</body>
</html>`;
}

export function renderReceiptPage(inv: InvoiceRecord): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Receipt ${esc(inv.id)} — Tender</title>
  <style>
    ${TENDER_SHARED_CSS}
    .wrap { max-width: 600px; }
    .receipt { padding: 0; overflow: hidden; }
    .receipt .top { text-align: center; padding: 30px 24px 24px; border-bottom: 1px dashed var(--field); }
    .receipt .top .tick { width: 52px; height: 52px; border-radius: 50%; background: var(--brand); color: #fff; display: grid; place-items: center; margin: 0 auto 12px; }
    .receipt .label { margin: 0; color: var(--muted); font-size: 0.95rem; }
    .receipt .total { margin: 2px 0 0; font-size: clamp(2.4rem, 9vw, 3.2rem); line-height: 1.1; font-weight: 800; letter-spacing: -0.035em; font-variant-numeric: tabular-nums; }
    .receipt .what { margin: 8px 0 0; font-size: 1.05rem; overflow-wrap: anywhere; }
    .receipt dl { margin: 0; padding: 8px 24px; }
    .receipt dl div { display: flex; justify-content: space-between; align-items: baseline; gap: 18px; padding: 11px 0; border-bottom: 1px solid var(--border); }
    .receipt dl div:last-child { border-bottom: 0; }
    .receipt dt { color: var(--muted); font-size: 0.92rem; flex: none; }
    .receipt dd { margin: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; min-width: 0; overflow-wrap: anywhere; }
    .receipt dd small { display: block; font-weight: 400; color: var(--muted); font-size: 0.8rem; }
    .receipt dd.addr { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 500; font-size: 0.84rem; display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; flex-wrap: wrap; }
    .receipt dd.addr .tx-link { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-weight: 600; font-size: 0.82rem; white-space: nowrap; }
    ${COPY_ADDR_CSS}
    .receipt .how { margin: 0; padding: 14px 24px 22px; font-size: 0.86rem; color: var(--muted); background: #faf9f6; border-top: 1px solid var(--border); }
    .receipt .cta { padding: 0 24px 24px; }
    @media print { .brandbar, footer, .no-print { display: none; } body { background: #fff; } .card { box-shadow: none; } }
  </style>
</head>
<body>
  <div class="wrap">
    ${tenderBrandBar([["/dashboard", "Dashboard"], ["/", "Create link"]])}
    <main>
      <section class="card receipt" aria-label="Payment receipt">
        <div class="top">
          ${
            inv.status === "paid"
              ? `<div class="tick" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>`
              : `<p style="margin:0 0 12px;"><span class="badge badge-${esc(inv.status)}">${esc(inv.status.toUpperCase())}</span></p>`
          }
          <h1 class="label">${inv.status === "paid" ? "Payment receipt" : "Payment request"}</h1>
          <p class="total">${esc(formatFiat(inv.fiatAmount, inv.fiatCurrency))}</p>
          <p class="what">${esc(inv.description)}</p>
        </div>
        <dl>
          ${
            inv.status === "paid"
              ? `<div><dt>Paid at</dt><dd>${esc(formatHumanDateUtc(inv.paidAt))}</dd></div>
          <div><dt>Paid with</dt><dd>${esc(formatTokenAmount(inv.payerAmount ?? inv.settlementAmount, inv.payerSymbol || inv.settlementAsset))}</dd></div>
          <div><dt>Seller received</dt><dd>${esc(formatSettlement(inv.settlementAmount, inv.settlementAsset))}</dd></div>
          <div><dt>Value at payment time</dt><dd>${esc(formatFiat(inv.historicalFiatValue ?? inv.fiatAmount, inv.fiatCurrency))}<small>Data by CoinGecko API</small></dd></div>`
              : `<div><dt>Seller receives</dt><dd>${esc(formatSettlement(inv.settlementAmount, inv.settlementAsset))}</dd></div>`
          }
          <div><dt>Requested</dt><dd>${esc(formatFiat(inv.fiatAmount, inv.fiatCurrency))}<small>${esc(formatPricedUtc(inv.priceFetchedAt))} · Data by CoinGecko API</small></dd></div>
          <div><dt>Seller</dt><dd class="addr" title="${esc(inv.sellerAddress)}"><span>${esc(shortAddress(inv.sellerAddress, 4, 4))}</span><button type="button" id="copy-seller-btn" class="copy-addr no-print" data-addr="${esc(inv.sellerAddress)}" aria-label="Copy full wallet address">Copy</button></dd></div>
          ${
            inv.status === "paid" && inv.txSignature
              ? `<div><dt>Solana transaction</dt><dd class="addr" title="${esc(inv.txSignature)}"><span>${esc(shortAddress(inv.txSignature, 8, 8))}</span><a class="tx-link" href="https://explorer.solana.com/tx/${esc(inv.txSignature)}" target="_blank" rel="noreferrer">View on Solana Explorer</a></dd></div>`
              : ""
          }
          <div><dt>Receipt number</dt><dd class="addr">${esc(inv.id)}</dd></div>
        </dl>
        ${
          inv.status === "paid"
            ? `<div class="cta no-print"><button type="button" class="secondary" onclick="window.print()" style="width:100%;">Print or save as PDF</button></div>`
            : inv.status === "pending"
              ? `<div class="cta"><a class="button" style="width:100%;" href="/pay/${esc(inv.id)}">Open payment link</a></div>`
              : ""
        }
        <p class="how">How settlement works: payer tokens are swapped on Jupiter inside the same transaction; Tender never holds your money.</p>
      </section>
    </main>

    <footer>
      <span>Created ${esc(formatHumanDateUtc(inv.createdAt))}</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
    </footer>
  </div>
  <script>
    ${COPY_ADDR_SCRIPT}
  </script>
</body>
</html>`;
}
