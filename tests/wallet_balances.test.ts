import { describe, expect, it } from "vitest";
import { readWalletBalances, WRAPPED_SOL_MINT } from "../src/solana/walletBalances.js";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

/** JSON-RPC answers shaped like mainnet's (jsonParsed token accounts). */
function rpcFetch(tokens: Record<string, Array<{ mint: string; uiAmount: number }>>, lamports: number): typeof fetch {
  return (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const req = JSON.parse(String(init?.body));
    if (req.method === "getBalance") return Response.json({ jsonrpc: "2.0", id: 1, result: { context: { slot: 1 }, value: lamports } });
    const programId = req.params[1].programId as string;
    const value = (tokens[programId] ?? []).map((t) => ({
      pubkey: "acct",
      account: { data: { parsed: { info: { mint: t.mint, tokenAmount: { uiAmount: t.uiAmount } } } } },
    }));
    return Response.json({ jsonrpc: "2.0", id: 1, result: { context: { slot: 1 }, value } });
  }) as typeof fetch;
}

describe("readWalletBalances", () => {
  it("lists the wallet's real USDC and SOL first, then other held tokens", async () => {
    const balances = await readWalletBalances({
      rpcUrl: "https://rpc.example",
      owner: "PayerWa11et111111111111111111111111111111111",
      alwaysInclude: [USDC, WRAPPED_SOL_MINT],
      fetchFn: rpcFetch(
        { TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: [{ mint: USDC, uiAmount: 0.01 }, { mint: BONK, uiAmount: 1200 }] },
        1_000_000
      ),
    });
    expect(balances).toEqual([
      { mint: USDC, balanceUi: 0.01 },
      { mint: WRAPPED_SOL_MINT, balanceUi: 0.001 },
      { mint: BONK, balanceUi: 1200 },
    ]);
  });

  it("keeps USDC and SOL rows at zero for an empty wallet and skips empty token accounts", async () => {
    const balances = await readWalletBalances({
      rpcUrl: "https://rpc.example",
      owner: "EmptyWa11et11111111111111111111111111111111",
      alwaysInclude: [USDC, WRAPPED_SOL_MINT],
      fetchFn: rpcFetch({ TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: [{ mint: BONK, uiAmount: 0 }] }, 0),
    });
    expect(balances).toEqual([
      { mint: USDC, balanceUi: 0 },
      { mint: WRAPPED_SOL_MINT, balanceUi: 0 },
    ]);
  });

  it("raises an RPC error instead of reporting an empty wallet", async () => {
    const failing = (async () => Response.json({ jsonrpc: "2.0", id: 1, error: { message: "rate limited" } })) as typeof fetch;
    await expect(
      readWalletBalances({ rpcUrl: "https://rpc.example", owner: "x", alwaysInclude: [USDC], fetchFn: failing })
    ).rejects.toThrow("rate limited");
  });
});
