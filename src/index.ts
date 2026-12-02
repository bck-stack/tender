export interface Env {
  TENDER_DB?: D1Database;
  COINGECKO_API_KEY?: string;
  COINGECKO_API_MODE?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_DEVNET_RPC_URL?: string;
  JUPITER_API_BASE?: string;
  PRICE_GUARD_MAX_GAP_PCT?: string;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/health") {
    return Response.json({
      ok: true,
      service: "tender",
      mode: env.COINGECKO_API_MODE || "public",
    });
  }
  return new Response("Tender Worker ready", { status: 200 });
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
