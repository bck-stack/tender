import {
  AddressLookupTableAccount,
  PublicKey,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { CoinGeckoPricingClient } from "../coingecko/client.js";
import type { InvoiceRecord } from "../invoices/store.js";
import { assessPayerToken, SETTLEMENT_MINTS } from "../pricing/converter.js";
import { captureError } from "../observability.js";
import { fetchRetry } from "../net/fetchRetry.js";

export const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
);
export const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);
export const SYSTEM_PROGRAM_ID = new PublicKey(
  "11111111111111111111111111111111"
);

export class SettlementError extends Error {
  constructor(
    message: string,
    readonly code: "PRICE_GUARD" | "THIN_LIQUIDITY" | "QUOTE_EXPIRED" | "JUPITER_ERROR" | "INVOICE_INACTIVE"
  ) {
    super(message);
    this.name = "SettlementError";
  }
}

export interface JupiterQuoteResponse {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold?: string;
  swapMode: "ExactOut" | "ExactIn";
  priceImpactPct?: string;
  swapUsdValue?: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
}

export interface PaymentQuote {
  quoteId: string;
  invoiceId: string;
  mode: "direct" | "exact_out" | "exact_in_buffer";
  payerMint: string;
  payerSymbol: string;
  payerDecimals: number;
  inAmountAtomic: string;
  inAmountUi: number;
  settlementMint: string;
  settlementAmountUi: number;
  outAmountAtomic: string;
  cgReferencePriceUsd: number;
  impliedPriceUsd: number;
  priceGapPct: number;
  estimatedImpactPct: number;
  routeLabels: string[];
  securityWarnings: string[];
  createdAtMs: number;
  expiresAtMs: number;
  rawJupiterQuote: JupiterQuoteResponse | null;
}

export function deriveAta(owner: PublicKey, mint: PublicKey): PublicKey {
  const [ata] = PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );
  return ata;
}

export function createAtaIdempotentInstruction(
  payer: PublicKey,
  ata: PublicKey,
  owner: PublicKey,
  mint: PublicKey
): TransactionInstruction {
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]), // CreateIdempotent instruction index = 1
  });
}

export function createSplTransferCheckedInstruction(params: {
  sourceAta: PublicKey;
  mint: PublicKey;
  destAta: PublicKey;
  owner: PublicKey;
  amountAtomic: bigint;
  decimals: number;
}): TransactionInstruction {
  const data = Buffer.alloc(10);
  data.writeUInt8(12, 0); // SPL Token TransferChecked = 12
  data.writeBigUInt64LE(params.amountAtomic, 1);
  data.writeUInt8(params.decimals, 9);

  return new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: params.sourceAta, isSigner: false, isWritable: true },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: params.destAta, isSigner: false, isWritable: true },
      { pubkey: params.owner, isSigner: true, isWritable: false },
    ],
    data,
  });
}

export function createMemoInstruction(signer: PublicKey, text: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    data: Buffer.from(text, "utf8"),
  });
}

