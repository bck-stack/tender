import { PublicKey } from "@solana/web3.js";
import { SETTLEMENT_MINTS } from "../pricing/converter.js";
import type { InvoiceRecord } from "../invoices/store.js";
import { fetchRetry } from "../net/fetchRetry.js";
import { captureError } from "../observability.js";

export const NATIVE_SOL_MINT = "So11111111111111111111111111111111111111112";
const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

/** A transaction counts for an invoice only if it landed after the invoice was made (small clock allowance). */
const CREATED_AT_SLACK_SECONDS = 120;

export type PaymentCheck =
  | {
      ok: true;
      payerAddress: string;
      /** Mint the customer spent ("So111…" for native SOL). */
      payerMint: string;
      payerAmount: number;
      blockTime: number | null;
    }
  | { ok: false; pending: boolean; reason: string };

interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

interface ParsedTx {
  blockTime: number | null;
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  } | null;
  transaction: {
    message: {
      accountKeys: Array<string | { pubkey: string }>;
      instructions?: Array<{ programId?: string; parsed?: unknown }>;
    };
  };
}

/** Change of each (owner, mint) token balance across the transaction, in atomic units. */
function tokenDeltas(meta: NonNullable<ParsedTx["meta"]>): Map<string, { owner: string; mint: string; delta: bigint; decimals: number }> {
  const out = new Map<string, { owner: string; mint: string; delta: bigint; decimals: number }>();
  const add = (b: TokenBalance, sign: 1n | -1n) => {
    if (!b.owner) return;
    const key = `${b.owner}|${b.mint}`;
    const cur = out.get(key) || { owner: b.owner, mint: b.mint, delta: 0n, decimals: b.uiTokenAmount.decimals };
    cur.delta += sign * BigInt(b.uiTokenAmount.amount);
    out.set(key, cur);
  };
  for (const b of meta.preTokenBalances || []) add(b, -1n);
  for (const b of meta.postTokenBalances || []) add(b, 1n);
  return out;
}

/**
 * Reads the transaction from Solana and accepts it for this invoice only when it succeeded,
 * landed after the invoice was created, carries this invoice's memo, and raised the seller's
 * settlement-token balance by at least the invoice amount. What the customer spent is read from the same transaction.
 */
export async function verifyInvoicePayment(params: {
  signature: string;
  invoice: InvoiceRecord;
  rpcUrl: string;
  fetchFn?: typeof fetch;
}): Promise<PaymentCheck> {
  const fetchFn = params.fetchFn || ((input, init) => fetch(input, init));
  let tx: ParsedTx | null = null;
  try {
    const res = await fetchRetry(fetchFn, params.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTransaction",
        params: [params.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }],
      }),
    }, { timeoutMs: 8_000 });
    if (!res.ok) return { ok: false, pending: true, reason: "Solana RPC did not answer." };
    const data = (await res.json()) as { result?: ParsedTx | null; error?: { message?: string } };
    if (data.error) return { ok: false, pending: false, reason: "Solana RPC rejected the signature." };
    tx = data.result ?? null;
  } catch (caught) {
    captureError(caught, "solana/verifyPayment.ts:getTransaction", "warning");
    return { ok: false, pending: true, reason: "Solana RPC did not answer." };
  }
  if (!tx || !tx.meta) return { ok: false, pending: true, reason: "Transaction not yet confirmed on Solana." };
  if (tx.meta.err !== null && tx.meta.err !== undefined) {
    return { ok: false, pending: false, reason: "The transaction failed on Solana." };
  }
  const inv = params.invoice;
  const createdSec = Math.floor(Date.parse(inv.createdAt) / 1000);
  if (tx.blockTime != null && Number.isFinite(createdSec) && tx.blockTime < createdSec - CREATED_AT_SLACK_SECONDS) {
    return { ok: false, pending: false, reason: "The transaction is older than this invoice." };
  }

  // Every Tender payment carries the memo "tender:<invoice id>" (src/solana/settlement.ts).
  const memo = `tender:${inv.id}`;
  const hasMemo = (tx.transaction.message.instructions || []).some(
    (ix) => ix.programId === MEMO_PROGRAM_ID && ix.parsed === memo
  );
  if (!hasMemo) {
    return { ok: false, pending: false, reason: "The transaction is not a payment for this invoice." };
  }

  const settle = SETTLEMENT_MINTS[inv.settlementAsset];
  const deltas = tokenDeltas(tx.meta);
  const required = BigInt(Math.round(inv.settlementAmount * 10 ** settle.decimals));
  const sellerGot = deltas.get(`${inv.sellerAddress}|${settle.mint}`)?.delta ?? 0n;
  if (sellerGot < required) {
    return { ok: false, pending: false, reason: "The transaction does not pay this invoice to the seller." };
  }

  const first = tx.transaction.message.accountKeys[0];
  const payerAddress = typeof first === "string" ? first : first?.pubkey || "";
  let payerMint = NATIVE_SOL_MINT;
  let payerAmount = 0;
  let mostSpent = 0n;
  for (const d of deltas.values()) {
    if (d.owner === payerAddress && d.mint !== NATIVE_SOL_MINT && -d.delta > mostSpent) {
      mostSpent = -d.delta;
      payerMint = d.mint;
      payerAmount = Number(-d.delta) / 10 ** d.decimals;
    }
  }
  if (mostSpent === 0n) {
    const lamports = (tx.meta.preBalances[0] ?? 0) - (tx.meta.postBalances[0] ?? 0) - (tx.meta.fee ?? 0);
    payerAmount = Math.max(0, lamports) / 1e9;
  }
  return { ok: true, payerAddress, payerMint, payerAmount, blockTime: tx.blockTime ?? null };
}

