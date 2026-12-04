import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CoinGeckoPricingClient } from "../src/coingecko/client.js";
import { assessPayerToken, SETTLEMENT_MINTS } from "../src/pricing/converter.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");
const loadBody = (name: string) => JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
const USDC = SETTLEMENT_MINTS.USDC.mint;

/** Recorded CoinGecko onchain answers for USDC (price slightly under $1). */
function usdcClient(): CoinGeckoPricingClient {
  const fetchFn: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes(`/tokens/${USDC}/pools`)) return new Response(JSON.stringify(loadBody("token_usdc_pools.json")));
    if (url.includes(`/tokens/${USDC}/info`)) return new Response(JSON.stringify(loadBody("token_usdc_info.json")));
    if (url.includes(`/tokens/${USDC}`)) return new Response(JSON.stringify(loadBody("token_usdc.json")));
    return new Response("not found", { status: 404 });
  };
  return new CoinGeckoPricingClient({ mode: "pro", apiKey: "k", fetchFn, minIntervalMs: 0 } as never);
}

describe("paying in the settlement token", () => {
  it("asks for exactly the invoice's settlement amount, not a market-repriced one", async () => {
    const item = await assessPayerToken({
      client: usdcClient(),
      mint: USDC,
      settlementMint: USDC,
      settlementUsdAmount: 0.01,
      settlementAmount: 0.01001,
    });
    expect(item.status).toBe("can_pay");
    expect(item.requiredTokenAmount).toBe(0.01001);
  });
});
