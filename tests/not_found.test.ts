import { describe, expect, it } from "vitest";
import { createTenderApp } from "../src/index.js";

describe("Unknown paths and missing links", () => {
  it("returns an HTML 404 for unknown paths, marked so error reports group them", async () => {
    const app = createTenderApp();
    const res = await app(new Request("http://localhost/wp-admin"), {});
    expect(res.status).toBe(404);
    expect(res.headers.get("X-Route")).toBe("unmatched");
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(await res.text()).toContain("Nothing here");
  });

  it("explains missing payment links, receipts and price tags in plain words", async () => {
    const app = createTenderApp();
    const pay = await app(new Request("http://localhost/pay/inv_missing"), {});
    expect(pay.status).toBe(404);
    expect(pay.headers.get("X-Route")).toBeNull();
    expect(await pay.text()).toContain("do not send funds to an address from an old message");
    expect(await (await app(new Request("http://localhost/receipt/inv_missing"), {})).text()).toContain("Receipt not found");
    expect(await (await app(new Request("http://localhost/tag/inv_missing"), {})).text()).toContain("Price tag not found");
  });

  it("serves a favicon and keeps payment pages out of search engines", async () => {
    const app = createTenderApp();
    const icon = await app(new Request("http://localhost/favicon.ico"), {});
    expect(icon.status).toBe(200);
    expect(icon.headers.get("Content-Type")).toBe("image/svg+xml");
    const robots = await (await app(new Request("http://localhost/robots.txt"), {})).text();
    expect(robots).toContain("Disallow: /pay/");
  });
});

describe("HEAD requests", () => {
  it("answers HEAD like GET, without a body", async () => {
    const app = createTenderApp();
    const home = await app(new Request("http://localhost/", { method: "HEAD" }), {});
    expect(home.status).toBe(200);
    expect(home.headers.get("Content-Type")).toContain("text/html");
    expect(await home.text()).toBe("");
    const unknown = await app(new Request("http://localhost/wp-admin", { method: "HEAD" }), {});
    expect(unknown.status).toBe(404);
  });
});
