/**
 * Domain-authorization preflight (`src/lib/auth/domainGuard.ts`).
 *
 * Covers the 2026-12-23 production breakage: `shadowtalk-ai.pages.dev` was
 * missing from the Firebase project's authorized domains, so every Google/
 * Apple popup failed with `auth/unauthorized-domain` while email/password
 * kept working. The guard fetches the LIVE list from the Identity Toolkit
 * config endpoint (public metadata, CORS-enabled) so the auth page can
 * refuse the popup early with the exact console fix.
 *
 * Contract: fail-open — any fetch/parse failure reports `authorized: null`
 * and the caller proceeds with the normal sign-in flow. Failures are never
 * cached; successes are cached for 5 minutes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

// jsdom's location.hostname is localhost — stub the window instead where needed.
const mockHost = (host: string) =>
  vi.stubGlobal("window", { location: { hostname: host } });

describe("checkDomainAuthorized", () => {
  beforeEach(() => {
    vi.resetModules(); // fresh module instance — the 5-min cache must not leak across cases
    vi.stubGlobal("fetch", fetchMock); // afterEach's unstubAllGlobals wipes the top-level stub
    fetchMock.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reports authorized=true when the current host is on the live list", async () => {
    mockHost("shadowtalk-ai.com");
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ authorizedDomains: ["localhost", "shadowtalk-ai.com", "www.shadowtalk-ai.com"] }),
    });
    const { checkDomainAuthorized } = await import("@/lib/auth/domainGuard");
    const r = await checkDomainAuthorized();
    expect(r.authorized).toBe(true);
    expect(r.host).toBe("shadowtalk-ai.com");
    expect(r.authorizedDomains).toContain("shadowtalk-ai.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports authorized=false for a host missing from the list (the pages.dev case)", async () => {
    mockHost("shadowtalk-ai.pages.dev");
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        authorizedDomains: ["localhost", "shadowtalk-ai.com", "www.shadowtalk-ai.com"],
      }),
    });
    const { checkDomainAuthorized } = await import("@/lib/auth/domainGuard");
    const r = await checkDomainAuthorized();
    expect(r.authorized).toBe(false);
    // Subdomains are NOT implicitly authorized — exact-host comparison.
    expect(r.authorizedDomains).not.toContain("shadowtalk-ai.pages.dev");
  });

  it("fail-open: fetch errors report authorized=null and are NOT cached", async () => {
    mockHost("shadowtalk-ai.pages.dev");
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    const { checkDomainAuthorized } = await import("@/lib/auth/domainGuard");
    const r1 = await checkDomainAuthorized();
    expect(r1.authorized).toBeNull();
    expect(r1.authorizedDomains).toBeNull();

    // Next call retries (failure must not poison the 5-minute cache).
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ authorizedDomains: ["shadowtalk-ai.pages.dev"] }),
    });
    const r2 = await checkDomainAuthorized();
    expect(r2.authorized).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fail-open: non-OK HTTP responses report authorized=null", async () => {
    mockHost("shadowtalk-ai.com");
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    const { checkDomainAuthorized } = await import("@/lib/auth/domainGuard");
    const r = await checkDomainAuthorized();
    expect(r.authorized).toBeNull();
  });

  it("fail-open: malformed JSON bodies report authorized=null", async () => {
    mockHost("shadowtalk-ai.com");
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    const { checkDomainAuthorized } = await import("@/lib/auth/domainGuard");
    const r = await checkDomainAuthorized();
    expect(r.authorized).toBeNull();
    expect(r.authorizedDomains).toBeNull();
  });

  it("caches successes for 5 minutes — repeated clicks stay snappy", async () => {
    mockHost("shadowtalk-ai.com");
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ authorizedDomains: ["shadowtalk-ai.com"] }),
    });
    const { checkDomainAuthorized } = await import("@/lib/auth/domainGuard");
    await checkDomainAuthorized();
    await checkDomainAuthorized();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60 * 1000 + 1);
    await checkDomainAuthorized();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("unauthorizedDomainFixSteps", () => {
  it("names the exact host and the console path", async () => {
    const { unauthorizedDomainFixSteps } = await import("@/lib/auth/domainGuard");
    const msg = unauthorizedDomainFixSteps("shadowtalk-ai.pages.dev");
    expect(msg).toContain("shadowtalk-ai.pages.dev");
    expect(msg).toContain("Authorized domains");
    expect(msg).toContain("Email sign-in");
  });
});
