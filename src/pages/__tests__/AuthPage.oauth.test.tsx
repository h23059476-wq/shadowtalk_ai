import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mocks = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
  reloadUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
  toast: vi.fn(),
  authState: {
    user: null as any,
    loading: false,
  },
}));

vi.mock("@/integrations/local/client", () => ({
  backend: {
    auth: {
      signInWithOAuth: mocks.signInWithOAuth,
      reloadUser: mocks.reloadUser,
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      resetPasswordForEmail: vi.fn(),
    },
  },
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => mocks.authState,
}));

vi.mock("@/components/ui/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/lib/elevenlabsTts", () => ({
  speakWithElevenLabs: vi.fn().mockResolvedValue(undefined),
}));

import AuthPage from "../AuthPage";

function renderAuth(path = "/auth") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthPage />
    </MemoryRouter>,
  );
}

describe("AuthPage Google and Apple OAuth flows", () => {
  let assignSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mocks.authState.user = null;
    mocks.authState.loading = false;
    assignSpy = vi.fn();
    Object.defineProperty(window, "location", {
      writable: true,
      value: {
        ...window.location,
        origin: "https://shadowtalk.test",
        assign: assignSpy,
      },
    });
  });

  it("signs in with Google and redirects to /chatbot (preserving ?q=)", async () => {
    mocks.signInWithOAuth.mockResolvedValueOnce({
      data: { provider: "google", user: { id: "u1", email: "user@example.com" }, session: { access_token: "t" } },
      error: null,
    });

    renderAuth("/auth?q=hello+world");
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() =>
      expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
        provider: "google",
        options: { redirectTo: "https://shadowtalk.test/chatbot?q=hello%20world" },
      }),
    );
    await waitFor(() => expect(assignSpy).toHaveBeenCalledWith("/chatbot?q=hello%20world"));
  });

  it("signs in with Apple and redirects to /chatbot", async () => {
    mocks.signInWithOAuth.mockResolvedValueOnce({
      data: { provider: "apple", user: { id: "u2", email: "apple@example.com" }, session: { access_token: "t" } },
      error: null,
    });

    renderAuth("/auth");
    fireEvent.click(screen.getByRole("button", { name: /continue with apple/i }));

    await waitFor(() =>
      expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
        provider: "apple",
        options: { redirectTo: "https://shadowtalk.test/chatbot" },
      }),
    );
    await waitFor(() => expect(assignSpy).toHaveBeenCalledWith("/chatbot"));
  });

  it("surfaces a clear notice instead of silent failure when popup is closed", async () => {
    const err = Object.assign(new Error("Sign-in popup was closed before completing."), {
      code: "auth/popup-closed-by-user",
    });
    mocks.signInWithOAuth.mockResolvedValueOnce({ data: null, error: err });

    renderAuth("/auth");
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Sign-in window closed",
        }),
      ),
    );
    expect(assignSpy).not.toHaveBeenCalled();
  });

  it("surfaces provider configuration message on auth/operation-not-allowed", async () => {
    const err = Object.assign(new Error("not allowed"), { code: "auth/operation-not-allowed" });
    mocks.signInWithOAuth.mockResolvedValueOnce({ data: null, error: err });

    renderAuth("/auth");
    fireEvent.click(screen.getByRole("button", { name: /continue with apple/i }));

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Apple sign-in is warming up",
          variant: "destructive",
        }),
      ),
    );
  });

  it("shows completing screen during pending OAuth redirect and navigates once authenticated", async () => {
    window.sessionStorage.setItem("shadowtalk_auth_redirect_pending", String(Date.now()));
    window.sessionStorage.setItem("shadowtalk_oauth_return_destination", "https://shadowtalk.test/chatbot");
    mocks.authState.loading = true;

    const { rerender } = renderAuth("/auth");
    expect(screen.getByText(/completing sign-in/i)).toBeTruthy();

    mocks.authState.loading = false;
    mocks.authState.user = { id: "u1", email: "user@example.com" };
    rerender(
      <MemoryRouter initialEntries={["/auth"]}>
        <AuthPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(assignSpy).toHaveBeenCalledWith("https://shadowtalk.test/chatbot"));
  });
});
