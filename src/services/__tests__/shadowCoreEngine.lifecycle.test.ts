/**
 * ShadowCoreEngine — model deletion and crash lifecycle.
 *
 * Pins the delete contract the UI's Delete button relies on:
 *  - deleting a LOADED model unloads the engine first (status → idle, the
 *    wasm instance is gone, generation rejects with the "not loaded" error);
 *  - the sweep removes EVERY cached URL variant of the GGUF (primary,
 *    healed, mirror — all share the basename) and nothing else;
 *  - the verdict is honest: `true` only when a post-delete scan shows no
 *    Shadow-Core GGUF left, `false` on sweep failure or leftover files;
 *  - a model unloaded MID-GENERATION never flips back to "ready" (the
 *    aborted completion's finally must not resurrect a nulled engine);
 *  - a FATAL wasm abort (RuntimeError — wllama terminates its worker and
 *    latches the failure) disposes the poisoned instance so the next
 *    message self-heals instead of failing until page reload, while a
 *    user-cancel AbortError keeps the healthy engine untouched.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const h = vi.hoisted(() => ({
  instances: [] as Array<{
    createChatCompletion: ReturnType<typeof vi.fn>;
    loadModelFromUrl: ReturnType<typeof vi.fn>;
    exit: ReturnType<typeof vi.fn>;
    cacheManager: { list: ReturnType<typeof vi.fn>; deleteMany: ReturnType<typeof vi.fn> };
  }>,
  /** The fake OPFS cache index — every instance shares it. */
  cacheEntries: [] as Array<{ name: string; size: number }>,
  /** deleteMany behavior: ok = filter, throw = reject, keep = no-op. */
  deleteBehavior: "ok" as "ok" | "throw" | "keep",
  /** When set, createChatCompletion adopts this promise (hangs until settled). */
  hangPromise: null as Promise<unknown> | null,
  /** When set, the NEXT createChatCompletion call rejects with this error. */
  failNextWith: null as Error | null,
}));

vi.mock("@wllama/wllama", () => {
  class Wllama {
    constructor() {
      h.instances.push(this);
    }
    createChatCompletion = vi.fn(async () => {
      if (h.failNextWith) {
        const error = h.failNextWith;
        h.failNextWith = null;
        throw error;
      }
      if (h.hangPromise) return h.hangPromise;
      return {};
    });
    loadModelFromUrl = vi.fn(async () => {});
    exit = vi.fn(async () => {});
    cacheManager = {
      list: vi.fn(async () => h.cacheEntries),
      deleteMany: vi.fn(async (predicate: (e: { name: string; size: number }) => boolean) => {
        if (h.deleteBehavior === "throw") throw new Error("OPFS locked");
        if (h.deleteBehavior === "keep") return;
        h.cacheEntries = h.cacheEntries.filter((e) => !predicate(e));
      }),
    };
  }
  return { Wllama };
});

vi.mock("@/lib/shadowCoreThinking", () => ({
  isShadowCoreThinkingEnabled: () => false,
  setShadowCoreThinkingEnabled: () => {},
  subscribeShadowCoreThinking: () => () => {},
}));

import {
  deleteShadowCoreCache,
  generateShadowCoreChat,
  getShadowCoreStatus,
  isShadowCoreCached,
  loadShadowCore,
  unloadShadowCore,
} from "@/services/shadowCoreEngine";
import { SHADOW_CORE_GGUF_BYTES } from "@/ai/shadowCoreModel";

const SC_BASENAME = "shadow-core-1.7b-q4_k_m.gguf";
const GB = SHADOW_CORE_GGUF_BYTES;
/** Exact size of the pre-recreation GGUF — dead path, must always be swept. */
const LEGACY_GGUF_BYTES = 1_099_633_440;

function currentInstance() {
  const instance = h.instances.at(-1);
  expect(instance, "fake wllama instance must exist").toBeTruthy();
  return instance!;
}

beforeEach(async () => {
  h.cacheEntries = [];
  h.deleteBehavior = "ok";
  h.hangPromise = null;
  h.failNextWith = null;
  // Whatever the previous test left behind (idle, ready, or a nulled engine),
  // start this one from a clean, LOADED engine.
  await unloadShadowCore();
  await loadShadowCore();
  expect(getShadowCoreStatus().state).toBe("ready");
});

