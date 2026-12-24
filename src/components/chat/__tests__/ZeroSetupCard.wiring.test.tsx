/**
 * ZeroSetupCard — the on-device install button MUST drive the wllama
 * Shadow-Core engine (`loadShadowCore`), not the web-llm engine.
 *
 * Regression: this card used to call `localInferenceEngine.initialize()`
 * with "shadow-core-1.7b" — an id the web-llm catalog has never known — so
 * EVERY on-device install failed with the generic "The on-device model
 * could not be loaded on this device" message (the exact report from the
 * live screenshot). Also covered:
 *  - the private path is offered WITHOUT any WebGPU capability probe (the
 *    model runs on CPU — the old probe hid the option on capable devices);
 *  - when the engine reports failure, the REAL reason surfaces (plus the
 *    cloud-key escape hint), not the blanket device-blaming message;
 *  - a best-effort storage pre-check blocks the install before a ~1 GB
 *    download when the quota is obviously too small.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ZeroSetupCard } from "@/components/chat/ZeroSetupCard";

const shadowCoreMock = vi.hoisted(() => ({
  loadShadowCore: vi.fn(),
  getShadowCoreError: vi.fn(() => null as string | null),
}));
vi.mock("@/services/shadowCoreEngine", () => shadowCoreMock);

vi.mock("@/offline/BackgroundInstall", () => ({
  markDeviceInstallConsent: vi.fn(),
}));

describe("ZeroSetupCard — on-device install wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shadowCoreMock.loadShadowCore.mockResolvedValue(true);
    shadowCoreMock.getShadowCoreError.mockReturnValue(null);
    // jsdom exposes no navigator.storage — the pre-check must degrade to a
    // no-op (fail-open) so the install flow is exercised, not blocked.
  });

  it("offers the private on-device path immediately, with no WebGPU gate", () => {
    render(<ZeroSetupCard visible onDismiss={() => {}} onReady={() => {}} />);
    expect(screen.getByText("Private on-device AI")).toBeTruthy();
    expect(screen.getByText("Free cloud key")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Install & chat privately" })).toBeTruthy();
    // Honest size from the registry (~1 GB), not the stale ~880 MB copy.
    expect(screen.getByText(/~1 GB download/)).toBeTruthy();
  });

  it("routes the install through loadShadowCore (wllama) and reports ready", async () => {
    const onReady = vi.fn();
    render(<ZeroSetupCard visible onDismiss={() => {}} onReady={onReady} />);
    fireEvent.click(screen.getByRole("button", { name: "Install & chat privately" }));
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(shadowCoreMock.loadShadowCore).toHaveBeenCalledTimes(1);
    expect(shadowCoreMock.loadShadowCore.mock.calls[0][0]).toBeTypeOf("function");
  });

  it("surfaces the engine's REAL failure reason plus the cloud-key hint", async () => {
    shadowCoreMock.loadShadowCore.mockResolvedValue(false);
    shadowCoreMock.getShadowCoreError.mockReturnValue("Download interrupted: network error");
    render(<ZeroSetupCard visible onDismiss={() => {}} onReady={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Install & chat privately" }));
    await waitFor(() =>
      expect(screen.getByText(/Download interrupted: network error/)).toBeTruthy(),
    );
    expect(screen.getByText(/A free cloud key below works everywhere\./)).toBeTruthy();
    expect(screen.queryByText(/could not be loaded on this device/)).toBeNull();
  });

  it("blocks the install with an honest message when storage is clearly short", async () => {
    const estimate = vi.fn(async () => ({ quota: 400 * 1024 * 1024, usage: 350 * 1024 * 1024 }));
    const prevNavigator = globalThis.navigator;
    vi.stubGlobal("navigator", { ...(prevNavigator ?? {}), storage: { estimate } });
    try {
      render(<ZeroSetupCard visible onDismiss={() => {}} onReady={() => {}} />);
      fireEvent.click(screen.getByRole("button", { name: "Install & chat privately" }));
      await waitFor(() => expect(screen.getByText(/Not enough browser storage/)).toBeTruthy());
      expect(shadowCoreMock.loadShadowCore).not.toHaveBeenCalled();
    } finally {
      vi.stubGlobal("navigator", prevNavigator);
    }
  });
});
