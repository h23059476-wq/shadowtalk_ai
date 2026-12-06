/**
 * ShadowTalk AI — open landing-page demo gateway (no signup).
 *
 * POST /api/demo-chat
 *   Body:  { messages: [{ role, content }], temperature?, maxTokens? }
 *   Reply: SSE stream of OpenAI-compatible chunks, terminated by `data: [DONE]`.
 *
 * Mounted by the Vite dev server AND `vite preview` (see shadowTalkDemoChatPlugin
 * below) so the browser always calls a same-origin relative URL. The upstream
 * model is the platform-funded GLM chat completion behind z-ai-web-dev-sdk —
 * the SDK must only ever run server-side, never in browser code.
 *
 * Production note: for the deployed site, port this handler to the edge
 * runtime that fronts the app (the Cloudflare Worker in
 * scripts/deploy_cf_worker.py or a Netlify function) — the client contract
 * (`POST /api/demo-chat`, SSE chunks, `[DONE]`) stays identical.
 *
 * Guards: per-IP rate limits (minute + day), payload caps, silence watchdog
 * and a hard wall-clock cap so a hung upstream can never pin a visitor's
 * "Try Demo" first impression on a spinner.
 */

import { existsSync } from "node:fs";
import { execSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

// ── SDK resolution (cross-platform) ────────────────────────────────────────
// The normal path is the project's own node_modules (z-ai-web-dev-sdk is a
// devDependency — a plain `npm install` provides it). Global installs are
// probed as fallbacks via `npm root --global`, which resolves correctly on
// Windows, macOS and Linux alike. Every ABSOLUTE candidate is
// existence-checked before it is attempted, so a POSIX sandbox path can
// never leak onto Windows as a confusing
// "Cannot find module 'C:\\usr\\lib\\node_modules\\...'" error.
const SDK_PACKAGE = "z-ai-web-dev-sdk";

let _globalRoots = null;
function globalRoots() {
  if (_globalRoots) return _globalRoots;
  _globalRoots = [];
  try {
    // `npm root --global` prints npm's global node_modules wherever npm runs
    // (C:\Users\…\AppData\Roaming\npm\node_modules on Windows,
    // /usr/lib/node_modules on Linux) — never hardcode either.
    const root = execSync("npm root --global", {
      encoding: "utf8",
      timeout: 15_000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (root) _globalRoots.push(root);
  } catch {
    /* npm unavailable — fall through to the static guesses below */
  }
  const bunRoot = path.join(os.homedir(), ".bun", "install", "global", "node_modules");
  if (existsSync(bunRoot)) _globalRoots.push(bunRoot); // POSIX sandboxes with bun
  const usrLib = path.join(path.sep, "usr", "lib", "node_modules");
  if (process.platform !== "win32" && existsSync(usrLib)) _globalRoots.push(usrLib);
  return _globalRoots;
}

function sdkCandidates() {
  const out = [SDK_PACKAGE]; // 1. project node_modules — the normal path
  for (const root of globalRoots()) {
    const candidate = path.join(root, SDK_PACKAGE, "dist", "index.js"); // 2. existing globals
    if (existsSync(candidate)) out.push(candidate);
  }
  return out;
}

let _zaiPromise = null;
async function _loadZAI() {
  const tried = [];
  let lastErr = null;
  for (const candidate of sdkCandidates()) {
    tried.push(candidate);
    try {
      const mod = await import(candidate);
      const ZAI = mod.default ?? mod;
      return await ZAI.create();
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(
    `tried: ${tried.join(", ")}. Fix: run "npm install" in this repo ` +
      `(z-ai-web-dev-sdk is a devDependency) or "npm i -g z-ai-web-dev-sdk", then ` +
      `retry — no dev-server restart needed. Last error: ${lastErr?.message || "not found"}`,
  );
}

async function getZAI() {
  if (!_zaiPromise) {
    _zaiPromise = _loadZAI().catch((err) => {
      _zaiPromise = null; // retryable — installing the SDK while dev runs just works
      err.message = `Demo gateway could not load the z-ai SDK: ${err.message}`;
      throw err;
    });
    _zaiPromise.catch(() => {}); // don't leave an unhandled rejection around
  }
  return _zaiPromise;
}

// ── Tunables ──────────────────────────────────────────────────────────────
const MAX_MESSAGES = 24;
const MAX_CHARS_PER_MESSAGE = 12_000;
const MAX_TOTAL_CHARS = 60_000;
const RATE_PER_MINUTE = 8;
const RATE_PER_DAY = 60;
const SILENCE_WATCHDOG_MS = 60_000;
const HARD_CAP_MS = 180_000;

const DEMO_FALLBACK_SYSTEM_PROMPT = [
  "You are ShadowTalk AI, an agentic AI workspace with encrypted chat, deep research and multi-model intelligence.",
  "You are serving the OPEN LANDING-PAGE DEMO — the visitor has no account yet.",
  "Be genuinely helpful, concise and well-formatted (Markdown). Give real answers immediately; never ask the visitor to sign in just to get an answer.",
  "When it fits naturally (at most once per reply, and only after you have delivered value), you may add one short line noting that a free account unlocks saved history, file analysis, deep research and their own API keys.",
].join("\n");

// ── Rate limiting ─────────────────────────────────────────────────────────
const buckets = new Map(); // ip -> { minute: {count,reset}, day: {count,reset} }
function rateLimit(ip) {
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b) {
    b = {
      minute: { count: 0, reset: now + 60_000 },
      day: { count: 0, reset: now + 24 * 60 * 60_000 },
    };
    buckets.set(ip, b);
  }
  if (b.minute.reset <= now) b.minute = { count: 0, reset: now + 60_000 };
  if (b.day.reset <= now) b.day = { count: 0, reset: now + 24 * 60 * 60_000 };
  b.minute.count += 1;
  b.day.count += 1;
  // Opportunistic cleanup so a long-running dev server never accumulates.
  if (buckets.size > 5_000) {
    for (const [key, entry] of buckets) {
      if (entry.day.reset <= now) buckets.delete(key);
    }
  }
  return {
    allowed: b.minute.count <= RATE_PER_MINUTE && b.day.count <= RATE_PER_DAY,
    minuteLeft: Math.max(0, RATE_PER_MINUTE - b.minute.count),
    dayLeft: Math.max(0, RATE_PER_DAY - b.day.count),
  };
}

function clientIp(req) {
  return (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

// ── Payload validation ────────────────────────────────────────────────────
function validatePayload(body) {
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return { ok: false, error: "`messages` must be a non-empty array." };
  }
  const messages = body.messages.slice(-MAX_MESSAGES).map((m) => {
    const role = m?.role === "assistant" || m?.role === "system" ? m.role : "user";
    let content = "";
    if (typeof m?.content === "string") content = m.content;
    else if (Array.isArray(m?.content)) {
      // Multimodal parts flatten to their text — the demo gateway is text-only.
      content = m.content
        .filter((p) => p?.type === "text")
        .map((p) => p?.text || "")
        .join("\n");
    }
    content = String(content).slice(0, MAX_CHARS_PER_MESSAGE);
    return { role, content };
  });
  const total = messages.reduce((n, m) => n + m.content.length, 0);
  if (total > MAX_TOTAL_CHARS) {
    return {
      ok: false,
      error: "Conversation too long for the open demo. Start a new chat or create a free account for full-length conversations.",
    };
  }
  if (messages.every((m) => !m.content.trim())) {
    return { ok: false, error: "All messages were empty." };
  }
  // Defensive persona: only inject when the caller sent no system prompt at
  // all — the app always sends its full product system prompt.
  if (!messages.some((m) => m.role === "system")) {
    messages.unshift({ role: "system", content: DEMO_FALLBACK_SYSTEM_PROMPT });
  }
  const temperature =
    typeof body.temperature === "number" && Number.isFinite(body.temperature)
      ? Math.min(1.5, Math.max(0, body.temperature))
      : 0.7;
  const maxTokens =
    typeof body.maxTokens === "number" && Number.isFinite(body.maxTokens)
      ? Math.min(8_192, Math.max(256, Math.floor(body.maxTokens)))
      : 2_048;
  return { ok: true, messages, temperature, maxTokens };
}

// ── SSE plumbing ──────────────────────────────────────────────────────────
function writeSseHead(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    "X-ShadowTalk-Demo": "1",
  });
  if (typeof res.flushHeaders === "function") res.flushHeaders();
}

function sseEvent(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function sseDone(res) {
  res.write("data: [DONE]\n\n");
  res.end();
}

function sseErrorEvent(res, message) {
  // Mid-stream error contract matches the shared gateway: a chunk carrying
  // { error } that the client parser already understands.
  sseEvent(res, { error: { message } });
}

// ── Main handler ──────────────────────────────────────────────────────────
async function demoChatHandler(req, res) {
  if (req.method !== "POST") {
    res.writeHead(405, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Method not allowed. POST a JSON body to /api/demo-chat." }));
    return;
  }

  const ip = clientIp(req);
  const limit = rateLimit(ip);
  if (!limit.allowed) {
    res.writeHead(429, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error:
          "The open demo hit its per-visitor limit. Create a free account to keep chatting — it's free, no card required.",
      }),
    );
    return;
  }

  // Read + size-cap the body.
  let raw = "";
  let tooLarge = false;
  const bodyCap = 256 * 1024;
  req.on("data", (chunk) => {
    raw += chunk;
    if (raw.length > bodyCap) {
      tooLarge = true;
      req.destroy();
    }
  });

  req.on("end", async () => {
    if (tooLarge) return; // connection already destroyed
    let body = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON body." }));
      return;
    }

    const parsed = validatePayload(body);
    if (!parsed.ok) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: parsed.error }));
      return;
    }

    let zai;
    try {
      zai = await getZAI();
    } catch (err) {
      console.error("[demo-chat] SDK init failed:", err?.message || err);
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "The demo AI backend is not connected on this server. Try again shortly.",
        }),
      );
      return;
    }

    // Abort plumbing: client disconnect, silence watchdog, hard wall clock.
    const upstream = new AbortController();
    let finished = false;
    let silenceTimer = null;
    const hardTimer = setTimeout(() => upstream.abort(), HARD_CAP_MS);
    const armSilence = () => {
      if (silenceTimer) clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => upstream.abort(), SILENCE_WATCHDOG_MS);
    };
    const cleanup = () => {
      if (silenceTimer) clearTimeout(silenceTimer);
      clearTimeout(hardTimer);
    };
    req.on("close", () => {
      if (!finished) upstream.abort();
    });

    let upstreamStream;
    try {
      upstreamStream = await zai.chat.completions.create({
        messages: parsed.messages.map(({ role, content }) => ({ role, content })),
        stream: true,
        temperature: parsed.temperature,
        max_tokens: parsed.maxTokens,
        thinking: { type: "disabled" },
      });
    } catch (err) {
      cleanup();
      console.error("[demo-chat] upstream create failed:", err?.message || err);
      const msg =
        "The demo model didn't answer — try again in a moment, or create a free account for the full experience.";
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: msg }));
      } else {
        sseErrorEvent(res, msg);
        sseDone(res);
      }
      return;
    }

    writeSseHead(res);
    armSilence();

    // Case A — the SDK returned a Web ReadableStream of SSE bytes (stream mode).
    if (upstreamStream && typeof upstreamStream.getReader === "function") {
      const reader = upstreamStream.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let hadError = false;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          armSilence();
          buffer += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, idx).trim();
            buffer = buffer.slice(idx + 1);
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const chunk = JSON.parse(payload);
              if (chunk?.error) hadError = true;
              // Re-emit verbatim: the client parser understands delta/usage/error.
              sseEvent(res, chunk);
            } catch {
              /* partial JSON line — the next read completes it */
            }
          }
        }
      } catch (err) {
        const aborted = upstream.signal.aborted;
        console.error("[demo-chat] stream failed:", err?.message || err, "aborted:", aborted);
        if (!aborted && !hadError) {
          sseErrorEvent(
            res,
            "The demo model stopped responding — try again, or create a free account for the full experience.",
          );
        }
      } finally {
        cleanup();
        try {
          reader.releaseLock();
        } catch {
          /* already released */
        }
        finished = true;
        sseDone(res);
      }
      return;
    }

    // Case B — the SDK returned a plain JSON completion (non-stream fallback).
    try {
      const content =
        upstreamStream?.choices?.[0]?.message?.content ??
        upstreamStream?.content ??
        "";
      if (upstreamStream?.model) sseEvent(res, { model: upstreamStream.model });
      sseEvent(res, {
        choices: [{ index: 0, delta: { content: String(content) }, finish_reason: "stop" }],
      });
      if (upstreamStream?.usage) sseEvent(res, { usage: upstreamStream.usage });
    } finally {
      cleanup();
      finished = true;
      sseDone(res);
    }
  });
}

function mountDemoChat(server) {
  server.middlewares.use("/api/demo-chat", (req, res) => {
    demoChatHandler(req, res).catch((err) => {
      console.error("[demo-chat] unhandled:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
      }
      try {
        res.end(JSON.stringify({ error: "Demo gateway crashed — see server logs." }));
      } catch {
        /* socket gone */
      }
    });
  });
}

// ── Vite plugin ───────────────────────────────────────────────────────────
// Dev + preview servers both serve the demo gateway on the same origin, so
// the browser only ever uses relative URLs.
export const shadowTalkDemoChatPlugin = {
  name: "shadowtalk-demo-chat-gateway",
  configureServer: mountDemoChat,
  configurePreviewServer: mountDemoChat,
};

export default shadowTalkDemoChatPlugin;

// Test hook — lets a Node script verify SDK resolution without a dev server.
export { getZAI };