describe("isShadowCoreCached — cache size integrity gate", () => {
  it("accepts only an EXACT-size GGUF entry (all URL variants share the basename)", async () => {
    h.cacheEntries = [
      { name: `d41d8cd98f00b204-${SC_BASENAME}`, size: GB }, // primary URL key
      { name: `aabbccddeeff0011-${SC_BASENAME}`, size: GB }, // healed/mirror variant
    ];
    await expect(isShadowCoreCached()).resolves.toBe(true);
  });

  it("rejects a truncated/partial cache entry and reports nothing installed", async () => {
    // A ~650MB partial blob passes the old >5e8 floor but is NOT the model —
    // it fails at load with "tensor data is not within the file bounds".
    h.cacheEntries = [{ name: `d41d8cd98f00b204-${SC_BASENAME}`, size: 681_771_840 }];
    await expect(isShadowCoreCached()).resolves.toBe(false);
  });

  it("rejects legacy pre-recreation cache entries (dead-path name and/or stale size)", async () => {
    // The Hub repo was deleted and recreated: same slug, re-exported weights
    // (new byte size) at a new root-level lowercase path. Entries written by
    // OLD builds — the old gguf/ subfolder name, or the new name carrying
    // the old 1,099,633,440-byte file — must all read as NOT installed (the
    // exact-size gate), while still being sweepable by deleteShadowCoreCache.
    h.cacheEntries = [
      { name: "d41d8cd98f00b204_Shadow-Core-1.7B-Q4_K_M.gguf", size: LEGACY_GGUF_BYTES }, // old dead-path name
      { name: `deadbeefdeadbeef-${SC_BASENAME}`, size: LEGACY_GGUF_BYTES }, // stale pre-recreation size
    ];
    await expect(isShadowCoreCached()).resolves.toBe(false);
  });

  it("the delete sweep still removes size-mismatched orphans (self-heals a broken cache)", async () => {
    h.cacheEntries = [
      { name: `d41d8cd98f00b204-${SC_BASENAME}`, size: 681_771_840 }, // truncated orphan
      { name: `deadbeefdeadbeef-${SC_BASENAME}`, size: LEGACY_GGUF_BYTES }, // stale pre-recreation size
      { name: "aabbccddeeff0011_Shadow-Core-1.7B-Q4_K_M.gguf", size: LEGACY_GGUF_BYTES }, // old dead-path name
      { name: "ggml-qwen2.5-0.5b-instruct-q4f16_1.gguf", size: 4_000_000 },
    ];
    await expect(deleteShadowCoreCache()).resolves.toBe(true);
    expect(h.cacheEntries).toEqual([
      { name: "ggml-qwen2.5-0.5b-instruct-q4f16_1.gguf", size: 4_000_000 },
    ]);
  });
});

describe("fatal wasm error self-heal", () => {
  function makeRuntimeAbort() {
    const error = new Error("(ABORT)");
    error.name = "RuntimeError";
    return error;
  }

  it("disposes the poisoned engine on a native wasm abort and self-heals on the next load", async () => {
    h.failNextWith = makeRuntimeAbort();

    await expect(generateShadowCoreChat([{ role: "user", content: "hi" }])).rejects.toThrow("(ABORT)");

    // The engine is disposed, not left "ready" over a dead worker.
    expect(getShadowCoreStatus().state).toBe("idle");
    const instancesBefore = h.instances.length;

    // The next message re-warms the engine (OPFS cache) with a FRESH worker
    // and succeeds — the user is never stuck failing until page reload.
    await expect(loadShadowCore()).resolves.toBe(true);
    expect(h.instances.length).toBe(instancesBefore + 1);
    expect(currentInstance().loadModelFromUrl).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ n_gpu_layers: 0, n_parallel: 1, n_ctx: 4096 }),
    );
    await expect(generateShadowCoreChat([{ role: "user", content: "hi" }])).resolves.toMatchObject({
      content: "",
    });
    expect(getShadowCoreStatus().state).toBe("ready");
  });

  it("keeps the healthy engine on a user-cancel AbortError", async () => {
    const cancel = new Error("Operation aborted");
    cancel.name = "AbortError";
    h.failNextWith = cancel;
    const instancesBefore = h.instances.length;

    await expect(generateShadowCoreChat([{ role: "user", content: "hi" }])).rejects.toThrow("Operation aborted");

    // A cancel does NOT terminate the worker — the engine stays ready and
    // the SAME instance keeps serving (no wasteful re-load).
    expect(getShadowCoreStatus().state).toBe("ready");
    await expect(generateShadowCoreChat([{ role: "user", content: "hi" }])).resolves.toMatchObject({
      content: "",
    });
    expect(h.instances.length).toBe(instancesBefore);
  });
});

