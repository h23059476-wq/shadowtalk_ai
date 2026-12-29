/**
 * ShadowCoreEngine — the wllama (llama.cpp WebAssembly) runtime for
 * Shadow-Core-1.7B, the single downloadable on-device chat model.
 *
 * Why wllama: the Shadow-Core GGUF is llama.cpp-native (LFM3 architecture,
 * supported since llama.cpp v0.8.0 — verified in-browser on wllama 4.x,
 * CPU path, OPFS-cached, resumable multi-connection download). WebLLM cannot
 * run GGUFs, and the identity shield is baked into THIS GGUF's chat template
 * — so the browser must run the real weights, not a stand-in.
 *
 * Contract mirrored from `LocalInferenceEngine` so modelManager / chat
 * routing can dispatch to either engine:
 *   - isLoaded() / getCurrentModelId() / getState()
 *   - initialize(onProgress, modelId)   → download (OPFS-cached) + load
 *   - unload()
 *   - generate(messages, { temperature, signal, onDelta })  — onDelta gets
 *     the FULL accumulated text (same semantics as the web-llm engine).
 *
 * The client-side identity shield is prepended to every request (see
 * `buildShadowCoreMessages`) — the enforced identity layer for the product.
 */
import { Wllama } from "@wllama/wllama";
import {
  SHADOW_CORE_CLIENT_SYSTEM_PROMPT,
  SHADOW_CORE_GGUF_BASENAME,
  SHADOW_CORE_GGUF_BYTES,
  SHADOW_CORE_HF_REPO,
  SHADOW_CORE_MODEL_ID,
  buildShadowCoreMessages,
  isShadowCoreGgufCacheKey,
  resolveShadowCoreGgufUrl,
  stripThinkArtifacts,
  type ShadowCoreChatMessage,
} from "@/ai/shadowCoreModel";
import { isShadowCoreThinkingEnabled } from "@/lib/shadowCoreThinking";
import { getPerfProfile } from "@/lib/perf/devicePerfTier";
import {
  logColdLoadMs,
  logDecodeTokPerSec,
  perfNow,
} from "@/lib/perf/localPerf";
import { estimateTokens } from "@/lib/tokenOptimizer/tokenEstimation";

export { SHADOW_CORE_MODEL_ID };

export type ShadowCoreState = "idle" | "downloading" | "loading" | "ready" | "generating" | "error";

export interface ShadowCoreStatus {
  state: ShadowCoreState;
  /** 0..1 download progress (while `downloading`). */
  progress: number;
  error: string | null;
}

export interface ShadowCoreGenerateOptions {
  temperature?: number;
  signal?: AbortSignal;
  /** Called with the full accumulated text on every delta. */
  onDelta?: (accumulated: string) => void;
  /** Max new tokens (default 1024 — the model is tuned for short replies). */
  maxTokens?: number;
  /**
   * Controllable reasoning (LFM3 `enable_thinking`). When omitted, the
   * device-local preference (`shadowCoreThinking`) applies — fast answers
   * by default. `true` lets the model reason in a `<think>…</think>` block
   * before answering (slower); `false` renders the trained instant
   * empty-think prefix so the first token is already the answer.
   */
  thinking?: boolean;
}

let wllama: Wllama | null = null;
let loadPromise: Promise<Wllama> | null = null;
let status: ShadowCoreStatus = { state: "idle", progress: 0, error: null };
const subscribers = new Set<(s: ShadowCoreStatus) => void>();

