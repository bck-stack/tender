import { PublicKey } from "@solana/web3.js";
import type { SettlementAsset } from "../pricing/converter.js";
import { captureError } from "../observability.js";

export type InvoiceStatus = "pending" | "paid" | "expired";

export interface InvoiceRecord {
  id: string;
  createdAt: string;
  expiresAt: string;
  fiatAmount: number;
  fiatCurrency: string;
  settlementAsset: SettlementAsset;
  settlementAmount: number;
  usdAmount: number;
  description: string;
  sellerName?: string | null;
  sellerAddress: string;
  status: InvoiceStatus;
  paidAt: string | null;
  txSignature: string | null;
  payerMint: string | null;
  payerSymbol: string | null;
  payerAmount: number | null;
  historicalFiatValue: number | null;
  priceSourceUrl: string;
  priceFetchedAt: string;
}

export function isValidSolanaAddress(address: string): boolean {
  try {
    new PublicKey(address.trim());
    return true;
  } catch (caught) {
    captureError(caught, "invoices/store.ts:32", "warning");
    return false;
  }
}

const SYSTEM_PROGRAM_ADDRESS = "11111111111111111111111111111111";

const KNOWN_NON_WALLET_ADDRESSES = new Set<string>([
  "11111111111111111111111111111111", // System Program
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", // SPL Token Program
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", // SPL Token-2022 Program
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", // Associated Token Program
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", // Memo Program
  "So11111111111111111111111111111111111111112", // Wrapped SOL mint
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC mint
  "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr", // EURC mint
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP mint
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK mint
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF mint
]);

/**
 * Validates that a seller receiving address is a standard system-owned Solana wallet
 * (never a token mint, PDA, or executable program).
 */
export async function validateSellerWalletAddress(
  address: string,
  options: { rpcUrl?: string; fetchFn?: typeof fetch } = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  const clean = address.trim();
  let pk: PublicKey;
  try {
    pk = new PublicKey(clean);
  } catch (caught) {
    captureError(caught, "invoices/store.ts:65", "warning");
    return { ok: false, error: "Invalid Solana wallet address." };
  }

  if (KNOWN_NON_WALLET_ADDRESSES.has(clean)) {
    return {
      ok: false,
      error: "Seller address is a token mint or Solana program, not a wallet. Paste your personal wallet address.",
    };
  }

  if (!PublicKey.isOnCurve(pk.toBytes())) {
    return {
      ok: false,
      error: "Seller address is an off-curve PDA or program address, not a standard wallet.",
    };
  }

  const rpcUrl = (options.rpcUrl || "").trim();
  if (rpcUrl) {
    const fetchFn = options.fetchFn || ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
    try {
      const res = await fetchFn(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getAccountInfo",
          params: [clean, { encoding: "base64" }],
        }),
        signal: AbortSignal.timeout(6_000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          result?: { value?: { executable?: boolean; owner?: string } | null };
        };
        const val = json.result?.value;
        if (val) {
          if (val.executable) {
            return {
              ok: false,
              error: "Seller address is an executable Solana program, not a wallet.",
            };
          }
          if (val.owner && val.owner !== SYSTEM_PROGRAM_ADDRESS) {
            return {
              ok: false,
              error: "Seller address is a token mint or program account, not a wallet address. Paste your personal Solana wallet address.",
            };
          }
        }
      }
    } catch (caught) {
      captureError(caught, "invoices/store.ts:118", "warning");
      // Fall back to offline curve + denylist validation if RPC is unreachable
    }
  }

  return { ok: true };
}

export interface InvoiceStore {
  create(inv: InvoiceRecord): Promise<void>;
  get(id: string, nowMs?: number): Promise<InvoiceRecord | null>;
  markPaid(params: {
    id: string;
    paidAt: string;
    txSignature: string;
    payerMint: string;
    payerSymbol: string;
    payerAmount: number;
    historicalFiatValue: number;
  }): Promise<InvoiceRecord | null>;
  listBySeller(sellerAddress?: string, nowMs?: number): Promise<InvoiceRecord[]>;
}

