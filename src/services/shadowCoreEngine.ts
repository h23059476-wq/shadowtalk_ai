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
  SHADOW_CORE_MODEL_ID,
  buildShadowCoreMessages,
  resolveShadowCoreGgufUrl,
  type ShadowCoreChatMessage,
} from "@/ai/shadowCoreModel";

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
}

let wllama: Wllama | null = null;
let loadPromise: Promise<Wllama> | null = null;
let status: ShadowCoreStatus = { state: "idle", progress: 0, error: null };
const subscribers = new Set<(s: ShadowCoreStatus) => void>();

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

/** True when the GGUF already sits in the browser's OPFS cache. */
export async function isShadowCoreCached(): Promise<boolean> {
  try {
    const instance = await getWllama();
    const blob = await instance.cacheManager.open(resolveShadowCoreGgufUrl());
    return !!blob && blob.size > 5e8;
  } catch {
    return false;
  }
}

/** Remove the cached GGUF (best-effort; also unloads a loaded engine). */
export async function deleteShadowCoreCache(): Promise<void> {
  try {
    await unloadShadowCore();
    const instance = await getWllama();
    await instance.cacheManager.delete(resolveShadowCoreGgufUrl());
  } catch {
    // cache already gone / storage unavailable — nothing to clean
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
    const instance = await getWllama();
    try {
      if (typeof navigator !== "undefined" && navigator.storage?.persist) {
        await navigator.storage.persist();
      }
    } catch {
      // persistence denied — weights still cache, just evictable
    }
    await instance.loadModelFromUrl(resolveShadowCoreGgufUrl(), {
      n_ctx: 4096,
      progressCallback: ({ loaded, total }) => {
        const progress = total > 0 ? Math.max(0, Math.min(1, loaded / total)) : 0;
        patch({ progress });
        onProgress?.(progress, "Downloading Shadow-Core-1.7B…");
      },
    });
    patch({ state: "ready", progress: 1, error: null });
    return true;
  } catch (error) {
    patch({
      state: "error",
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** Stop inference and free the wasm instance. */
export async function unloadShadowCore(): Promise<void> {
  const instance = wllama;
  if (!instance) return;
  try {
    await instance.exit();
  } catch {
    // already dead
  }
  wllama = null;
  loadPromise = null;
  patch({ state: "idle", progress: 0 });
}

/** Chat completion on the loaded model, shield always prepended. */
export async function generateShadowCoreChat(
  messages: ShadowCoreChatMessage[],
  options: ShadowCoreGenerateOptions = {},
): Promise<{ content: string }> {
  if (!wllama || !isShadowCoreLoaded()) {
    throw new Error("Shadow-Core-1.7B is not loaded yet — activate it from the model manager first.");
  }
  patch({ state: "generating" });
  try {
    let accumulated = "";
    await wllama.createChatCompletion({
      messages: buildShadowCoreMessages(messages),
      max_tokens: options.maxTokens ?? 1024,
      temperature: options.temperature ?? 0.1,
      top_k: 50,
      cache_prompt: true,
      abortSignal: options.signal,
      stream: true,
      onData: (chunk) => {
        const delta = chunk?.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta) {
          accumulated += delta;
          options.onDelta?.(accumulated);
        }
      },
    });
    return { content: accumulated.trim() };
  } finally {
    patch({ state: "ready" });
  }
}

export { SHADOW_CORE_CLIENT_SYSTEM_PROMPT };
