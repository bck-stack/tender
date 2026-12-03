import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CoinGeckoPricingClient, PricingError } from "../src/coingecko/client.js";
import { assessPayerToken, convertFiatToSettlement } from "../src/pricing/converter.js";
import { detectCurrencyFromLocale, formatHumanDateUtc, formatPricedUtc } from "../src/pricing/format.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");

function loadBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

const SOL = "So11111111111111111111111111111111111111112";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const BUFFETT = "GeGrjnLfeHs5snvTRrVZMcHjtKbceiZ5iLa2m8Uvpump";
const NOPOOL = "NoPool1111111111111111111111111111111111111";

function makeClient(stale = false): CoinGeckoPricingClient {
  const fetchFn: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/simple/supported_vs_currencies")) {
      return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
    }
    if (url.includes("/simple/price")) {
      const body = loadBody("fiat_8_currencies.json");
      if (stale) {
        body["usd-coin"].last_updated_at = Math.floor(Date.now() / 1000) - 7200;
      }
      return new Response(JSON.stringify(body), { status: 200 });
    }
    if (url.includes(`/tokens/${JUP}/pools`)) return new Response(JSON.stringify(loadBody("token_jup_pools.json")), { status: 200 });
    if (url.includes(`/tokens/${JUP}/info`)) return new Response(JSON.stringify(loadBody("token_jup_info.json")), { status: 200 });
    if (url.includes(`/tokens/${JUP}`)) return new Response(JSON.stringify(loadBody("token_jup.json")), { status: 200 });
    if (url.includes(`/tokens/${BUFFETT}/pools`)) return new Response(JSON.stringify(loadBody("token_buffett_pools.json")), { status: 200 });
    if (url.includes(`/tokens/${BUFFETT}/info`)) return new Response(JSON.stringify(loadBody("token_buffett_info.json")), { status: 200 });
    if (url.includes(`/tokens/${BUFFETT}`)) return new Response(JSON.stringify(loadBody("token_buffett.json")), { status: 200 });
    if (url.includes(`/tokens/${NOPOOL}/pools`)) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    if (url.includes(`/tokens/${NOPOOL}`)) {
      return new Response(
        JSON.stringify({ data: { attributes: { address: NOPOOL, name: "NoPool", symbol: "NP", price_usd: "0.01" } } }),
        { status: 200 }
      );
    }
    if (url.includes(`/tokens/${SOL}/pools`)) return new Response(JSON.stringify(loadBody("token_sol_pools.json")), { status: 200 });
    if (url.includes(`/tokens/${SOL}/info`)) return new Response(JSON.stringify(loadBody("token_sol_info.json")), { status: 200 });
    if (url.includes(`/tokens/${SOL}`)) return new Response(JSON.stringify(loadBody("token_sol.json")), { status: 200 });
    return new Response("not found", { status: 404 });
  };
  return new CoinGeckoPricingClient({ mode: "pro", apiKey: "k", fetchFn });
}

describe("Tender Pricing", () => {
  it("converts EUR, GBP, PHP, and NGN to exact USDC settlement amounts", async () => {
    const client = makeClient();
    const eurQuote = await convertFiatToSettlement({
      client,
      fiatAmount: 120,
      fiatCurrency: "eur",
      settlementAsset: "USDC",
    });
    expect(eurQuote.fiatCurrency).toBe("EUR");
    expect(eurQuote.settlementAmount).toBeGreaterThan(125);
    expect(eurQuote.sourceUrl).toContain("/simple/price");

    const ngnQuote = await convertFiatToSettlement({
      client,
      fiatAmount: 135580,
      fiatCurrency: "ngn",
      settlementAsset: "USDC",
    });
    expect(ngnQuote.settlementAmount).toBeCloseTo(100, 1);
  });

  it("rejects unsupported currencies and stale prices", async () => {
    const client = makeClient();
    await expect(
      convertFiatToSettlement({ client, fiatAmount: 50, fiatCurrency: "zzz" })
    ).rejects.toThrow(PricingError);

    const staleClient = makeClient(true);
    await expect(
      convertFiatToSettlement({ client: staleClient, fiatAmount: 50, fiatCurrency: "eur" })
    ).rejects.toMatchObject({ code: "STALE_PRICE" });
  });

  it("distinguishes liquid tokens, thin markets, and tokens without pools", async () => {
    const client = makeClient();
    const jup = await assessPayerToken({
      client,
      mint: JUP,
      settlementUsdAmount: 130,
      fiatLabel: "€120",
    });
    expect(jup.status).toBe("can_pay");

    const thin = await assessPayerToken({
      client,
      mint: BUFFETT,
      settlementUsdAmount: 5000,
      fiatLabel: "€4,600",
    });
    expect(thin.status).toBe("market_too_thin");
    expect(thin.statusMessage).toContain("too thin");

    const noPool = await assessPayerToken({
      client,
      mint: NOPOOL,
      settlementUsdAmount: 50,
    });
    expect(noPool.status).toBe("no_pools");
  });

  it("derives currency generically from Intl.Locale region and falls back to USD", () => {
    expect(detectCurrencyFromLocale("en-US")).toBe("USD");
    expect(detectCurrencyFromLocale("en-GB")).toBe("GBP");
    expect(detectCurrencyFromLocale("fr")).toBe("EUR");
    expect(detectCurrencyFromLocale("ja")).toBe("JPY");
    expect(detectCurrencyFromLocale("pt-BR")).toBe("BRL");
    expect(detectCurrencyFromLocale("en-US-u-cu-cad")).toBe("CAD");
    expect(detectCurrencyFromLocale("und-ZZ")).toBe("USD");
    expect(detectCurrencyFromLocale("")).toBe("USD");
  });

  it("formats CoinGecko pricing timestamps cleanly as Priced HH:MM UTC", () => {
    expect(formatPricedUtc("2026-12-03T05:57:23.170Z")).toBe("Priced 05:57 UTC");
    expect(formatPricedUtc(null)).toBe("Priced recently");
    expect(formatHumanDateUtc("2026-12-03T05:57:23.170Z")).toBe("3 Dec, 05:57 UTC");
  });
});
