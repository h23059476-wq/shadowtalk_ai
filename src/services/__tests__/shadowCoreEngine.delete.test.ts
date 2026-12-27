/**
 * ShadowCoreEngine — model deletion (`deleteShadowCoreCache`).
 *
 * Pins the delete contract the UI's Delete button relies on:
 *  - deleting a LOADED model unloads the engine first (status → idle, the
 *    wasm instance is gone, generation rejects with the "not loaded" error);
 *  - the sweep removes EVERY cached URL variant of the GGUF (primary,
 *    healed, mirror — all share the basename) and nothing else;
 *  - the verdict is honest: `true` only when a post-delete scan shows no
 *    Shadow-Core GGUF left, `false` on sweep failure or leftover files;
 *  - a model unloaded MID-GENERATION never flips back to "ready" (the
 *    aborted completion's finally must not resurrect a nulled engine).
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
}));

vi.mock("@wllama/wllama", () => {
  class Wllama {
    constructor() {
      h.instances.push(this);
    }
    createChatCompletion = vi.fn(async () => (h.hangPromise ? h.hangPromise : {}));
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

const SC_BASENAME = "Shadow-Core-1.7B-Q4_K_M.gguf";
const GB = 1_099_633_440;

function currentInstance() {
  const instance = h.instances.at(-1);
  expect(instance, "fake wllama instance must exist").toBeTruthy();
  return instance!;
}

beforeEach(async () => {
  h.cacheEntries = [];
  h.deleteBehavior = "ok";
  h.hangPromise = null;
  // Whatever the previous test left behind (idle, ready, or a nulled engine),
  // start this one from a clean, LOADED engine.
  await unloadShadowCore();
  await loadShadowCore();
  expect(getShadowCoreStatus().state).toBe("ready");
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
