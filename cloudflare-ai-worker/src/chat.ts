/**
 * POST /chat — streaming shared chat. Faithful port of the Functions `chat`
 * handler (functions/src/index.ts) so cloudChat.ts's `streamBuiltInChat`
 * needs zero changes when pointed at this worker:
 *
 *   request  : Authorization: Bearer <Firebase ID token>
 *              { messages[1..40], stream=true, personality?, deepResearch?,
 *                maxTokens?, temperature?, structuredOutput? }
 *   upstream : OpenRouter chat/completions, OPENROUTER_CHAT_MODEL
 *              (default `openrouter/free` — a random free model per request)
 *   response : text/event-stream with X-Provider / X-Model headers,
 *              `: ping` heartbeats while idle, mid-stream errors as
 *              `data: {"error": ...}`, OpenAI chunk passthrough + [DONE]
 *
 * Stream tuning mirrors the Functions constants: 20s first-chunk failover
 * (re-roll key + model), 5s heartbeat interval after 10s of silence.
 */

import { verifyFirebaseIdToken } from "./auth";
import { loadKeyPool, nextKey, markCooldown } from "./keypool";
import { reserveDailyRequest, releaseDailyRequest } from "./quota";
import {
  GatewayError,
  errorResponse,
  withCors,
  type ChatMessage,
  type ChatRequestBody,
  type Env,
} from "./types";

const FIRST_CHUNK_TIMEOUT_MS = 20_000;
const HEARTBEAT_INTERVAL_MS = 5_000;
const HEARTBEAT_IDLE_MS = 10_000;

const ALLOWED_ROLES = new Set(["system", "user", "assistant"]);

function validateBody(body: ChatRequestBody): void {
  if (
    !Array.isArray(body.messages) ||
    body.messages.length === 0 ||
    body.messages.length > 40
  ) {
    throw new GatewayError("messages must contain between 1 and 40 entries.", 400);
  }
  for (const message of body.messages) {
    if (
      !message ||
      !ALLOWED_ROLES.has(message.role) ||
      !(typeof message.content === "string" || Array.isArray(message.content))
    ) {
      throw new GatewayError("Invalid chat message format.", 400);
    }
  }
}

function buildUpstreamBody(body: ChatRequestBody, systemPrompts: string[]): Record<string, unknown> {
  const stream = body.stream !== false;
  return {
    messages: [
      { role: "system", content: systemPrompts.join("\n\n") },
      ...body.messages,
    ],
    stream,
    ...(body.structuredOutput ? { response_format: { type: "json_object" } } : {}),
    ...(Number.isFinite(Number(body.temperature))
      ? { temperature: Math.min(2, Math.max(0, Number(body.temperature))) }
      : {}),
    max_tokens: Math.max(
      256,
      Math.min(
        16384,
        Number.isFinite(Number(body.maxTokens))
          ? Math.floor(Number(body.maxTokens))
          : 8192,
      ),
    ),
  };
}

function openrouterHeaders(apiKey: string, env: Env): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": env.APP_HTTP_REFERER,
    "X-Title": env.APP_TITLE,
  };
}