export async function buildPaymentQuote(params: {
  invoice: InvoiceRecord;
  payerMint: string;
  cgClient: CoinGeckoPricingClient;
  jupiterBaseUrl?: string;
  maxGapPct?: number;
  fetchFn?: typeof fetch;
  nowMs?: number;
}): Promise<PaymentQuote> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.invoice.status !== "pending") {
    throw new SettlementError(`Invoice is ${params.invoice.status}.`, "INVOICE_INACTIVE");
  }
  const maxGapPct = params.maxGapPct ?? 3.0;
  const fetchFn = params.fetchFn || ((input, init) => fetch(input, init));
  const jupBase = (params.jupiterBaseUrl || "https://lite-api.jup.ag/swap/v1").replace(/\/$/, "");
  const settlementInfo = SETTLEMENT_MINTS[params.invoice.settlementAsset];

  const assessment = await assessPayerToken({
    client: params.cgClient,
    mint: params.payerMint,
    settlementUsdAmount: params.invoice.usdAmount,
    settlementMint: settlementInfo.mint,
    fiatLabel: `${params.invoice.fiatAmount} ${params.invoice.fiatCurrency}`,
    maxImpactPct: maxGapPct,
  });

  if (assessment.status !== "can_pay") {
    throw new SettlementError(assessment.statusMessage, "THIN_LIQUIDITY");
  }

  const outAmountAtomicNum = Math.max(
    1,
    Math.round(params.invoice.settlementAmount * 10 ** settlementInfo.decimals)
  );

  // Direct stablecoin payment skips Jupiter swap
  if (params.payerMint === settlementInfo.mint) {
    return {
      quoteId: `q_${crypto.randomUUID().slice(0, 8)}`,
      invoiceId: params.invoice.id,
      mode: "direct",
      payerMint: params.payerMint,
      payerSymbol: assessment.symbol,
      payerDecimals: assessment.decimals,
      inAmountAtomic: String(outAmountAtomicNum),
      inAmountUi: params.invoice.settlementAmount,
      settlementMint: settlementInfo.mint,
      settlementAmountUi: params.invoice.settlementAmount,
      outAmountAtomic: String(outAmountAtomicNum),
      cgReferencePriceUsd: assessment.priceUsd,
      impliedPriceUsd: assessment.priceUsd,
      priceGapPct: 0,
      estimatedImpactPct: 0,
      routeLabels: ["Direct SPL Transfer"],
      securityWarnings: assessment.securityWarnings,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 30_000,
      rawJupiterQuote: null,
    };
  }

  // Try ExactOut first so seller receives exact settlement amount
  let mode: "exact_out" | "exact_in_buffer" = "exact_out";
  let quoteUrl = `${jupBase}/quote?inputMint=${encodeURIComponent(params.payerMint)}&outputMint=${encodeURIComponent(settlementInfo.mint)}&amount=${outAmountAtomicNum}&swapMode=ExactOut&slippageBps=50`;
  const jupiterGet = async (url: string): Promise<Response> => {
    let r: Response;
    try {
      r = await fetchRetry(fetchFn, url, {}, { timeoutMs: 10_000 });
    } catch (caught) {
      captureError(caught, "solana/settlement.ts:jupiter-quote", "warning");
      throw new SettlementError("The swap service is not answering right now. Try again in a moment.", "JUPITER_ERROR");
    }
    if (r.status === 429 || r.status >= 500) {
      throw new SettlementError(
        `The swap service is busy (HTTP ${r.status}). Try again in a moment.`,
        "JUPITER_ERROR"
      );
    }
    return r;
  };
  let res = await jupiterGet(quoteUrl);

  if (!res.ok) {
    // Fallback to ExactIn with 1.5% buffer if ExactOut route is unavailable
    mode = "exact_in_buffer";
    const estInAtomic = Math.max(
      1,
      Math.ceil((params.invoice.usdAmount * 1.015 / assessment.priceUsd) * 10 ** assessment.decimals)
    );
    quoteUrl = `${jupBase}/quote?inputMint=${encodeURIComponent(params.payerMint)}&outputMint=${encodeURIComponent(settlementInfo.mint)}&amount=${estInAtomic}&swapMode=ExactIn&slippageBps=50`;
    res = await jupiterGet(quoteUrl);
    if (!res.ok) {
      throw new SettlementError(
        `No swap route found from ${assessment.symbol} to ${params.invoice.settlementAsset}.`,
        "JUPITER_ERROR"
      );
    }
  }

  const jupQuote = (await res.json()) as JupiterQuoteResponse;
  const inAmountUi = Number(jupQuote.inAmount) / 10 ** assessment.decimals;
  const outAmountUi = Number(jupQuote.outAmount) / 10 ** settlementInfo.decimals;
  if (!(inAmountUi > 0) || !(outAmountUi > 0)) {
    throw new SettlementError("Invalid swap quote amounts returned by router.", "JUPITER_ERROR");
  }

  const impliedPriceUsd = params.invoice.usdAmount / inAmountUi;
  const priceGapPct = Number(
    ((Math.abs(impliedPriceUsd - assessment.priceUsd) / assessment.priceUsd) * 100).toFixed(2)
  );
  if (priceGapPct > maxGapPct) {
    throw new SettlementError(
      `Swap quote differs by ${priceGapPct}% from CoinGecko reference price (limit ${maxGapPct}%). Pick another token.`,
      "PRICE_GUARD"
    );
  }

  const routeLabels = (jupQuote.routePlan || [])
    .map((r) => r.swapInfo?.label)
    .filter((x): x is string => Boolean(x));

  return {
    quoteId: `q_${crypto.randomUUID().slice(0, 8)}`,
    invoiceId: params.invoice.id,
    mode,
    payerMint: params.payerMint,
    payerSymbol: assessment.symbol,
    payerDecimals: assessment.decimals,
    inAmountAtomic: jupQuote.inAmount,
    inAmountUi: Number(inAmountUi.toFixed(6)),
    settlementMint: settlementInfo.mint,
    settlementAmountUi: params.invoice.settlementAmount,
    outAmountAtomic: jupQuote.outAmount,
    cgReferencePriceUsd: assessment.priceUsd,
    impliedPriceUsd: Number(impliedPriceUsd.toFixed(6)),
    priceGapPct,
    estimatedImpactPct: assessment.estimatedImpactPct,
    routeLabels: routeLabels.length ? routeLabels : ["Jupiter"],
    securityWarnings: assessment.securityWarnings,
    createdAtMs: nowMs,
    expiresAtMs: nowMs + 30_000,
    rawJupiterQuote: jupQuote,
  };
}

