import { CoinGeckoPricingClient, PricingError, type FetchedData } from "../coingecko/client.js";

export type SettlementAsset = "USDC" | "EURC";

export const SETTLEMENT_MINTS: Record<SettlementAsset, { mint: string; coinId: string; decimals: number }> = {
  USDC: {
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    coinId: "usd-coin",
    decimals: 6,
  },
  EURC: {
    mint: "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr",
    coinId: "euro-coin",
    decimals: 6,
  },
};

/**
 * Stablecoins issued by a regulated company keep mint and freeze authority on purpose (the
 * issuer mints against deposits and must be able to freeze by law). For them an active
 * authority is not a sign of a risky token, so it is not reported as a warning.
 */
export const ISSUER_MANAGED_STABLECOINS: ReadonlySet<string> = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC (Circle)
  "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr", // EURC (Circle)
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT (Tether)
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD (Paxos)
]);

export interface FiatToSettlementQuote {
  fiatAmount: number;
  fiatCurrency: string;
  settlementAsset: SettlementAsset;
  settlementAmount: number;
  usdAmount: number;
  fiatPerSettlementUnit: number;
  sourceUrl: string;
  fetchedAt: string;
}

export interface TokenLiquidityAssessment {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  priceUsd: number;
  requiredTokenAmount: number;
  totalPoolReserveUsd: number;
  topPoolReserveUsd: number;
  estimatedImpactPct: number;
  status: "can_pay" | "market_too_thin" | "no_pools";
  statusMessage: string;
  securityWarnings: string[];
  sourceUrls: string[];
  fetchedAt: string;
}

const STALE_MS = 3_600_000;

export async function convertFiatToSettlement(params: {
  client: CoinGeckoPricingClient;
  fiatAmount: number;
  fiatCurrency: string;
  settlementAsset?: SettlementAsset;
  nowMs?: number;
}): Promise<FiatToSettlementQuote> {
  const fiatCurrency = params.fiatCurrency.trim().toLowerCase();
  const asset = params.settlementAsset || "USDC";
  if (!(params.fiatAmount > 0)) {
    throw new PricingError("Invoice amount must be greater than zero.", "API_ERROR");
  }

  const supported = await params.client.getSupportedVsCurrencies();
  if (!supported.value.includes(fiatCurrency)) {
    throw new PricingError(`Unsupported currency: ${fiatCurrency.toUpperCase()}`, "UNSUPPORTED_CURRENCY");
  }

  const coinId = SETTLEMENT_MINTS[asset].coinId;
  const priceRes = await params.client.getSimplePrice([coinId], [fiatCurrency, "usd"]);
  const fetchedMs = Date.parse(priceRes.fetchedAt);
  const nowMs = params.nowMs ?? Date.now();
  if (Number.isFinite(fetchedMs) && nowMs - fetchedMs > STALE_MS) {
    throw new PricingError("CoinGecko fiat rate is stale.", "STALE_PRICE");
  }

  const row = priceRes.value[coinId];
  const lastUpdatedAt = row?.last_updated_at;
  if (typeof lastUpdatedAt === "number" && nowMs - lastUpdatedAt * 1000 > STALE_MS) {
    throw new PricingError("CoinGecko price timestamp is stale (>1h old).", "STALE_PRICE");
  }

  const rate = row?.[fiatCurrency];
  const usdRate = row?.usd ?? 1.0;
  if (!rate || !Number.isFinite(rate) || rate <= 0) {
    throw new PricingError(`Missing ${fiatCurrency.toUpperCase()} rate for ${asset}.`, "UNSUPPORTED_CURRENCY");
  }

  const settlementAmount = Number((params.fiatAmount / rate).toFixed(6));
  // Not rounded to cents: the swap price guard divides by it, and a ₱0.50 link (0.0078 USD)
  // stored as 0.01 made every token look 28% off the CoinGecko price.
  const usdAmount = Number((settlementAmount * usdRate).toFixed(6));

  return {
    fiatAmount: params.fiatAmount,
    fiatCurrency: fiatCurrency.toUpperCase(),
    settlementAsset: asset,
    settlementAmount,
    usdAmount,
    fiatPerSettlementUnit: rate,
    sourceUrl: priceRes.url,
    fetchedAt: priceRes.fetchedAt,
  };
}

