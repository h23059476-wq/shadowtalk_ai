/**
 * Local inference performance instrumentation — DEV/DEBUG ONLY, ZERO NETWORK.
 *
 * Measures the four local-mode latency numbers the PWA perf spec asks for:
 *   - coldLoadMs      model load + engine warm-up completion
 *   - ttftMs          user send → first VISIBLE streamed token
 *   - decodeTokPerSec output tokens / decode seconds (first → last delta)
 *   - vaultCommitMs   post-turn encrypt + persistence write
 *
 * Output is `console.debug` ONLY. Nothing here calls fetch(), XHR, beacon,
 * or any analytics — the numbers never leave the browser, keeping the
 * zero-outbound guarantee of local mode intact.
 *
 * Enabled when:
 *   1. the app runs a dev build (`import.meta.env.DEV`), OR
 *   2. the operator flips the debug flag in DevTools:
 *      `localStorage.setItem("shadowtalk.perf", "1")` then reload.
 * Production builds stay silent unless the flag is set — so a user can
 * self-diagnose a slow device without a rebuild, and no one else ever
 * sees the logs.
 */

type PerfLabel = "coldLoad" | "ttft" | "decode" | "vaultCommit" | "inferMode";

const STORAGE_FLAG = "shadowtalk.perf";

function viteDev(): boolean {
  try {
    const env = ((import.meta as unknown as { env?: Record<string, unknown> }).env ?? {}) as Record<
      string,
      unknown
    >;
    return env.DEV === true || env.VITEST === true;
  } catch {
    return false;
  }
}

function enabled(): boolean {
  try {
    if (typeof localStorage === "undefined") return viteDev();
    return viteDev() || localStorage.getItem(STORAGE_FLAG) === "1";
  } catch {
    return false;
  }
}

function log(label: PerfLabel, message: string): void {
  if (!enabled()) return;
  console.debug(`[perf] ${label}: ${message}`);
}

export function isLocalPerfEnabled(): boolean {
  return enabled();
}

/** Read the debug flag name so docs/tests can reference it without magic strings. */
export function localPerfFlagName(): string {
  return STORAGE_FLAG;
}

/** Absolute timing source (monotonic where the platform provides one). */
export function perfNow(): number {
  try {
    return typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  } catch {
    return Date.now();
  }
}

/** coldLoadMs — model load + shader/wasm warm-up, logged once per load. */
export function logColdLoadMs(ms: number, detail?: Record<string, number | string | boolean>): void {
  const extras = detail ? ` ${JSON.stringify(detail)}` : "";
  log("coldLoad", `${Math.round(ms)}ms${extras}`);
}

/** ttftMs — send → first visible token, per local generation. */
export function logTtftMs(ms: number, detail?: Record<string, number | string | boolean>): void {
  const extras = detail ? ` ${JSON.stringify(detail)}` : "";
  log("ttft", `${Math.round(ms)}ms${extras}`);
}

/** decodeTokPerSec — output tokens over decode wall-clock. */
export function logDecodeTokPerSec(tokens: number, seconds: number, model?: string): void {
  if (seconds <= 0 || tokens <= 0) return;
  log("decode", `${(tokens / seconds).toFixed(1)} tok/s (${tokens} tok / ${seconds.toFixed(2)}s${model ? `, ${model}` : ""})`);
}

/** vaultCommitMs — the post-turn encrypt + persistence write. */
export function logVaultCommitMs(ms: number, encrypted: boolean, role?: string): void {
  log("vaultCommit", `${Math.round(ms)}ms (encrypted=${encrypted}${role ? `, role=${role}` : ""})`);
}

/**
 * inferMode — wllama threading + document isolation for one engine load.
 *
 * The #1 cause of "offline replies take minutes" is a non-cross-origin-
 * isolated document: wllama then forces n_threads = 1 (its SharedArrayBuffer
 * probe throws without isolation). This log makes that state visible with
 * the perf debug flag — `multiThread: false` here points straight at the
 * COOP/COEP headers (CrossOriginIsolationGate covers the common SPA paths).
 */
export function logInferenceMode(detail: Record<string, number | string | boolean>): void {
  log("inferMode", JSON.stringify(detail));
}
