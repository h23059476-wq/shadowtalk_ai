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
  SHADOW_CORE_GGUF_BASENAME,
  SHADOW_CORE_GGUF_FILE,
  SHADOW_CORE_HF_REPO,
  SHADOW_CORE_SIZE_MB,
  __setShadowCoreEnvForTests,
  isShadowCoreGgufCacheKey,
  resolveShadowCoreGgufUrl,
} from "@/ai/shadowCoreModel";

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
