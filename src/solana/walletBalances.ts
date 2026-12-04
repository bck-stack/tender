/**
 * Reads what a payer's wallet actually holds, so the pay page lists real balances
 * instead of a fixed set of tokens at zero. Native SOL is reported under the wrapped
 * SOL mint because that is the mint the swap route uses.
 */
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
/** SOL a payer keeps on top of the swap amount: temporary wSOL account rent + rent-exempt minimum + fees. */
export const SOL_PAYMENT_HEADROOM = 0.003;
const TOKEN_PROGRAMS = [
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
];

export interface WalletBalance {
  mint: string;
  balanceUi: number;
}

async function rpc<T>(rpcUrl: string, method: string, params: unknown[], fetchFn: typeof fetch): Promise<T> {
  const res = await fetchFn(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`Solana RPC ${method} returned HTTP ${res.status}`);
  const data = (await res.json()) as { result?: T; error?: { message?: string } };
  if (data.error || data.result === undefined) {
    throw new Error(`Solana RPC ${method} failed: ${data.error?.message ?? "no result"}`);
  }
  return data.result;
}

/**
 * SOL plus every SPL token with a positive balance, largest first, capped at `limit`.
 * USDC and SOL are always listed (at zero if empty) so a payer sees why a row cannot pay.
 */
export async function readWalletBalances(params: {
  rpcUrl: string;
  owner: string;
  alwaysInclude: string[];
  limit?: number;
  fetchFn?: typeof fetch;
}): Promise<WalletBalance[]> {
  const fetchFn = params.fetchFn ?? fetch;
  const limit = params.limit ?? 6;

  const lamports = await rpc<{ value: number }>(params.rpcUrl, "getBalance", [params.owner], fetchFn);
  const byMint = new Map<string, number>();
  byMint.set(WRAPPED_SOL_MINT, lamports.value / 1e9);

  for (const programId of TOKEN_PROGRAMS) {
    const accounts = await rpc<{
      value: Array<{ account: { data: { parsed: { info: { mint: string; tokenAmount: { uiAmount: number | null } } } } } }>;
    }>(params.rpcUrl, "getTokenAccountsByOwner", [params.owner, { programId }, { encoding: "jsonParsed" }], fetchFn);
    for (const a of accounts.value) {
      const info = a.account.data.parsed.info;
      const amount = info.tokenAmount.uiAmount ?? 0;
      if (amount > 0) byMint.set(info.mint, (byMint.get(info.mint) ?? 0) + amount);
    }
  }

  const required = params.alwaysInclude.map((mint) => ({ mint, balanceUi: byMint.get(mint) ?? 0 }));
  const others = [...byMint.entries()]
    .filter(([mint, amount]) => amount > 0 && !params.alwaysInclude.includes(mint))
    .map(([mint, balanceUi]) => ({ mint, balanceUi }))
    .sort((a, b) => b.balanceUi - a.balanceUi);
  return [...required, ...others].slice(0, Math.max(limit, required.length));
}
