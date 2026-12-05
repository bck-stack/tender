import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CoinGeckoPricingClient, PricingError } from "../src/coingecko/client.js";
import { assessPayerToken, convertFiatToSettlement, SETTLEMENT_MINTS, type SettlementAsset } from "../src/pricing/converter.js";
import { formatFiat, formatSettlement, formatTokenAmount } from "../src/pricing/format.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");

function loadFixtureBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

const FIAT_FIXTURE = loadFixtureBody("fiat_8_currencies.json") as Record<string, Record<string, number>>;
const SUPPORTED_FIXTURE = loadFixtureBody("supported_vs_currencies.json") as string[];
const RECORDED_NOW = Date.parse("2026-12-02T18:25:00Z");

function makeFixtureClient(overrides: Record<string, unknown> = {}) {
  const fetchFn: typeof fetch = async (input) => {
    const url = String(input);
    for (const [needle, payload] of Object.entries(overrides)) {
      if (url.includes(needle)) {
        return new Response(JSON.stringify(payload), { status: 200 });
      }
    }
    if (url.includes("/simple/supported_vs_currencies")) {
      return new Response(JSON.stringify(SUPPORTED_FIXTURE), { status: 200 });
    }
    if (url.includes("/simple/price")) {
      return new Response(JSON.stringify(FIAT_FIXTURE), { status: 200 });
    }
    const tokenMatch = url.match(/\/tokens\/([^/]+)(\/(pools|info))?/);
    if (tokenMatch) {
      const mint = tokenMatch[1];
      const suffix = tokenMatch[3] ? `_${tokenMatch[3]}` : "";
      const map: Record<string, string> = {
        [SETTLEMENT_MINTS.USDC.mint]: "token_usdc",
        So11111111111111111111111111111111111111112: "token_sol",
        JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: "token_jup",
        DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: "token_bonk",
      };
      const base = map[mint];
      if (base) {
        return new Response(JSON.stringify(loadFixtureBody(`${base}${suffix}.json`)), { status: 200 });
      }
      if (url.includes("mint_micro")) {
        return new Response(JSON.stringify(loadFixtureBody(`token_micro${suffix}.json`)), { status: 200 });
      }
      if (url.includes("mint_buffett")) {
        return new Response(JSON.stringify(loadFixtureBody(`token_buffett${suffix}.json`)), { status: 200 });
      }
    }
    return new Response("not found", { status: 404 });
  };
  return new CoinGeckoPricingClient({ mode: "pro", apiKey: "test-key", fetchFn });
}

describe("Pricing matrix (8 fiat x USDC/EURC)", () => {
  const currencies = ["usd", "eur", "gbp", "cad", "aud", "myr", "ngn", "php"] as const;
  const assets: SettlementAsset[] = ["USDC", "EURC"];

  for (const asset of assets) {
    const coinId = SETTLEMENT_MINTS[asset].coinId;
    for (const cur of currencies) {
      it(`converts 250 ${cur.toUpperCase()} to ${asset} using CoinGecko rate`, async () => {
        const client = makeFixtureClient();
        const quote = await convertFiatToSettlement({
          client,
          fiatAmount: 250,
          fiatCurrency: cur,
          settlementAsset: asset,
          nowMs: RECORDED_NOW,
        });
        const expected = Number((250 / FIAT_FIXTURE[coinId][cur]).toFixed(6));
        expect(quote.fiatCurrency).toBe(cur.toUpperCase());
        expect(quote.settlementAsset).toBe(asset);
        expect(quote.settlementAmount).toBe(expected);
        expect(quote.usdAmount).toBeGreaterThan(0);
      });
    }
  }
});

describe("Sub-cent links", () => {
  it("keeps the USD value of a ₱0.50 link unrounded, so the swap price guard compares like with like", async () => {
    const quote = await convertFiatToSettlement({
      client: makeFixtureClient(),
      fiatAmount: 0.5,
      fiatCurrency: "php",
      settlementAsset: "USDC",
      nowMs: RECORDED_NOW,
    });
    expect(quote.usdAmount).toBeLessThan(0.01);
    expect(quote.usdAmount / quote.settlementAmount).toBeCloseTo(FIAT_FIXTURE["usd-coin"].usd, 4);
  });
});

