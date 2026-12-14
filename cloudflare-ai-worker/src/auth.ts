/**
 * Firebase ID token verification without the Admin SDK.
 *
 * The Functions gateway uses `admin.auth().verifyIdToken()` (functions/src/
 * index.ts `requireAuthenticatedUser`). Cloudflare Workers cannot run the
 * Admin SDK, but a Firebase ID token is a plain RS256 JWT whose public keys
 * Google publishes as a JWK set:
 *
 *   https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com
 *
 * This module verifies signature + standard claims with Web Crypto (built
 * into the Workers runtime) — no dependencies, no secrets, works on the
 * free plan:
 *   - signature  : RS256 over header.payload against the matching `kid`
 *   - issuer     : https://securetoken.google.com/<FIREBASE_PROJECT_ID>
 *   - audience   : <FIREBASE_PROJECT_ID>
 *   - exp / iat  : clock-checked with a 5-minute skew allowance
 *   - sub        : present (the uid)
 *
 * The client side is unchanged: cloudChat.ts / sharedImage.ts keep sending
 * `Authorization: Bearer <idToken>` (fbAuth().currentUser.getIdToken()).
 */

import { GatewayError } from "./types";

const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

interface JsonWebKeyWithKid extends JsonWebKey {
  kid: string;
}

interface JwksCache {
  keys: JsonWebKeyWithKid[];
  fetchedAt: number;
}

/** Module-scope cache — survives across warm isolate invocations. */
let jwksCache: JwksCache | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000; // Google rotates roughly daily; refresh hourly

const UNAUTHORIZED = "Unauthorized. Sign in to continue.";
const unauthorized = () => new GatewayError(UNAUTHORIZED, 401);

export interface FirebaseTokenClaims {
  uid: string;
  email?: string;
  email_verified?: boolean;
  provider?: string;
  [claim: string]: unknown;
}

function base64UrlToBytes(segment: string): Uint8Array {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (normalized.length % 4)) % 4;
  const binary = atob(normalized + "=".repeat(padding));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJsonSegment<T>(segment: string): T {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment))) as T;
}

async function loadJwks(fetchImpl: typeof fetch, bypassCache = false): Promise<JsonWebKeyWithKid[]> {
  const now = Date.now();
  if (!bypassCache && jwksCache && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }
  const response = await fetchImpl(JWKS_URL);
  if (!response.ok) {
    throw new Error(`Failed to load Firebase public keys (HTTP ${response.status}).`);
  }
  const jwks = (await response.json()) as { keys: JsonWebKeyWithKid[] };
  if (!Array.isArray(jwks.keys) || jwks.keys.length === 0) {
    throw new Error("Firebase JWK set was empty.");
  }
  jwksCache = { keys: jwks.keys, fetchedAt: now };
  return jwksCache.keys;
}

async function verifyRs256(
  signedPart: string,
  signature: Uint8Array,
  jwk: JsonWebKeyWithKid,
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    signature as BufferSource,
    new TextEncoder().encode(signedPart) as BufferSource,
  );
}

/**
 * Verify a Firebase ID token and return its claims (uid from `sub`).
 * Throws a 401 GatewayError on any failure — the exact same UX as
 * "Unauthorized. Sign in to continue." on the Functions gateway.
 */
export async function verifyFirebaseIdToken(
  authorization: string | undefined | null,
  projectId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<FirebaseTokenClaims> {
  const match = (authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw unauthorized();
  const token = match[1];

  const segments = token.split(".");
  if (segments.length !== 3) throw unauthorized();

  const [headerSegment, payloadSegment, signatureSegment] = segments;
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = decodeJsonSegment(headerSegment);
    claims = decodeJsonSegment(payloadSegment);
  } catch {
    throw unauthorized();
  }
  if (header.alg !== "RS256" || !header.kid) throw unauthorized();

  const signature = base64UrlToBytes(signatureSegment);
  const signedPart = `${headerSegment}.${payloadSegment}`;

  // Unknown `kid` (e.g. mid-rotation) forces one cache-bypassing reload.
  let keys = await loadJwks(fetchImpl);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await loadJwks(fetchImpl, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw unauthorized();

  let signatureValid = false;
  try {
    signatureValid = await verifyRs256(signedPart, signature, jwk);
  } catch (error) {
    console.error("[auth] signature verification threw:", error);
    throw unauthorized();
  }
  if (!signatureValid) throw unauthorized();

  const nowSeconds = Math.floor(Date.now() / 1000);
  const skewSeconds = 5 * 60;
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (claims.iss !== expectedIssuer) throw unauthorized();
  if (claims.aud !== projectId) throw unauthorized();
  if (typeof claims.exp !== "number" || claims.exp + skewSeconds < nowSeconds) {
    throw unauthorized();
  }
  if (typeof claims.iat !== "number" || claims.iat - skewSeconds > nowSeconds) {
    throw unauthorized();
  }
  if (typeof claims.sub !== "string" || !claims.sub) throw unauthorized();

  return { ...claims, uid: claims.sub };
}
