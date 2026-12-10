/**
 * Gemini-style instant access — zero-friction sign-in.
 *
 * The moment someone commits to the workspace (hero CTA, nav chat link, or a
 * direct /chatbot visit), we silently create a REAL Firebase anonymous
 * account. No form, no email, no password — the visitor lands on /chatbot
 * already holding a real user_id, so every auth-protected feature (synced
 * profile, saved chats, Shadow Twin, keys) just works.
 *
 * Upgrade later, zero data loss: Firebase account linking (see
 * `linkIdentity` / `linkWithEmailAndPassword` in the auth adapter) attaches a
 * Google/email identity to the SAME uid — chats, keys and settings survive.
 *
 * Deliberate limits (privacy-first promise stays intact):
 *  - Never auto-created on marketing-page views — crawlers and browsing
 *    visitors don't mint accounts; only committed clicks do (SEO tip: the
 *    hero stays a fast, fully indexable page).
 *  - Respects explicit sign-out (hasExplicitSignOut) — we never silently
 *    re-login someone who chose to sign out.
 *  - Offline visitors keep pure guest mode (no network egress).
 *  - Any failure is silent: the chatbot's existing guest flow takes over.
 */
import { backend } from "@/integrations/local/client";
import { hasExplicitSignOut } from "@/lib/persistentAuth";

export type InstantAccessResult = "already-signed-in" | "created" | "failed" | "skipped";

/** One-time per install: welcome toast flag (localStorage). */
const INSTANT_WELCOME_FLAG = "shadowtalk_instant_welcome_v1";

export function hasShownInstantWelcome(): boolean {
  try {
    return localStorage.getItem(INSTANT_WELCOME_FLAG) === "1";
  } catch {
    return true; // storage unavailable — never nag
  }
}

export function markInstantWelcomeShown(): void {
  try {
    localStorage.setItem(INSTANT_WELCOME_FLAG, "1");
  } catch {
    /* non-fatal */
  }
}

/**
 * Silently create the anonymous account if (and only if) there is no session.
 * Self-guarding — safe to call from anywhere, any number of times:
 *   1. explicit sign-out wins (skipped)
 *   2. offline → skipped (guest mode handles it)
 *   3. existing session → "already-signed-in"
 *   4. otherwise → signInAnonymously; "created" on success, "failed" on error
 */
export async function ensureInstantSession(): Promise<InstantAccessResult> {
  if (typeof window === "undefined") return "skipped";
  if (hasExplicitSignOut()) return "skipped";
  if (navigator.onLine === false) return "skipped";

  try {
    const { data } = await backend.auth.getSession();
    if (data?.session?.user) return "already-signed-in";
  } catch {
    /* fall through — try creating below */
  }

  try {
    const { data, error } = await backend.auth.signInAnonymously();
    if (error || !data?.session?.user) return "failed";
    return "created";
  } catch {
    return "failed";
  }
}

/**
 * Committed CTA click → instant, already-logged-in workspace.
 * Navigation is never blocked on the network: the anonymous sign-in resolves
 * in the background and AuthProvider hydrates the session via
 * onAuthStateChange. If it fails, guest mode covers the gap.
 */
export function enterChatbotInstantly(navigate: (path: string) => void, path = "/chatbot"): void {
  void ensureInstantSession();
  navigate(path);
}
