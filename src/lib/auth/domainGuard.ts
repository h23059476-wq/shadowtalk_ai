/**
 * Domain-authorization preflight for Firebase OAuth (popup / redirect).
 *
 * Google/Apple sign-in hard-fails with `auth/unauthorized-domain` when the
 * site's host is not in the Firebase project's authorized-domains list —
 * which silently breaks every OAuth button on hosts that were added later
 * (e.g. the Cloudflare Pages deployment) while email/password keeps working.
 *
 * This guard asks the Identity Toolkit project-config endpoint for the LIVE
 * authorized-domains list (public metadata, CORS-enabled, no credentials)
 * and lets the auth page refuse the popup EARLY with the exact console fix
 * instead of a raw SDK error after a failed popup.
 *
 * Fail-open: on any fetch/parse problem the check reports `authorized: null`
 * and the normal sign-in flow proceeds exactly as before — the guard can
 * never make a working sign-in path worse.
 */
import { firebaseConfig } from "@/integrations/firebase/app";

export interface DomainAuthorization {
  /** Current browser host (empty on non-window environments). */
  host: string;
  /** true = authorized · false = OAuth WILL fail · null = unknown (fail-open). */
  authorized: boolean | null;
  /** The live server list, when it could be fetched. */
  authorizedDomains: string[] | null;
}

let cache: { result: DomainAuthorization; at: number } | null = null;
/** The console list changes rarely; 5 minutes keeps clicks snappy. */
const CACHE_MS = 5 * 60 * 1000;

export async function checkDomainAuthorized(): Promise<DomainAuthorization> {
  const host = typeof window !== "undefined" ? window.location.hostname : "";
  if (!host) return { host: "", authorized: null, authorizedDomains: null };

  if (cache && Date.now() - cache.at < CACHE_MS) return cache.result;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects?key=${firebaseConfig.apiKey}`,
    );
    if (!res.ok) throw new Error(`identitytoolkit responded ${res.status}`);
    const meta = (await res.json()) as { authorizedDomains?: string[] };
    const domains = meta.authorizedDomains ?? null;
    // The console list is exact hosts — subdomains of an authorized domain
    // are NOT implicitly authorized, so compare hosts verbatim.
    const authorized = domains ? domains.includes(host) : null;
    const result: DomainAuthorization = { host, authorized, authorizedDomains: domains };
    cache = { result, at: Date.now() };
    return result;
  } catch {
    // Never cache a failed probe — retry on the next click instead.
    return { host, authorized: null, authorizedDomains: null };
  }
}

/** The exact, operator-facing fix for an unauthorized host. */
export function unauthorizedDomainFixSteps(host: string): string {
  return `Open Firebase Console → Authentication → Settings → Authorized domains → Add domain, and add "${host}". Email sign-in keeps working meanwhile.`;
}
