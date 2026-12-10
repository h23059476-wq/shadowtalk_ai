/**
 * Privacy-safe GA4 funnel tracking.
 *
 * STRICT data contract — enforced at every call site:
 *   event names + whitelisted product enums (model_id, provider, file_ext,
 *   method) only. NEVER prompt text, API keys, filenames, emails, user ids,
 *   or any other PII.
 *
 * Transport resolution order:
 *   1. A standard gtag snippet / GTM on the page (window.gtag) — the primary
 *      guard, per the tracking spec.
 *   2. Firebase Analytics — this app initializes GA4 through
 *      `getAnalytics()` (src/lib/firebase.ts), which loads gtag.js with its
 *      own queue and does NOT define window.gtag. Its logEvent wrapper is the
 *      fallback so funnel events actually reach the same GA4 property; it
 *      no-ops until the async isSupported() init completes and when analytics
 *      is unsupported/blocked. Loaded lazily (dynamic import) so this module
 *      never pulls the Firebase SDK into a bundle/test that doesn't need it.
 *   3. Nothing — every path is wrapped so tracking can never break UX or
 *      throw. No console spam by design.
 */

export type Ga4EventParams = Record<string, string | number | boolean>;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export function trackEvent(name: string, params?: Ga4EventParams): void {
  if (typeof window === "undefined") return;
  try {
    const gtag = (window as any).gtag;
    if (typeof gtag === "function") {
      gtag("event", name, params ? { ...params } : undefined);
      return;
    }
  } catch {
    /* fall through to the Firebase transport */
  }
  // Firebase transport — lazy so importing this module stays free of side
  // effects. Skipped under vitest: tests have no GA4 and should never pay
  // for booting the Firebase SDK just to observe a no-op.
  if (import.meta.env?.MODE === "test") return;
  try {
    void import("@/lib/firebase")
      .then((m) => m.trackEvent(name, params as Record<string, any> | undefined))
      .catch(() => {
        /* analytics must never break UX */
      });
  } catch {
    /* analytics must never break UX */
  }
}

export default trackEvent;
