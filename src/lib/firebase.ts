import { getAuth } from "firebase/auth";
import { getAnalytics, logEvent as firebaseLogEvent } from "firebase/analytics";

// Single source of truth: the shared Firebase app AND the persistent-cache
// Firestore instance both come from integrations/firebase/app.ts. Creating a
// second getFirestore() here would race the persistent one on import order —
// and the loser silently degraded to the memory-only cache, losing offline
// writes on reload. fbDb() is memoized, so both entry points share ONE
// instance with the durable IndexedDB mutation queue.
import { fbApp, fbDb } from "@/integrations/firebase/app";

const app = fbApp();
export const auth = getAuth(app);
export const db = fbDb();

// Analytics is OPTIONAL: `getAnalytics` throws on browsers without the
// required storage/API support (and in some embedded webviews), which used to
// blow up this whole module at import time — a white screen for the chat page.
// Gate it behind isSupported() and never let analytics kill the app.
import { isSupported } from "firebase/analytics";

// GA4 privacy guard — dev/preview/E2E blocker + PII sanitizer (see file docs).
import { isGa4CollectionBlocked, sanitizeGa4Params } from "./ga4Privacy";

let analyticsInstance: any = null;
if (typeof window !== "undefined") {
  isSupported()
    .then((ok) => {
      // Guard BEFORE getAnalytics(): on localhost/preview/staging hosts and
      // in automated (navigator.webdriver) browsers the instance is never
      // created, which also suppresses the SDK's automatic page_view /
      // first_visit / session_start — a guarded environment sends NOTHING.
      if (ok && !isGa4CollectionBlocked()) analyticsInstance = getAnalytics(app);
    })
    .catch(() => {
      // Analytics unavailable (unsupported browser / blocked storage) — fine.
    });
}

export const trackEvent = (eventName: string, eventParams?: Record<string, any>) => {
  try {
    // Re-check the guard at emission time (the init check alone misses events
    // that race ahead of isSupported()) and strip PII centrally. Sanitizing
    // here also covers the first-party pipeline's GA4 mirror in
    // src/lib/analytics/track.tsx, which routes through this transport.
    if (analyticsInstance && !isGa4CollectionBlocked()) {
      firebaseLogEvent(
        analyticsInstance,
        eventName,
        sanitizeGa4Params(eventParams as Record<string, unknown> | undefined),
      );
    }
  } catch (error) {
    console.warn("Analytics error:", error);
  }
};

export default app;
