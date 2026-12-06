import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createTenderApp } from "../src/index.js";
import { MemoryInvoiceStore, type InvoiceRecord } from "../src/invoices/store.js";
import { NATIVE_SOL_MINT, payerSymbolFor, sellerSettlementAccount, verifyInvoicePayment } from "../src/solana/verifyPayment.js";

const SIG = "DGY4sPYZhLpXZUjrjZvFGtirdyaaXzXQn87FkYRhefeo8XZFaqfUWAUCs9Mh8FRi3pDNexMq2bYgjRyqehtbx6U";
const SELLER = "HrpmL7EYtaW7UAG6ix1WbpnaTZpmj2BVtVyBRAhJ7kYg";
const PAYER = "HCKKGFduh2ZKBMPmH1SEJFXrBAF1vHeqYy3gewT1CnJm";
const SAMPLE_TX = JSON.parse(readFileSync(new URL("./fixtures/tx_sol_payment_sample.json", import.meta.url), "utf-8"));

function invoice(over: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: "inv_5a3b1e0f42",
    createdAt: "2026-12-01T17:15:57.152Z",
    expiresAt: "2026-12-01T17:45:57.152Z",
    fiatAmount: 0.5,
    fiatCurrency: "PHP",
    settlementAsset: "USDC",
    settlementAmount: 0.007808,
    usdAmount: 0.007805,
    description: "Calamansi juice",
    sellerAddress: SELLER,
    status: "pending",
    paidAt: null,
    txSignature: null,
    payerMint: null,
    payerSymbol: null,
    payerAmount: null,
    historicalFiatValue: null,
    priceSourceUrl: "https://pro-api.coingecko.com/api/v3/simple/price",
    priceFetchedAt: "2026-12-01T17:15:57.152Z",
    ...over,
  } as InvoiceRecord;
}

function rpcReturning(result: unknown, calls: string[] = []): typeof fetch {
  return (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || "{}"));
    calls.push(body.method);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
  }) as typeof fetch;
}

describe("On-chain payment check", () => {
  it("accepts a SOL payment swapped to USDC and reads what the customer spent from the chain", async () => {
    const res = await verifyInvoicePayment({ signature: SIG, invoice: invoice(), rpcUrl: "http://rpc", fetchFn: rpcReturning(SAMPLE_TX) });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payerAddress).toBe(PAYER);
    expect(res.payerMint).toBe(NATIVE_SOL_MINT);
    // 3,420,000 - 3,261,213 lamports minus the 33,006 fee
    expect(res.payerAmount).toBeCloseTo(0.000125781, 9);
    expect(payerSymbolFor(res.payerMint)).toBe("SOL");
  });

  it("refuses a transaction that pays someone else", async () => {
    const res = await verifyInvoicePayment({
      signature: SIG,
      invoice: invoice({ sellerAddress: "EKonsQsFgE5DuuWe9M6HxToF8QkQjirDk5P2cSVvoWF7" }),
      rpcUrl: "http://rpc",
      fetchFn: rpcReturning(SAMPLE_TX),
    });
    expect(res).toMatchObject({ ok: false, pending: false });
  });

  it("refuses a payment presented for a different invoice", async () => {
    const res = await verifyInvoicePayment({ signature: SIG, invoice: invoice({ id: "inv_other00001" }), rpcUrl: "http://rpc", fetchFn: rpcReturning(SAMPLE_TX) });
    expect(res).toMatchObject({ ok: false, pending: false });
  });

  it("refuses a transaction that pays less than the invoice", async () => {
    const res = await verifyInvoicePayment({ signature: SIG, invoice: invoice({ settlementAmount: 0.007809 }), rpcUrl: "http://rpc", fetchFn: rpcReturning(SAMPLE_TX) });
    expect(res).toMatchObject({ ok: false, pending: false });
  });

  it("refuses a transaction older than the invoice", async () => {
    const res = await verifyInvoicePayment({ signature: SIG, invoice: invoice({ createdAt: "2026-12-02T05:43:00.000Z" }), rpcUrl: "http://rpc", fetchFn: rpcReturning(SAMPLE_TX) });
    expect(res).toMatchObject({ ok: false, pending: false });
  });

  it("refuses a failed transaction and waits on one not yet visible", async () => {
    const failed = { ...SAMPLE_TX, meta: { ...SAMPLE_TX.meta, err: { InstructionError: [2, "Custom"] } } };
    expect(await verifyInvoicePayment({ signature: SIG, invoice: invoice(), rpcUrl: "http://rpc", fetchFn: rpcReturning(failed) })).toMatchObject({ ok: false, pending: false });
    expect(await verifyInvoicePayment({ signature: SIG, invoice: invoice(), rpcUrl: "http://rpc", fetchFn: rpcReturning(null) })).toMatchObject({ ok: false, pending: true });
  });
});

