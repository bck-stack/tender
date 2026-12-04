import { describe, expect, it } from "vitest";
import { renderSellerPage } from "../src/web/seller";

describe("Seller page sample wallet", () => {
  it("offers a sample wallet only when a valid public address is configured", () => {
    const addr = "So11111111111111111111111111111111111111112";
    const withSample = renderSellerPage({ sampleSellerAddress: addr });
    expect(withSample).toContain("Use a sample wallet");
    expect(withSample).toContain(JSON.stringify(addr));

    expect(renderSellerPage()).not.toContain("Use a sample wallet");
    expect(renderSellerPage({ sampleSellerAddress: "not an address" })).not.toContain("Use a sample wallet");
  });

  it("selects the detected currency on focus so typing replaces it", () => {
    expect(renderSellerPage()).toContain('curSel.addEventListener("focus"');
  });
});
