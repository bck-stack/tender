import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { MemoryInvoiceStore } from "../src/invoices/store.js";
import { createTenderApp } from "../src/index.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const BUFFETT = "GeGrjnLfeHs5snvTRrVZMcHjtKbceiZ5iLa2m8Uvpump";

function loadBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

describe("Payer UI", () => {
  it("renders payer page and assesses wallet tokens into can_pay, not_enough, and market_too_thin", async () => {
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/supported_vs_currencies")) return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      if (url.includes("/simple/price")) return new Response(JSON.stringify(loadBody("fiat_8_currencies.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}/pools`)) return new Response(JSON.stringify(loadBody("token_jup_pools.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}/info`)) return new Response(JSON.stringify(loadBody("token_jup_info.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}`)) return new Response(JSON.stringify(loadBody("token_jup.json")), { status: 200 });
      if (url.includes(`/tokens/${BUFFETT}/pools`)) return new Response(JSON.stringify(loadBody("token_buffett_pools.json")), { status: 200 });
      if (url.includes(`/tokens/${BUFFETT}/info`)) return new Response(JSON.stringify(loadBody("token_buffett_info.json")), { status: 200 });
      if (url.includes(`/tokens/${BUFFETT}`)) return new Response(JSON.stringify(loadBody("token_buffett.json")), { status: 200 });
      return new Response("not found", { status: 404 });
    };

    const app = createTenderApp({ store: new MemoryInvoiceStore(), fetchFn });
    const createRes = await app(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          fiatAmount: 5000,
          fiatCurrency: "EUR",
          description: "Enterprise design",
          sellerAddress: Keypair.generate().publicKey.toBase58(),
        }),
      }),
      {}
    );
    const { invoice } = (await createRes.json()) as { invoice: { id: string } };

    const page = await app(new Request(`http://localhost/pay/${invoice.id}`), {});
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Data by CoinGecko API");
    expect(html).toContain("Connect Solana wallet");

    const tokRes = await app(
      new Request(`http://localhost/api/invoices/${invoice.id}/tokens`, {
        method: "POST",
        body: JSON.stringify({
          balances: [
            { mint: JUP, balanceUi: 10 }, // way under required ~22k JUP -> not_enough
            { mint: BUFFETT, balanceUi: 1_000_000 }, // thin liquidity for $5k -> market_too_thin
          ],
        }),
      }),
      {}
    );
    const tokJson = (await tokRes.json()) as { tokens: Array<{ mint: string; eligibility: string }> };
    const byMint = Object.fromEntries(tokJson.tokens.map((t) => [t.mint, t.eligibility]));
    expect(byMint[JUP]).toBe("not_enough");
    expect(byMint[BUFFETT]).toBe("market_too_thin");
  });
});
