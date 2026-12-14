/**
 * Bindings and shared types for the ShadowTalk AI gateway worker.
 *
 * Mirrors the server-side contract of functions/src/index.ts (`chat` and
 * `generateImage`) so the app client (src/lib/cloudChat.ts /
 * src/lib/sharedImage.ts) can point VITE_AI_GATEWAY_URL at this worker and
 * get the exact same behavior on Cloudflare's free plan.
 */

export interface Env {
  /** Firebase project id — used to validate ID token issuer/audience. */
  FIREBASE_PROJECT_ID: string;
  /** OpenRouter model for shared chat (random free model by default). */
  OPENROUTER_CHAT_MODEL: string;
  /** OpenRouter model for shared image generation. */
  OPENROUTER_IMAGE_MODEL: string;
  /** Sent to OpenRouter as HTTP-Referer (attribution). */
  APP_HTTP_REFERER: string;
  /** Sent to OpenRouter as X-Title (attribution). */
  APP_TITLE: string;
  /** Daily per-user request cap shared by chat + images (string var, default 100). */
  DAILY_AI_LIMIT: string;

  /**
   * Key pool (set with `wrangler secret put`) — primary key first, up to 5
   * total. Same convention as functions/.env (OPENROUTER_API_KEY, _2.._5).
   */
  OPENROUTER_API_KEY: string;
  OPENROUTER_API_KEY_2: string;
  OPENROUTER_API_KEY_3: string;
  OPENROUTER_API_KEY_4: string;
  OPENROUTER_API_KEY_5: string;

  /**
   * Optional KV namespace for best-effort daily quota counters. When the
   * binding is absent the quota check is skipped (the Firebase Functions
   * path remains the quota-enforcing gateway for strict deployments).
   */
  QUOTA_KV?: KVNamespace;
}

/** One chat message — same shape the client sends (cloudChat.ts). */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } }
  >;
}

export interface ChatRequestBody {
  messages: ChatMessage[];
  stream?: boolean;
  personality?: string;
  deepResearch?: boolean;
  maxTokens?: number;
  temperature?: number;
  structuredOutput?: boolean;
}

export class GatewayError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** JSON error body — identical shape to the Functions `sendError` helper. */
export function errorResponse(error: unknown, origin: string | null): Response {
  const status = error instanceof GatewayError ? error.status : 500;
  const message = error instanceof Error ? error.message : "Internal server error";
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: withCors({ "Content-Type": "application/json" }, origin),
  });
}

export function withCors(
  headers: Record<string, string>,
  origin: string | null,
): Record<string, string> {
  return {
    ...headers,
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}