describe("deleteShadowCoreCache", () => {
  it("unloads the loaded engine first, then reports a clean delete", async () => {
    h.cacheEntries = [{ name: `abc123-${SC_BASENAME}`, size: GB }];
    const loaded = currentInstance();

    const ok = await deleteShadowCoreCache();

    expect(ok).toBe(true);
    expect(loaded.exit).toHaveBeenCalledTimes(1);
    expect(getShadowCoreStatus().state).toBe("idle");
    // The cache index no longer lists the GGUF.
    await expect(isShadowCoreCached()).resolves.toBe(false);
    // Generation on the deleted model fails with the user-actionable error.
    await expect(generateShadowCoreChat([{ role: "user", content: "hi" }])).rejects.toThrow(
      /not loaded yet/,
    );
  });

  it("sweeps every URL variant and leaves other models untouched", async () => {
    h.cacheEntries = [
      { name: `d41d8cd98f00b204-${SC_BASENAME}`, size: GB }, // primary URL key
      { name: `aabbccddeeff0011-${SC_BASENAME}`, size: GB }, // healed/mirror variant
      { name: "ggml-qwen2.5-0.5b-instruct-q4f16_1.gguf", size: 4_000_000 },
    ];

    const ok = await deleteShadowCoreCache();

    expect(ok).toBe(true);
    expect(h.cacheEntries).toEqual([
      { name: "ggml-qwen2.5-0.5b-instruct-q4f16_1.gguf", size: 4_000_000 },
    ]);
  });

  it("returns true when there was nothing to delete (already clean)", async () => {
    const ok = await deleteShadowCoreCache();
    expect(ok).toBe(true);
  });

  it("returns false when the sweep fails — never claims success", async () => {
    h.cacheEntries = [{ name: `abc123-${SC_BASENAME}`, size: GB }];
    h.deleteBehavior = "throw";

    const ok = await deleteShadowCoreCache();

    expect(ok).toBe(false);
    // The engine WAS still unloaded before the sweep — deletion is destructive
    // even when it fails, and the status must reflect that.
    expect(getShadowCoreStatus().state).toBe("idle");
  });

  it("returns false when files remain after the sweep (partial delete)", async () => {
    h.cacheEntries = [{ name: `abc123-${SC_BASENAME}`, size: GB }];
    h.deleteBehavior = "keep"; // sweep silently does nothing

    const ok = await deleteShadowCoreCache();

    expect(ok).toBe(false);
    expect(h.cacheEntries).toHaveLength(1);
  });

  it("a model deleted mid-generation never flips back to ready", async () => {
    let rejectCompletion!: (reason: Error) => void;
    h.hangPromise = new Promise((_resolve, reject) => {
      rejectCompletion = reject;
    });
    h.cacheEntries = [{ name: `abc123-${SC_BASENAME}`, size: GB }];

    const pending = generateShadowCoreChat([{ role: "user", content: "hi" }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(getShadowCoreStatus().state).toBe("generating");

    // User hits Delete while the reply is streaming.
    const deletePromise = deleteShadowCoreCache();
    rejectCompletion(new Error("aborted"));

    await expect(pending).rejects.toThrow("aborted");
    expect(getShadowCoreStatus().state).toBe("idle");
    await expect(deletePromise).resolves.toBe(true);
  });
});
