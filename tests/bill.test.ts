import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { MemoryInvoiceStore } from "../src/invoices/store.js";
import { createTenderApp } from "../src/index.js";
import { billIdOf, splitAmounts } from "../src/web/bill.js";
import { renderPayerPage } from "../src/web/payer.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");
const loadBody = (name: string) => JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")).body;

describe("split the bill", () => {
  it("splits in cents and the shares always add up to the total", () => {
    expect(splitAmounts(100, 3)).toEqual([33.33, 33.33, 33.34]);
    expect(splitAmounts(1200, 4)).toEqual([300, 300, 300, 300]);
    expect(splitAmounts(0.03, 4)).toEqual([0, 0, 0, 0.03]);
    const s = splitAmounts(987.65, 7);
    expect(Math.round(s.reduce((a, b) => a + b, 0) * 100)).toBe(98765);
  });

  it("reads the bill back from a share id", () => {
    expect(billIdOf("bill_0123456789-3")).toBe("bill_0123456789");
    expect(billIdOf("inv_0123456789")).toBeNull();
  });

  it("creates one invoice per share at one rate, serves the bill page, and refuses tiny splits", async () => {
    const nowMs = Date.parse("2026-12-02T18:00:00Z");
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/supported_vs_currencies")) return new Response(JSON.stringify(loadBody("supported_vs_currencies.json")), { status: 200 });
      if (url.includes("/simple/price")) return new Response(JSON.stringify(loadBody("fiat_8_currencies.json")), { status: 200 });
      return new Response("not found", { status: 404 });
    };
    const store = new MemoryInvoiceStore();
    const app = createTenderApp({ store, fetchFn, nowFn: () => nowMs });
    const seller = Keypair.generate().publicKey.toBase58();
    const body = { fiatAmount: 100, fiatCurrency: "EUR", description: "Team dinner", sellerAddress: seller, settlementAsset: "USDC", shares: 3 };
    const res = await app(new Request("http://localhost/api/bills", { method: "POST", body: JSON.stringify(body) }), {});
    expect(res.status).toBe(201);
    const bill = (await res.json()) as { billId: string; billUrl: string; settlementAmount: number; shares: Array<{ id: string; fiatAmount: number; settlementAmount: number }> };
    expect(bill.shares.map((s) => s.fiatAmount)).toEqual([33.33, 33.33, 33.34]);
    const sum = bill.shares.reduce((a, s) => a + s.settlementAmount, 0);
    expect(Math.abs(sum - bill.settlementAmount)).toBeLessThan(0.00001);
    const share2 = await store.get(bill.shares[1].id, nowMs);
    expect(share2?.description).toBe("Team dinner · share 2 of 3");
    expect(Date.parse(share2!.expiresAt) - nowMs).toBe(120 * 60_000);

    const page = await (await app(new Request(`http://localhost/bill/${bill.billId}`), {})).text();
    expect(page).toContain("split 3 ways");
    expect(page).toContain("0 of 3 shares paid");
    expect(page).toContain(`/pay/${bill.shares[0].id}`);
    const qr = await app(new Request(`http://localhost/api/bills/${bill.billId}/qr.svg`), {});
    expect(qr.headers.get("Content-Type")).toContain("image/svg+xml");
    expect((await app(new Request("http://localhost/bill/bill_ffffffffff"), {})).status).toBe(404);

    expect(renderPayerPage(share2!, "http://localhost")).toContain(`/bill/${bill.billId}`);

    const tiny = await app(new Request("http://localhost/api/bills", { method: "POST", body: JSON.stringify({ ...body, fiatAmount: 0.03, shares: 4 }) }), {});
    expect(tiny.status).toBe(400);
    const one = await app(new Request("http://localhost/api/bills", { method: "POST", body: JSON.stringify({ ...body, shares: 1 }) }), {});
    expect(one.status).toBe(400);
  });
});
