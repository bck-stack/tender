import type { InvoiceRecord } from "../invoices/store.js";
import { formatFiat, formatHumanDateUtc, formatPricedUtc, formatSettlement, formatTokenAmount } from "../pricing/format.js";
import { TENDER_SHARED_CSS } from "./seller.js";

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

export function renderDashboardPage(
  invoices: InvoiceRecord[],
  sellerFilter: string,
  monthFilter = "",
  defaultMonth = ""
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

  const rowsHtml = invoices
    .map((inv) => {
      const hist =
        inv.historicalFiatValue != null
          ? formatFiat(inv.historicalFiatValue, inv.fiatCurrency)
          : "—";
      const txCell = inv.txSignature
        ? `<a class="mono" href="https://explorer.solana.com/tx/${esc(inv.txSignature)}" target="_blank" rel="noreferrer">${esc(inv.txSignature.slice(0, 10))}...</a>`
        : "—";
      return `<tr>
        <td><a class="mono" href="/receipt/${esc(inv.id)}">${esc(inv.id)}</a></td>
        <td>${esc(inv.description)}</td>
        <td><span class="badge badge-${esc(inv.status)}">${esc(inv.status.toUpperCase())}</span></td>
        <td class="mono">${esc(formatFiat(inv.fiatAmount, inv.fiatCurrency))}<div class="hint">${esc(formatPricedUtc(inv.priceFetchedAt))}</div></td>
        <td class="mono">${esc(formatSettlement(inv.settlementAmount, inv.settlementAsset))}</td>
        <td class="mono">${esc(hist)}</td>
        <td>${txCell}</td>
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Seller Dashboard — Tender</title>
  <style>
    ${TENDER_SHARED_CSS}
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }
    th { font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.03em; color: var(--muted); }
    .table-wrap { overflow-x: auto; }
  </style>
</head>
<body>
  <div class="wrap" style="max-width:960px;">
    <header>
      <div>
        <h1>Seller dashboard</h1>
        <p class="sub">${sellerFilter ? `Payment links for ${esc(sellerFilter)}` : "Enter the wallet you get paid to"}</p>
      </div>
      <nav style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
        <a href="/">New payment link</a>
        ${
          sellerFilter
            ? `<a class="badge badge-paid" style="padding:7px 12px;text-decoration:none;" href="${esc(downloadMonthHref)}">Download this month (${esc(activeMonth)})</a>
        <a class="mono" href="${esc(exportHref)}">Export CSV</a>`
            : ""
        }
      </nav>
    </header>

    <main>
      <section class="card">
        <form method="get" action="/dashboard" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
          <label for="seller-filter" style="position:absolute;left:-9999px;">Filter by seller Solana address</label>
          <input id="seller-filter" name="seller" type="text" value="${esc(sellerFilter)}" placeholder="Your Solana wallet address" style="flex:1;min-width:200px;" />
          <label for="month-filter" style="position:absolute;left:-9999px;">Filter by month (YYYY-MM)</label>
          <input id="month-filter" name="month" type="month" value="${esc(monthFilter)}" style="width:170px;" />
          <button type="submit">Filter</button>
        </form>

        ${
          !sellerFilter
            ? `<div class="notice">Paste the Solana wallet you receive payments to and press Filter to see its payment links, what each payment was worth when it landed, and a CSV for your accounts. Payments on Solana are public, so anyone with the address can look it up on a block explorer too.</div>`
            : invoices.length === 0
            ? `<div class="notice">No payment links for this wallet yet. <a href="/">Create your first payment link</a>.</div>`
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
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Receipt ${esc(inv.id)} — Tender</title>
  <style>${TENDER_SHARED_CSS}</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Payment receipt</h1>
        <p class="sub mono">${esc(inv.id)}</p>
      </div>
      <nav style="display:flex;gap:14px;">
        <a href="/dashboard">Dashboard</a>
        <a href="/">Create link</a>
      </nav>
    </header>

    <main>
      <section class="card">
        <p><span class="badge badge-${esc(inv.status)}">${esc(inv.status.toUpperCase())}</span></p>
        <h2 style="margin:8px 0;">${esc(inv.description)}</h2>
        <p class="mono">Requested: <strong>${esc(formatFiat(inv.fiatAmount, inv.fiatCurrency))}</strong> <span class="hint">(${esc(formatPricedUtc(inv.priceFetchedAt))} · Data by CoinGecko API)</span></p>
        <p class="mono">Settlement: <strong>${esc(formatSettlement(inv.settlementAmount, inv.settlementAsset))}</strong></p>
        <p class="mono">Seller: ${esc(inv.sellerAddress)}</p>
        <div class="notice" style="margin:12px 0;">How settlement works: payer tokens are swapped on Jupiter inside the same transaction; Tender never holds your money.</div>
        ${
          inv.status === "paid"
            ? `<hr style="border:0;border-top:1px solid var(--border);margin:14px 0;" />
               <p class="mono">Paid at: ${esc(formatHumanDateUtc(inv.paidAt))}</p>
               <p class="mono">Paid with: ${esc(formatTokenAmount(inv.payerAmount ?? inv.settlementAmount, inv.payerSymbol || inv.settlementAsset))}</p>
               <p class="mono">Historical value at payment time: ${esc(formatFiat(inv.historicalFiatValue ?? inv.fiatAmount, inv.fiatCurrency))} <span class="hint">(Data by CoinGecko API)</span></p>
               <p class="mono">Solana signature: <a href="https://explorer.solana.com/tx/${esc(inv.txSignature || "")}" target="_blank" rel="noreferrer">${esc(inv.txSignature || "")}</a></p>`
            : `<p><a href="/pay/${esc(inv.id)}">Open payment link</a></p>`
        }
      </section>
    </main>

    <footer>
      <span>Data by CoinGecko API</span>
      <span class="mono">Created ${esc(formatHumanDateUtc(inv.createdAt))}</span>
    </footer>
  </div>
</body>
</html>`;
}
