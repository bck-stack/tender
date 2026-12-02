const CURRENCY_SYMBOLS: Record<string, string> = {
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
  const fixed = amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${fixed} ${asset.trim().toUpperCase()}`;
}

export function formatTokenAmount(amount: number, symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  if (upper === "USDC" || upper === "EURC") {
    return formatSettlement(amount, upper);
  }
  const abs = Math.abs(amount);
  const digits = abs >= 1000 ? 0 : abs >= 1 ? 3 : 5;
  return `${amount.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })} ${symbol}`;
}
