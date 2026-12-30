/**
 * Shadow-Core-1.7B — model facts and download-URL resolution.
 *
 * Regression: the first release pointed the client at
 * `Shadow-Core-1.7B.Q4_K_M.gguf` at the repo ROOT, but the Hub published
 * `gguf/Shadow-Core-1.7B-Q4_K_M.gguf` (dash-separated, inside the gguf/
 * subfolder) — every download failed with HTTP 404. These tests pin the
 * real published layout so the URL can never silently drift again.
 *
 * Also covers `isShadowCoreGgufCacheKey`, the predicate used to find/sweep
 * the GGUF inside wllama's OPFS cache index (keys embed the origin URL's
 * filename, so every URL variant must be matchable by basename alone).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  SHADOW_CORE_CLIENT_SYSTEM_PROMPT,
  SHADOW_CORE_CONTEXT_TOKENS,
  SHADOW_CORE_GGUF_BASENAME,
  SHADOW_CORE_GGUF_FILE,
  SHADOW_CORE_HF_REPO,
  SHADOW_CORE_INLINE_DOCUMENT_RULE,
  SHADOW_CORE_SIZE_MB,
  __setShadowCoreEnvForTests,
  buildShadowCoreMessages,
  isShadowCoreGgufCacheKey,
  isShadowCoreLongFormRequest,
  resolveShadowCoreGgufUrl,
  stripThinkArtifacts,
  type ShadowCoreChatMessage,
} from "@/ai/shadowCoreModel";
import { buildChatSystemPrompt } from "@/lib/shadowTalkPersona";
import { getModePrompt } from "@/components/chat/ModeSelector";

afterEach(() => {
  __setShadowCoreEnvForTests(null);
  vi.restoreAllMocks();
});

describe("Shadow-Core GGUF URL resolution", () => {
  it("uses the REAL published Hub path by default (gguf/ subfolder, dashes)", () => {
    expect(SHADOW_CORE_GGUF_BASENAME).toBe("Shadow-Core-1.7B-Q4_K_M.gguf");
    expect(SHADOW_CORE_GGUF_FILE).toBe("gguf/Shadow-Core-1.7B-Q4_K_M.gguf");

    const url = resolveShadowCoreGgufUrl();
    expect(url).toBe(`https://huggingface.co/${SHADOW_CORE_HF_REPO}/resolve/main/${SHADOW_CORE_GGUF_FILE}`);
    // The regression guards — neither the dotted name nor a missing
    // subfolder may ever come back.
    expect(url).toContain("/gguf/Shadow-Core-1.7B-Q4_K_M.gguf");
    expect(url).not.toContain(".Q4_K_M.gguf");
  });

  it("direct env override wins over everything", () => {
    __setShadowCoreEnvForTests({ VITE_SHADOW_CORE_GGUF_URL: "https://mirror.test/sc/weights.gguf" });
    expect(resolveShadowCoreGgufUrl()).toBe("https://mirror.test/sc/weights.gguf");
  });

  it("mirror template composes repo slug + the repo-relative gguf path", () => {
    __setShadowCoreEnvForTests({ VITE_MODEL_MIRROR_URL_TEMPLATE: "https://bucket.r2.dev/{slug}/resolve/main/" });
    expect(resolveShadowCoreGgufUrl()).toBe(
      `https://bucket.r2.dev/${SHADOW_CORE_HF_REPO}/resolve/main/gguf/Shadow-Core-1.7B-Q4_K_M.gguf`,
    );
  });

  it("override beats the mirror template when both are set", () => {
    __setShadowCoreEnvForTests({
      VITE_SHADOW_CORE_GGUF_URL: "https://direct.test/a.gguf",
      VITE_MODEL_MIRROR_URL_TEMPLATE: "https://bucket.r2.dev/{slug}/resolve/main/",
    });
    expect(resolveShadowCoreGgufUrl()).toBe("https://direct.test/a.gguf");
  });

  it("size stays 1049 MB (1,099,633,440 bytes rounds to it)", () => {
    expect(SHADOW_CORE_SIZE_MB).toBe(1049);
    expect(Math.round(1_099_633_440 / (1024 * 1024))).toBe(SHADOW_CORE_SIZE_MB);
  });
});

describe("isShadowCoreGgufCacheKey", () => {
  it("matches wllama cache keys for every URL variant (sha1_<file> shape)", () => {
    const base = "Shadow-Core-1.7B-Q4_K_M.gguf";
    const variants = [
      `6b1bdd6d711523771aa31122_498fee7d_${base}`, // Hub resolve URL
      `abc123_${base}`, // healed URL
      `def456_${base}`, // mirror URL
    ];
    for (const key of variants) expect(isShadowCoreGgufCacheKey(key)).toBe(true);
  });

  it("rejects unrelated cache entries and partial lookalikes", () => {
    expect(isShadowCoreGgufCacheKey("aaa_Qwen2.5-0.5B-Instruct-q4f16_1-MLC.gguf")).toBe(false);
    expect(isShadowCoreGgufCacheKey("aaa_Llama-3.2-1B-Instruct-q4f16_1-MLC.gguf")).toBe(false);
    // The old dotted name must NOT match — it never existed on the Hub.
    expect(isShadowCoreGgufCacheKey("aaa_Shadow-Core-1.7B.Q4_K_M.gguf")).toBe(false);
    expect(isShadowCoreGgufCacheKey("tokenizer.json")).toBe(false);
  });
});

describe("stripThinkArtifacts", () => {
  it("drops the LFM3 template's empty think prefix (fastest mode)", () => {
    expect(stripThinkArtifacts("<think></think>I'm Shadow-Core.")).toBe("I'm Shadow-Core.");
  });

  it("drops a real reasoning block and keeps the answer", () => {
    expect(stripThinkArtifacts("<think>Let me check the docs.</think>Here is the answer.")).toBe(
      "Here is the answer.",
    );
  });

  it("hides an unterminated think block (still streaming) without leaking its text", () => {
    expect(stripThinkArtifacts("<think>partial reas")).toBe("");
    expect(stripThinkArtifacts("Hello <think>secret reasoning…")).toBe("Hello");
  });

  it("keeps the visible prefix stable across streamed deltas", () => {
    const deltas = ["<think>", "</", "think>", "</think>", "Hel", "lo ", "world"];
    let acc = "";
    const seen: string[] = [];
    for (const d of deltas) {
      acc += d;
      seen.push(stripThinkArtifacts(acc));
    }
    // The visible text may only GROW — a chat bubble must never flicker
    // reasoning in and out mid-stream.
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i].startsWith(seen[i - 1])).toBe(true);
    }
    expect(seen[seen.length - 1]).toBe("Hello world");
  });

  it("passes through plain answers untouched", () => {
    expect(stripThinkArtifacts("Just the answer, no scaffold.")).toBe("Just the answer, no scaffold.");
  });

  it("handles multiple complete think blocks", () => {
    expect(stripThinkArtifacts("<think>a</think><think>b</think>Answer")).toBe("Answer");
  });
});

describe("buildShadowCoreMessages — context fitting & cloud-prompt deduplication", () => {
  it("strips redundant cloud persona/visual sections so 'hi' fits well inside n_ctx 4096", () => {
    const cloudSystem = `${buildChatSystemPrompt({
      personality: "friendly",
      businessMemory: "Acme Corp builds solar drones.",
      currentDate: "2026-12-28",
    })}\n\n${getModePrompt("reasoning")}`;

    const built = buildShadowCoreMessages([
      { role: "system", content: cloudSystem },
      { role: "user", content: "hi" },
    ]);

    expect(built[0]).toEqual({ role: "system", content: SHADOW_CORE_CLIENT_SYSTEM_PROMPT });
    const extraSys = built.filter((m, i) => i > 0 && m.role === "system").map((m) => m.content).join("\n");
    expect(extraSys).not.toContain("## About ShadowTalk AI (your identity)");
    expect(extraSys).not.toContain("## Visuals — JSON-to-Engine contract");
    expect(extraSys).not.toContain("## Response format rules (IMPORTANT)");
    expect(extraSys).toContain("## Personality");
    expect(extraSys).toContain("Acme Corp builds solar drones.");
    expect(extraSys).toContain("Think through this step by step");
    expect(built.at(-1)).toEqual({ role: "user", content: "hi" });

    // Total characters fit conservatively inside n_ctx (4096) minus maxTokens (1024) and headroom (256).
    const totalChars = built.reduce((n, m) => n + m.content.length, 0);
    expect(totalChars).toBeLessThanOrEqual((SHADOW_CORE_CONTEXT_TOKENS - 1024 - 256) * 3.0);
  });

  it("keeps plain caller system messages intact and does not duplicate the shield", () => {
    const built = buildShadowCoreMessages([
      { role: "system", content: SHADOW_CORE_CLIENT_SYSTEM_PROMPT },
      { role: "system", content: "User prefers replies in Roman Urdu." },
      { role: "user", content: "hello" },
    ]);

    expect(built).toEqual([
      { role: "system", content: SHADOW_CORE_CLIENT_SYSTEM_PROMPT },
      { role: "system", content: SHADOW_CORE_INLINE_DOCUMENT_RULE },
      { role: "system", content: "User prefers replies in Roman Urdu." },
      { role: "user", content: "hello" },
    ]);
  });

  it("drops oldest conversation turns first when history exceeds the context budget", () => {
    const longTurn = (label: string) => `${label} ${"x".repeat(2000)}`;
    const built = buildShadowCoreMessages([
      { role: "user", content: longTurn("OLD_1") },
      { role: "assistant", content: longTurn("OLD_2") },
      { role: "user", content: longTurn("RECENT_1") },
      { role: "assistant", content: longTurn("RECENT_2") },
      { role: "user", content: "LATEST_QUESTION" },
    ]);

    const totalChars = built.reduce((n, m) => n + m.content.length, 0);
    expect(totalChars).toBeLessThanOrEqual((SHADOW_CORE_CONTEXT_TOKENS - 1024 - 256) * 3.0);
    expect(built[0]).toEqual({ role: "system", content: SHADOW_CORE_CLIENT_SYSTEM_PROMPT });
    expect(built.at(-1)).toEqual({ role: "user", content: "LATEST_QUESTION" });
    expect(built.some((m) => m.content.includes("RECENT_2"))).toBe(true);
    expect(built.some((m) => m.content.includes("OLD_1"))).toBe(false);
  });

  it("flattens multimodal array content defensively if cast from CloudChatMessage", () => {
    const multimodal = [
      {
        role: "user",
        content: [
          { type: "text", text: "Describe this" },
          { type: "image_url", image_url: { url: "data:image/png;base64,abc" } },
        ],
      },
    ] as unknown as ShadowCoreChatMessage[];

    const built = buildShadowCoreMessages(multimodal);
    expect(built.at(-1)).toEqual({ role: "user", content: "Describe this" });
  });

  it("detects long-form document/essay requests for higher output token budget", () => {
    expect(isShadowCoreLongFormRequest([{ role: "user", content: "write a 4 page document on yourself" }])).toBe(true);
    expect(isShadowCoreLongFormRequest([{ role: "user", content: "i want essay here not as a doc" }])).toBe(true);
    expect(isShadowCoreLongFormRequest([{ role: "user", content: "hi" }])).toBe(false);
    expect(isShadowCoreLongFormRequest([{ role: "user", content: "what is 2+2?" }])).toBe(false);
  });
});
