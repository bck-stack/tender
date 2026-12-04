import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { MemoryInvoiceStore, validateSellerWalletAddress } from "../src/invoices/store.js";
import { formatFiat, formatSettlement } from "../src/pricing/format.js";
import { createTenderApp } from "../src/index.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");

function loadBody(name: string) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;
}

describe("Invoices", () => {
  it("creates, reads, serves QR SVG, and expires invoices", async () => {
    let nowMs = Date.parse("2026-12-02T18:00:00Z");
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/supported_vs_currencies")) {
        return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      }
      if (url.includes("/simple/price")) {
        return new Response(JSON.stringify(loadBody("fiat_8_currencies.json")), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const store = new MemoryInvoiceStore();
    const app = createTenderApp({ store, fetchFn, nowFn: () => nowMs });

    const sellerWallet = Keypair.generate().publicKey.toBase58();
    const badMintRes = await app(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          fiatAmount: 120,
          fiatCurrency: "EUR",
          description: "Logo design",
          sellerAddress: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
          settlementAsset: "USDC",
        }),
      }),
      {}
    );
    expect(badMintRes.status).toBe(400);
    const badMintJson = (await badMintRes.json()) as { error: string };
    expect(badMintJson.error).toContain("token mint");

    const createRes = await app(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          fiatAmount: 120,
          fiatCurrency: "EUR",
          description: "Logo design",
          sellerAddress: sellerWallet,
          settlementAsset: "USDC",
          ttlMinutes: 15,
        }),
      }),
      {}
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      invoice: { id: string; status: string; settlementAmount: number };
      links: { payUrl: string; blinkUrl: string; qrSvgUrl: string };
    };
    expect(created.invoice.status).toBe("pending");
    expect(created.invoice.settlementAmount).toBeGreaterThan(125);
    expect(created.links.blinkUrl).toMatch(/^solana-action:https?:\/\/.+\/api\/actions\/pay\/inv_/);

    const qrRes = await app(new Request(created.links.qrSvgUrl), {});
    expect(qrRes.status).toBe(200);
    expect(await qrRes.text()).toContain("<svg");

    // Advance clock past 15-minute TTL -> status becomes expired
    nowMs += 20 * 60_000;
    const getRes = await app(new Request(`http://localhost/api/invoices/${created.invoice.id}`), {});
    const fetched = (await getRes.json()) as { invoice: { status: string } };
    expect(fetched.invoice.status).toBe("expired");
  });

  it("rejects non-system RPC accounts (mints/programs) and formats fiat & USDC cleanly", async () => {
    const unknownMint = Keypair.generate().publicKey.toBase58();
    const mintCheck = await validateSellerWalletAddress(unknownMint, {
      rpcUrl: "http://mock-rpc",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            result: {
              value: { executable: false, owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
            },
          }),
          { status: 200 }
        ),
    });
    expect(mintCheck.ok).toBe(false);

    const walletCheck = await validateSellerWalletAddress(unknownMint, {
      rpcUrl: "http://mock-rpc",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            result: {
              value: { executable: false, owner: "11111111111111111111111111111111" },
            },
          }),
          { status: 200 }
        ),
    });
    expect(walletCheck.ok).toBe(true);

    expect(formatFiat(120, "EUR")).toBe("€120.00");
    expect(formatFiat(99.5, "USD")).toBe("$99.50");
    expect(formatSettlement(130.15432, "USDC")).toBe("130.15 USDC");
  });

  it("keeps the real digits of sub-cent settlements instead of rounding them to 0.01", () => {
    // The first mainnet payment (₱0.50) settled 0.007811 USDC; the receipt used to say "0.01 USDC".
    expect(formatSettlement(0.007811, "USDC")).toBe("0.007811 USDC");
    expect(formatSettlement(0.0085, "EURC")).toBe("0.0085 EURC");
    expect(formatSettlement(0.01, "USDC")).toBe("0.01 USDC");
    expect(formatSettlement(0, "USDC")).toBe("0.00 USDC");
  });
});
