import { Keypair } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MemoryInvoiceStore } from "../src/invoices/store.js";
import { createTenderApp } from "../src/index.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

function loadBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

describe("Blinks / Solana Actions", () => {
  it("serves actions.json, CORS headers, GET metadata, and POST transaction", async () => {
    const jupQuote = loadBody("jupiter_quote_jup_usdc_exact_out.json");
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/supported_vs_currencies")) return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      if (url.includes("/simple/price")) return new Response(JSON.stringify(loadBody("fiat_8_currencies.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}/pools`)) return new Response(JSON.stringify(loadBody("token_jup_pools.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}/info`)) return new Response(JSON.stringify(loadBody("token_jup_info.json")), { status: 200 });
      if (url.includes(`/tokens/${JUP}`)) return new Response(JSON.stringify(loadBody("token_jup.json")), { status: 200 });
      if (url.includes("/quote")) return new Response(JSON.stringify(jupQuote), { status: 200 });
      if (url.includes("/swap-instructions")) {
        return new Response(
          JSON.stringify({
            setupInstructions: [],
            swapInstruction: {
              programId: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
              accounts: [],
              data: Buffer.from([1, 2]).toString("base64"),
            },
            cleanupInstruction: null,
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    };

    const app = createTenderApp({ store: new MemoryInvoiceStore(), fetchFn });
    const actionsJsonRes = await app(new Request("http://localhost/actions.json"), {});
    expect(actionsJsonRes.status).toBe(200);
    expect(actionsJsonRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(actionsJsonRes.headers.get("X-Action-Version")).toBe("2.2");

    const createRes = await app(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          fiatAmount: 9.22,
          fiatCurrency: "EUR",
          description: "Sticker pack",
          sellerAddress: Keypair.generate().publicKey.toBase58(),
        }),
      }),
      {}
    );
    const { invoice } = (await createRes.json()) as { invoice: { id: string } };

    const getRes = await app(new Request(`http://localhost/api/actions/pay/${invoice.id}`), {});
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("X-Blockchain-Ids")).toContain("solana:");
    const meta = (await getRes.json()) as {
      title: string;
      links: { actions: Array<{ label: string; href: string }> };
    };
    expect(meta.title).toContain("Pay €9.22");
    expect(meta.links.actions.length).toBe(4);

    const postRes = await app(
      new Request(`http://localhost/api/actions/pay/${invoice.id}?mint=${JUP}`, {
        method: "POST",
        body: JSON.stringify({
          account: Keypair.generate().publicKey.toBase58(),
          recentBlockhash: "11111111111111111111111111111111",
        }),
      }),
      {}
    );
    expect(postRes.status).toBe(200);
    const txPayload = (await postRes.json()) as { type: string; transaction: string; message: string };
    expect(txPayload.type).toBe("transaction");
    expect(txPayload.transaction.length).toBeGreaterThan(20);
    expect(txPayload.message).toContain("Data by CoinGecko API");

    // Spec check: OPTIONS preflight & 400 error responses preserve CORS + Action headers
    const optRes = await app(
      new Request(`http://localhost/api/actions/pay/${invoice.id}`, { method: "OPTIONS" }),
      {}
    );
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(optRes.headers.get("X-Action-Version")).toBe("2.2");

    const badPostRes = await app(
      new Request(`http://localhost/api/actions/pay/${invoice.id}`, {
        method: "POST",
        body: JSON.stringify({ account: "not-a-wallet" }),
      }),
      {}
    );
    expect(badPostRes.status).toBe(400);
    expect(badPostRes.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const actionsJson = (await actionsJsonRes.json()) as { rules: Array<{ pathPattern: string }> };
    expect(actionsJson.rules.map((r) => r.pathPattern)).toContain("/pay/*");
  });
});
