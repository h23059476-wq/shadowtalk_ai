/**
 * Gateway worker tests — real RS256 JWTs signed in-process, mocked JWKS +
 * OpenRouter upstreams, mocked KV. Verifies the exact request/response
 * contract cloudChat.ts / sharedImage.ts rely on.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/types";

const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const PROJECT_ID = "shadowtalk-ai-test";

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    FIREBASE_PROJECT_ID: PROJECT_ID,
    OPENROUTER_CHAT_MODEL: "openrouter/free",
    OPENROUTER_IMAGE_MODEL: "google/gemini-2.5-flash-image",
    APP_HTTP_REFERER: "https://www.shadowtalk-ai.com",
    APP_TITLE: "ShadowTalk AI",
    DAILY_AI_LIMIT: "100",
    OPENROUTER_API_KEY: "sk-or-v1-test-key-aaaaaaaaaaaa",
    OPENROUTER_API_KEY_2: "",
    OPENROUTER_API_KEY_3: "",
    OPENROUTER_API_KEY_4: "",
    OPENROUTER_API_KEY_5: "",
    ...overrides,
  };
}

// ── Real JWT minting (RS256 via Web Crypto) ───────────────────────────────
const enc = new TextEncoder();
const b64url = (bytes: Uint8Array): string =>
  Buffer.from(bytes).toString("base64url");

async function mintIdToken(
  privateKey: CryptoKey,
  kid: string,
  claims: Record<string, unknown>,
): Promise<string> {
  // JWT layout: base64url(header JSON) . base64url(claims JSON) . RS256 signature
  const head = b64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT", kid })));
  const payload = b64url(enc.encode(JSON.stringify(claims)));
  const signature = b64url(
    new Uint8Array(
      await crypto.subtle.sign(
        { name: "RSASSA-PKCS1-v1_5" },
        privateKey,
        enc.encode(`${head}.${payload}`),
      ),
    ),
  );
  return `${head}.${payload}.${signature}`;
}

async function generateRsaKeyPair(): Promise<{ publicKey: CryptoKey; privateKey: CryptoKey }> {
  return crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  ) as Promise<{ publicKey: CryptoKey; privateKey: CryptoKey }>;
}

const nowSeconds = Math.floor(Date.now() / 1000);
const baseClaims = {
  iss: `https://securetoken.google.com/${PROJECT_ID}`,
  aud: PROJECT_ID,
  auth_time: nowSeconds - 60,
  user_id: "test-uid-1",
  sub: "test-uid-1",
  iat: nowSeconds - 60,
  exp: nowSeconds + 3600,
  firebase: { sign_in_provider: "anonymous", identities: {} },
};

let keyPair: { publicKey: CryptoKey; privateKey: CryptoKey };
let validToken: string;
const KID = "test-key-1";

// One STABLE keypair for the whole suite — mirrors production, where a kid's
// public key does not change between requests and the worker's module-scope
// JWKS cache stays valid across isolates.
beforeAll(async () => {
  keyPair = await generateRsaKeyPair();
});

beforeEach(async () => {
  validToken = await mintIdToken(keyPair.privateKey, KID, baseClaims);
});

// ── fetch mocking helpers ─────────────────────────────────────────────────
let fetchCalls: { url: string; init?: RequestInit }[] = [];
/** Factory (not an instance): each upstream attempt must get a FRESH
 *  Response — a Response body can only be consumed once, and the worker's
 *  retry loop reads the body of every failed attempt. */
let openrouterFactory: (() => Response) | null = null;

function mockGlobalFetch(): void {
  const impl = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const href = typeof url === "string" ? url : url instanceof Request ? url.url : url.href;
    fetchCalls.push({ url: href, init });
    if (href === JWKS_URL) {
      const publicJwk = (await crypto.subtle.exportKey("jwk", keyPair.publicKey)) as JsonWebKey & { kid: string };
      return new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: KID }] }), { status: 200 });
    }
    if (href === CHAT_URL) {
      return openrouterFactory ? openrouterFactory() : new Response(JSON.stringify({ error: "no mock" }), { status: 500 });
    }
    return new Response(JSON.stringify({ error: "unexpected fetch " + href }), { status: 599 });
  };
  vi.stubGlobal("fetch", vi.fn(impl));
}

afterEach(() => {
  vi.unstubAllGlobals();
  fetchCalls = [];
  openrouterFactory = null;
});

