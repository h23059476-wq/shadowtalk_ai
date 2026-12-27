/**
 * Shadow-Core thinking toggle — device-local preference storage.
 *
 * Default MUST be disabled (fast answers): the 1.7B is tuned for speed and
 * the user-facing contract is "thinking off = fastest replies". These tests
 * pin the default, the persistence round-trip, subscriber notification, and
 * the corrupt-storage fallback.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  isShadowCoreThinkingEnabled,
  setShadowCoreThinkingEnabled,
  subscribeShadowCoreThinking,
  __resetShadowCoreThinkingForTests,
} from "@/lib/shadowCoreThinking";

const KEY = "shadowtalk.shadow-core-thinking.v1";

beforeEach(() => {
  __resetShadowCoreThinkingForTests();
});

afterEach(() => {
  __resetShadowCoreThinkingForTests();
  vi.restoreAllMocks();
});

describe("shadowCoreThinking", () => {
  it("defaults to disabled (fast answers)", () => {
    expect(isShadowCoreThinkingEnabled()).toBe(false);
  });

  it("round-trips the preference and persists it to localStorage", () => {
    setShadowCoreThinkingEnabled(true);
    expect(isShadowCoreThinkingEnabled()).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "{}")).toEqual({ enabled: true });

    setShadowCoreThinkingEnabled(false);
    expect(isShadowCoreThinkingEnabled()).toBe(false);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "{}")).toEqual({ enabled: false });
  });

  it("reads a stored value from a cold cache (fresh module state)", () => {
    // Simulate a previous session having stored the preference: storage
    // populated while the module cache is cold.
    __resetShadowCoreThinkingForTests();
    localStorage.setItem(KEY, JSON.stringify({ enabled: true }));
    expect(isShadowCoreThinkingEnabled()).toBe(true);
  });

  it("notifies subscribers on every change", () => {
    const seen: boolean[] = [];
    const unsub = subscribeShadowCoreThinking((v) => seen.push(v));
    setShadowCoreThinkingEnabled(true);
    setShadowCoreThinkingEnabled(false);
    unsub();
    setShadowCoreThinkingEnabled(true);
    expect(seen).toEqual([true, false]);
  });

  it("falls back to the default when storage is corrupt", () => {
    localStorage.setItem(KEY, "{not-json");
    __resetShadowCoreThinkingForTests();
    expect(isShadowCoreThinkingEnabled()).toBe(false);

    localStorage.setItem(KEY, JSON.stringify({ enabled: "yes" }));
    __resetShadowCoreThinkingForTests();
    expect(isShadowCoreThinkingEnabled()).toBe(false);
  });
});
