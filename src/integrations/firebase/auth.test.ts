import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  auth: { currentUser: null as any },
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  getRedirectResult: vi.fn(),
  /** Mocked so sign-up funnel tests can control isNewUser per credential. */
  getAdditionalUserInfo: vi.fn(),
  linkWithCredential: vi.fn(),
  ga4TrackEvent: vi.fn(),
  /** Mutable so tests can point the adapter at a fake functions host. */
  functionsBaseUrl: "" as string,
}));

vi.mock("./app", () => ({
  fbAuth: () => sdk.auth,
  // Getter so each use site re-reads the mutable test value.
  get functionsBaseUrl() {
    return sdk.functionsBaseUrl;
  },
}));
// The adapter now emits GA4 funnel events and carries guest data across the
// credential-already-in-use switch — the GA4 mock is hoisted so sign-up
// funnel tests can assert on it.
vi.mock("@/lib/ga4", () => ({ trackEvent: sdk.ga4TrackEvent }));
vi.mock("@/lib/accountHandoff", () => ({
  carryGuestDataToAccount: vi.fn(async () => ({ keysCarried: 0, ragDocsReassigned: 0 })),
}));
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {
    setCustomParameters = vi.fn();
  },
  OAuthProvider: class {
    addScope = vi.fn();
  },
  EmailAuthProvider: { credential: vi.fn() },
  linkWithCredential: sdk.linkWithCredential,
  getAdditionalUserInfo: sdk.getAdditionalUserInfo,
  applyActionCode: vi.fn(), confirmPasswordReset: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(), getRedirectResult: sdk.getRedirectResult,
  onAuthStateChanged: vi.fn(), reload: vi.fn(), sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: sdk.sendPasswordResetEmail,
  signInAnonymously: vi.fn(), signInWithEmailAndPassword: sdk.signInWithEmailAndPassword,
  signInWithPopup: sdk.signInWithPopup, signInWithRedirect: sdk.signInWithRedirect,
  signOut: vi.fn(), updateEmail: vi.fn(),
  updatePassword: vi.fn(), updateProfile: vi.fn(), verifyPasswordResetCode: vi.fn(),
  deleteUser: vi.fn(),
}));

import { createAuthAdapter } from "./auth";
import { onAuthStateChanged, createUserWithEmailAndPassword } from "firebase/auth";
import { trackEvent as ga4TrackEvent } from "@/lib/ga4";
import type { Mock } from "vitest";

const PENDING_KEY = "shadowtalk_auth_redirect_pending";
const RETURN_KEY = "shadowtalk_oauth_return_destination";

// happy-dom does not emulate crossOriginIsolated — pin it per test so the
// popup-first vs redirect-first branch is always explicit.
const setIsolated = (value: boolean) => {
  Object.defineProperty(window, "crossOriginIsolated", { configurable: true, value });
};

const mockFbUser = () => ({
  uid: "u1",
  email: "person@example.test",
  isAnonymous: false,
  displayName: "Probe",
  photoURL: null,
  emailVerified: true,
  providerData: [{ providerId: "google.com" }],
  metadata: { creationTime: new Date().toISOString() },
  getIdTokenResult: async () => ({
    token: "tok",
    expirationTime: new Date(Date.now() + 3600_000).toISOString(),
  }),
});

