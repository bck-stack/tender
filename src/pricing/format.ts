import { captureError } from "../observability.js";

/** Single source of truth for the default currencies shown in the seller form and /api/currencies fallback. */
export const DEFAULT_CURRENCIES: ReadonlyArray<{ code: string; label: string }> = [
  { code: "USD", label: "USD — US Dollar" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "CAD", label: "CAD — Canadian Dollar" },
  { code: "AUD", label: "AUD — Australian Dollar" },
  { code: "MYR", label: "MYR — Malaysian Ringgit" },
  { code: "NGN", label: "NGN — Nigerian Naira" },
  { code: "PHP", label: "PHP — Philippine Peso" },
  { code: "JPY", label: "JPY — Japanese Yen" },
  { code: "CHF", label: "CHF — Swiss Franc" },
  { code: "SGD", label: "SGD — Singapore Dollar" },
  { code: "BRL", label: "BRL — Brazilian Real" },
  { code: "INR", label: "INR — Indian Rupee" },
];

export const DEFAULT_CURRENCY_CODES: readonly string[] = DEFAULT_CURRENCIES.map((c) => c.code);

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "CA$",
  AUD: "A$",
  MYR: "RM",
  NGN: "₦",
  PHP: "₱",
  JPY: "¥",
  CHF: "CHF ",
  SGD: "S$",
  BRL: "R$",
  INR: "₹",
  MXN: "MX$",
  KRW: "₩",
  ZAR: "R",
  AED: "AED ",
};

/** ISO 3166-1 region -> ISO 4217 currency code table (fallback: USD). */
export const REGION_TO_CURRENCY: Record<string, string> = {
  AD: "EUR", AT: "EUR", BE: "EUR", CY: "EUR", DE: "EUR", EE: "EUR", ES: "EUR",
  FI: "EUR", FR: "EUR", GR: "EUR", HR: "EUR", IE: "EUR", IT: "EUR", LT: "EUR",
  LU: "EUR", LV: "EUR", MC: "EUR", MT: "EUR", NL: "EUR", PT: "EUR", SI: "EUR",
  SK: "EUR", SM: "EUR", VA: "EUR",
  US: "USD", PR: "USD", EC: "USD", SV: "USD", PA: "USD",
  GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD", CH: "CHF", LI: "CHF",
  JP: "JPY", KR: "KRW", CN: "CNY", HK: "HKD", TW: "TWD", SG: "SGD",
  MY: "MYR", PH: "PHP", ID: "IDR", TH: "THB", VN: "VND", IN: "INR",
  PK: "PKR", BD: "BDT", LK: "LKR", AE: "AED", SA: "SAR", QA: "QAR",
  KW: "KWD", BH: "BHD", IL: "ILS", ZA: "ZAR", NG: "NGN", KE: "KES",
  EG: "EGP", MA: "MAD", GH: "GHS", BR: "BRL", MX: "MXN", AR: "ARS",
  CL: "CLP", CO: "COP", PE: "PEN", SE: "SEK", NO: "NOK", DK: "DKK",
  PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", UA: "UAH",
};

/** Derive currency generically from browser locale via Intl.Locale region; fallback to USD. */
export function detectCurrencyFromLocale(localeTag: string | null | undefined): string {
  try {
    const tag = (localeTag || "en-US").trim();
    const cuMatch = tag.match(/-u-(?:[a-z0-9-]+-)*cu-([a-z]{3})(?:-|$)/i);
    if (cuMatch) return cuMatch[1].toUpperCase();
    const region = new Intl.Locale(tag).maximize().region;
    return (region && REGION_TO_CURRENCY[region]) || "USD";
  } catch (caught) {
    captureError(caught, "pricing/format.ts:46", "warning");
    return "USD";
  }
}

export function formatFiat(amount: number, currency: string): string {
  const code = currency.trim().toUpperCase();
  const sym = CURRENCY_SYMBOLS[code] ?? `${code} `;
  const fixed = amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sym}${fixed}`;
}

export function formatSettlement(amount: number, asset: string): string {
  // Sub-cent amounts keep their real digits: a ₱0.50 invoice settles 0.007811 USDC, not "0.01".
  const abs = Math.abs(amount);
  const fixed = amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: abs > 0 && abs < 0.01 ? 6 : 2,
  });
  return `${fixed} ${asset.trim().toUpperCase()}`;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatPricedUtc(iso: string | null | undefined): string {
  if (!iso) return "Priced recently";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Priced recently";
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `Priced ${hh}:${mm} UTC`;
}

export function formatHumanDateUtc(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}, ${hh}:${mm} UTC`;
}

export function formatTokenAmount(amount: number, symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  if (upper === "USDC" || upper === "EURC") {
    return formatSettlement(amount, upper);
  }
  const abs = Math.abs(amount);
  // Tiny amounts keep four significant digits: 0.0000612 SOL, not "0.00006".
  if (abs > 0 && abs < 0.001) {
    return `${amount.toLocaleString("en-US", { maximumSignificantDigits: 4 })} ${symbol}`;
  }
  const digits = abs >= 1000 ? 0 : abs >= 1 ? 3 : 5;
  return `${amount.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })} ${symbol}`;
}