/** Display symbol for a payer mint: SOL, a settlement asset, the symbol the page quoted for that mint, or a short mint. */
export function payerSymbolFor(mint: string, quotedMint?: string | null, quotedSymbol?: string | null): string {
  if (mint === NATIVE_SOL_MINT) return "SOL";
  for (const [asset, info] of Object.entries(SETTLEMENT_MINTS)) {
    if (info.mint === mint) return asset;
  }
  if (quotedMint && quotedMint === mint && quotedSymbol && /^[A-Za-z0-9$._-]{1,12}$/.test(quotedSymbol)) return quotedSymbol;
  return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/** The seller's associated token account for the invoice's settlement token. */
export function sellerSettlementAccount(inv: InvoiceRecord): string {
  const [ata] = PublicKey.findProgramAddressSync(
    [new PublicKey(inv.sellerAddress).toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), new PublicKey(SETTLEMENT_MINTS[inv.settlementAsset].mint).toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );
  return ata.toBase58();
}

/**
 * Finds a payment for the invoice when no signature was handed to us (Blinks, other wallets,
 * a closed payment page): the newest transactions on the seller's settlement account are listed
 * with their memos, and the one carrying "tender:<invoice id>" is returned for the full check.
 */
export async function findPaymentByMemo(params: {
  invoice: InvoiceRecord;
  rpcUrl: string;
  fetchFn?: typeof fetch;
}): Promise<string | null> {
  const fetchFn = params.fetchFn || ((input, init) => fetch(input, init));
  const wanted = `tender:${params.invoice.id}`;
  try {
    const res = await fetchRetry(fetchFn, params.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getSignaturesForAddress",
        params: [sellerSettlementAccount(params.invoice), { limit: 25, commitment: "confirmed" }],
      }),
    }, { timeoutMs: 8_000 });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: Array<{ signature: string; err: unknown; memo: string | null }> };
    const hit = (Array.isArray(data.result) ? data.result : []).find(
      (r) => r.err === null && typeof r.memo === "string" && r.memo.split(/\s|;/).includes(wanted)
    );
    return hit ? hit.signature : null;
  } catch (caught) {
    captureError(caught, "solana/verifyPayment.ts:getSignaturesForAddress", "warning");
    return null;
  }
}