// ── Engine warm-up (shader/wasm pre-compile) ─────────────────────────────
//
// The FIRST completion on a freshly loaded engine pays one-time costs that
// have nothing to do with the user's prompt (wasm table warm-up, sampler
// init, prompt-processor JIT paths). A silent 1-token dummy generation right
// after load absorbs those costs in the background, so the user's first real
// message starts decoding instead of bootstrapping.
//
// Guards (the perf spec's "fails gracefully if cancelled, never writes
// history"):
//   - ONE warm-up per engine INSTANCE (identity check — a dispose + re-load
//     re-arms it for the fresh worker);
//   - a real generation ALWAYS wins: the warm-up skips when one is in flight,
//     and a real message waits out an in-flight warm-up (a 1-token dummy is
//     sub-second) instead of interleaving two completions on one wllama
//     worker — wllama's task loop does not serialize concurrent completions;
//   - never touches chat history or IndexedDB (pure engine-module scope);
//   - every failure is swallowed — warm-up is best-effort;
//   - disabled under vitest unless a test opts in explicitly.
let warmupRun: Promise<void> | null = null;
let warmedInstance: Wllama | null = null;
let activeRealGeneration = false;
let warmupEnabledForTests: boolean | null = null;
let loadStartAt = 0;
let coldLoadLogged = false;

function warmupAllowed(): boolean {
  if (warmupEnabledForTests !== null) return warmupEnabledForTests;
  try {
    return ((import.meta as unknown as { env?: Record<string, unknown> }).env ?? {}).VITEST !== true;
  } catch {
    return true;
  }
}

/** Test hook — force-enable/disable the dummy warm-up. Pass null to restore auto. */
export function __setShadowCoreWarmupForTests(enabled: boolean | null): void {
  warmupEnabledForTests = enabled;
}

/** Test hook — resolves when the pending warm-up (if any) settles. */
export function __pendingShadowCoreWarmupForTests(): Promise<void> | null {
  return warmupRun;
}

function scheduleShadowCoreWarmup(): void {
  if (!wllama || !isShadowCoreLoaded() || warmedInstance === wllama || warmupRun) return;
  if (!warmupAllowed()) return;
  const instance = wllama;
  warmupRun = (async () => {
    try {
      // A real generation owns the engine — skip quietly.
      if (activeRealGeneration || wllama !== instance) return;
      await instance.createChatCompletion({
        messages: buildShadowCoreMessages([{ role: "user", content: "warm" }]),
        chat_template_kwargs: { enable_thinking: false },
        max_tokens: 1,
        temperature: 0,
        stream: false,
        cache_prompt: true,
      });
      if (wllama === instance) {
        warmedInstance = instance;
        if (!coldLoadLogged) {
          coldLoadLogged = true;
          logColdLoadMs(perfNow() - loadStartAt, { model: SHADOW_CORE_MODEL_ID, warmed: true });
        }
      }
    } catch {
      // Best-effort — a cancelled/failed warm-up must never surface.
    } finally {
      warmupRun = null;
    }
  })();
  void warmupRun.catch(() => {});
}

function patch(partial: Partial<ShadowCoreStatus>): ShadowCoreStatus {
  status = { ...status, ...partial };
  subscribers.forEach((cb) => cb(status));
  return status;
}

/** Subscribe to engine status changes. Returns an unsubscribe function. */
export function subscribeShadowCore(cb: (s: ShadowCoreStatus) => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

export function getShadowCoreStatus(): ShadowCoreStatus {
  return status;
}

export function isShadowCoreLoaded(): boolean {
  return status.state === "ready" || status.state === "generating";
}

export function getShadowCoreError(): string | null {
  return status.error;
}

/** Loose 404 detection — wllama wraps HTTP status into its error text. */
function isNotFoundError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /\b404\b|not[\s_-]?found/i.test(msg);
}

/**
 * Ask the Hub repo API for the real path of the Q4_K_M GGUF (self-heal for
 * renames/moves inside the repo). Returns null when the API is unreachable
 * or the repo no longer lists the file — callers then rethrow the original
 * download error unchanged.
 */
async function resolveGgufUrlViaHubApi(): Promise<string | null> {
  try {
    const res = await fetch(`https://huggingface.co/api/models/${SHADOW_CORE_HF_REPO}`);
    if (!res.ok) return null;
    const meta = (await res.json()) as { siblings?: Array<{ rfilename: string }> };
    const hit = (meta.siblings ?? []).find((f) => f.rfilename.endsWith(SHADOW_CORE_GGUF_BASENAME));
    return hit ? `https://huggingface.co/${SHADOW_CORE_HF_REPO}/resolve/main/${hit.rfilename}` : null;
  } catch {
    return null;
  }
}

