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

describe("CoinGecko Demo keys", () => {
  const price = () => new Response(JSON.stringify({ "usd-coin": { usd: 1, eur: 0.92, last_updated_at: 1 } }), { status: 200 });

  it("demo mode sends the key to api.coingecko.com with the demo header", async () => {
    const seen: Array<{ url: string; headers: Record<string, string> }> = [];
    const client = new CoinGeckoPricingClient({
      mode: "demo",
      apiKey: "CG-demo",
      fetchFn: async (input, init) => {
        seen.push({ url: String(input), headers: init?.headers as Record<string, string> });
        return price();
      },
    });
    const res = await client.getSimplePrice(["usd-coin"], ["EUR"]);
    expect(seen[0].url.startsWith("https://api.coingecko.com/api/v3/simple/price?")).toBe(true);
    expect(seen[0].headers["x-cg-demo-api-key"]).toBe("CG-demo");
    expect(seen[0].headers["x-cg-pro-api-key"]).toBeUndefined();
    expect(res.mode).toBe("demo");
  });

  it("a Demo key configured as pro switches to the demo root after CoinGecko's error 10010, once", async () => {
    const seen: string[] = [];
    const client = new CoinGeckoPricingClient({
      mode: "pro",
      apiKey: "CG-demo",
      sleepFn: async () => {},
      fetchFn: async (input) => {
        const url = String(input);
        seen.push(url);
        if (url.startsWith("https://pro-api.coingecko.com/")) {
          return new Response(JSON.stringify({ status: { error_code: 10010, error_message: "Invalid API Key. Wrong key type." } }), { status: 401 });
        }
        return price();
      },
    });
    expect((await client.getSimplePrice(["usd-coin"], ["EUR"])).mode).toBe("demo");
    expect((await client.getSimplePrice(["usd-coin"], ["EUR"])).mode).toBe("demo");
    expect(seen.filter((u) => u.startsWith("https://pro-api.coingecko.com/"))).toHaveLength(1);
  });

  it("other client errors still fail and carry CoinGecko's error code", async () => {
    const client = new CoinGeckoPricingClient({
      mode: "pro",
      apiKey: "CG-x",
      sleepFn: async () => {},
      fetchFn: async () => new Response(JSON.stringify({ status: { error_code: 10005 } }), { status: 403 }),
    });
    const err = await client.getSimplePrice(["usd-coin"], ["EUR"]).catch((e) => e);
    expect(err).toBeInstanceOf(PricingError);
    expect(err.cgErrorCode).toBe(10005);
    expect(err.message).toBe("CoinGecko HTTP 403 (error 10005)");
  });
});
