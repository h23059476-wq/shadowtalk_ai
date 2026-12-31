/**
 * CrossOriginIsolationGate — SPA-mounted /chatbot documents must hard-reload
 * once to pick up the strict COOP/COEP response headers (SharedArrayBuffer →
 * wllama multi-thread; without isolation wllama FORCES n_threads: 1 and
 * offline replies take minutes).
 *
 * Covers: the decision core, the vitest runtime guard, the one-shot reload
 * side effect, the isolated fast path, and the header-less-host degradation.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";

const hardReloadSpy = vi.hoisted(() => vi.fn());
vi.mock("@/lib/hardReload", () => ({ hardReloadCurrentDocument: hardReloadSpy }));

import {
  CrossOriginIsolationGate,
  resolveIsolationAction,
  __setCrossOriginGateSideEffectsForTests,
} from "@/components/CrossOriginIsolationGate";

const FLAG = "shadowtalk.coop-gate";

const makeStorage = () => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((k: string) => (k in store ? store[k] : null)),
    setItem: vi.fn((k: string, v: string) => { store[k] = String(v); }),
    removeItem: vi.fn((k: string) => { delete store[k]; }),
    clear: vi.fn(() => { store = {}; }),
    _has: (k: string) => k in store,
  };
};

const ssMock = makeStorage();

// happy-dom does not emulate crossOriginIsolated — define/redefine per test;
// configurable so afterEach can drop it again.
const setIsolated = (value: boolean) => {
  Object.defineProperty(window, "crossOriginIsolated", { configurable: true, value });
};

describe("resolveIsolationAction (decision core)", () => {
  it("proceeds on an isolated document regardless of the flag", () => {
    expect(resolveIsolationAction({ isolated: true, alreadyReloaded: false, sideEffectsAllowed: true })).toBe("proceed");
    expect(resolveIsolationAction({ isolated: true, alreadyReloaded: true, sideEffectsAllowed: true })).toBe("proceed");
  });

  it("reloads a non-isolated document on the first attempt", () => {
    expect(resolveIsolationAction({ isolated: false, alreadyReloaded: false, sideEffectsAllowed: true })).toBe("reload");
  });

  it("skips when a reload was already attempted (host strips the headers)", () => {
    expect(resolveIsolationAction({ isolated: false, alreadyReloaded: true, sideEffectsAllowed: true })).toBe("skip-retried");
  });

  it("never navigates without side effects (vitest / prerender guard)", () => {
    expect(resolveIsolationAction({ isolated: false, alreadyReloaded: false, sideEffectsAllowed: false })).toBe("proceed");
  });
});

describe("CrossOriginIsolationGate (component)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("sessionStorage", ssMock);
    setIsolated(false);
  });

  afterEach(() => {
    __setCrossOriginGateSideEffectsForTests(null);
    delete (window as { crossOriginIsolated?: unknown }).crossOriginIsolated;
    vi.unstubAllGlobals();
    cleanup();
  });

  it("renders children untouched under the vitest runtime (no navigation)", () => {
    render(
      <CrossOriginIsolationGate>
        <div>chat surface</div>
      </CrossOriginIsolationGate>,
    );
    expect(hardReloadSpy).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("chat surface");
  });

  it("hard-reloads a non-isolated document once with the full URL (children withheld)", () => {
    __setCrossOriginGateSideEffectsForTests(true);
    render(
      <CrossOriginIsolationGate>
        <div>chat surface</div>
      </CrossOriginIsolationGate>,
    );
    expect(hardReloadSpy).toHaveBeenCalledTimes(1);
    expect(hardReloadSpy).toHaveBeenCalledWith(window.location.href);
    expect(ssMock._has(FLAG)).toBe(true);
    expect(document.body.textContent).not.toContain("chat surface");
  });

  it("renders children on an isolated document and clears a stale flag", () => {
    __setCrossOriginGateSideEffectsForTests(true);
    setIsolated(true);
    ssMock.setItem(FLAG, "1");
    render(
      <CrossOriginIsolationGate>
        <div>chat surface</div>
      </CrossOriginIsolationGate>,
    );
    expect(hardReloadSpy).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("chat surface");
    expect(ssMock._has(FLAG)).toBe(false);
  });

  it("degrades to children (single-threaded) when a reload already failed in this tab", () => {
    __setCrossOriginGateSideEffectsForTests(true);
    ssMock.setItem(FLAG, "1");
    render(
      <CrossOriginIsolationGate>
        <div>chat surface</div>
      </CrossOriginIsolationGate>,
    );
    expect(hardReloadSpy).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("chat surface");
    // The flag survives — re-entering /chatbot must not loop reloads on a
    // host that strips the isolation headers.
    expect(ssMock._has(FLAG)).toBe(true);
  });
});
