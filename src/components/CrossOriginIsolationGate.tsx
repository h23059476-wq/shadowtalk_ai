/**
 * CrossOriginIsolationGate — /chatbot must run on a cross-origin-isolated
 * DOCUMENT, or the offline model crawls.
 *
 * The full story:
 *  - wllama 4.1.0 enables its multi-thread WASM build only when it can
 *    postMessage a SharedArrayBuffer out of the page (`isSupportMultiThread`
 *    probe). When the probe throws, the engine FORCES `n_threads: 1` — a
 *    Q4_K_M 1.7B then decodes at a few tokens/second and every reply takes
 *    minutes ("the offline model takes too much time to respond").
 *  - SharedArrayBuffer exists only in cross-origin-isolated documents
 *    (COOP: same-origin + COEP: credentialless).
 *  - All deployment configs ALREADY send those strict headers on /chatbot
 *    (firebase.json hosting.headers, public/_headers, vite.config.ts dev
 *    plugin) — but HTTP response headers ride on the DOCUMENT response.
 *    /chatbot is a SPA route: users reach it through client-side <Link> /
 *    navigate() from the popup-friendly landing pages, so the document they
 *    are actually on is the earlier NON-isolated "/" load and the strict
 *    /chatbot headers never apply. Only a hard load of /chatbot (direct URL,
 *    refresh) was isolated — every other entry stayed single-threaded.
 *
 * Fix: when the chat route mounts on a non-isolated document, replace the
 * document ONCE with a fresh load of the same URL (query params survive —
 * the full href is re-fetched). The reload fetches /chatbot itself, receives
 * the strict headers, and wllama spawns its pthread pool. ChatbotPage's
 * existing mount prewarm then loads the OPFS-cached engine multi-threaded.
 *
 * One-shot guard: the sessionStorage flag makes this strictly one reload
 * attempt per tab. If the host strips the headers (a self-host without
 * nginx.conf's isolation block), the chat still renders — single-threaded
 * but fully working — instead of reloading forever; the flag only clears
 * once an isolated document proves the reload worked.
 *
 * Sign-in stays functional on the isolated document: signInWithOAuth routes
 * OAuth through signInWithRedirect when window.crossOriginIsolated (redirect
 * is a full-page navigation and needs no opener relationship; popups do).
 */
import { useEffect, useState, type ReactNode } from "react";
import { PageLoader } from "@/components/PageLoader";
import { hardReloadCurrentDocument } from "@/lib/hardReload";

/** One-shot flag: a document replace was already attempted in this tab. */
const GATE_FLAG = "shadowtalk.coop-gate";

export type IsolationAction = "reload" | "skip-retried" | "proceed";

/**
 * Pure decision core — pinned by CrossOriginIsolationGate.test.tsx.
 *  - isolated document → proceed (nothing to fix);
 *  - non-isolated, first attempt → reload once;
 *  - non-isolated, already attempted → skip-retried (degrade gracefully);
 *  - side effects disallowed (vitest / no window) → proceed untouched.
 */
export function resolveIsolationAction(opts: {
  /** window.crossOriginIsolated of the CURRENT document. */
  isolated: boolean;
  /** A reload was already attempted in this tab (sessionStorage flag). */
  alreadyReloaded: boolean;
  /** false under vitest/prerender — never touch navigation there. */
  sideEffectsAllowed: boolean;
}): IsolationAction {
  if (!opts.sideEffectsAllowed) return "proceed";
  if (opts.isolated) return "proceed";
  if (opts.alreadyReloaded) return "skip-retried";
  return "reload";
}

function readFlag(): boolean {
  try {
    return sessionStorage.getItem(GATE_FLAG) === "1";
  } catch {
    // storage unavailable (e.g. Safari private mode) — per-mount decision
    return false;
  }
}

function writeFlag(value: boolean): void {
  try {
    if (value) sessionStorage.setItem(GATE_FLAG, "1");
    else sessionStorage.removeItem(GATE_FLAG);
  } catch {
    // storage unavailable — the worst case is one extra reload per entry
  }
}

function vitestRuntime(): boolean {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    // vitest runs with MODE "test" (and exports VITEST) — same guard shape
    // as the engine's warm-up switch, so no other suite ever navigates.
    return Boolean(env && (env.VITEST || env.MODE === "test"));
  } catch {
    return false;
  }
}

function currentIsolationState(): boolean {
  try {
    return typeof window !== "undefined" && window.crossOriginIsolated === true;
  } catch {
    return false;
  }
}

/** Test hook: force side effects on/off, or `null` to restore the runtime
 * default (off under vitest, on in the browser). Same pattern as
 * `__setShadowCoreWarmupForTests`. */
let sideEffectsForTests: boolean | null = null;
export function __setCrossOriginGateSideEffectsForTests(value: boolean | null): void {
  sideEffectsForTests = value;
}

function sideEffectsAllowed(): boolean {
  if (sideEffectsForTests !== null) return sideEffectsForTests;
  if (typeof window === "undefined") return false;
  return !vitestRuntime();
}

export function CrossOriginIsolationGate({ children }: { children: ReactNode }) {
  // Synchronous first decision — the very first paint already knows the plan.
  const [action] = useState<IsolationAction>(() =>
    resolveIsolationAction({
      isolated: currentIsolationState(),
      alreadyReloaded: readFlag(),
      sideEffectsAllowed: sideEffectsAllowed(),
    }),
  );

  useEffect(() => {
    if (action === "reload") {
      writeFlag(true);
      hardReloadCurrentDocument(window.location.href);
      return;
    }
    if (action === "proceed") {
      // An isolated document — the previous attempt (if any) succeeded.
      // Clear the flag so a later tab lifetime can retry cleanly.
      writeFlag(false);
    }
    // skip-retried: KEEP the flag — the host strips the headers, so every
    // chat re-entry in this tab must not bounce through another reload.
  }, [action]);

  if (action === "reload") return <PageLoader />;
  if (action === "skip-retried") {
    // Single-threaded fallback — still fully functional, just slower.
    console.warn(
      "[shadow-core] /chatbot document is not cross-origin isolated — wllama will run SINGLE-THREADED " +
        "and offline replies will be slow. Check that the host sends COOP/COEP on /chatbot " +
        "(firebase.json hosting.headers, public/_headers, vite.config.ts dev plugin).",
    );
  }
  return <>{children}</>;
}