function applyExpiry(inv: InvoiceRecord, nowMs: number): InvoiceRecord {
  if (inv.status === "pending" && Date.parse(inv.expiresAt) <= nowMs) {
    return { ...inv, status: "expired" };
  }
  return inv;
}

export class MemoryInvoiceStore implements InvoiceStore {
  private readonly rows = new Map<string, InvoiceRecord>();

  async create(inv: InvoiceRecord): Promise<void> {
    this.rows.set(inv.id, { ...inv });
  }

  async get(id: string, nowMs = Date.now()): Promise<InvoiceRecord | null> {
    const found = this.rows.get(id);
    if (!found) return null;
    const updated = applyExpiry(found, nowMs);
    if (updated.status !== found.status) {
      this.rows.set(id, updated);
    }
    return { ...updated };
  }

  async markPaid(params: {
    id: string;
    paidAt: string;
    txSignature: string;
    payerMint: string;
    payerSymbol: string;
    payerAmount: number;
    historicalFiatValue: number;
  }): Promise<InvoiceRecord | null> {
    const found = await this.get(params.id);
    if (!found) return null;
    const updated: InvoiceRecord = {
      ...found,
      status: "paid",
      paidAt: params.paidAt,
      txSignature: params.txSignature,
      payerMint: params.payerMint,
      payerSymbol: params.payerSymbol,
      payerAmount: params.payerAmount,
      historicalFiatValue: params.historicalFiatValue,
    };
    this.rows.set(params.id, updated);
    return { ...updated };
  }