describe("Confirm and poll endpoints", () => {
  async function setup() {
    const store = new MemoryInvoiceStore();
    await store.create(invoice());
    const calls: string[] = [];
    const app = createTenderApp({ store, fetchFn: rpcReturning(SAMPLE_TX, calls), nowFn: () => Date.parse("2026-12-01T17:33:08Z") });
    return { app, store, calls };
  }

  it("ignores a client claim that skips the chain check", async () => {
    const { app } = await setup();
    const res = await app(
      new Request("http://localhost/api/invoices/inv_5a3b1e0f42/confirm", {
        method: "POST",
        body: JSON.stringify({ txSignature: "not-a-signature", skipRpcCheck: true, payerAmount: 1000 }),
      }),
      {}
    );
    expect(res.status).toBe(400);
    const poll = (await (await app(new Request("http://localhost/api/invoices/inv_5a3b1e0f42/poll"), {})).json()) as { paid: boolean };
    expect(poll.paid).toBe(false);
  });

  it("marks the invoice paid from the chain, with the token the customer really spent", async () => {
    const { app, calls } = await setup();
    const res = await app(new Request(`http://localhost/api/invoices/inv_5a3b1e0f42/poll?sig=${SIG}&mint=${NATIVE_SOL_MINT}&symbol=SOL`), {});
    const body = (await res.json()) as { paid: boolean; invoice: InvoiceRecord };
    expect(body.paid).toBe(true);
    expect(body.invoice.payerSymbol).toBe("SOL");
    expect(body.invoice.payerMint).toBe(NATIVE_SOL_MINT);
    expect(body.invoice.payerAmount).toBeCloseTo(0.000125781, 9);
    expect(calls).toContain("getTransaction");
  });

  it("repairs an invoice paid before the chain check, from the same transaction", async () => {
    const store = new MemoryInvoiceStore();
    await store.create(invoice({ status: "paid", paidAt: "2026-12-01T17:33:08.954Z", txSignature: SIG, payerMint: "", payerSymbol: "USDC", payerAmount: 0.007808, historicalFiatValue: 0.5 }));
    const app = createTenderApp({ store, fetchFn: rpcReturning(SAMPLE_TX), nowFn: () => Date.parse("2026-12-01T20:43:00Z") });
    const body = (await (await app(new Request("http://localhost/api/invoices/inv_5a3b1e0f42/poll"), {})).json()) as { paid: boolean; invoice: InvoiceRecord };
    expect(body.paid).toBe(true);
    expect(body.invoice.payerSymbol).toBe("SOL");
    expect(body.invoice.paidAt).toBe("2026-12-01T17:33:08.954Z");
    expect(body.invoice.historicalFiatValue).toBe(0.5);
  });

  it("finds a payment made without the payment page (Blink, other wallet) by its memo", async () => {
    expect(sellerSettlementAccount(invoice())).toBe("7fEMU3xybyvL2EKjkn4sNAfPLPkQB73PhEcASWnALHW3");
    const store = new MemoryInvoiceStore();
    await store.create(invoice());
    const calls: string[] = [];
    const fetchFn = (async (_u: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}"));
      calls.push(body.method);
      const result =
        body.method === "getSignaturesForAddress"
          ? [
              { signature: "MHriTUChJoiCAsPmFU5EbsxMuejsocpJQSqTsZd5AUKFHLYGUFCZhaRDn6EaxsTykBEgTXGLhtBC3N8PHSZCw5m", err: null, memo: "[32] a5430ae20be947f936fb6383a73b9040" },
              { signature: SIG, err: null, memo: "[21] tender:inv_5a3b1e0f42" },
            ]
          : SAMPLE_TX;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
    }) as typeof fetch;
    const app = createTenderApp({ store, fetchFn, nowFn: () => Date.parse("2026-12-01T17:33:08Z") });
    const body = (await (await app(new Request("http://localhost/api/invoices/inv_5a3b1e0f42/poll"), {})).json()) as { paid: boolean; invoice: InvoiceRecord };
    expect(body.paid).toBe(true);
    expect(body.invoice.txSignature).toBe(SIG);
    expect(calls).toEqual(["getSignaturesForAddress", "getTransaction"]);
  });

  it("does not let one transaction pay two invoices", async () => {
    const { app, store } = await setup();
    await store.create(invoice({ id: "inv_second0001" }));
    await app(new Request(`http://localhost/api/invoices/inv_5a3b1e0f42/poll?sig=${SIG}`), {});
    const res = await app(
      new Request("http://localhost/api/invoices/inv_second0001/confirm", { method: "POST", body: JSON.stringify({ txSignature: SIG }) }),
      {}
    );
    expect(res.status).toBe(409);
  });
});
