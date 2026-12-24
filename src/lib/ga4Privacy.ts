/**
 * GA4 privacy & environment guard — the single choke point every GA4 egress
 * path consults (src/lib/ga4.ts gtag transport, src/lib/firebase.ts Firebase
 * Analytics transport, and the getAnalytics() init itself).
 *
 * Property: shadowtalk-ai-7a513. Two jobs:
 *
 *  1. BLOCK collection on non-production / automated environments so dev, QA,
 *     preview and E2E traffic never pollutes GA4:
 *       - localhost, 127.0.0.1, ::1, 0.0.0.0, *.localhost, *.local, *.test
 *       - any hostname outside the production allowlist (Cloudflare Pages
 *         preview deployments like <hash>.shadowtalk-ai.pages.dev, staging
 *         hosts, dev tunnels — fail-closed by design: unknown host = no GA4)
 *       - automated browsers: navigator.webdriver === true (Playwright,
 *         Puppeteer, Selenium)
 *       - manual kill switch: visit any page with ?shadowtalk_internal=1
 *         (persisted to localStorage) or set shadowtalk_internal=1 in
 *         localStorage/sessionStorage directly
 *
 *  2. SANITIZE every outgoing payload against PII. Only enum-like scalars and
 *     the whitelisted GA4 `items` commerce array may pass. Prompt text,
 *     message content, emails, user ids, API keys and other free-form or
 *     identifying values are stripped centrally so a future call-site mistake
 *     cannot leak them — the denylist is enforced at the transport, not at
 *     each of the ~40 call sites.
 *
 *     Long strings are additionally capped (100 chars) so nothing that looks
 *     like content ever rides along inside an enum param.
 */

/** Exact production hostnames where GA4 collection is allowed. */
const GA4_ALLOWED_HOSTNAMES: readonly string[] = [
  "shadowtalk-ai.pages.dev",
  "www.shadowtalk-ai.com",
  "shadowtalk-ai.com",
];

const INTERNAL_FLAG = "shadowtalk_internal";

const BLOCKED_LOCAL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

/**
 * Keys that must never reach GA4 (exact match, case-insensitive). Chat /
 * prompt content, credentials and identity fields. `item_name` (GA4 commerce)
 * is NOT on this list — exact-key matching, not substring.
 */
const PII_PARAM_KEYS = new Set([
  // identity
  "user_id", "userid", "uid", "user", "email", "email_address", "phone",
  "full_name", "display_name", "first_name", "last_name", "username",
  // content (prompts, messages, free-form text)
  "prompt", "prompts", "message", "messages", "message_content", "text",
  "content", "input", "query", "search_query", "transcript",
  // credentials
  "api_key", "apikey", "secret", "token", "password", "authorization",
  "access_token", "refresh_token",
  // network / device identifiers
  "ip", "ip_address", "user_agent", "device_id", "fingerprint",
]);

/** GA4 string params are enum-ish values only — cap their length. */
const MAX_GA4_STRING_LENGTH = 100;

/** Whitelisted fields inside the GA4 commerce `items` array. */
const ITEM_FIELDS = new Set(["item_id", "item_name", "price", "quantity"]);

/**
 * Environment probe — everything the guard needs, injectable so unit tests
 * can exercise the decision logic without monkey-patching the DOM. The
 * default probe (built by windowProbe()) reads the real browser state.
 */
export interface Ga4Probe {
  hostname: string;
  /** Query string (starts with "?" or empty), e.g. "?shadowtalk_internal=1". */
  search: string;
  webdriver: boolean | undefined;
  localGet: (key: string) => string | null;
  localSet: (key: string, value: string) => void;
  sessionGet: (key: string) => string | null;
}