export async function buildSettlementTransaction(params: {
  invoice: InvoiceRecord;
  quote: PaymentQuote;
  payerAddress: string;
  recentBlockhash: string;
  jupiterBaseUrl?: string;
  rpcUrl?: string;
  fetchFn?: typeof fetch;
  nowMs?: number;
}): Promise<{
  transactionBase64: string;
  memoText: string;
  mode: PaymentQuote["mode"];
  version: "legacy" | "v0";
}> {
  const nowMs = params.nowMs ?? Date.now();
  if (nowMs > params.quote.expiresAtMs) {
    throw new SettlementError("Quote expired after 30 seconds. Refresh quote to continue.", "QUOTE_EXPIRED");
  }
  if (params.invoice.status !== "pending") {
    throw new SettlementError(`Invoice is ${params.invoice.status}.`, "INVOICE_INACTIVE");
  }

  const payer = new PublicKey(params.payerAddress);
  const seller = new PublicKey(params.invoice.sellerAddress);
  const settlementMint = new PublicKey(params.quote.settlementMint);
  const sellerAta = deriveAta(seller, settlementMint);
  const payerSettlementAta = deriveAta(payer, settlementMint);
  const memoText = `tender:${params.invoice.id}`;

  if (params.quote.mode === "direct") {
    const tx = new Transaction({
      recentBlockhash: params.recentBlockhash,
      feePayer: payer,
    });
    tx.add(createAtaIdempotentInstruction(payer, sellerAta, seller, settlementMint));
    tx.add(
      createSplTransferCheckedInstruction({
        sourceAta: payerSettlementAta,
        mint: settlementMint,
        destAta: sellerAta,
        owner: payer,
        amountAtomic: BigInt(params.quote.outAmountAtomic),
        decimals: 6,
      })
    );
    tx.add(createMemoInstruction(payer, memoText));
    const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
    return {
      transactionBase64: Buffer.from(serialized).toString("base64"),
      memoText,
      mode: "direct",
      version: "legacy",
    };
  }

  // Jupiter swap + transfer to seller ATA + memo in one transaction
  const fetchFn = params.fetchFn || ((input, init) => fetch(input, init));
  const jupBase = (params.jupiterBaseUrl || "https://lite-api.jup.ag/swap/v1").replace(/\/$/, "");
  const swapRes = await fetchRetry(fetchFn, `${jupBase}/swap-instructions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      quoteResponse: params.quote.rawJupiterQuote,
      userPublicKey: payer.toBase58(),
      wrapAndUnwrapSol: true,
    }),
  }, { timeoutMs: 10_000 });

  if (!swapRes.ok) {
    throw new SettlementError("Failed to build Jupiter swap instructions.", "JUPITER_ERROR");
  }

  const swapJson = (await swapRes.json()) as {
    computeBudgetInstructions?: SerializedIx[];
    setupInstructions?: SerializedIx[];
    swapInstruction?: SerializedIx;
    cleanupInstruction?: SerializedIx | null;
    addressLookupTableAddresses?: string[];
  };

  const instructions: TransactionInstruction[] = [];
  for (const ix of swapJson.computeBudgetInstructions || []) {
    instructions.push(deserializeIx(ix));
  }
  for (const ix of swapJson.setupInstructions || []) {
    instructions.push(deserializeIx(ix));
  }
  if (swapJson.swapInstruction) {
    instructions.push(deserializeIx(swapJson.swapInstruction));
  }
  if (swapJson.cleanupInstruction) {
    instructions.push(deserializeIx(swapJson.cleanupInstruction));
  }

  instructions.push(createAtaIdempotentInstruction(payer, sellerAta, seller, settlementMint));
  instructions.push(
    createSplTransferCheckedInstruction({
      sourceAta: payerSettlementAta,
      mint: settlementMint,
      destAta: sellerAta,
      owner: payer,
      amountAtomic: BigInt(Math.round(params.invoice.settlementAmount * 1_000_000)),
      decimals: 6,
    })
  );
  instructions.push(createMemoInstruction(payer, memoText));

  const altAddresses = swapJson.addressLookupTableAddresses || [];
  if (altAddresses.length > 0 && params.rpcUrl) {
    const lookupAccounts = await fetchLookupTables(params.rpcUrl, altAddresses, fetchFn);
    const msgV0 = new TransactionMessage({
      payerKey: payer,
      recentBlockhash: params.recentBlockhash,
      instructions,
    }).compileToV0Message(lookupAccounts);
    const vtx = new VersionedTransaction(msgV0);
    return {
      transactionBase64: Buffer.from(vtx.serialize()).toString("base64"),
      memoText,
      mode: params.quote.mode,
      version: "v0",
    };
  }

  const tx = new Transaction({
    recentBlockhash: params.recentBlockhash,
    feePayer: payer,
  });
  for (const ix of instructions) tx.add(ix);
  const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  return {
    transactionBase64: Buffer.from(serialized).toString("base64"),
    memoText,
    mode: params.quote.mode,
    version: "legacy",
  };
}

async function fetchLookupTables(
  rpcUrl: string,
  addresses: string[],
  fetchFn: typeof fetch
): Promise<AddressLookupTableAccount[]> {
  const res = await fetchRetry(fetchFn, rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getMultipleAccounts",
      params: [addresses, { encoding: "base64" }],
    }),
  }, { timeoutMs: 8_000 });
  if (!res.ok) return [];
  const json = (await res.json()) as {
    result?: { value?: Array<{ data?: [string, string] } | null> };
  };
  const values = json.result?.value || [];
  const out: AddressLookupTableAccount[] = [];
  for (let i = 0; i < addresses.length; i += 1) {
    const rawB64 = values[i]?.data?.[0];
    if (!rawB64) continue;
    out.push(
      new AddressLookupTableAccount({
        key: new PublicKey(addresses[i]),
        state: AddressLookupTableAccount.deserialize(Buffer.from(rawB64, "base64")),
      })
    );
  }
  return out;
}

export async function simulateTransactionOnRpc(params: {
  transactionBase64: string;
  rpcUrl: string;
  fetchFn?: typeof fetch;
}): Promise<{ ok: boolean; err: unknown; unitsConsumed: number | null; logs: string[] }> {
  const fetchFn = params.fetchFn || ((input, init) => fetch(input, init));
  const res = await fetchRetry(fetchFn, params.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "simulateTransaction",
      params: [
        params.transactionBase64,
        {
          encoding: "base64",
          sigVerify: false,
          replaceRecentBlockhash: true,
          commitment: "confirmed",
        },
      ],
    }),
  }, { timeoutMs: 12_000 });
  const json = (await res.json()) as {
    error?: { message?: string };
    result?: { value?: { err: unknown; unitsConsumed?: number; logs?: string[] } };
  };
  if (json.error) {
    return { ok: false, err: json.error.message || json.error, unitsConsumed: null, logs: [] };
  }
  const val = json.result?.value;
  return {
    ok: val ? val.err === null : false,
    err: val ? val.err : "No simulation result",
    unitsConsumed: val?.unitsConsumed ?? null,
    logs: val?.logs ?? [],
  };
}

interface SerializedIx {
  programId: string;
  accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>;
  data: string;
}

function deserializeIx(ix: SerializedIx): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({
      pubkey: new PublicKey(a.pubkey),
      isSigner: a.isSigner,
      isWritable: a.isWritable,
    })),
    data: Buffer.from(ix.data, "base64"),
  });
}

export async function confirmPaymentOnRpc(params: {
  signature: string;
  rpcUrl: string;
  fetchFn?: typeof fetch;
}): Promise<{ confirmed: boolean; slot?: number }> {
  const fetchFn = params.fetchFn || ((input, init) => fetch(input, init));
  try {
    const res = await fetchRetry(fetchFn, params.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getSignatureStatuses",
        params: [[params.signature], { searchTransactionHistory: true }],
      }),
    }, { timeoutMs: 8_000 });
    if (!res.ok) return { confirmed: false };
    const data = (await res.json()) as {
      result?: {
        value?: Array<{ err: unknown; confirmationStatus?: string; slot?: number } | null>;
      };
    };
    const st = data.result?.value?.[0];
    if (!st || st.err !== null) return { confirmed: false };
    return {
      confirmed: st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized",
      slot: st.slot,
    };
  } catch (caught) {
    captureError(caught, "solana/settlement.ts:526", "warning");
    return { confirmed: false };
  }
}