describe("Reference price for the swap guard", () => {
  const SOL = "So11111111111111111111111111111111111111112";

  it("uses CoinGecko's aggregated token price, not an on-chain price skewed by spam pools", async () => {
    // The on-chain fixture says $72.14; CoinGecko's aggregated price for the same mint says $70.00.
    const client = makeFixtureClient({ "/simple/token_price/solana": { [SOL]: { usd: 70 } } });
    const res = await assessPayerToken({ client, mint: SOL, settlementUsdAmount: 10 });
    expect(res.priceUsd).toBe(70);
    expect(res.sourceUrls.some((u) => u.includes("/simple/token_price/solana"))).toBe(true);
  });

  it("falls back to the on-chain price for a token CoinGecko does not list", async () => {
    const client = makeFixtureClient({ "/simple/token_price/solana": {} });
    const res = await assessPayerToken({ client, mint: SOL, settlementUsdAmount: 10 });
    expect(res.priceUsd).toBeCloseTo(72.135473063, 6);
  });
});

describe("Currency and token display formatters", () => {
  const fiatCases: Array<[number, string, string]> = [
    [120, "EUR", "€120.00"],
    [9.5, "USD", "$9.50"],
    [1000, "GBP", "£1,000.00"],
    [45, "CAD", "CA$45.00"],
    [55, "AUD", "A$55.00"],
    [200, "MYR", "RM200.00"],
    [15000, "NGN", "₦15,000.00"],
    [3250, "PHP", "₱3,250.00"],
    [10000, "JPY", "¥10,000.00"],
    [99.9, "CHF", "CHF 99.90"],
    [75, "BRL", "R$75.00"],
    [500, "INR", "₹500.00"],
    [80, "SEK", "SEK 80.00"],
  ];

  for (const [amount, code, expected] of fiatCases) {
    it(`formats ${amount} ${code} as ${expected}`, () => {
      expect(formatFiat(amount, code)).toBe(expected);
    });
  }

  it("formats USDC and EURC settlement values with 2 decimals", () => {
    expect(formatSettlement(130.1543, "usdc")).toBe("130.15 USDC");
    expect(formatSettlement(1200, "eurc")).toBe("1,200.00 EURC");
  });

  it("formats token amounts cleanly across magnitudes", () => {
    expect(formatTokenAmount(130.1511, "USDC")).toBe("130.15 USDC");
    expect(formatTokenAmount(4812330.44, "BONK")).toBe("4,812,330 BONK");
    expect(formatTokenAmount(22.751376, "JUP")).toBe("22.751 JUP");
    expect(formatTokenAmount(0.074398, "SOL")).toBe("0.0744 SOL");
    expect(formatTokenAmount(0.0000612345678, "SOL")).toBe("0.00006123 SOL");
  });
});

describe("Pricing safety & boundary checks", () => {
  it("rejects zero and negative invoice amounts", async () => {
    const client = makeFixtureClient();
    await expect(convertFiatToSettlement({ client, fiatAmount: 0, fiatCurrency: "EUR" })).rejects.toThrow(PricingError);
    await expect(convertFiatToSettlement({ client, fiatAmount: -10, fiatCurrency: "USD" })).rejects.toThrow(PricingError);
  });

  it("rejects unsupported currency codes", async () => {
    const client = makeFixtureClient();
    await expect(convertFiatToSettlement({ client, fiatAmount: 100, fiatCurrency: "ZZZ" })).rejects.toMatchObject({
      code: "UNSUPPORTED_CURRENCY",
    });
  });

  it("rejects prices missing requested fiat key on coin row", async () => {
    const client = makeFixtureClient({
      "/simple/price": { "usd-coin": { usd: 1.0 } },
    });
    await expect(convertFiatToSettlement({ client, fiatAmount: 100, fiatCurrency: "EUR", nowMs: RECORDED_NOW })).rejects.toMatchObject({
      code: "UNSUPPORTED_CURRENCY",
    });
  });

  it("rejects stale last_updated_at timestamps (>1h old)", async () => {
    const staleUnix = Math.floor((RECORDED_NOW - 3_700_000) / 1000);
    const client = makeFixtureClient({
      "/simple/price": {
        "usd-coin": { eur: 0.92, usd: 1.0, last_updated_at: staleUnix },
      },
    });
    await expect(convertFiatToSettlement({ client, fiatAmount: 50, fiatCurrency: "EUR", nowMs: RECORDED_NOW })).rejects.toMatchObject({
      code: "STALE_PRICE",
    });
  });

  it("accepts fresh last_updated_at timestamps (<1h old)", async () => {
    const freshUnix = Math.floor((RECORDED_NOW - 30_000) / 1000);
    const client = makeFixtureClient({
      "/simple/price": {
        "usd-coin": { eur: 0.92, usd: 1.0, last_updated_at: freshUnix },
      },
    });
    const res = await convertFiatToSettlement({ client, fiatAmount: 92, fiatCurrency: "EUR", nowMs: RECORDED_NOW });
    expect(res.settlementAmount).toBe(100);
  });
});

