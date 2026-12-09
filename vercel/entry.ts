/**
 * Vercel entry point. The same request handler as the Cloudflare Worker, with the D1 invoice
 * database replaced by a Turso database that has the same schema (migrations/).
 */
import * as Sentry from "@sentry/node";
import { handleRequest, type Env } from "../src/index.js";
import { reportResponse, sentryOptions } from "../src/observability.js";
import { createTursoD1 } from "./d1.js";
import { toNodeHandler } from "./node-handler.js";

const RELEASE = "tender@0.1.0";

function buildEnv(): Env {
  const e = process.env;
  const url = (e.TURSO_DATABASE_URL || "").trim();
  return {
    TENDER_DB: url ? (createTursoD1(url, (e.TURSO_AUTH_TOKEN || "").trim()) as unknown as D1Database) : undefined,
    COINGECKO_API_KEY: e.COINGECKO_API_KEY,
    COINGECKO_API_MODE: e.COINGECKO_API_MODE,
    SOLANA_RPC_URL: e.SOLANA_RPC_URL,
    SAMPLE_SELLER_ADDRESS: e.SAMPLE_SELLER_ADDRESS,
    REPLAY_INVOICE_ID: e.REPLAY_INVOICE_ID,
    SOLANA_DEVNET_RPC_URL: e.SOLANA_DEVNET_RPC_URL,
    JUPITER_API_BASE: e.JUPITER_API_BASE,
    PRICE_GUARD_MAX_GAP_PCT: e.PRICE_GUARD_MAX_GAP_PCT,
    SENTRY_DSN: e.SENTRY_DSN,
    SENTRY_ENVIRONMENT: e.SENTRY_ENVIRONMENT,
  };
}

const env = buildEnv();
Sentry.init(sentryOptions(env, RELEASE));

export async function handleVercelRequest(request: Request, runtimeEnv: Env = env): Promise<Response> {
  try {
    return reportResponse(request, await handleRequest(request, runtimeEnv));
  } catch (caught) {
    Sentry.captureException(caught);
    return new Response("Something went wrong on our side. Please try again in a minute.", {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  } finally {
    await Sentry.flush(1500);
  }
}

export default toNodeHandler((request) => handleVercelRequest(request));
