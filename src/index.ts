import * as Sentry from "@sentry/cloudflare";
import { z } from "zod";
import { CoinGeckoPricingClient, PricingError, type CoinGeckoMode } from "./coingecko/client.js";
import { buildInvoiceShareLinks, renderPaymentQrSvg } from "./invoices/links.js";
import {
  D1InvoiceStore,
  isValidSolanaAddress,
  MemoryInvoiceStore,
  validateSellerWalletAddress,
  type InvoiceRecord,
  type InvoiceStore,
} from "./invoices/store.js";
import { assessPayerToken, convertFiatToSettlement, SETTLEMENT_MINTS } from "./pricing/converter.js";
import { DEFAULT_CURRENCY_CODES, formatFiat, formatTokenAmount } from "./pricing/format.js";
import {
  ACTIONS_CORS_HEADERS,
  buildActionGetMetadata,
  renderActionIconSvg,
  renderActionsJson,
} from "./solana/actions.js";
import {
  buildPaymentQuote,
  buildSettlementTransaction,
  SettlementError,
  type PaymentQuote,
} from "./solana/settlement.js";
import { filterInvoicesByMonth, invoicesToCsv, renderDashboardPage, renderReceiptPage } from "./web/dashboard.js";
import { renderPayerPage } from "./web/payer.js";
import { findPaymentByMemo, payerSymbolFor, verifyInvoicePayment } from "./solana/verifyPayment.js";
import { readWalletBalances, SOL_PAYMENT_HEADROOM, WRAPPED_SOL_MINT } from "./solana/walletBalances.js";
import { renderSellerPage, replayableInvoice } from "./web/seller.js";
import { renderPosPage, scalableSvg } from "./web/pos.js";
import { renderBillPage, shareInvoiceId, splitAmounts } from "./web/bill.js";
import { renderSvgToPng } from "./web/cardPng.js";
import { renderHomeCardSvg, renderPayCardSvg } from "./web/ogCard.js";
import { renderPrintableTagPage } from "./web/tag.js";
import { captureError, reportResponse, sentryOptions } from "./observability.js";
import { FAVICON_SVG, renderNotFoundPage } from "./web/notFound.js";

export interface Env {
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  TENDER_DB?: D1Database;
  COINGECKO_API_KEY?: string;
  COINGECKO_API_MODE?: string;
  SOLANA_RPC_URL?: string;
  /** Public address of the test seller wallet offered as "Use a sample wallet". */
  SAMPLE_SELLER_ADDRESS?: string;
  /** Id of a paid mainnet invoice replayed at the top of the home page. */
  REPLAY_INVOICE_ID?: string;
  SOLANA_DEVNET_RPC_URL?: string;
  JUPITER_API_BASE?: string;
  PRICE_GUARD_MAX_GAP_PCT?: string;
}

const defaultStore = new MemoryInvoiceStore();
const quoteCache = new Map<string, PaymentQuote>();

export interface TenderDeps {
  store?: InvoiceStore;
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  /** Replaces the on-chain payment check (tests). */
  verifyPayment?: typeof verifyInvoicePayment;
  /** Replaces the memo lookup on the seller's account (tests). */
  findPayment?: typeof findPaymentByMemo;
}

function getStore(env: Env, deps?: TenderDeps): InvoiceStore {
  if (deps?.store) return deps.store;
  if (env.TENDER_DB) return new D1InvoiceStore(env.TENDER_DB);
  return defaultStore;
}

function resolveMode(env: Env): CoinGeckoMode {
  const m = (env.COINGECKO_API_MODE || "").trim().toLowerCase();
  if ((m === "pro" || m === "demo") && env.COINGECKO_API_KEY) return m;
  return env.COINGECKO_API_KEY ? "pro" : "public";
}

