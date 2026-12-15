/**
 * ShadowTalk AI gateway — free Cloudflare Worker port of the two shared-AI
 * Firebase Functions (`chat`, `generateImage` in functions/src/index.ts).
 *
 * Why this exists: the Firebase Functions path needs Blaze to run reliably
 * (and Hosting hit its Spark bandwidth quota in 2026-11), while shared-mode
 * chat/images were left 404-ing on the branded-email worker by contract.
 * This worker restores them at $0 on Cloudflare's free plan with the exact
 * same request/response contracts — set VITE_AI_GATEWAY_URL to this
 * worker's URL and cloudChat.ts / sharedImage.ts work unchanged.
 *
 * Routes:
 *   GET  /              → health JSON
 *   POST /chat          → streaming shared chat (SSE)
 *   POST /generateImage → shared image generation ({ data: [{ b64_json }] })
 *   anything else       → 404 { error } (keeps the documented 404 contract)
 */

import { handleChat } from "./chat";
import { handleGenerateImage } from "./image";
import { errorResponse, withCors, type Env } from "./types";

const json = (payload: unknown, status: number, origin: string | null, env: Env): Response =>
  new Response(JSON.stringify(payload), {
    status,
    headers: withCors({ "Content-Type": "application/json" }, origin, env),
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const url = new URL(request.url);

    // CORS preflight — mirrors `cors({ origin: true })` on the Functions.
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: withCors({}, origin, env),
      });
    }

    try {
      if (url.pathname === "/chat") return await handleChat(request, env, origin);
      if (url.pathname === "/generateImage") {
        return await handleGenerateImage(request, env, origin);
      }

      if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
        return json(
          {
            ok: true,
            service: "shadowtalk-ai-gateway",
            endpoints: ["POST /chat", "POST /generateImage"],
          },
          200,
          origin,
          env,
        );
      }

      return json({ error: "Not found." }, 404, origin, env);
    } catch (error) {
      return errorResponse(error, origin, env);
    }
  },
};