export async function assessPayerToken(params: {
  client: CoinGeckoPricingClient;
  mint: string;
  settlementUsdAmount: number;
  settlementMint?: string;
  /** Exact amount of the settlement token the seller receives; paying in that token needs exactly this. */
  settlementAmount?: number;
  fiatLabel?: string;
  maxImpactPct?: number;
}): Promise<TokenLiquidityAssessment> {
  const maxImpactPct = params.maxImpactPct ?? 3.0;
  const targetMint = params.settlementMint || SETTLEMENT_MINTS.USDC.mint;

  const [tokenRes, poolsRes, infoRes, listedRes] = await Promise.all([
    params.client.getOnchainToken(params.mint),
    params.client.getOnchainTokenPools(params.mint),
    params.client.getOnchainTokenInfo(params.mint).catch(() => null),
    params.client.getSolanaTokenPrice(params.mint).catch(() => null),
  ]);

  const attrs = tokenRes.value.data.attributes;
  // Prefer CoinGecko's aggregated market price. The on-chain price is a reserve-weighted mix of
  // every pool, and spam pools with fake reserves skew it: on 5 Dec "MONERO / SOL" pools claiming
  // $1.7B put SOL at $55.34 while CoinGecko and the SOL/USDC pool said $53.90 and $53.70, so the
  // swap price guard refused every SOL payment. Long-tail tokens CoinGecko does not list yet keep
  // the on-chain price.
  const listedUsd = Number(listedRes?.value?.[params.mint]?.usd ?? listedRes?.value?.[params.mint.toLowerCase()]?.usd ?? 0);
  const priceUsd = Number.isFinite(listedUsd) && listedUsd > 0 ? listedUsd : Number(attrs.price_usd || 0);
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
    throw new PricingError(`No live USD price available for ${attrs.symbol || params.mint}.`, "NO_POOLS");
  }

  const securityWarnings: string[] = [];
  const infoAttrs = ISSUER_MANAGED_STABLECOINS.has(params.mint) ? undefined : infoRes?.value.data.attributes;
  if (infoAttrs?.mint_authority && infoAttrs.mint_authority !== "no" && infoAttrs.mint_authority !== "false") {
    securityWarnings.push("Mint authority is still active.");
  }
  if (infoAttrs?.freeze_authority && infoAttrs.freeze_authority !== "no" && infoAttrs.freeze_authority !== "false") {
    securityWarnings.push("Freeze authority is active.");
  }

  // Direct settlement token needs no DEX swap liquidity check
  if (params.mint === targetMint) {
    return {
      mint: params.mint,
      symbol: attrs.symbol || "USDC",
      name: attrs.name || "USD Coin",
      decimals: attrs.decimals ?? 6,
      priceUsd,
      // Paying in the settlement token itself is a direct transfer of exactly the invoice
      // amount; repricing it at the market rate (USDC at $0.9978) would ask for more.
      requiredTokenAmount:
        params.settlementAmount != null
          ? params.settlementAmount
          : Number((params.settlementUsdAmount / priceUsd).toFixed(6)),
      totalPoolReserveUsd: Number(attrs.total_reserve_in_usd || 0),
      topPoolReserveUsd: Number(poolsRes.value.data?.[0]?.attributes.reserve_in_usd || 0),
      estimatedImpactPct: 0,
      status: "can_pay",
      statusMessage: "Direct stablecoin transfer (no swap needed).",
      securityWarnings,
      sourceUrls: [tokenRes.url, poolsRes.url],
      fetchedAt: tokenRes.fetchedAt,
    };
  }

  const pools = poolsRes.value.data || [];
  if (pools.length === 0) {
    return {
      mint: params.mint,
      symbol: attrs.symbol || params.mint.slice(0, 6),
      name: attrs.name || "Unknown Token",
      decimals: attrs.decimals ?? 6,
      priceUsd,
      requiredTokenAmount: Number((params.settlementUsdAmount / priceUsd).toFixed(6)),
      totalPoolReserveUsd: 0,
      topPoolReserveUsd: 0,
      estimatedImpactPct: 100,
      status: "no_pools",
      statusMessage: `No active Solana DEX pools found for ${attrs.symbol || "this token"}. Pick another token.`,
      securityWarnings,
      sourceUrls: [tokenRes.url, poolsRes.url],
      fetchedAt: tokenRes.fetchedAt,
    };
  }

  const reserves = pools.map((p) => Number(p.attributes.reserve_in_usd || 0)).filter(Number.isFinite);
  const topPoolReserveUsd = reserves.length ? Math.max(...reserves) : 0;
  const totalPoolReserveUsd = Math.max(
    Number(attrs.total_reserve_in_usd || 0),
    reserves.reduce((a, b) => a + b, 0)
  );

  // Constant-product AMM impact approximation on top pool (~2 * trade / reserve)
  const effectiveReserve = topPoolReserveUsd > 0 ? topPoolReserveUsd : totalPoolReserveUsd;
  const estimatedImpactPct =
    effectiveReserve > 0
      ? Math.min(99, Number((((params.settlementUsdAmount * 2) / effectiveReserve) * 100).toFixed(2)))
      : 99;

  const thin = effectiveReserve < params.settlementUsdAmount * 10 || estimatedImpactPct > maxImpactPct;
  const requiredTokenAmount = Number((params.settlementUsdAmount / priceUsd).toFixed(6));
  const fiatStr = params.fiatLabel || `$${params.settlementUsdAmount.toFixed(2)}`;

  return {
    mint: params.mint,
    symbol: attrs.symbol,
    name: attrs.name,
    decimals: attrs.decimals ?? 6,
    priceUsd,
    requiredTokenAmount,
    totalPoolReserveUsd,
    topPoolReserveUsd,
    estimatedImpactPct,
    status: thin ? "market_too_thin" : "can_pay",
    statusMessage: thin
      ? `This token's market is too thin to pay ${fiatStr} without losing about ${Math.max(1, Math.round(estimatedImpactPct))}%. Pick another token.`
      : `Ready to pay (~${estimatedImpactPct}% estimated pool impact).`,
    securityWarnings,
    sourceUrls: [tokenRes.url, poolsRes.url, ...(infoRes ? [infoRes.url] : []), ...(listedUsd > 0 && listedRes ? [listedRes.url] : [])],
    fetchedAt: tokenRes.fetchedAt,
  };
}
