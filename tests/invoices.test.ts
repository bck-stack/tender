import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MemoryInvoiceStore } from "../src/invoices/store.js";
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

    const createRes = await app(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          fiatAmount: 120,
          fiatCurrency: "EUR",
          description: "Logo design",
          sellerAddress: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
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
    expect(created.links.blinkUrl).toContain("dial.to");

    const qrRes = await app(new Request(created.links.qrSvgUrl), {});
    expect(qrRes.status).toBe(200);
    expect(await qrRes.text()).toContain("<svg");

    // Advance clock past 15-minute TTL -> status becomes expired
    nowMs += 20 * 60_000;
    const getRes = await app(new Request(`http://localhost/api/invoices/${created.invoice.id}`), {});
    const fetched = (await getRes.json()) as { invoice: { status: string } };
    expect(fetched.invoice.status).toBe("expired");
  });
});