describe("Token liquidity & security classification matrix", () => {
  it("allows direct USDC settlement with zero impact", async () => {
    const client = makeFixtureClient();
    const res = await assessPayerToken({ client, mint: SETTLEMENT_MINTS.USDC.mint, settlementUsdAmount: 120 });
    expect(res.status).toBe("can_pay");
    expect(res.estimatedImpactPct).toBe(0);
  });

  it("marks SOL, JUP, and BONK liquid for a $50 invoice", async () => {
    const client = makeFixtureClient();
    for (const mint of [
      "So11111111111111111111111111111111111111112",
      "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
      "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    ]) {
      const res = await assessPayerToken({ client, mint, settlementUsdAmount: 50 });
      expect(res.status).toBe("can_pay");
    }
  });

  it("flags microcap token liquidity relative to invoice size", async () => {
    const client = makeFixtureClient();
    const resLarge = await assessPayerToken({ client, mint: "mint_micro", settlementUsdAmount: 50000 });
    expect(resLarge.status).toBe("market_too_thin");
  });

  it("flags tokens with zero DEX pools as no_pools", async () => {
    const client = makeFixtureClient({
      "/tokens/mint_nopools/pools": { data: [] },
      "/tokens/mint_nopools": {
        data: { attributes: { symbol: "DEAD", name: "Dead Token", decimals: 6, price_usd: "0.05", total_reserve_in_usd: "0" } },
      },
    });
    const res = await assessPayerToken({ client, mint: "mint_nopools", settlementUsdAmount: 10 });
    expect(res.status).toBe("no_pools");
    expect(res.estimatedImpactPct).toBe(100);
  });

  it("throws NO_POOLS when token price_usd is zero or null", async () => {
    const client = makeFixtureClient({
      "/tokens/mint_zero/pools": { data: [] },
      "/tokens/mint_zero": { data: { attributes: { symbol: "ZERO", name: "Zero Token", decimals: 6, price_usd: null } } },
    });
    await expect(assessPayerToken({ client, mint: "mint_zero", settlementUsdAmount: 10 })).rejects.toMatchObject({
      code: "NO_POOLS",
    });
  });

  it("captures mint and freeze authority warnings from info endpoint", async () => {
    const client = makeFixtureClient({
      "/tokens/mint_risky/info": { data: { attributes: { mint_authority: "yes", freeze_authority: "yes" } } },
      "/tokens/mint_risky/pools": loadFixtureBody("token_jup_pools.json"),
      "/tokens/mint_risky": loadFixtureBody("token_jup.json"),
    });
    const res = await assessPayerToken({ client, mint: "mint_risky", settlementUsdAmount: 20 });
    expect(res.securityWarnings.length).toBe(2);
    expect(res.securityWarnings[0]).toContain("Mint authority");
    expect(res.securityWarnings[1]).toContain("Freeze authority");
  });

  it("does not flag issuer-managed stablecoins (USDC, USDT) whose issuer keeps mint and freeze authority", async () => {
    for (const mint of ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]) {
      const client = makeFixtureClient({
        [`/tokens/${mint}/info`]: { data: { attributes: { mint_authority: "yes", freeze_authority: "yes" } } },
        [`/tokens/${mint}/pools`]: loadFixtureBody("token_jup_pools.json"),
        [`/tokens/${mint}`]: loadFixtureBody("token_jup.json"),
      });
      const res = await assessPayerToken({ client, mint, settlementUsdAmount: 20 });
      expect(res.securityWarnings).toEqual([]);
    }
  });
});