const authHeaders = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${validToken}` });

function jsonRequest(path: string, method: string, body?: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://gateway.example.com${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
  });
}

async function readStreamText(response: Response): Promise<string> {
  return (await response.text()) as unknown as string;
}

// ── Router ────────────────────────────────────────────────────────────────
describe("router", () => {
  it("answers OPTIONS preflight with 204 + CORS", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(jsonRequest("/chat", "OPTIONS"), makeEnv());
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-headers")).toContain("Authorization");
  });

  it("keeps Access-Control-Allow-Origin: * when no Origin header is present (server-to-server)", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(jsonRequest("/", "GET"), makeEnv());
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("echoes allowed production origins", async () => {
    mockGlobalFetch();
    for (const origin of ["https://shadowtalk-ai.com", "https://www.shadowtalk-ai.com"]) {
      const res = await worker.fetch(
        new Request("https://gateway.example.com/chat", { method: "OPTIONS", headers: { Origin: origin } }),
        makeEnv(),
      );
      expect(res.status).toBe(204);
      expect(res.headers.get("access-control-allow-origin")).toBe(origin);
    }
  });

  it("allows localhost dev origins (any port)", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      new Request("https://gateway.example.com/chat", { method: "OPTIONS", headers: { Origin: "http://localhost:5173" } }),
      makeEnv(),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("withholds Access-Control-Allow-Origin for foreign origins (browser blocks the read)", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      new Request("https://gateway.example.com/chat", { method: "OPTIONS", headers: { Origin: "https://evil.example" } }),
      makeEnv(),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("honors the ALLOWED_ORIGINS env override", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      new Request("https://gateway.example.com/chat", {
        method: "OPTIONS",
        headers: { Origin: "https://preview.shadowtalk-ai.pages.dev" },
      }),
      makeEnv({ ALLOWED_ORIGINS: "https://preview.shadowtalk-ai.pages.dev" }),
    );
    expect(res.headers.get("access-control-allow-origin")).toBe("https://preview.shadowtalk-ai.pages.dev");
  });

  it("GET / returns health JSON", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(jsonRequest("/", "GET"), makeEnv());
    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean; endpoints: string[] };
    expect(body.ok).toBe(true);
    expect(body.endpoints).toEqual(["POST /chat", "POST /generateImage"]);
  });

  it("keeps the documented 404 contract on unknown paths", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(jsonRequest("/some-other-endpoint", "GET"), makeEnv());
    expect(res.status).toBe(404);
    const body = await res.json() as { error: string };
    expect(body.error).toBe("Not found.");
  });
});

// ── Auth (mirrors requireAuthenticatedUser) ───────────────────────────────
describe("auth", () => {
  it("401s without an Authorization header", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "user", content: "hi" }] })),
      makeEnv(),
    );
    expect(res.status).toBe(401);
    const body = await res.json() as { error: string };
    expect(body.error).toBe("Unauthorized. Sign in to continue.");
  });

  it("401s on a garbage token", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "user", content: "hi" }] }), {
        "Content-Type": "application/json",
        Authorization: "Bearer not.a.jwt",
      }),
      makeEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("401s on a tampered payload (signature check)", async () => {
    mockGlobalFetch();
    const [, payload, signature] = validToken.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ ...baseClaims, sub: "attacker-uid" })).toString("base64url");
    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "user", content: "hi" }] }), {
        "Content-Type": "application/json",
        Authorization: `Bearer ${validToken.split(".")[0]}.${forgedPayload}.${signature}`,
      }),
      makeEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("401s when the issuer does not match the configured project", async () => {
    mockGlobalFetch();
    const badIssuer = await mintIdToken(keyPair.privateKey, KID, {
      ...baseClaims,
      iss: "https://securetoken.google.com/other-project",
    });
    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "user", content: "hi" }] }), {
        "Content-Type": "application/json",
        Authorization: `Bearer ${badIssuer}`,
      }),
      makeEnv(),
    );
    expect(res.status).toBe(401);
  });
});

// ── POST /chat ────────────────────────────────────────────────────────────
describe("POST /chat", () => {
  it("405s on GET", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(jsonRequest("/chat", "GET"), makeEnv());
    expect(res.status).toBe(405);
  });

  it("400s when messages is empty or oversized", async () => {
    mockGlobalFetch();
    for (const messages of [[], new Array(41).fill({ role: "user", content: "x" })]) {
      const res = await worker.fetch(
        jsonRequest("/chat", "POST", JSON.stringify({ messages }), authHeaders()),
        makeEnv(),
      );
      expect(res.status).toBe(400);
      const body = await res.json() as { error: string };
      expect(body.error).toBe("messages must contain between 1 and 40 entries.");
    }
  });

  it("400s on an invalid role", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "tool", content: "x" }] }), authHeaders()),
      makeEnv(),
    );
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toBe("Invalid chat message format.");
  });

  it("503s when the key pool is empty", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "user", content: "hi" }] }), authHeaders()),
      makeEnv({ OPENROUTER_API_KEY: "" }),
    );
    expect(res.status).toBe(503);
    const body = await res.json() as { error: string };
    expect(body.error).toContain("Shared AI is not configured");
  });

  it("passes a valid non-streaming request through with X-Provider/X-Model headers", async () => {
    mockGlobalFetch();
    openrouterFactory = () => new Response(
      JSON.stringify({ choices: [{ message: { content: "hello" } }] }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
    const res = await worker.fetch(
      jsonRequest(
        "/chat",
        "POST",
        JSON.stringify({ messages: [{ role: "user", content: "hi" }], stream: false }),
        authHeaders(),
      ),
      makeEnv(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Provider")).toBe("openrouter");
    expect(res.headers.get("X-Model")).toBe("openrouter/free");
    const body = await res.json() as { choices: { message: { content: string } }[] };
    expect(body.choices[0].message.content).toBe("hello");

    const chatCall = fetchCalls.find((c) => c.url === CHAT_URL)!;
    const sent = JSON.parse(String(chatCall.init?.body)) as {
      model: string;
      messages: { role: string; content: string }[];
      stream: boolean;
      max_tokens: number;
    };
    expect(sent.model).toBe("openrouter/free");
    expect(sent.stream).toBe(false);
    expect(sent.messages[0].role).toBe("system");
    expect(sent.messages[0].content).toContain("ShadowTalk AI");
    expect(sent.messages[1].content).toBe("hi");
    expect(sent.max_tokens).toBe(8192);
  });

  it("streams SSE chunks through with heartbeat-capable headers", async () => {
    mockGlobalFetch();
    const sseFactory = () => new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n'));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"lo"}}]}\n\n'));
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    openrouterFactory = () => new Response(sseFactory(), { status: 200 });

    const res = await worker.fetch(
      jsonRequest(
        "/chat",
        "POST",
        JSON.stringify({ messages: [{ role: "user", content: "hi" }], stream: true }),
        authHeaders(),
      ),
      makeEnv(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/event-stream");
    expect(res.headers.get("X-Provider")).toBe("openrouter");
    expect(res.headers.get("X-Accel-Buffering")).toBe("no");

    const text = await readStreamText(res);
    expect(text).toContain('"content":"Hel"');
    expect(text).toContain('"content":"lo"');
    expect(text).toContain("[DONE]");
  });

  it("surfaces upstream failure as JSON { error } and releases the quota reservation", async () => {
    const store = new Map<string, string>();
    const kv: KVNamespace = {
      get: async (key: string) => store.get(key) ?? null,
      put: async (key: string, value: string) => void store.set(key, value),
    } as unknown as KVNamespace;
    mockGlobalFetch();
    openrouterFactory = () => new Response("upstream exploded", { status: 429 });

    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "user", content: "hi" }] }), authHeaders()),
      makeEnv({ QUOTA_KV: kv }),
    );
    // 429 upstream → cooldown → re-roll (maxAttempts ≥ 2) → both fail → 503
    expect(res.status).toBe(503);
    const body = await res.json() as { error: string };
    expect(body.error).toContain("OpenRouter request failed (429)");
    // reservation + release → counter back to 0
    const counterKey = [...store.keys()].find((k) => k.startsWith("d:test-uid-1"));
    expect(counterKey).toBeDefined();
    expect(Number(store.get(counterKey!))).toBe(0);
  });
});

// ── POST /generateImage ───────────────────────────────────────────────────
describe("POST /generateImage", () => {
  it("400s on a missing/oversized prompt", async () => {
    mockGlobalFetch();
    for (const prompt of ["", "   ", "x".repeat(4001)]) {
      const res = await worker.fetch(
        jsonRequest("/generateImage", "POST", JSON.stringify({ prompt }), authHeaders()),
        makeEnv(),
      );
      expect(res.status).toBe(400);
      const body = await res.json() as { error: string };
      expect(body.error).toBe("prompt must be a non-empty string under 4000 characters.");
    }
  });

  it("400s on a non-data-URL referenceImage", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      jsonRequest(
        "/generateImage",
        "POST",
        JSON.stringify({ prompt: "a cat", referenceImage: "https://not-a-data-url/cat.png" }),
        authHeaders(),
      ),
      makeEnv(),
    );
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toBe("referenceImage must be an image data URL under 8 MB.");
  });

  it("returns { data: [{ b64_json }] } on success", async () => {
    mockGlobalFetch();
    const dataUrl = "data:image/png;base64,AAAA";
    openrouterFactory = () => new Response(
      JSON.stringify({ choices: [{ message: { images: [{ image_url: { url: dataUrl } }] } }] }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
    const res = await worker.fetch(
      jsonRequest("/generateImage", "POST", JSON.stringify({ prompt: "a cat in space" }), authHeaders()),
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { b64_json: string }[] };
    expect(body.data[0].b64_json).toBe(dataUrl);

    const chatCall = fetchCalls.find((c) => c.url === CHAT_URL)!;
    const sent = JSON.parse(String(chatCall.init?.body)) as {
      model: string;
      modalities: string[];
      messages: { content: unknown }[];
      stream: boolean;
    };
    expect(sent.model).toBe("google/gemini-2.5-flash-image");
    expect(sent.modalities).toEqual(["image", "text"]);
    expect(sent.stream).toBe(false);
    expect(sent.messages[0].content).toBe("a cat in space");
  });

  it("503s when the key pool is empty", async () => {
    mockGlobalFetch();
    const res = await worker.fetch(
      jsonRequest("/generateImage", "POST", JSON.stringify({ prompt: "a cat" }), authHeaders()),
      makeEnv({ OPENROUTER_API_KEY: "" }),
    );
    expect(res.status).toBe(503);
    const body = await res.json() as { error: string };
    expect(body.error).toContain("Shared image generation is not configured");
  });
});

// ── Quota (optional KV binding) ───────────────────────────────────────────
describe("daily quota", () => {
  function memoryKv(store: Map<string, string>): KVNamespace {
    return {
      get: async (key: string) => store.get(key) ?? null,
      put: async (key: string, value: string) => void store.set(key, value),
    } as unknown as KVNamespace;
  }

  it("429s once the daily counter reaches the limit", async () => {
    const store = new Map<string, string>();
    const today = new Date().toISOString().slice(0, 10);
    store.set(`d:test-uid-1:${today}`, "100");
    mockGlobalFetch();

    const res = await worker.fetch(
      jsonRequest("/chat", "POST", JSON.stringify({ messages: [{ role: "user", content: "hi" }] }), authHeaders()),
      makeEnv({ QUOTA_KV: memoryKv(store) }),
    );
    expect(res.status).toBe(429);
    const body = await res.json() as { error: string };
    expect(body.error).toBe(
      "Daily AI limit reached (100 requests). Your limit resets at 00:00 UTC.",
    );
  });

  it("increments the counter on success", async () => {
    const store = new Map<string, string>();
    mockGlobalFetch();
    openrouterFactory = () => new Response(
      JSON.stringify({ choices: [{ message: { content: "hello" } }] }),
      { status: 200 },
    );
    const res = await worker.fetch(
      jsonRequest(
        "/chat",
        "POST",
        JSON.stringify({ messages: [{ role: "user", content: "hi" }], stream: false }),
        authHeaders(),
      ),
      makeEnv({ QUOTA_KV: memoryKv(store) }),
    );
    expect(res.status).toBe(200);
    const counterKey = [...store.keys()].find((k) => k.startsWith("d:test-uid-1"));
    expect(Number(store.get(counterKey!))).toBe(1);
  });

  it("skips the quota check entirely when no KV binding is present", async () => {
    mockGlobalFetch();
    openrouterFactory = () => new Response(
      JSON.stringify({ choices: [{ message: { content: "hello" } }] }),
      { status: 200 },
    );
    const res = await worker.fetch(
      jsonRequest(
        "/chat",
        "POST",
        JSON.stringify({ messages: [{ role: "user", content: "hi" }], stream: false }),
        authHeaders(),
      ),
      makeEnv(),
    );
    expect(res.status).toBe(200);
  });
});