function windowProbe(): Ga4Probe | null {
  if (typeof window === "undefined") return null;
  try {
    return {
      hostname: window.location.hostname,
      search: window.location.search || "",
      webdriver: (window.navigator as { webdriver?: boolean } | undefined)?.webdriver,
      localGet: (k) => {
        try { return window.localStorage.getItem(k); } catch { return null; }
      },
      localSet: (k, v) => {
        try { window.localStorage.setItem(k, v); } catch { /* storage unavailable */ }
      },
      sessionGet: (k) => {
        try { return window.sessionStorage.getItem(k); } catch { return null; }
      },
    };
  } catch {
    return null; // unreadable environment — treat as unknown (blocked below)
  }
}

/**
 * True when GA4 collection must not run in this browser. Consulted by every
 * transport AND by the getAnalytics() init — skipping init also suppresses
 * the SDK's automatic page_view / first_visit / session_start events, so a
 * guarded environment sends NOTHING at all.
 */
export function isGa4CollectionBlocked(probe?: Ga4Probe): boolean {
  const env = probe ?? windowProbe();
  if (!env) return true;

  // Manual internal flag. ?shadowtalk_internal=1 persists it for this
  // browser so the whole QA session stays untracked, redirects included.
  if (env.search) {
    try {
      if (new URLSearchParams(env.search).get(INTERNAL_FLAG) === "1") {
        env.localSet(INTERNAL_FLAG, "1");
        return true;
      }
    } catch {
      /* malformed query string — continue with the stored-flag checks */
    }
  }
  if (env.localGet(INTERNAL_FLAG) === "1") return true;
  if (env.sessionGet(INTERNAL_FLAG) === "1") return true;

  // Automated browsers (Playwright/Puppeteer/Selenium E2E runs).
  if (env.webdriver === true) return true;

  const host = env.hostname.toLowerCase();
  if (BLOCKED_LOCAL_HOSTS.has(host)) return true;
  if (host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".test")) return true;

  // Production allowlist — everything else (previews, staging, tunnels,
  // future unannounced domains) is blocked until explicitly allowlisted.
  return !GA4_ALLOWED_HOSTNAMES.includes(host);
}

export interface Ga4SafeItem {
  item_id?: string;
  item_name?: string;
  price?: number;
  quantity?: number;
}

/**
 * Strip PII and non-scalar values from an outgoing GA4 payload. Idempotent
 * (safe to apply at both transports). Returns undefined when nothing safe
 * remains — callers treat that as "no params".
 */
export function sanitizeGa4Params(
  params?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!params) return undefined;

  const clean: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(params)) {
    if (PII_PARAM_KEYS.has(rawKey.toLowerCase())) continue;

    if (value === undefined || value === null || typeof value === "function") continue;

    if (typeof value === "string") {
      clean[rawKey] = value.slice(0, MAX_GA4_STRING_LENGTH);
      continue;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      clean[rawKey] = value;
      continue;
    }
    if (typeof value === "boolean") {
      clean[rawKey] = value;
      continue;
    }

    // GA4 commerce items array — the one structured param that is allowed,
    // projected onto its whitelisted commerce fields only.
    if (rawKey === "items" && Array.isArray(value)) {
      const items = value
        .filter((it): it is Record<string, unknown> => !!it && typeof it === "object")
        .map((it) => {
          const safe: Ga4SafeItem = {};
          for (const [k, v] of Object.entries(it)) {
            if (!ITEM_FIELDS.has(k)) continue;
            // Per-field narrowing — assigning `string | number` through the
            // `keyof Ga4SafeItem` union intersects all four field types down
            // to `never` (the TS2322 that broke CI on fafde92d). This also
            // keeps each value in its declared slot: strings only into the
            // id/name fields, finite numbers only into price/quantity, so a
            // stringified price or NaN can never ride into the payload.
            if ((k === "item_id" || k === "item_name") && typeof v === "string") {
              safe[k] = v;
            } else if (k === "price" || k === "quantity") {
              if (typeof v === "number" && Number.isFinite(v)) safe[k] = v;
            }
          }
          return safe;
        });
      clean.items = items;
      continue;
    }

    // Every other object/array shape is outside the GA4 contract — dropped.
  }

  return Object.keys(clean).length > 0 ? clean : undefined;
}
