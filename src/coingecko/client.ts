import { captureError } from "../observability.js";
/** "pro": paid key on pro-api.coingecko.com; "demo": free Demo key on api.coingecko.com. */
export type CoinGeckoMode = "pro" | "demo" | "public";

/** CoinGecko's answer to a Demo key sent to the Pro root URL ("Wrong key type"). */
export const WRONG_KEY_TYPE_PRO_ROOT = 10010;

export interface FetchedData<T> {
  value: T;
  raw: string;
  url: string;
  fetchedAt: string;
  mode: CoinGeckoMode;
}

export class PricingError extends Error {
  constructor(
    message: string,
    readonly code: "UNSUPPORTED_CURRENCY" | "STALE_PRICE" | "NO_POOLS" | "API_ERROR",
    /** CoinGecko's own status.error_code from the response body, when it sent one. */
    readonly cgErrorCode?: number
  ) {
    super(message);
    this.name = "PricingError";
  }
}

export class CoinGeckoPricingClient {
  private readonly mode: CoinGeckoMode;
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;
  private readonly maxRetries: number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  /** Set when CoinGecko says the key is a Demo key (or the mode says so): api.coingecko.com from then on. */
  private demoKey: boolean;

  constructor(options: {
    mode: CoinGeckoMode;
    apiKey?: string;
    fetchFn?: typeof fetch;
    maxRetries?: number;
    sleepFn?: (ms: number) => Promise<void>;
  }) {
    this.mode = options.mode;
    this.apiKey = (options.apiKey || "").trim();
    this.demoKey = options.mode === "demo";
    // Arrow wrapper avoids Cloudflare Workers `Illegal invocation` on bare fetch
    this.fetchFn = options.fetchFn || ((input, init) => fetch(input, init));
    this.maxRetries = options.maxRetries ?? 2;
    this.sleepFn = options.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private resolve(v3Path: string): { url: string; headers: Record<string, string>; mode: CoinGeckoMode } {
    if (this.demoKey && this.apiKey) {
      return {
        url: `https://api.coingecko.com/api/v3${v3Path}`,
        headers: { "x-cg-demo-api-key": this.apiKey, Accept: "application/json" },
        mode: "demo",
      };
    }
    if (this.mode === "pro" && this.apiKey) {
      return {
        url: `https://pro-api.coingecko.com/api/v3${v3Path}`,
        headers: { "x-cg-pro-api-key": this.apiKey, Accept: "application/json" },
        mode: "pro",
      };
    }
    if (v3Path.startsWith("/onchain/")) {
      return {
        url: `https://api.geckoterminal.com/api/v2${v3Path.replace(/^\/onchain/, "")}`,
        headers: { Accept: "application/json" },
        mode: "public",
      };
    }
    return {
      url: `https://api.coingecko.com/api/v3${v3Path}`,
      headers: { Accept: "application/json" },
      mode: "public",
    };
  }

  async request<T>(v3Path: string): Promise<FetchedData<T>> {
    try {
      return await this.requestRouted<T>(v3Path);
    } catch (err) {
      // A free Demo key configured as "pro": CoinGecko names the problem (error 10010), so the
      // rest of this client uses the Demo root URL and header instead of failing every request.
      if (err instanceof PricingError && err.cgErrorCode === WRONG_KEY_TYPE_PRO_ROOT && !this.demoKey && this.apiKey) {
        this.demoKey = true;
        return this.requestRouted<T>(v3Path);
      }
      throw err;
    }
  }

  private async requestRouted<T>(v3Path: string): Promise<FetchedData<T>> {
    const { url, headers, mode } = this.resolve(v3Path);
    let lastErr: Error | null = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const res = await this.fetchFn(url, {
          method: "GET",
          headers,
          signal: AbortSignal.timeout(12_000),
        });
        if (res.status === 429 || res.status >= 500) {
          if (attempt < this.maxRetries) {
            await this.sleepFn(200 * Math.pow(2, attempt));
            continue;
          }
          throw new PricingError(`CoinGecko HTTP ${res.status}`, "API_ERROR");
        }
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          let cgErrorCode: number | undefined;
          try {
            const code = (JSON.parse(body) as { status?: { error_code?: unknown } })?.status?.error_code;
            if (typeof code === "number") cgErrorCode = code;
          } catch {
            // not JSON: keep the HTTP status only
          }
          throw new PricingError(
            `CoinGecko HTTP ${res.status}${cgErrorCode !== undefined ? ` (error ${cgErrorCode})` : ""}`,
            "API_ERROR",
            cgErrorCode
          );
        }
        const raw = await res.text();
        return {
          value: JSON.parse(raw) as T,
          raw,
          url,
          fetchedAt: new Date().toISOString(),
          mode,
        };
      } catch (err) {
        captureError(err, "coingecko/client.ts:93", "warning");
        // Only a network error, 429 or 5xx is worth another attempt; any other answer is final.
        if (err instanceof PricingError && !/HTTP (429|5\d\d)\b/.test(err.message)) {
          throw err;
        }
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (attempt < this.maxRetries) {
          await this.sleepFn(200 * Math.pow(2, attempt));
          continue;
        }
      }
    }
    throw lastErr || new PricingError("CoinGecko request failed", "API_ERROR");
  }

  getSupportedVsCurrencies(): Promise<FetchedData<string[]>> {
    return this.request<string[]>("/simple/supported_vs_currencies");
  }

  getSimplePrice(coinIds: string[], vsCurrencies: string[]): Promise<FetchedData<Record<string, Record<string, number>>>> {
    const ids = coinIds.map(encodeURIComponent).join(",");
    const vs = vsCurrencies.map((c) => encodeURIComponent(c.toLowerCase())).join(",");
    return this.request(`/simple/price?ids=${ids}&vs_currencies=${vs}&include_last_updated_at=true`);
  }

  getCoinHistory(coinId: string, ddMmYyyy: string): Promise<FetchedData<{ market_data?: { current_price?: Record<string, number> } }>> {
    return this.request(`/coins/${encodeURIComponent(coinId)}/history?date=${encodeURIComponent(ddMmYyyy)}&localization=false`);
  }

  /**
   * CoinGecko's aggregated price for a Solana token, across its real markets. Empty ({}) for
   * tokens CoinGecko does not list yet.
   */
  getSolanaTokenPrice(address: string): Promise<FetchedData<Record<string, { usd?: number }>>> {
    return this.request(`/simple/token_price/solana?contract_addresses=${encodeURIComponent(address)}&vs_currencies=usd`);
  }

  getOnchainToken(address: string): Promise<FetchedData<{
    data: {
      attributes: {
        address: string;
        name: string;
        symbol: string;
        decimals?: number;
        price_usd?: string | null;
        total_reserve_in_usd?: string | null;
      };
    };
  }>> {
    return this.request(`/onchain/networks/solana/tokens/${encodeURIComponent(address)}`);
  }

  getOnchainTokenInfo(address: string): Promise<FetchedData<{
    data: {
      attributes: {
        mint_authority?: string | null;
        freeze_authority?: string | null;
      };
    };
  }>> {
    return this.request(`/onchain/networks/solana/tokens/${encodeURIComponent(address)}/info`);
  }

  getOnchainTokenPools(address: string): Promise<FetchedData<{
    data: Array<{
      id: string;
      attributes: {
        address: string;
        name: string;
        reserve_in_usd?: string | null;
        price_change_percentage?: Record<string, string | undefined>;
      };
    }>;
  }>> {
    return this.request(`/onchain/networks/solana/tokens/${encodeURIComponent(address)}/pools?page=1`);
  }
}
