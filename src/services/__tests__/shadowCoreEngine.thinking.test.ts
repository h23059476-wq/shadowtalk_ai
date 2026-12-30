/**
 * ShadowCoreEngine — controllable reasoning (`enable_thinking`).
 *
 * Pins the wllama request contract:
 *  - `chat_template_kwargs.enable_thinking` is EXPLICIT in both modes
 *    (never depends on the template's implicit default);
 *  - with thinking disabled the `<think>` scaffold never reaches the chat
 *    UI — streamed deltas AND the final content are stripped;
 *  - an explicit `options.thinking` overrides the device preference;
 *  - a completion that degenerates into a single unclosed think block is
 *    retried once with thinking allowed (never an empty bubble).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const h = vi.hoisted(() => ({
  instances: [] as Array<{
    createChatCompletion: ReturnType<typeof vi.fn>;
    loadModelFromUrl: ReturnType<typeof vi.fn>;
    exit: ReturnType<typeof vi.fn>;
    cacheManager: { list: ReturnType<typeof vi.fn>; deleteMany: ReturnType<typeof vi.fn> };
  }>,
  /** Chunks the fake model emits on the FIRST createChatCompletion call. */
  script: [] as string[],
  /** Chunks for any FOLLOWING call (e.g. the empty-answer retry). */
  retryScript: null as string[] | null,
  callCount: 0,
}));

vi.mock("@wllama/wllama", () => {
  class Wllama {
    constructor() {
      h.instances.push(this);
    }
    createChatCompletion = vi.fn(async (opts: {
      chat_template_kwargs?: { enable_thinking?: boolean };
      onData?: (chunk: { choices: Array<{ delta: { content: string } }> }) => void;
    }) => {
      h.callCount += 1;
      const script = h.callCount === 1 ? h.script : (h.retryScript ?? h.script);
      for (const piece of script) {
        opts.onData?.({ choices: [{ delta: { content: piece } }] });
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

vi.mock("@/lib/shadowCoreThinking", () => {
  // In-memory stand-in so tests control the device preference directly.
  let enabled = false;
  return {
    isShadowCoreThinkingEnabled: () => enabled,
    setShadowCoreThinkingEnabled: (v: boolean) => {
      enabled = v;
    },
    subscribeShadowCoreThinking: () => () => {},
  };
});

import { loadShadowCore, generateShadowCoreChat, getShadowCoreStatus } from "@/services/shadowCoreEngine";
// The mocked preference setter — drives the engine's default.
import { setShadowCoreThinkingEnabled } from "@/lib/shadowCoreThinking";

beforeEach(async () => {
  h.script = [];
  h.retryScript = null;
  h.callCount = 0;
  await loadShadowCore();
  expect(getShadowCoreStatus().state).toBe("ready");
  h.instances[0]?.createChatCompletion.mockClear();
});

function fakeModel() {
  const instance = h.instances[0];
  expect(instance, "fake wllama instance must exist after loadShadowCore").toBeTruthy();
  return instance!;
}

function lastRequest() {
  const calls = fakeModel().createChatCompletion.mock.calls;
  return calls.at(-1)![0] as { chat_template_kwargs?: { enable_thinking?: boolean } };
}

describe("generateShadowCoreChat — enable_thinking contract", () => {
  it("sends enable_thinking:false by default (fast answers)", async () => {
    h.script = ["<think></think>", "Quick answer."];
    const { content } = await generateShadowCoreChat([{ role: "user", content: "hi" }]);
    expect(lastRequest()).toMatchObject({
      chat_template_kwargs: { enable_thinking: false },
      temperature: 0.1,
      top_k: 50,
      penalty_repeat: 1.1,
    });
    expect(content).toBe("Quick answer.");
  });

  it("strips the think scaffold from streamed deltas too", async () => {
    h.script = ["<think></think>", "Hel", "lo"];
    const seen: string[] = [];
    await generateShadowCoreChat([{ role: "user", content: "hi" }], {
      onDelta: (acc) => seen.push(acc),
    });
    expect(seen).toEqual(["", "Hel", "Hello"]);
    // The bubble text never shows the tag scaffold.
    expect(seen.join("|")).not.toContain("<think");
  });

  it("sends enable_thinking:true when the device preference enables thinking", async () => {
    setShadowCoreThinkingEnabled(true);
    h.script = ["<think>reasoning</think>", "Deep answer."];
    const { content } = await generateShadowCoreChat([{ role: "user", content: "hi" }]);
    expect(lastRequest().chat_template_kwargs).toEqual({ enable_thinking: true });
    // Thinking enabled → raw output passes through (the user asked for it).
    expect(content).toBe("<think>reasoning</think>Deep answer.");
  });

  it("an explicit options.thinking overrides the device preference", async () => {
    setShadowCoreThinkingEnabled(true);
    h.script = ["<think></think>", "Fast override."];
    const { content } = await generateShadowCoreChat([{ role: "user", content: "hi" }], { thinking: false });
    expect(lastRequest().chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(content).toBe("Fast override.");
  });

  it("retries once with thinking when fast mode strips to an empty answer", async () => {
    setShadowCoreThinkingEnabled(false);
    // First run: a single unclosed think block (model broke format) — the
    // stripped result would be empty. Retry: real answer.
    h.script = ["<think>", "runaway reasoning…"];
    h.retryScript = ["Recovered ", "answer."];

    const { content } = await generateShadowCoreChat([{ role: "user", content: "hi" }]);
    expect(fakeModel().createChatCompletion).toHaveBeenCalledTimes(2);
    expect(content).toBe("Recovered answer.");
    // The retry explicitly re-enables thinking.
    const retryRequest = fakeModel().createChatCompletion.mock.calls[1]![0] as {
      chat_template_kwargs?: { enable_thinking?: boolean };
    };
    expect(retryRequest.chat_template_kwargs).toEqual({ enable_thinking: true });
  });

  it("does not retry when fast mode produced a visible answer", async () => {
    setShadowCoreThinkingEnabled(false);
    h.script = ["<think></think>", "All good."];
    const { content } = await generateShadowCoreChat([{ role: "user", content: "hi" }]);
    expect(fakeModel().createChatCompletion).toHaveBeenCalledTimes(1);
    expect(content).toBe("All good.");
  });
});