/** SSE response that pipes OpenRouter chunks and emits idle heartbeats. */
function sseResponse(upstreamBody: ReadableStream<Uint8Array>, model: string, origin: string | null, env: Env): Response {
  let upstreamReader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      upstreamReader = upstreamBody.getReader();
      let finished = false;
      let lastWriteAt = Date.now();

      // Free models can sit silent for >30s mid-generation; without periodic
      // bytes the client's 45s silence watchdog (cloudChat.ts) would kill a
      // healthy stream. `: ping` comment lines are skipped by every parser.
      const heartbeat = setInterval(() => {
        if (finished) return;
        if (Date.now() - lastWriteAt > HEARTBEAT_IDLE_MS) {
          controller.enqueue(encoder.encode(": ping\n\n"));
          lastWriteAt = Date.now();
        }
      }, HEARTBEAT_INTERVAL_MS);

      try {
        while (true) {
          const { done, value } = await upstreamReader.read();
          if (done) break;
          controller.enqueue(value);
          lastWriteAt = Date.now();
        }
        const tail = decoder.decode(); // flush truncated multi-byte sequences
        if (tail) controller.enqueue(encoder.encode(tail));
      } catch {
        if (!finished) {
          // Mid-stream failure: writing JSON here would corrupt the SSE body.
          // Emit an error EVENT instead — the client surfaces `data:
          // {"error": ...}` alongside the partial answer.
          const message = "The AI stream failed mid-generation.";
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: message })}\n\n`));
        }
      } finally {
        finished = true;
        clearInterval(heartbeat);
        controller.close();
      }
    },
    cancel() {
      // Client hung up — stop burning upstream tokens.
      if (upstreamReader) void upstreamReader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    headers: withCors(
      {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Provider": "openrouter",
        "X-Model": model,
        "X-Accel-Buffering": "no",
      },
      origin,
      env,
    ),
  });
}

export async function handleChat(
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

  let body: ChatRequestBody;
  try {
    body = (await request.json()) as ChatRequestBody;
  } catch {
    throw new GatewayError("Request body must be valid JSON.", 400);
  }
  validateBody(body);

  const poolKeys = loadKeyPool(env);
  if (poolKeys.length === 0) {
    throw new GatewayError(
      "Shared AI is not configured. Set OPENROUTER_API_KEY via `wrangler secret put`.",
      503,
    );
  }

  const dailyLimit = Number(env.DAILY_AI_LIMIT ?? "100") || 100;
  let reserved = false;
  try {
    await reserveDailyRequest(env.QUOTA_KV, user.uid, dailyLimit);
    reserved = true;

    const systemPrompts = [
      "You are ShadowTalk AI, a helpful, accurate, and concise AI assistant.",
    ];
    if (body.personality && body.personality !== "default") {
      systemPrompts.push(`Personality mode: ${String(body.personality).slice(0, 100)}`);
    }
    if (body.deepResearch) {
      systemPrompts.push(
        "The user has requested deep research. Provide thorough, well-structured analysis with citations where possible.",
      );
    }

    const stream = body.stream !== false;
    const upstreamBody = buildUpstreamBody(body, systemPrompts);
    const model = env.OPENROUTER_CHAT_MODEL || "openrouter/free";

    // Multi-key retry loop + first-chunk failover (Functions parity).
    let upstream: Response | null = null;
    let firstChunk: { done: boolean; value?: Uint8Array } | null = null;
    let upstreamReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let lastError: string | null = null;
    let lastStatus = 502;
    const maxAttempts = Math.max(poolKeys.length, 2); // ≥2 so a single-key pool still re-rolls

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const apiKey = nextKey();
      if (!apiKey) {
        lastError = "No API keys available in the pool.";
        lastStatus = 503;
        break;
      }
      const attemptController = new AbortController();
      const attemptTimer = setTimeout(() => attemptController.abort(), FIRST_CHUNK_TIMEOUT_MS);
      try {
        upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: openrouterHeaders(apiKey, env),
          body: JSON.stringify({ model, ...upstreamBody }),
          signal: attemptController.signal,
        });
      } catch (fetchError) {
        clearTimeout(attemptTimer);
        upstream = null;
        lastStatus = 502;
        lastError = `OpenRouter request failed (${(fetchError as Error)?.name || "NetworkError"}) on attempt ${attempt + 1}/${maxAttempts}.`;
        continue;
      }

      if (!upstream.ok) {
        clearTimeout(attemptTimer);
        const detail = (await upstream.text()).slice(0, 500);
        lastStatus = upstream.status === 429 ? 503 : 502;
        lastError = `OpenRouter request failed (${upstream.status}) on attempt ${attempt + 1}/${maxAttempts}. ${detail}`;
        if (upstream.status === 429 || upstream.status >= 500) {
          markCooldown(apiKey);
          continue;
        }
        break;
      }

      if (!stream) {
        clearTimeout(attemptTimer);
        break;
      }

      // Wait for the FIRST SSE byte; a queued/congested free model is the
      // main source of "the answer never starts" — bound it and re-roll.
      const reader = upstream.body?.getReader() ?? null;
      if (!reader) {
        clearTimeout(attemptTimer);
        lastError = "OpenRouter returned an empty response stream.";
        break;
      }
      let chunk: { done: boolean; value?: Uint8Array };
      try {
        chunk = await reader.read();
      } catch {
        chunk = { done: true }; // aborted by the timer or connection reset
      }
      clearTimeout(attemptTimer);
      if (!chunk.done && chunk.value) {
        firstChunk = chunk;
        upstreamReader = reader;
        break;
      }
      void reader.cancel().catch(() => {});
      upstream = null;
      markCooldown(apiKey);
      lastStatus = 503;
      lastError = `OpenRouter did not start responding within ${FIRST_CHUNK_TIMEOUT_MS / 1000}s (attempt ${attempt + 1}/${maxAttempts}).`;
    }

    if (!upstream || !upstream.ok) {
      throw new GatewayError(
        lastError || "OpenRouter request failed after trying all pool keys.",
        lastStatus,
      );
    }

    if (!stream) {
      // Non-streaming JSON passthrough with the same source-labeling headers.
      return new Response(upstream.body, {
        headers: withCors(
          {
            "Content-Type": "application/json",
            "X-Provider": "openrouter",
            "X-Model": model,
          },
          origin,
          env,
        ),
      });
    }

    // Pipe the already-consumed first chunk, then the rest of the stream.
    const reader = upstreamReader!;
    const combined = new ReadableStream<Uint8Array>({
      async start(controller) {
        if (firstChunk?.value) controller.enqueue(firstChunk.value);
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) controller.enqueue(value);
        }
        controller.close();
      },
      cancel() {
        void reader.cancel().catch(() => {});
      },
    });
    return sseResponse(combined, model, origin, env);
  } catch (error) {
    // Release the reservation when the request failed before any upstream
    // byte reached the client (same accounting as the Functions gateway).
    if (reserved) {
      await releaseDailyRequest(env.QUOTA_KV, user.uid).catch(() => {});
    }
    return errorResponse(error, origin, env);
  }
}