function makeInvoiceId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return (
    "inv_" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

const CreateInvoiceBodySchema = z.object({
  fiatAmount: z.number().positive(),
  fiatCurrency: z.string().min(2).max(10),
  description: z.string().min(1).max(120),
  sellerName: z.string().trim().max(60).optional(),
  sellerAddress: z.string().min(32).max(50),
  settlementAsset: z.enum(["USDC", "EURC"]).default("USDC"),
  ttlMinutes: z.number().int().min(1).max(1440).default(30),
});

const CreateBillBodySchema = CreateInvoiceBodySchema.extend({
  shares: z.number().int().min(2).max(20),
  ttlMinutes: z.number().int().min(1).max(1440).default(120),
});

function makeBillId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return "bill_" + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Base58, 32 to 44 characters: the shape of a Solana wallet address. */
function isLikelySolanaAddress(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

export function createTenderApp(deps: TenderDeps = {}) {
  const nowFn = deps.nowFn || (() => Date.now());
  const verifyPayment = deps.verifyPayment || verifyInvoicePayment;
  const findPayment = deps.findPayment || findPaymentByMemo;

  /**
   * Marks an invoice paid only after Solana shows the transaction paying it to the seller.
   * What the customer spent comes from the chain; the page may only name the token it quoted.
   */
  async function acceptPayment(
    inv: InvoiceRecord,
    sig: string,
    quotedMint: string | null | undefined,
    quotedSymbol: string | null | undefined,
    env: Env,
    store: InvoiceStore,
    opts: { historical: boolean }
  ): Promise<{ ok: true; invoice: InvoiceRecord | null } | { ok: false; pending: boolean; reused?: boolean; reason: string }> {
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) {
      return { ok: false, pending: false, reason: "That is not a Solana transaction signature." };
    }
    const others = await store.listBySeller(inv.sellerAddress, nowFn());
    if (others.some((o) => o.id !== inv.id && o.txSignature === sig)) {
      return { ok: false, pending: false, reused: true, reason: "This transaction already paid another invoice." };
    }
    const check = await verifyPayment({
      signature: sig,
      invoice: inv,
      rpcUrl: env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com",
      fetchFn: deps.fetchFn,
    });
    if (!check.ok) return check;
    const paidDate = new Date(nowFn());
    let historicalFiatValue = inv.fiatAmount;
    if (opts.historical) {
      const ddMmYyyy = `${String(paidDate.getUTCDate()).padStart(2, "0")}-${String(paidDate.getUTCMonth() + 1).padStart(2, "0")}-${paidDate.getUTCFullYear()}`;
      try {
        const cgClient = new CoinGeckoPricingClient({
          mode: resolveMode(env),
          apiKey: env.COINGECKO_API_KEY,
          fetchFn: deps.fetchFn,
        });
        const hist = await cgClient.getCoinHistory(SETTLEMENT_MINTS[inv.settlementAsset].coinId, ddMmYyyy);
        const histRate = hist.value.market_data?.current_price?.[inv.fiatCurrency.toLowerCase()];
        if (histRate && Number.isFinite(histRate)) {
          historicalFiatValue = Number((inv.settlementAmount * histRate).toFixed(2));
        }
      } catch (caught) {
        captureError(caught, "index.ts:acceptPayment:history", "warning");
      }
    }
    const updated = await store.markPaid({
      id: inv.id,
      paidAt: paidDate.toISOString(),
      txSignature: sig,
      payerMint: check.payerMint,
      payerSymbol: payerSymbolFor(check.payerMint, quotedMint, quotedSymbol),
      payerAmount: Number(check.payerAmount.toPrecision(6)),
      historicalFiatValue,
    });
    return { ok: true, invoice: updated };
  }

  /**
   * Invoices paid before the on-chain check stored the settlement token as what the customer
   * paid with (payer mint left empty). Read the same transaction once and store what was spent.
   */
  async function repairPayerFromChain(inv: InvoiceRecord, env: Env, store: InvoiceStore): Promise<InvoiceRecord | null> {
    if (inv.payerMint || !inv.txSignature || !inv.paidAt) return null;
    const check = await verifyPayment({
      signature: inv.txSignature,
      invoice: inv,
      rpcUrl: env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com",
      fetchFn: deps.fetchFn,
    });
    if (!check.ok) return null;
    return store.markPaid({
      id: inv.id,
      paidAt: inv.paidAt,
      txSignature: inv.txSignature,
      payerMint: check.payerMint,
      payerSymbol: payerSymbolFor(check.payerMint, null, null),
      payerAmount: Number(check.payerAmount.toPrecision(6)),
      historicalFiatValue: inv.historicalFiatValue ?? inv.fiatAmount,
    });
  }

  return async function handleRequest(request: Request, env: Env): Promise<Response> {
    if (request.method === "HEAD") {
      // HEAD gets the same status and headers as GET, without a body. Link previewers,
      // uptime monitors and some wallets send HEAD first; every route used to answer 404.
      const res = await handleRequest(new Request(request.url, { method: "GET", headers: request.headers }), env);
      return new Response(null, { status: res.status, statusText: res.statusText, headers: res.headers });
    }
    const url = new URL(request.url);
    const store = getStore(env, deps);

    if (url.pathname === "/actions.json") {
      return Response.json(renderActionsJson(), { headers: ACTIONS_CORS_HEADERS });
    }

    if (url.pathname === "/api/actions/icon.svg") {
      return new Response(renderActionIconSvg(), {
        status: 200,
        headers: { "Content-Type": "image/svg+xml; charset=utf-8", ...ACTIONS_CORS_HEADERS },
      });
    }

    const actionMatch = url.pathname.match(/^\/api\/actions\/pay\/([A-Za-z0-9_-]+)$/);
    if (actionMatch) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: ACTIONS_CORS_HEADERS });
      }
      const inv = await store.get(actionMatch[1], nowFn());
      if (!inv) {
        return Response.json({ error: "Invoice not found." }, { status: 404, headers: ACTIONS_CORS_HEADERS });
      }
      if (request.method === "GET") {
        return Response.json(buildActionGetMetadata(inv, url.origin), {
          headers: ACTIONS_CORS_HEADERS,
        });
      }
      if (request.method === "POST") {
        try {
          const body = (await request.json()) as { account?: string; recentBlockhash?: string };
          const account = String(body?.account || "").trim();
          if (!isValidSolanaAddress(account)) {
            return Response.json(
              { message: "Invalid Solana payer account." },
              { status: 400, headers: ACTIONS_CORS_HEADERS }
            );
          }
          const payerMint =
            url.searchParams.get("mint") || SETTLEMENT_MINTS[inv.settlementAsset].mint;
          if (!isValidSolanaAddress(payerMint)) {
            return Response.json(
              { message: "Invalid token mint parameter." },
              { status: 400, headers: ACTIONS_CORS_HEADERS }
            );
          }
          const cgClient = new CoinGeckoPricingClient({
            mode: resolveMode(env),
            apiKey: env.COINGECKO_API_KEY,
            fetchFn: deps.fetchFn,
          });
          const quote = await buildPaymentQuote({
            invoice: inv,
            payerMint,
            cgClient,
            jupiterBaseUrl: env.JUPITER_API_BASE,
            maxGapPct: Number(env.PRICE_GUARD_MAX_GAP_PCT || "3.0"),
            fetchFn: deps.fetchFn,
            nowMs: nowFn(),
          });
          let blockhash = body.recentBlockhash;
          if (!blockhash) {
            const rpcUrl = env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com";
            const rpcRes = await (deps.fetchFn || ((i, init) => fetch(i, init)))(rpcUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [{ commitment: "confirmed" }] }),
            });
            const rpcJson = (await rpcRes.json()) as { result?: { value?: { blockhash?: string } } };
            blockhash = rpcJson.result?.value?.blockhash || "11111111111111111111111111111111";
          }
          const built = await buildSettlementTransaction({
            invoice: inv,
            quote,
            payerAddress: account,
            recentBlockhash: blockhash,
            jupiterBaseUrl: env.JUPITER_API_BASE,
            rpcUrl: env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com",
            fetchFn: deps.fetchFn,
            nowMs: nowFn(),
          });
          return Response.json(
            {
              type: "transaction",
              transaction: built.transactionBase64,
              message: `Pay ${quote.inAmountUi} ${quote.payerSymbol} for ${formatFiat(inv.fiatAmount, inv.fiatCurrency)} (${inv.description}). Data by CoinGecko API.`,
            },
            { headers: ACTIONS_CORS_HEADERS }
          );
        } catch (err) {
          captureError(err, "index.ts:176", "warning");
          return Response.json(
            { message: err instanceof Error ? err.message : "Unable to build Blink transaction." },
            { status: 400, headers: ACTIONS_CORS_HEADERS }
          );
        }
      }
    }

    if (url.pathname === "/api/health") {
      return Response.json({
        ok: true,
        service: "tender",
        mode: resolveMode(env),
      });
    }

    if (request.method === "GET" && url.pathname === "/api/currencies") {
      try {
        const cgClient = new CoinGeckoPricingClient({
          mode: resolveMode(env),
          apiKey: env.COINGECKO_API_KEY,
          fetchFn: deps.fetchFn,
        });
        const supported = await cgClient.getSupportedVsCurrencies();
        return Response.json({ currencies: supported.value.map((c) => c.toUpperCase()) });
      } catch (caught) {
        captureError(caught, "index.ts:202", "warning");
        return Response.json({
          currencies: [...DEFAULT_CURRENCY_CODES],
        });
      }
    }

    if (request.method === "GET" && url.pathname === "/") {
      // A real mainnet payment, replayed at the top. A missing or unpaid invoice just leaves it out.
      const replayId = (env.REPLAY_INVOICE_ID || "").trim();
      const replayInv = replayId ? await store.get(replayId, nowFn()).catch(() => null) : null;
      const replay = replayableInvoice(replayInv)
        ? { invoice: replayInv, qrSvg: scalableSvg(renderPaymentQrSvg(buildInvoiceShareLinks(replayInv, url.origin).payUrl)) }
        : undefined;
      return new Response(renderSellerPage({ sampleSellerAddress: env.SAMPLE_SELLER_ADDRESS, origin: url.origin, replay }), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (request.method === "GET" && url.pathname === "/dashboard") {
      const seller = (url.searchParams.get("seller") || "").trim();
      const month = (url.searchParams.get("month") || "").trim();
      const hideExpired = url.searchParams.get("hideExpired") === "1" || url.searchParams.get("hideExpired") === "true";
      const currentMonth = new Date(nowFn()).toISOString().slice(0, 7);
      const invoices = isLikelySolanaAddress(seller)
        ? filterInvoicesByMonth(await store.listBySeller(seller, nowFn()), month)
        : [];
      return new Response(renderDashboardPage(invoices, seller, month, currentMonth, hideExpired), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (request.method === "GET" && url.pathname === "/api/dashboard") {
      const seller = (url.searchParams.get("seller") || "").trim();
      const month = (url.searchParams.get("month") || "").trim();
      if (!isLikelySolanaAddress(seller)) {
        return Response.json({ error: "Pass ?seller=<your Solana wallet address>." }, { status: 400 });
      }
      const invoices = filterInvoicesByMonth(await store.listBySeller(seller, nowFn()), month);
      return Response.json({ invoices });
    }

    if (request.method === "GET" && url.pathname === "/api/dashboard/export.csv") {
      const seller = (url.searchParams.get("seller") || "").trim();
      const month = (url.searchParams.get("month") || "").trim();
      if (!isLikelySolanaAddress(seller)) {
        return Response.json({ error: "Pass ?seller=<your Solana wallet address>." }, { status: 400 });
      }
      const invoices = filterInvoicesByMonth(await store.listBySeller(seller, nowFn()), month);
      const csvName = /^\d{4}-\d{2}$/.test(month)
        ? `tender-payments-${month}.csv`
        : "tender-payments.csv";
      return new Response(invoicesToCsv(invoices), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${csvName}"`,
        },
      });
    }

    const tagMatch = url.pathname.match(/^\/tag\/([A-Za-z0-9_-]+)$/);
    if (request.method === "GET" && tagMatch) {
      const inv = await store.get(tagMatch[1], nowFn());
      if (!inv) return notFound("tag");
      const links = buildInvoiceShareLinks(inv, url.origin);
      return new Response(renderPrintableTagPage(inv, links), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const cardMatch = url.pathname.match(/^\/pay\/([A-Za-z0-9_-]+)\/card\.png$/);
    if ((request.method === "GET" || request.method === "HEAD") && cardMatch) {
      const inv = await store.get(cardMatch[1], nowFn());
      if (!inv) return new Response("Not found", { status: 404 });
      const png = await renderSvgToPng(renderPayCardSvg(inv));
      return new Response(request.method === "HEAD" ? null : Buffer.from(png), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          // Short cache: the card turns to PAID when the payment lands.
          "Cache-Control": "public, max-age=300",
        },
      });
    }

    const posMatch = url.pathname.match(/^\/pos\/([A-Za-z0-9_-]+)$/);
    if (request.method === "GET" && posMatch) {
      const inv = await store.get(posMatch[1], nowFn());
      if (!inv) return notFound("pay");
      return new Response(renderPosPage(inv, buildInvoiceShareLinks(inv, url.origin)), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const receiptMatch = url.pathname.match(/^\/receipt\/([A-Za-z0-9_-]+)$/);
    if (request.method === "GET" && receiptMatch) {
      const inv = await store.get(receiptMatch[1], nowFn());
      if (!inv) return notFound("receipt");
      return new Response(renderReceiptPage(inv), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const payPageMatch = url.pathname.match(/^\/pay\/([A-Za-z0-9_-]+)$/);
    if (request.method === "GET" && payPageMatch) {
      const inv = await store.get(payPageMatch[1], nowFn());
      if (!inv) return notFound("pay");
      return new Response(renderPayerPage(inv, url.origin), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const tokensMatch = url.pathname.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)\/tokens$/);
    if (request.method === "POST" && tokensMatch) {
      const inv = await store.get(tokensMatch[1], nowFn());
      if (!inv) return Response.json({ error: "Invoice not found." }, { status: 404 });
      const body = (await request.json()) as {
        walletAddress?: string | null;
        balances?: Array<{ mint: string; balanceUi: number }> | null;
      };
      let balances: Array<{ mint: string; balanceUi: number }>;
      let balancesKnown = Boolean(body.balances && body.balances.length > 0);
      const settlementMintForRead = SETTLEMENT_MINTS[inv.settlementAsset].mint;
      if (body.balances && body.balances.length > 0) {
        balances = body.balances;
      } else if (body.walletAddress && isValidSolanaAddress(body.walletAddress)) {
        try {
          // The connected wallet's real holdings, so the page never shows a made-up zero.
          balances = await readWalletBalances({
            rpcUrl: env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com",
            owner: body.walletAddress,
            alwaysInclude: [settlementMintForRead, WRAPPED_SOL_MINT],
            fetchFn: deps.fetchFn,
          });
          balancesKnown = true;
        } catch (caught) {
          captureError(caught, "index.ts:read-wallet-balances", "warning");
          balances = [
            { mint: settlementMintForRead, balanceUi: 0 },
            { mint: WRAPPED_SOL_MINT, balanceUi: 0 },
          ];
        }
      } else {
        balances = [
          { mint: SETTLEMENT_MINTS.USDC.mint, balanceUi: 0 },
          { mint: WRAPPED_SOL_MINT, balanceUi: 0 },
          { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", balanceUi: 0 },
        ];
      }
      const cgClient = new CoinGeckoPricingClient({
        mode: resolveMode(env),
        apiKey: env.COINGECKO_API_KEY,
        fetchFn: deps.fetchFn,
      });
      const settlementMint = SETTLEMENT_MINTS[inv.settlementAsset].mint;
      const assessed = [];
      for (const b of balances) {
        try {
          const item = await assessPayerToken({
            client: cgClient,
            mint: b.mint,
            settlementUsdAmount: inv.usdAmount,
            settlementMint,
            settlementAmount: inv.settlementAmount,
            fiatLabel: `${inv.fiatAmount} ${inv.fiatCurrency}`,
            maxImpactPct: Number(env.PRICE_GUARD_MAX_GAP_PCT || "3.0"),
          });
          // Paying in SOL wraps it into a temporary token account (rent ~0.00204 SOL, returned in
          // the same transaction) and the wallet must keep its own rent-exempt minimum (~0.00089 SOL),
          // so a SOL balance only counts once it covers the swap amount plus that headroom.
          const solHeadroom = b.mint === WRAPPED_SOL_MINT ? SOL_PAYMENT_HEADROOM : 0;
          const hasEnough = b.balanceUi >= item.requiredTokenAmount + solHeadroom;
          const isRisky = item.securityWarnings.length > 0;
          const eligibility =
            item.status !== "can_pay"
              ? item.status
              : balancesKnown && !hasEnough
                ? "not_enough"
                : isRisky
                  ? "risky_token"
                  : "can_pay";
          const balanceUsd = Number((b.balanceUi * item.priceUsd).toFixed(2));
          const statusLabel =
            eligibility === "can_pay"
              ? "Can pay"
              : eligibility === "not_enough"
                ? "Not enough"
                : eligibility === "risky_token"
                  ? "Risky token (mint can still be changed)"
                  : `Market too thin (you would lose ~${Math.max(1, Math.round(item.estimatedImpactPct))}%)`;
          assessed.push({
            ...item,
            balanceUi: b.balanceUi,
            balanceUsd,
            eligibility,
            statusLabel,
            statusMessage:
              eligibility === "not_enough"
                ? solHeadroom > 0
                  ? `Need ${formatTokenAmount(item.requiredTokenAmount + solHeadroom, item.symbol)} including ~${solHeadroom} SOL for network fees and a temporary account (you have ${formatTokenAmount(b.balanceUi, item.symbol)}).`
                  : `Need ${formatTokenAmount(item.requiredTokenAmount, item.symbol)} (you have ${formatTokenAmount(b.balanceUi, item.symbol)}).`
                : eligibility === "risky_token"
                  ? "Risky token (mint can still be changed) — swap may fail or lose value."
                  : item.statusMessage,
          });
        } catch (caught) {
          captureError(caught, "index.ts:354", "warning");
          continue;
        }
      }
      return Response.json({ tokens: assessed });
    }

    if (request.method === "POST" && url.pathname === "/api/bills") {
      try {
        const parsed = CreateBillBodySchema.safeParse(await request.json());
        if (!parsed.success) {
          return Response.json({ error: "Enter a positive amount, description, valid Solana address and 2 to 20 people." }, { status: 400 });
        }
        const data = parsed.data;
        const amounts = splitAmounts(data.fiatAmount, data.shares);
        if (amounts.some((a) => !(a > 0))) {
          return Response.json({ error: "The amount is too small to split that many ways." }, { status: 400 });
        }
        const walletCheck = await validateSellerWalletAddress(data.sellerAddress, { rpcUrl: env.SOLANA_RPC_URL, fetchFn: deps.fetchFn });
        if (!walletCheck.ok) return Response.json({ error: walletCheck.error }, { status: 400 });
        const cgClient = new CoinGeckoPricingClient({ mode: resolveMode(env), apiKey: env.COINGECKO_API_KEY, fetchFn: deps.fetchFn });
        // One price for the whole bill, so every share uses the same rate.
        const quote = await convertFiatToSettlement({
          client: cgClient,
          fiatAmount: data.fiatAmount,
          fiatCurrency: data.fiatCurrency,
          settlementAsset: data.settlementAsset,
          nowMs: nowFn(),
        });
        const nowMs = nowFn();
        const billId = makeBillId();
        const base = data.description.trim().slice(0, 96);
        const shares: InvoiceRecord[] = amounts.map((amt, i) => ({
          id: shareInvoiceId(billId, i + 1),
          createdAt: new Date(nowMs).toISOString(),
          expiresAt: new Date(nowMs + data.ttlMinutes * 60_000).toISOString(),
          fiatAmount: amt,
          fiatCurrency: quote.fiatCurrency,
          settlementAsset: quote.settlementAsset,
          settlementAmount: Number(((quote.settlementAmount * amt) / data.fiatAmount).toFixed(6)),
          usdAmount: Number(((quote.usdAmount * amt) / data.fiatAmount).toFixed(6)),
          description: `${base} · share ${i + 1} of ${amounts.length}`,
          sellerName: data.sellerName?.trim() ? data.sellerName.trim().slice(0, 60) : null,
          sellerAddress: data.sellerAddress.trim(),
          status: "pending",
          paidAt: null,
          txSignature: null,
          payerMint: null,
          payerSymbol: null,
          payerAmount: null,
          historicalFiatValue: null,
          priceSourceUrl: quote.sourceUrl,
          priceFetchedAt: quote.fetchedAt,
        }));
        for (const inv of shares) await store.create(inv);
        return Response.json(
          {
            billId,
            billUrl: `${url.origin}/bill/${billId}`,
            qrSvgUrl: `${url.origin}/api/bills/${billId}/qr.svg`,
            shares: shares.map((x) => ({ id: x.id, fiatAmount: x.fiatAmount, settlementAmount: x.settlementAmount })),
            fiatAmount: data.fiatAmount,
            fiatCurrency: quote.fiatCurrency,
            settlementAsset: quote.settlementAsset,
            settlementAmount: quote.settlementAmount,
            priceFetchedAt: quote.fetchedAt,
          },
          { status: 201 }
        );
      } catch (err) {
        captureError(err, "index.ts:bills", "warning");
        if (err instanceof PricingError) return Response.json({ error: err.message, code: err.code }, { status: 400 });
        return Response.json({ error: "Unable to create the bill right now." }, { status: 500 });
      }
    }

    const billMatch = url.pathname.match(/^\/(?:bill|api\/bills)\/(bill_[a-f0-9]{10})(\/qr\.svg)?$/);
    if (request.method === "GET" && billMatch) {
      const shares: InvoiceRecord[] = [];
      for (let n = 1; n <= 20; n++) {
        const inv = await store.get(shareInvoiceId(billMatch[1], n), nowFn());
        if (!inv) break;
        shares.push(inv);
      }
      if (shares.length === 0) return notFound("pay");
      if (billMatch[2]) {
        return new Response(renderPaymentQrSvg(`${url.origin}/bill/${billMatch[1]}`), { status: 200, headers: { "Content-Type": "image/svg+xml; charset=utf-8" } });
      }
      return new Response(renderBillPage(billMatch[1], shares, url.origin), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    if (request.method === "POST" && url.pathname === "/api/invoices") {
      try {
        const parsed = CreateInvoiceBodySchema.safeParse(await request.json());
        if (!parsed.success) {
          return Response.json(
            { error: "Enter a positive amount, description, and valid Solana address." },
            { status: 400 }
          );
        }
        const data = parsed.data;
        const walletCheck = await validateSellerWalletAddress(data.sellerAddress, {
          rpcUrl: env.SOLANA_RPC_URL,
          fetchFn: deps.fetchFn,
        });
        if (!walletCheck.ok) {
          return Response.json({ error: walletCheck.error }, { status: 400 });
        }

        const cgClient = new CoinGeckoPricingClient({
          mode: resolveMode(env),
          apiKey: env.COINGECKO_API_KEY,
          fetchFn: deps.fetchFn,
        });
        const quote = await convertFiatToSettlement({
          client: cgClient,
          fiatAmount: data.fiatAmount,
          fiatCurrency: data.fiatCurrency,
          settlementAsset: data.settlementAsset,
          nowMs: nowFn(),
        });

        const nowMs = nowFn();
        const inv: InvoiceRecord = {
          id: makeInvoiceId(),
          createdAt: new Date(nowMs).toISOString(),
          expiresAt: new Date(nowMs + data.ttlMinutes * 60_000).toISOString(),
          fiatAmount: quote.fiatAmount,
          fiatCurrency: quote.fiatCurrency,
          settlementAsset: quote.settlementAsset,
          settlementAmount: quote.settlementAmount,
          usdAmount: quote.usdAmount,
          description: data.description.trim(),
          sellerName: data.sellerName?.trim() ? data.sellerName.trim().slice(0, 60) : null,
          sellerAddress: data.sellerAddress.trim(),
          status: "pending",
          paidAt: null,
          txSignature: null,
          payerMint: null,
          payerSymbol: null,
          payerAmount: null,
          historicalFiatValue: null,
          priceSourceUrl: quote.sourceUrl,
          priceFetchedAt: quote.fetchedAt,
        };
        await store.create(inv);
        return Response.json(
          { invoice: inv, links: buildInvoiceShareLinks(inv, url.origin) },
          { status: 201 }
        );
      } catch (err) {
        captureError(err, "index.ts:419", "warning");
        if (err instanceof PricingError) {
          return Response.json({ error: err.message, code: err.code }, { status: 400 });
        }
        return Response.json({ error: "Unable to create invoice right now." }, { status: 500 });
      }
    }

    const qrMatch = url.pathname.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)\/qr\.svg$/);
    if (request.method === "GET" && qrMatch) {
      const inv = await store.get(qrMatch[1], nowFn());
      if (!inv) return new Response("Not found", { status: 404 });
      const links = buildInvoiceShareLinks(inv, url.origin);
      return new Response(renderPaymentQrSvg(links.payUrl), {
        status: 200,
        headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
      });
    }

    const quoteMatch = url.pathname.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)\/quote$/);
    if (request.method === "POST" && quoteMatch) {
      try {
        const inv = await store.get(quoteMatch[1], nowFn());
        if (!inv) return Response.json({ error: "Invoice not found." }, { status: 404 });
        const body = (await request.json()) as { payerMint?: string };
        const payerMint = String(body?.payerMint || "").trim();
        if (!isValidSolanaAddress(payerMint)) {
          return Response.json({ error: "Invalid token mint address." }, { status: 400 });
        }
        const cgClient = new CoinGeckoPricingClient({
          mode: resolveMode(env),
          apiKey: env.COINGECKO_API_KEY,
          fetchFn: deps.fetchFn,
        });
        const quote = await buildPaymentQuote({
          invoice: inv,
          payerMint,
          cgClient,
          jupiterBaseUrl: env.JUPITER_API_BASE,
          maxGapPct: Number(env.PRICE_GUARD_MAX_GAP_PCT || "3.0"),
          fetchFn: deps.fetchFn,
          nowMs: nowFn(),
        });
        quoteCache.set(quote.quoteId, quote);
        return Response.json({ quote });
      } catch (err) {
        captureError(err, "index.ts:464", "warning");
        if (err instanceof SettlementError || err instanceof PricingError) {
          return Response.json({ error: err.message, code: err.code }, { status: 400 });
        }
        return Response.json({ error: "Unable to build quote right now." }, { status: 500 });
      }
    }

    const buildTxMatch = url.pathname.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)\/build-tx$/);
    if (request.method === "POST" && buildTxMatch) {
      try {
        const inv = await store.get(buildTxMatch[1], nowFn());
        if (!inv) return Response.json({ error: "Invoice not found." }, { status: 404 });
        const body = (await request.json()) as { quoteId?: string; payerAddress?: string; recentBlockhash?: string };
        const quote = body.quoteId ? quoteCache.get(body.quoteId) : undefined;
        if (!quote || quote.invoiceId !== inv.id) {
          return Response.json({ error: "Quote not found or expired. Please refresh quote." }, { status: 400 });
        }
        if (!body.payerAddress || !isValidSolanaAddress(body.payerAddress)) {
          return Response.json({ error: "Connect a valid Solana wallet first." }, { status: 400 });
        }
        let blockhash = body.recentBlockhash;
        if (!blockhash) {
          const rpcUrl = env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com";
          const res = await (deps.fetchFn || ((i, init) => fetch(i, init)))(rpcUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [{ commitment: "confirmed" }] }),
          });
          const rpcJson = (await res.json()) as { result?: { value?: { blockhash?: string } } };
          blockhash = rpcJson.result?.value?.blockhash || "11111111111111111111111111111111";
        }
        const built = await buildSettlementTransaction({
          invoice: inv,
          quote,
          payerAddress: body.payerAddress,
          recentBlockhash: blockhash,
          jupiterBaseUrl: env.JUPITER_API_BASE,
          rpcUrl: env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com",
          fetchFn: deps.fetchFn,
          nowMs: nowFn(),
        });
        return Response.json(built);
      } catch (err) {
        captureError(err, "index.ts:507", "warning");
        if (err instanceof SettlementError) {
          return Response.json({ error: err.message, code: err.code }, { status: 400 });
        }
        return Response.json({ error: "Unable to build settlement transaction." }, { status: 500 });
      }
    }

    const confirmMatch = url.pathname.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)\/confirm$/);
    if (request.method === "POST" && confirmMatch) {
      const inv = await store.get(confirmMatch[1], nowFn());
      if (!inv) return Response.json({ error: "Invoice not found." }, { status: 404 });
      const body = (await request.json().catch(() => ({}))) as {
        txSignature?: string;
        payerMint?: string;
        payerSymbol?: string;
      };
      const sig = String(body.txSignature || "").trim();
      if (!sig) {
        return Response.json({ error: "Transaction signature is required." }, { status: 400 });
      }
      if (inv.status === "paid") {
        return Response.json({ invoice: inv, confirmed: true });
      }
      const accepted = await acceptPayment(inv, sig, body.payerMint, body.payerSymbol, env, store, { historical: true });
      if (!accepted.ok) {
        return Response.json(
          { error: accepted.reason, confirmed: false },
          { status: accepted.pending ? 202 : accepted.reused ? 409 : 400 }
        );
      }
      return Response.json({ invoice: accepted.invoice, confirmed: true });
    }

    const pollMatch = url.pathname.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)\/poll$/);
    if (request.method === "GET" && pollMatch) {
      const inv = await store.get(pollMatch[1], nowFn());
      if (!inv) return Response.json({ error: "Invoice not found." }, { status: 404 });
      if (inv.status === "paid") {
        const shown = (await repairPayerFromChain(inv, env, store)) || inv;
        return Response.json({ paid: true, invoice: shown, paidLabel: `Paid ${formatFiat(inv.fiatAmount, inv.fiatCurrency)}` });
      }
      let sig = (url.searchParams.get("sig") || "").trim();
      if (!sig && inv.status === "pending") {
        sig = (await findPayment({ invoice: inv, rpcUrl: env.SOLANA_RPC_URL || "https://solana-rpc.publicnode.com", fetchFn: deps.fetchFn })) || "";
      }
      if (sig) {
        const accepted = await acceptPayment(inv, sig, url.searchParams.get("mint"), url.searchParams.get("symbol"), env, store, { historical: false });
        if (accepted.ok) {
          return Response.json({
            paid: true,
            invoice: accepted.invoice,
            paidLabel: `Paid ${formatFiat(inv.fiatAmount, inv.fiatCurrency)}`,
          });
        }
        if (!accepted.pending) {
          return Response.json({ paid: false, invoice: inv, error: accepted.reason });
        }
      }
      return Response.json({ paid: false, invoice: inv });
    }

    const getInvMatch = url.pathname.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)$/);
    if (request.method === "GET" && getInvMatch) {
      const inv = await store.get(getInvMatch[1], nowFn());
      if (!inv) return Response.json({ error: "Invoice not found." }, { status: 404 });
      return Response.json({ invoice: inv, links: buildInvoiceShareLinks(inv, url.origin) });
    }

    if (request.method === "GET" && url.pathname === "/og.png") {
      const png = await renderSvgToPng(renderHomeCardSvg(), 1200);
      return new Response(png, {
        status: 200,
        headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/favicon.png" ||
        url.pathname === "/apple-touch-icon.png" ||
        url.pathname === "/apple-touch-icon-precomposed.png")
    ) {
      const png = await renderSvgToPng(FAVICON_SVG, url.pathname === "/favicon.png" ? 64 : 180);
      return new Response(png, {
        status: 200,
        headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
      });
    }

    if (request.method === "GET" && (url.pathname === "/favicon.ico" || url.pathname === "/favicon.svg")) {
      return new Response(FAVICON_SVG, {
        status: 200,
        headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" },
      });
    }

    if (request.method === "GET" && url.pathname === "/robots.txt") {
      return new Response("User-agent: *\nDisallow: /pay/\nDisallow: /receipt/\nDisallow: /tag/\n", {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    return notFound("page", { unmatched: true });
  };
}

const defaultApp = createTenderApp();

/** HTML 404. `unmatched` marks paths no route knows, so error reporting groups them into one issue. */
function notFound(kind: Parameters<typeof renderNotFoundPage>[0], opts: { unmatched?: boolean } = {}): Response {
  const headers: Record<string, string> = { "Content-Type": "text/html; charset=utf-8" };
  if (opts.unmatched) headers["X-Route"] = "unmatched";
  return new Response(renderNotFoundPage(kind), { status: 404, headers });
}

export function handleRequest(request: Request, env: Env): Promise<Response> {
  return defaultApp(request, env);
}

export default Sentry.withSentry((env: Env) => sentryOptions(env, "tender@0.1.0"), {
  async fetch(request: Request, env: Env): Promise<Response> {
    return reportResponse(request, await handleRequest(request, env));
  },
} satisfies ExportedHandler<Env>);
