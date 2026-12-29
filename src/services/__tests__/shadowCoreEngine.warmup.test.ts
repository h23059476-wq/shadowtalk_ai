/**
 * ShadowCoreEngine — the 1-token engine warm-up (PWA perf Opt-3).
 *
 * Pins the warm-up contract:
 *  - a freshly loaded engine fires exactly ONE silent dummy completion
 *    (max_tokens 1, thinking disabled, non-streaming) in the background;
 *  - it never changes the engine status (stays "ready") and never surfaces
 *    an error — best-effort by design;
 *  - it runs once per engine INSTANCE (a dispose + re-load re-arms it);
 *  - it is disabled in tests by default and must be opted into explicitly;
 *  - a failed warm-up leaves the engine fully usable for real chat.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const h = vi.hoisted(() => ({
  instances: [] as Array<{
    createChatCompletion: ReturnType<typeof vi.fn>;
    loadModelFromUrl: ReturnType<typeof vi.fn>;
    exit: ReturnType<typeof vi.fn>;
    cacheManager: { list: ReturnType<typeof vi.fn>; deleteMany: ReturnType<typeof vi.fn> };
  }>,
  /** Capture the warm-up call args. */
  calls: [] as Array<Record<string, unknown>>,
  failNextWith: null as Error | null,
}));

vi.mock("@wllama/wllama", () => {
  class Wllama {
    createChatCompletion = vi.fn(async (options: Record<string, unknown>) => {
      h.calls.push(options);
      if (h.failNextWith) {
        const error = h.failNextWith;
        h.failNextWith = null;
        throw error;
      }
      return {};
    });
    loadModelFromUrl = vi.fn(async () => {});
    exit = vi.fn(async () => {});
    cacheManager = {
      list: vi.fn(async () => []),
      deleteMany: vi.fn(async () => {}),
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
  __pendingShadowCoreWarmupForTests,
  __setShadowCoreWarmupForTests,
  generateShadowCoreChat,
  getShadowCoreStatus,
  loadShadowCore,
  unloadShadowCore,
} from "@/services/shadowCoreEngine";

beforeEach(async () => {
  h.instances = [];
  h.calls = [];
  h.failNextWith = null;
  __setShadowCoreWarmupForTests(true);
  await unloadShadowCore();
});

afterEach(() => {
  // Restore the vitest default (warm-up off) for every other test module.
  __setShadowCoreWarmupForTests(null);
});

describe("ShadowCore engine warm-up", () => {
  it("fires exactly one silent 1-token dummy completion after load", async () => {
    await expect(loadShadowCore()).resolves.toBe(true);
    await __pendingShadowCoreWarmupForTests();

    const warmups = h.calls.filter((c) => c.stream === false);
    expect(warmups).toHaveLength(1);
    expect(warmups[0].max_tokens).toBe(1);
    expect(warmups[0].temperature).toBe(0);
    // Thinking disabled: the instant-empty-think prefix keeps the dummy fast.
    expect(warmups[0].chat_template_kwargs).toEqual({ enable_thinking: false });
    // The engine stays "ready" — the warm-up is invisible to the status.
    expect(getShadowCoreStatus().state).toBe("ready");
  });

  it("runs once per engine instance — a second load does not re-fire", async () => {
    await expect(loadShadowCore()).resolves.toBe(true);
    await __pendingShadowCoreWarmupForTests();
    const afterFirstLoad = h.calls.filter((c) => c.stream === false).length;
    expect(afterFirstLoad).toBe(1);

    // Idempotent load — already ready, nothing new fires.
    await expect(loadShadowCore()).resolves.toBe(true);
    await __pendingShadowCoreWarmupForTests();
    expect(h.calls.filter((c) => c.stream === false).length).toBe(afterFirstLoad);
  });

  it("a failed warm-up is swallowed and the engine still serves real chat", async () => {
    h.failNextWith = new Error("warm-up aborted");
    await expect(loadShadowCore()).resolves.toBe(true);
    await __pendingShadowCoreWarmupForTests();
    expect(getShadowCoreStatus().state).toBe("ready");

    // The real generation runs normally after the failed dummy.
    await expect(generateShadowCoreChat([{ role: "user", content: "hi" }])).resolves.toMatchObject({
      content: "",
    });
    expect(getShadowCoreStatus().state).toBe("ready");
  });

  it("a real generation waits out an in-flight warm-up instead of interleaving", async () => {
    await expect(loadShadowCore()).resolves.toBe(true);
    // Warm-up is still in flight (not awaited yet) — the real call must
    // still succeed, after the dummy settles.
    await expect(generateShadowCoreChat([{ role: "user", content: "hi" }])).resolves.toMatchObject({
      content: "",
    });
    expect(getShadowCoreStatus().state).toBe("ready");
  });

  it("is disabled when opted out — no dummy completion fires", async () => {
    __setShadowCoreWarmupForTests(false);
    await expect(loadShadowCore()).resolves.toBe(true);
    await __pendingShadowCoreWarmupForTests();
    expect(h.calls).toHaveLength(0);
    expect(getShadowCoreStatus().state).toBe("ready");
  });
});