function wasmAssetUrl(): string {
  // Vite resolves the ?url import to a hashed static asset.
  return new URL("@wllama/wllama/esm/wasm/wllama.wasm", import.meta.url).href;
}

async function getWllama(): Promise<Wllama> {
  if (wllama) return wllama;
  if (!loadPromise) {
    loadPromise = (async () => {
      let wasmUrl: string | null = null;
      try {
        // Bundler path — hashed asset, cache-busting, correct base path.
        wasmUrl = (await import("@wllama/wllama/esm/wasm/wllama.wasm?url")).default;
      } catch {
        wasmUrl = null;
      }
      const path = wasmUrl ?? wasmAssetUrl();
      const instance = new Wllama(
        {
          default: path,
          "single-thread/wllama.wasm": path,
          "multi-thread/wllama.wasm": path,
        },
        { parallelDownloads: 4 },
      );
      wllama = instance;
      return instance;
    })();
  }
  return loadPromise;
}

/**
 * Scan the wllama cache index for the Shadow-Core GGUF. Scans by filename
 * instead of probing one exact URL — the cached key embeds whichever URL
 * variant downloaded it (Hub, mirror, env override, healed path), and all
 * variants share the same basename. The EXACT size match keeps an
 * interrupted/corrupted OPFS blob (verified to fail at load with "tensor
 * data is not within the file bounds") from ever reading as installed —
 * the UI then offers a clean re-download instead of a cryptic failure.
 */
async function shadowCoreGgufCached(instance: Wllama): Promise<boolean> {
  const entries = await instance.cacheManager.list();
  return entries.some((e) => isShadowCoreGgufCacheKey(e.name) && e.size === SHADOW_CORE_GGUF_BYTES);
}

/**
 * True when the GGUF already sits in the browser's OPFS cache.
 */
export async function isShadowCoreCached(): Promise<boolean> {
  try {
    return await shadowCoreGgufCached(await getWllama());
  } catch {
    return false;
  }
}

/**
 * Delete the downloaded model: unload a loaded engine first, then sweep
 * every cached URL variant (a healed/mirror download caches under a
 * different sha1(url) key than the primary URL, and a plain URL delete
 * would orphan the ~1 GB blob in OPFS).
 *
 * Resolves `true` only when a post-delete scan of the cache index shows no
 * Shadow-Core GGUF left — the UI can then honestly say the space was freed.
 * `false` means the sweep could not run or files remain (storage failure,
 * locked file); callers must surface that instead of claiming success.
 */
export async function deleteShadowCoreCache(): Promise<boolean> {
  try {
    await unloadShadowCore();
    const instance = await getWllama();
    await instance.cacheManager.deleteMany((e) => isShadowCoreGgufCacheKey(e.name));
  } catch {
    // Unload or sweep failed — either way we cannot claim a clean delete.
    return false;
  }
  try {
    return !(await shadowCoreGgufCached(await getWllama()));
  } catch {
    // Cannot verify → do not claim success.
    return false;
  }
}

/**
 * Download (once) + load the model. Idempotent — resolves immediately when
 * already ready. `onProgress` receives 0..1 download progress.
 */