  async listBySeller(sellerAddress?: string, nowMs = Date.now()): Promise<InvoiceRecord[]> {
    const out: InvoiceRecord[] = [];
    for (const [id, row] of this.rows.entries()) {
      const updated = applyExpiry(row, nowMs);
      if (updated.status !== row.status) this.rows.set(id, updated);
      if (!sellerAddress || updated.sellerAddress === sellerAddress) {
        out.push({ ...updated });
      }
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

interface D1Row {
  id: string;
  created_at: string;
  expires_at: string;
  fiat_amount: number;
  fiat_currency: string;
  settlement_asset: string;
  settlement_amount: number;
  usd_amount: number;
  description: string;
  seller_name?: string | null;
  seller_address: string;
  status: string;
  paid_at: string | null;
  tx_signature: string | null;
  payer_mint: string | null;
  payer_symbol: string | null;
  payer_amount: number | null;
  historical_fiat_value: number | null;
  price_source_url: string;
  price_fetched_at: string;
}

function rowToRecord(r: D1Row): InvoiceRecord {
  return {
    id: r.id,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    fiatAmount: Number(r.fiat_amount),
    fiatCurrency: r.fiat_currency,
    settlementAsset: (r.settlement_asset as SettlementAsset) || "USDC",
    settlementAmount: Number(r.settlement_amount),
    usdAmount: Number(r.usd_amount),
    description: r.description,
    sellerName: r.seller_name ?? null,
    sellerAddress: r.seller_address,
    status: (r.status as InvoiceStatus) || "pending",
    paidAt: r.paid_at,
    txSignature: r.tx_signature,
    payerMint: r.payer_mint,
    payerSymbol: r.payer_symbol,
    payerAmount: r.payer_amount != null ? Number(r.payer_amount) : null,
    historicalFiatValue: r.historical_fiat_value != null ? Number(r.historical_fiat_value) : null,
    priceSourceUrl: r.price_source_url,
    priceFetchedAt: r.price_fetched_at,
  };
}

export class D1InvoiceStore implements InvoiceStore {
  private initialized = false;
  constructor(private readonly db: D1Database) {}

  private async ensureSchema(): Promise<void> {
    if (this.initialized) return;
    await this.db
      .prepare(
        `CREATE TABLE IF NOT EXISTS invoices (
          id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          fiat_amount REAL NOT NULL,
          fiat_currency TEXT NOT NULL,
          settlement_asset TEXT NOT NULL,
          settlement_amount REAL NOT NULL,
          usd_amount REAL NOT NULL,
          description TEXT NOT NULL,
          seller_name TEXT,
          seller_address TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          paid_at TEXT,
          tx_signature TEXT,
          payer_mint TEXT,
          payer_symbol TEXT,
          payer_amount REAL,
          historical_fiat_value REAL,
          price_source_url TEXT NOT NULL,
          price_fetched_at TEXT NOT NULL
        )`
      )
      .run();
    this.initialized = true;
  }

  async create(inv: InvoiceRecord): Promise<void> {
    await this.ensureSchema();
    const hasShopName = Boolean(inv.sellerName && inv.sellerName.trim());
    if (hasShopName) {
      await this.db
        .prepare(
          `INSERT INTO invoices (
            id, created_at, expires_at, fiat_amount, fiat_currency,
            settlement_asset, settlement_amount, usd_amount, description,
            seller_name, seller_address, status, price_source_url, price_fetched_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          inv.id,
          inv.createdAt,
          inv.expiresAt,
          inv.fiatAmount,
          inv.fiatCurrency,
          inv.settlementAsset,
          inv.settlementAmount,
          inv.usdAmount,
          inv.description,
          inv.sellerName!.trim(),
          inv.sellerAddress,
          inv.status,
          inv.priceSourceUrl,
          inv.priceFetchedAt
        )
        .run();
      return;
    }
    await this.db
      .prepare(
        `INSERT INTO invoices (
          id, created_at, expires_at, fiat_amount, fiat_currency,
          settlement_asset, settlement_amount, usd_amount, description,
          seller_address, status, price_source_url, price_fetched_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        inv.id,
        inv.createdAt,
        inv.expiresAt,
        inv.fiatAmount,
        inv.fiatCurrency,
        inv.settlementAsset,
        inv.settlementAmount,
        inv.usdAmount,
        inv.description,
        inv.sellerAddress,
        inv.status,
        inv.priceSourceUrl,
        inv.priceFetchedAt
      )
      .run();
  }

  async get(id: string, nowMs = Date.now()): Promise<InvoiceRecord | null> {
    await this.ensureSchema();
    const row = await this.db
      .prepare("SELECT * FROM invoices WHERE id = ?")
      .bind(id)
      .first<D1Row>();
    if (!row) return null;
    const rec = rowToRecord(row);
    const updated = applyExpiry(rec, nowMs);
    if (updated.status !== rec.status) {
      await this.db
        .prepare("UPDATE invoices SET status = ? WHERE id = ?")
        .bind(updated.status, id)
        .run();
    }
    return updated;
  }

  async markPaid(params: {
    id: string;
    paidAt: string;
    txSignature: string;
    payerMint: string;
    payerSymbol: string;
    payerAmount: number;
    historicalFiatValue: number;
  }): Promise<InvoiceRecord | null> {
    await this.ensureSchema();
    await this.db
      .prepare(
        `UPDATE invoices SET
          status = 'paid',
          paid_at = ?,
          tx_signature = ?,
          payer_mint = ?,
          payer_symbol = ?,
          payer_amount = ?,
          historical_fiat_value = ?
         WHERE id = ?`
      )
      .bind(
        params.paidAt,
        params.txSignature,
        params.payerMint,
        params.payerSymbol,
        params.payerAmount,
        params.historicalFiatValue,
        params.id
      )
      .run();
    return this.get(params.id);
  }

  async listBySeller(sellerAddress?: string, nowMs = Date.now()): Promise<InvoiceRecord[]> {
    await this.ensureSchema();
    const stmt = sellerAddress
      ? this.db
          .prepare("SELECT * FROM invoices WHERE seller_address = ? ORDER BY created_at DESC LIMIT 100")
          .bind(sellerAddress)
      : this.db.prepare("SELECT * FROM invoices ORDER BY created_at DESC LIMIT 100");
    const res = await stmt.all<D1Row>();
    return (res.results || []).map((r) => applyExpiry(rowToRecord(r), nowMs));
  }
}
