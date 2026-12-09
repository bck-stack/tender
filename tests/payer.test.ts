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

    const app = createTenderApp({ store: new MemoryInvoiceStore(), fetchFn, verifyPayment: async () => ({ ok: true as const, payerAddress: "Payer111", payerMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", payerAmount: 545.2, blockTime: null }) });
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
    expect(html).toMatch(/Priced \d{2}:\d{2} UTC · Data by CoinGecko API/);
    expect(html).not.toMatch(/Data by CoinGecko API \(\d{4}-\d{2}-\d{2}T/);
    expect(html).toContain("Connect Solana wallet");
    // Someone without a wallet gets a way in: the wallets' universal links and three plain steps.
    expect(html).toContain("https://phantom.app/ul/browse/");
    expect(html).toContain("https://solflare.com/ul/v1/browse/");
    expect(html).toContain("No crypto wallet yet?");
    // The Open-in-wallet box starts hidden, and [hidden] must beat the .actions display rule.
    expect(html).toMatch(/id="open-in-wallet" class="actions" hidden/);
    expect(html).toContain("[hidden] { display: none !important; }");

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
    const tokJson = (await tokRes.json()) as {
      tokens: Array<{ mint: string; eligibility: string; statusLabel: string }>;
    };
    const byMint = Object.fromEntries(tokJson.tokens.map((t) => [t.mint, t]));
    expect(byMint[JUP].eligibility).toBe("not_enough");
    expect(byMint[JUP].statusLabel).toBe("Not enough");
    expect(byMint[BUFFETT].eligibility).toBe("market_too_thin");
    expect(byMint[BUFFETT].statusLabel).toMatch(/Market too thin \(you would lose ~\d+%\)/);

    // Poll before confirmation -> paid: false; confirm -> poll returns paid: true with Paid €...
    const beforePoll = (await (await app(new Request(`http://localhost/api/invoices/${invoice.id}/poll`), {})).json()) as { paid: boolean };
    expect(beforePoll.paid).toBe(false);

    await app(
      new Request(`http://localhost/api/invoices/${invoice.id}/confirm`, {
        method: "POST",
        body: JSON.stringify({ txSignature: "5KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK" }),
      }),
      {}
    );
    const afterPoll = (await (await app(new Request(`http://localhost/api/invoices/${invoice.id}/poll`), {})).json()) as {
      paid: boolean;
      paidLabel: string;
    };
    expect(afterPoll.paid).toBe(true);
    expect(afterPoll.paidLabel).toBe("Paid €5,000.00");
  });

  it("flags tokens with active mint authority as Risky token (mint can still be changed)", async () => {
    const RISKY = Keypair.generate().publicKey.toBase58();
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/supported_vs_currencies")) return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      if (url.includes("/simple/price")) return new Response(JSON.stringify(loadBody("fiat_8_currencies.json")), { status: 200 });
      if (url.includes(`/tokens/${RISKY}/pools`)) return new Response(JSON.stringify(loadBody("token_jup_pools.json")), { status: 200 });
      if (url.includes(`/tokens/${RISKY}/info`)) {
        const info = structuredClone(loadBody("token_jup_info.json"));
        info.data.attributes.mint_authority = "yes";
        return new Response(JSON.stringify(info), { status: 200 });
      }
      if (url.includes(`/tokens/${RISKY}`)) return new Response(JSON.stringify(loadBody("token_jup.json")), { status: 200 });
      return new Response("not found", { status: 404 });
    };

    const app = createTenderApp({ store: new MemoryInvoiceStore(), fetchFn });
    const cRes = await app(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        body: JSON.stringify({ fiatAmount: 50, fiatCurrency: "EUR", description: "Audit", sellerAddress: Keypair.generate().publicKey.toBase58() }),
      }),
      {}
    );
    const { invoice } = (await cRes.json()) as { invoice: { id: string } };
    const tRes = await app(
      new Request(`http://localhost/api/invoices/${invoice.id}/tokens`, {
        method: "POST",
        body: JSON.stringify({ balances: [{ mint: RISKY, balanceUi: 5000 }] }),
      }),
      {}
    );
    const tJson = (await tRes.json()) as { tokens: Array<{ eligibility: string; statusLabel: string }> };
    expect(tJson.tokens[0].eligibility).toBe("risky_token");
    expect(tJson.tokens[0].statusLabel).toBe("Risky token (mint can still be changed)");
  });
});
