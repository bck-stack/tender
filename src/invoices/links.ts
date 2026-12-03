import QRCode from "qrcode-svg";
import { formatFiat } from "../pricing/format.js";
import type { InvoiceRecord } from "./store.js";

export interface InvoiceShareLinks {
  payUrl: string;
  actionUrl: string;
  blinkUrl: string;
  qrSvgUrl: string;
  shareMessage: string;
}

export function buildInvoiceShareLinks(inv: InvoiceRecord, origin: string): InvoiceShareLinks {
  const payUrl = `${origin}/pay/${encodeURIComponent(inv.id)}`;
  const actionUrl = `${origin}/api/actions/pay/${encodeURIComponent(inv.id)}`;
  // The Solana Action URI for this invoice. Blink clients resolve it (and /pay links, through
  // /actions.json) to the same Action, so no third-party viewer is needed.
  const blinkUrl = `solana-action:${actionUrl}`;
  const qrSvgUrl = `${origin}/api/invoices/${encodeURIComponent(inv.id)}/qr.svg`;
  const shareMessage = `Pay ${formatFiat(inv.fiatAmount, inv.fiatCurrency)} for "${inv.description}" with any Solana token: ${payUrl}`;

  return { payUrl, actionUrl, blinkUrl, qrSvgUrl, shareMessage };
}

export function renderPaymentQrSvg(payUrl: string): string {
  const qr = new QRCode({
    content: payUrl,
    padding: 2,
    width: 220,
    height: 220,
    color: "#161a1d",
    background: "#ffffff",
    ecl: "M",
  });
  return qr.svg();
}
