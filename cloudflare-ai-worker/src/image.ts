/**
 * POST /generateImage — shared image generation. Faithful port of the
 * Functions `generateImage` handler (functions/src/index.ts) so
 * sharedImage.ts's `generateSharedImage` needs zero changes when pointed at
 * this worker:
 *
 *   request  : Authorization: Bearer <Firebase ID token>
 *              { prompt (≤4000 chars), referenceImage? (data:image/ ≤8MB) }
 *   upstream : OpenRouter chat/completions, OPENROUTER_IMAGE_MODEL
 *              (default `google/gemini-2.5-flash-image`), modalities
 *              ["image","text"], stream:false
 *   response : { data: [{ b64_json: <image data-url> }] }  (OpenAI-ish shape,
 *              decoded by cloudImage.ts decodeImageResult on the client)
 */

import { verifyFirebaseIdToken } from "./auth";
import { loadKeyPool, nextKey, markCooldown } from "./keypool";
import { reserveDailyRequest, releaseDailyRequest } from "./quota";
import { GatewayError, errorResponse, withCors, type Env } from "./types";

const MAX_PROMPT_LENGTH = 4000;
const MAX_REFERENCE_BYTES = 8_000_000;

interface OpenRouterImageResult {
  choices?: {
    message?: {
      images?: { image_url?: { url?: string } }[];
    };
  }[];
}

export async function handleGenerateImage(
  request: Request,
  env: Env,
  origin: string | null,
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method !== "POST") {
    throw new GatewayError("Method not allowed.", 405);
  }

  const user = await verifyFirebaseIdToken(
    request.headers.get("Authorization"),
    env.FIREBASE_PROJECT_ID,
  );

  let body: { prompt?: unknown; referenceImage?: unknown };
  try {
    body = (await request.json()) as { prompt?: unknown; referenceImage?: unknown };
  } catch {
    throw new GatewayError("Request body must be valid JSON.", 400);
  }

  const prompt = body.prompt;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > MAX_PROMPT_LENGTH) {
    throw new GatewayError("prompt must be a non-empty string under 4000 characters.", 400);
  }
  if (
    body.referenceImage !== undefined &&
    (typeof body.referenceImage !== "string" ||
      !body.referenceImage.startsWith("data:image/") ||
      body.referenceImage.length > MAX_REFERENCE_BYTES)
  ) {
    throw new GatewayError("referenceImage must be an image data URL under 8 MB.", 400);
  }

  const poolKeys = loadKeyPool(env);
  if (poolKeys.length === 0) {
    throw new GatewayError(
      "Shared image generation is not configured. Set OPENROUTER_API_KEY via `wrangler secret put`.",
      503,
    );
  }

  const dailyLimit = Number(env.DAILY_AI_LIMIT ?? "100") || 100;
  let reserved = false;
  try {
    await reserveDailyRequest(env.QUOTA_KV, user.uid, dailyLimit);
    reserved = true;

    const content = body.referenceImage
      ? [
          { type: "text", text: prompt.trim() },
          { type: "image_url", image_url: { url: body.referenceImage } },
        ]
      : prompt.trim();

    const model = env.OPENROUTER_IMAGE_MODEL || "google/gemini-2.5-flash-image";

    // Multi-key retry loop (same pattern as chat).
    let upstream: Response | null = null;
    let lastError: string | null = null;
    let lastStatus = 502;
    for (let attempt = 0; attempt < poolKeys.length; attempt++) {
      const apiKey = nextKey();
      if (!apiKey) {
        lastError = "No API keys available in the pool.";
        lastStatus = 503;
        break;
      }
      upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": env.APP_HTTP_REFERER,
          "X-Title": env.APP_TITLE,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content }],
          modalities: ["image", "text"],
          stream: false,
        }),
      });
      if (upstream.ok) break;
      const detail = (await upstream.text()).slice(0, 500);
      lastStatus = upstream.status === 429 ? 503 : 502;
      lastError = `OpenRouter image request failed (${upstream.status}) on key ${attempt + 1}/${poolKeys.length}. ${detail}`;
      if (upstream.status === 429 || upstream.status >= 500) {
        markCooldown(apiKey);
        continue;
      }
      break;
    }

    if (!upstream || !upstream.ok) {
      throw new GatewayError(
        lastError || "OpenRouter image request failed after trying all pool keys.",
        lastStatus,
      );
    }

    const result = (await upstream.json()) as OpenRouterImageResult;
    const imageUrl = result.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    if (!imageUrl || !imageUrl.startsWith("data:image/")) {
      throw new GatewayError("OpenRouter returned no generated image.", 502);
    }

    return new Response(JSON.stringify({ data: [{ b64_json: imageUrl }] }), {
      headers: withCors({ "Content-Type": "application/json" }, origin, env),
    });
  } catch (error) {
    if (reserved) {
      await releaseDailyRequest(env.QUOTA_KV, user.uid).catch(() => {});
    }
    return errorResponse(error, origin, env);
  }
}