export async function loadShadowCore(
  onProgress?: (progress: number, text?: string) => void,
  modelId?: string,
): Promise<boolean> {
  if (modelId && modelId !== SHADOW_CORE_MODEL_ID) {
    throw new Error(`ShadowCoreEngine cannot load model '${modelId}'`);
  }
  if (isShadowCoreLoaded()) return true;
  try {
    patch({ state: "downloading", progress: 0, error: null });
    loadStartAt = perfNow();
    coldLoadLogged = false;
    const instance = await getWllama();
    try {
      if (typeof navigator !== "undefined" && navigator.storage?.persist) {
        await navigator.storage.persist();
      }
    } catch {
      // persistence denied — weights still cache, just evictable
    }
    const primaryUrl = resolveShadowCoreGgufUrl();
    // Hardware-gated context window: low-tier devices (≤2GB RAM / ≤2 cores,
    // see lib/perf/devicePerfTier) halve the KV cache to 2048 tokens so the
    // 1GB-class GGUF never OOMs the wasm heap; capable devices keep 4096.
    const loadOptions = {
      n_ctx: getPerfProfile().tier === "low" ? 2048 : 4096,
      progressCallback: ({ loaded, total }) => {
        const progress = total > 0 ? Math.max(0, Math.min(1, loaded / total)) : 0;
        patch({ progress });
        onProgress?.(progress, "Downloading Shadow-Core-1.7B…");
      },
    };
    try {
      await instance.loadModelFromUrl(primaryUrl, loadOptions);
    } catch (error) {
      // Self-heal: if the primary URL 404s (file renamed/moved in the repo,
      // which is exactly what the first release shipped), resolve the real
      // path from the Hub repo API once and retry before giving up.
      const healed = isNotFoundError(error) ? await resolveGgufUrlViaHubApi() : null;
      if (!healed || healed === primaryUrl) throw error;
      console.warn("[shadow-core] primary GGUF URL failed — healed from Hub API:", healed);
      await instance.loadModelFromUrl(healed, loadOptions);
    }
    patch({ state: "ready", progress: 1, error: null });
    // Kick the 1-token dummy generation so the engine is warm BEFORE the
    // first real message. When warm-up is off (tests / opted out), the load
    // itself is the measured cold start.
    if (warmupAllowed()) {
      scheduleShadowCoreWarmup();
    } else if (!coldLoadLogged) {
      coldLoadLogged = true;
      logColdLoadMs(perfNow() - loadStartAt, { model: SHADOW_CORE_MODEL_ID, warmed: false });
    }
    return true;
  } catch (error) {
    patch({
      state: "error",
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/**
 * Tear down the wasm instance WITHOUT touching the engine status — callers
 * decide what the status becomes (idle on explicit unload; a fresh instance
 * on the next load after a fatal crash).
 */
async function disposeShadowCoreInstance(): Promise<void> {
  const instance = wllama;
  wllama = null;
  loadPromise = null;
  if (!instance) return;
  try {
    await instance.exit();
  } catch {
    // dead worker — exactly why dispose is being called
  }
}

/** Stop inference and free the wasm instance. */
export async function unloadShadowCore(): Promise<void> {
  await disposeShadowCoreInstance();
  patch({ state: "idle", progress: 0 });
}

/**
 * Fatal wasm-runtime failures, vs. recoverable ones.
 *
 * When the wasm aborts natively (llama.cpp assert / OOM), wllama TERMINATES
 * its worker and latches the error — every later action on that instance
 * rejects with the SAME RuntimeError, so the instance can never serve
 * another token and every subsequent chat fails until page reload. These
 * must dispose the instance (the next message re-warms it from the OPFS
 * cache with a fresh worker). A user cancel surfaces as `AbortError` and
 * keeps the worker alive — disposing there would drop a healthy engine and
 * force a needless re-load on the next message.
 */
function isFatalWasmError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "RuntimeError" || /\(ABORT\)|Wllama runtime/i.test(error.message);
}

/**
 * One chat completion run against the loaded wllama instance. Streams the
 * RAW model output through `onDelta` — but only what the caller should SEE:
 * with thinking disabled the LFM3 `<think>` scaffold (template-inserted
 * empty pair or a real reasoning block) is stripped from every delta, so
 * the chat bubble only ever shows answer text.
 */
async function runShadowCoreCompletion(
  messages: ShadowCoreChatMessage[],
  run: {
    enableThinking: boolean;
    temperature: number;
    maxTokens: number;
    signal?: AbortSignal;
    onDelta?: (accumulated: string) => void;
  },
): Promise<string> {
  let accumulated = "";
  let firstDeltaAt = 0;
  await wllama!.createChatCompletion({
    messages: buildShadowCoreMessages(messages),
    // Controllable reasoning — the LFM3 template accepts enable_thinking
    // (see training/shadow-core-1.7b: "integrations can re-enable thinking
    // via enable_thinking=True"). Explicit in BOTH modes so rendering never
    // depends on the template's implicit default.
    chat_template_kwargs: { enable_thinking: run.enableThinking },
    max_tokens: run.maxTokens,
    temperature: run.temperature,
    top_k: 50,
    cache_prompt: true,
    abortSignal: run.signal,
    stream: true,
    onData: (chunk) => {
      const delta = chunk?.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta) {
        if (!firstDeltaAt) firstDeltaAt = perfNow();
        accumulated += delta;
        const visible = run.enableThinking ? accumulated : stripThinkArtifacts(accumulated);
        run.onDelta?.(visible);
      }
    },
  });
  // Dev-only decode throughput — output tokens over decode wall-clock
  // (first → last delta). Console only, never networked.
  if (firstDeltaAt) {
    logDecodeTokPerSec(estimateTokens(accumulated), (perfNow() - firstDeltaAt) / 1000, SHADOW_CORE_MODEL_ID);
  }
  return accumulated;
}

/** Chat completion on the loaded model, shield always prepended. */
export async function generateShadowCoreChat(
  messages: ShadowCoreChatMessage[],
  options: ShadowCoreGenerateOptions = {},
): Promise<{ content: string }> {
  if (!wllama || !isShadowCoreLoaded()) {
    throw new Error("Shadow-Core-1.7B is not loaded yet — activate it from the model manager first.");
  }
  const instance = wllama;
  // A real message never interleaves with the dummy warm-up on the same
  // worker: wait out the (sub-second) warm-up first. Skipped when idle.
  if (warmupRun) {
    const pending = warmupRun;
    try {
      await pending;
    } catch {
      // warm-up failure is irrelevant to the real run
    }
  }
  patch({ state: "generating" });
  activeRealGeneration = true;
  try {
    const run = {
      enableThinking: options.thinking ?? isShadowCoreThinkingEnabled(),
      temperature: options.temperature ?? 0.1,
      maxTokens: options.maxTokens ?? 1024,
      signal: options.signal,
      onDelta: options.onDelta,
    };
    let raw = await runShadowCoreCompletion(messages, run);
    let final = (run.enableThinking ? raw : stripThinkArtifacts(raw)).trim();
    if (!run.enableThinking && !final && raw.trim()) {
      // Safety net: the model ignored the empty-think contract and produced
      // ONLY an (unclosed) think block — after stripping there is no answer
      // at all. Regenerate once with thinking allowed so the user still
      // gets a reply instead of an empty bubble. Rare: with thinking
      // disabled the template renders the instant-close prefix itself.
      raw = await runShadowCoreCompletion(messages, { ...run, enableThinking: true });
      final = raw.trim();
    }
    return { content: final };
  } catch (error) {
    if (wllama === instance && isFatalWasmError(error)) {
      // Poisoned engine: wllama terminated the worker and latched the
      // failure, so keeping the instance would fail EVERY later reply
      // until page reload (seen live as repeating "(ABORT)" errors).
      // Dispose now — the chat flow's warm-up path re-creates the engine
      // from the OPFS cache on the next message.
      console.warn("[shadow-core] fatal wasm error — disposing engine; next use re-loads from cache:", error);
      await disposeShadowCoreInstance();
      patch({ state: "idle", progress: 0 });
    }
    throw error;
  } finally {
    activeRealGeneration = false;
    // If the model was unloaded mid-generation (delete button) or the engine
    // was just disposed after a fatal crash, the status is already idle —
    // do not resurrect "ready" over a nulled engine.
    if (wllama === instance) patch({ state: "ready" });
  }
}

export { SHADOW_CORE_CLIENT_SYSTEM_PROMPT };