describe("Firebase auth adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    sdk.functionsBaseUrl = "";
    window.sessionStorage.clear();
    setIsolated(false);
    (onAuthStateChanged as unknown as Mock).mockImplementation(() => () => {});
    // Default: every credential reports as a RETURNING user — sign-up funnel
    // tests override per-call with mockReturnValueOnce({ isNewUser: true }).
    sdk.getAdditionalUserInfo.mockReturnValue({ isNewUser: false });
  });

  it("keeps password recovery responses neutral and restricts continuation URLs", async () => {
    sdk.sendPasswordResetEmail.mockRejectedValueOnce({ code: "auth/user-not-found" });
    const adapter = createAuthAdapter();
    const result = await adapter.resetPasswordForEmail("person@example.test", { redirectTo: "https://attacker.example/landing" });
    expect(result.error).toBeNull();
    expect(sdk.sendPasswordResetEmail).toHaveBeenCalledWith(sdk.auth, "person@example.test", {
      url: `${window.location.origin}/auth?flow=reset-complete`,
      handleCodeInApp: false,
    });
  });

  it("uses the branded reset email when the backend confirms delivery", async () => {
    sdk.functionsBaseUrl = "https://us-central1-fake.cloudfunctions.net";
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, email_delivery: "sent" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await createAuthAdapter().resetPasswordForEmail("person@example.test", {
      redirectTo: `${window.location.origin}/auth?flow=reset-complete`,
    });
    expect(result.error).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://us-central1-fake.cloudfunctions.net/requestPasswordReset",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.email).toBe("person@example.test");
    expect(body.redirectTo).toBe(`${window.location.origin}/auth?flow=reset-complete`);
    // The branded send replaces the Firebase default — never both.
    expect(sdk.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("falls back to the default reset email when the backend cannot confirm delivery", async () => {
    sdk.functionsBaseUrl = "https://us-central1-fake.cloudfunctions.net";
    sdk.sendPasswordResetEmail.mockResolvedValueOnce({});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, email_delivery: "queued" }),
      }),
    );
    const result = await createAuthAdapter().resetPasswordForEmail("person@example.test");
    expect(result.error).toBeNull();
    expect(sdk.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it("falls back to the default reset email when the backend is unreachable", async () => {
    sdk.functionsBaseUrl = "https://us-central1-fake.cloudfunctions.net";
    sdk.sendPasswordResetEmail.mockResolvedValueOnce({});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("network down")));
    const result = await createAuthAdapter().resetPasswordForEmail("person@example.test");
    expect(result.error).toBeNull();
    expect(sdk.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it("does not return account-specific sign-in errors", async () => {
    sdk.signInWithEmailAndPassword.mockRejectedValueOnce({ code: "auth/user-not-found", message: "missing person@example.test" });
    const result = await createAuthAdapter().signInWithPassword({ email: "person@example.test", password: "bad" });
    expect(result.error?.message).toBe("Unable to authenticate with these details. Check them or try another sign-in method.");
    expect(result.error?.message).not.toContain("person@example.test");
  });

  it("fires GA4 sign_up exactly once when a new email/password account is created", async () => {
    (createUserWithEmailAndPassword as unknown as Mock).mockResolvedValueOnce({ user: mockFbUser() });
    const adapter = createAuthAdapter();
    const result = await adapter.signUp({ email: "person@example.test", password: "secret" });
    expect(result.error).toBeNull();
    expect(ga4TrackEvent).toHaveBeenCalledWith("sign_up", { method: "password" });
    const signUpCalls = (ga4TrackEvent as unknown as Mock).mock.calls.filter(([name]) => name === "sign_up");
    expect(signUpCalls).toHaveLength(1);
  });

  it("fires GA4 sign_up for first-time OAuth users and stays silent for returning users", async () => {
    const adapter = createAuthAdapter();

    // First-time Google user → sign_up google
    sdk.signInWithPopup.mockResolvedValueOnce({ user: mockFbUser() });
    sdk.getAdditionalUserInfo.mockReturnValueOnce({ isNewUser: true });
    await adapter.signInWithOAuth({ provider: "google" });
    expect(ga4TrackEvent).toHaveBeenCalledWith("sign_up", { method: "google" });

    // Returning Google user (isNewUser: false via beforeEach default) → silent
    (ga4TrackEvent as unknown as Mock).mockClear();
    sdk.signInWithPopup.mockResolvedValueOnce({ user: mockFbUser() });
    await adapter.signInWithOAuth({ provider: "google" });
    const signUpCalls = (ga4TrackEvent as unknown as Mock).mock.calls.filter(([name]) => name === "sign_up");
    expect(signUpCalls).toHaveLength(0);
  });

  it("fires GA4 sign_up when an anonymous guest upgrades to email/password", async () => {
    sdk.auth.currentUser = { ...mockFbUser(), isAnonymous: true };
    sdk.linkWithCredential.mockResolvedValueOnce({ user: mockFbUser() });
    const adapter = createAuthAdapter();
    try {
      const result = await adapter.linkWithEmailAndPassword({ email: "person@example.test", password: "secret" });
      expect(result.error).toBeNull();
      expect(ga4TrackEvent).toHaveBeenCalledWith("sign_up", { method: "password" });
      expect(ga4TrackEvent).toHaveBeenCalledWith("account_linked", { method: "email" });
    } finally {
      sdk.auth.currentUser = null;
    }
  });

  it("signs in via popup and returns the session immediately (no redirect handoff)", async () => {
    window.sessionStorage.setItem(PENDING_KEY, String(Date.now()));
    window.sessionStorage.setItem(RETURN_KEY, "https://example.org/chatbot?q=hello");
    sdk.signInWithPopup.mockResolvedValueOnce({ user: mockFbUser() });
    const adapter = createAuthAdapter();

    const result = await adapter.signInWithOAuth({
      provider: "google",
      options: { redirectTo: "https://example.org/chatbot?q=hello" },
    });

    expect(result.error).toBeNull();
    expect(sdk.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(sdk.signInWithRedirect).not.toHaveBeenCalled();
    expect(result.data?.user?.email).toBe("person@example.test");
    expect(result.data?.session?.access_token).toBe("tok");
    // No redirect return follows a popup success — the handoff state must be
    // cleared so a later /auth visit never mistakes it for a pending return.
    expect(window.sessionStorage.getItem(PENDING_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBeNull();
  });

  it("falls back to signInWithRedirect only when the popup cannot open", async () => {
    const adapter = createAuthAdapter();

    sdk.signInWithPopup.mockRejectedValueOnce({ code: "auth/popup-blocked" });
    const result = await adapter.signInWithOAuth({
      provider: "google",
      options: { redirectTo: "https://example.org/chatbot?q=hello" },
    });

    expect(result.error).toBeNull();
    expect(sdk.signInWithRedirect).toHaveBeenCalledTimes(1);
    expect(result.data?.user).toBeNull();
    // The browser is about to leave for Google — the return handoff state
    // must survive so the redirect back can navigate to the destination.
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBe("https://example.org/chatbot?q=hello");
    expect(Number(window.sessionStorage.getItem(PENDING_KEY))).toBeGreaterThan(0);
  });

  it("does NOT fall back to redirect when the user merely closes the popup", async () => {
    const adapter = createAuthAdapter();
    sdk.signInWithPopup.mockRejectedValueOnce({ code: "auth/popup-closed-by-user" });

    const result = await adapter.signInWithOAuth({ provider: "google" });

    expect(result.error?.message).toContain("closed");
    expect(sdk.signInWithRedirect).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("clears the handoff state when both popup and redirect initiation fail", async () => {
    sdk.signInWithPopup.mockRejectedValueOnce({ code: "auth/popup-blocked" });
    sdk.signInWithRedirect.mockRejectedValueOnce({ code: "auth/unauthorized-domain" });
    window.sessionStorage.setItem(PENDING_KEY, String(Date.now()));
    const adapter = createAuthAdapter();
    const result = await adapter.signInWithOAuth({ provider: "google" });
    expect(result.error).not.toBeNull();
    expect(window.sessionStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("goes straight to signInWithRedirect on a cross-origin-isolated document (popups cannot postMessage back)", async () => {
    const adapter = createAuthAdapter();
    setIsolated(true);
    try {
      const result = await adapter.signInWithOAuth({
        provider: "google",
        options: { redirectTo: "https://example.org/chatbot?q=hello" },
      });

      expect(result.error).toBeNull();
      expect(sdk.signInWithRedirect).toHaveBeenCalledTimes(1);
      expect(sdk.signInWithPopup).not.toHaveBeenCalled();
      expect(result.data?.user).toBeNull();
      // The browser is about to leave for Google — the return handoff state
      // must survive so the redirect back can navigate to the destination.
      expect(window.sessionStorage.getItem(RETURN_KEY)).toBe("https://example.org/chatbot?q=hello");
      expect(Number(window.sessionStorage.getItem(PENDING_KEY))).toBeGreaterThan(0);
    } finally {
      setIsolated(false);
    }
  });

  it("keeps popup-first sign-in when the document is not cross-origin isolated", async () => {
    const adapter = createAuthAdapter();
    setIsolated(false);
    sdk.signInWithPopup.mockResolvedValueOnce({ user: mockFbUser() });

    const result = await adapter.signInWithOAuth({ provider: "google" });

    expect(result.error).toBeNull();
    expect(sdk.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(sdk.signInWithRedirect).not.toHaveBeenCalled();
  });

  it("clears the pending flag and fires SIGNED_IN when the redirect result has a user", async () => {
    window.sessionStorage.setItem(PENDING_KEY, String(Date.now()));
    window.sessionStorage.setItem(RETURN_KEY, "https://example.org/chatbot");
    sdk.getRedirectResult.mockResolvedValueOnce({ user: mockFbUser() });

    const adapter = createAuthAdapter();
    const cb = vi.fn();
    adapter.onAuthStateChange(cb);

    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith("SIGNED_IN", expect.objectContaining({
      user: expect.objectContaining({ id: "u1", email: "person@example.test" }),
    })));
    // Regression: the previous code only cleared the flag on the failure
    // paths, leaving a stale pending flag after every successful Google login.
    expect(window.sessionStorage.getItem(PENDING_KEY)).toBeNull();
    // The stored destination stays until the auth page consumes it.
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBe("https://example.org/chatbot");
  });

  it("recovers via the pending flag when the redirect result is empty but a session exists", async () => {
    window.sessionStorage.setItem(PENDING_KEY, String(Date.now()));
    sdk.getRedirectResult.mockResolvedValueOnce(null);
    sdk.auth.currentUser = mockFbUser();

    const adapter = createAuthAdapter();
    const cb = vi.fn();
    adapter.onAuthStateChange(cb);

    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith("SIGNED_IN", expect.anything()));
    expect(window.sessionStorage.getItem(PENDING_KEY)).toBeNull();
    sdk.auth.currentUser = null;
  });

  it("surfaces the redirect error and clears pending state on getRedirectResult failure", async () => {
    window.sessionStorage.setItem(PENDING_KEY, String(Date.now()));
    sdk.getRedirectResult.mockRejectedValueOnce({ code: "auth/network-request-failed" });

    const adapter = createAuthAdapter();
    const cb = vi.fn();
    adapter.onAuthStateChange(cb);

    await vi.waitFor(() =>
      expect(window.sessionStorage.getItem("shadowtalk.firebase-auth-redirect-error")).toContain("Network error"),
    );
    expect(window.sessionStorage.getItem(PENDING_KEY)).toBeNull();
    expect(cb).not.toHaveBeenCalled();
  });
});
