# ShadowTalk AI Gateway — free Cloudflare Worker

A dependency-free Cloudflare Worker that mirrors the two shared-AI Firebase
Functions (`chat` and `generateImage` in `functions/src/index.ts`) with the
**exact same request/response contracts**, so it can run on Cloudflare's
**free plan** ($0) as the shared-mode AI gateway.

## Why this exists

- The Firebase Functions path needs Blaze for reliable streaming (and
  Firebase Hosting hit its Spark 10 GB/month bandwidth quota — see
  `DEPLOY-CLOUDFLARE.md`).
- The branded-email worker (`shadowtalk-email.z67061935.workers.dev`)
  deliberately keeps the historic **404 contract on `/chat`** (see the
  header comment in `src/integrations/firebase/app.ts`), so shared chat and
  shared images had no live host.
- This worker restores both endpoints without moving the (working) email
  endpoints or paying for Blaze.

## What is implemented (Functions parity)

| | Firebase `chat` | This worker |
|---|---|---|
| Auth | `admin.auth().verifyIdToken` (`Authorization: Bearer <ID token>`) | RS256 JWT verification against Google's Firebase JWK set via Web Crypto — no Admin SDK, no extra secrets |
| Body | `{ messages[1..40], stream=true, personality?, deepResearch?, maxTokens?, temperature?, structuredOutput? }` | identical, identical validation + error messages |
| Upstream | OpenRouter `openrouter/free` (`HTTP-Referer`/`X-Title` attribution) | identical (`OPENROUTER_CHAT_MODEL` var) |
| Key pool | `OPENROUTER_API_KEY`..`_5` env vars, round-robin + 60s cooldown on 429/5xx | identical (`wrangler secret put`) |
| Failover | 20s first-chunk timeout → re-roll key + model (≥2 attempts) | identical |
| Response | `text/event-stream`, `X-Provider: openrouter`, `X-Model`, `X-Accel-Buffering: no`, `: ping` heartbeats (5s interval / 10s idle), mid-stream `data: {"error": ...}` | identical |
| `POST /generateImage` | `{ prompt ≤4000, referenceImage? data:image/ ≤8MB }` → `{ data: [{ b64_json: <data-url> }] }` via `google/gemini-2.5-flash-image`, `modalities: ["image","text"]` | identical (`OPENROUTER_IMAGE_MODEL` var) |
| Unknown paths | n/a | `404 {"error":"Not found."}` — keeps the documented 404 contract |

Because the contracts match, the app needs **zero code changes**: point
`VITE_AI_GATEWAY_URL` at this worker and `src/lib/cloudChat.ts`
(`streamBuiltInChat`) + `src/lib/sharedImage.ts` (`generateSharedImage`)
work as-is, including the `X-Provider`/`X-Model` source labeling, the 45s
client silence watchdog (worker heartbeats keep healthy streams alive), and
mid-stream error surfacing.

### Deliberate differences (honest limits of a $0 deployment)

- **Shared-mode gate**: the Functions check Firestore
  (`user_settings.ai_access_mode === "shared"` → 403). A worker has no
  Firestore admin credentials, so this gate is not re-implemented; the app
  keeps enforcing it client-side before ever calling the gateway
  (`isCloudChatConfigured` / `isSharedImageEligible`).
- **Daily quota (100/day)**: enforced with an *optional* KV binding
  (`QUOTA_KV`, `src/quota.ts`) as a best-effort `d:<uid>:<date>` counter.
  KV is not transactional → the cap is approximate. Without the binding the
  check is skipped entirely. Strict deployments should keep the Firebase
  Functions gateway as the quota-enforcing host and use this worker as the
  free fallback.
- **Usage analytics**: the Functions write `usage_analytics` rows; the
  worker does not (no Firestore admin access).

## Deploy (5 minutes, $0)

```bash
cd cloudflare-ai-worker
npm install
npx wrangler login

# Key pool — same convention as functions/.env (primary key first):
npx wrangler secret put OPENROUTER_API_KEY      # sk-or-v1-...
npx wrangler secret put OPENROUTER_API_KEY_2    # optional (up to _5)

# Optional best-effort daily quota:
npx wrangler kv namespace create QUOTA_KV
#   → paste the printed id into wrangler.toml and uncomment the binding

npx wrangler deploy
```

Note the deployed URL from the command output, e.g.
`https://shadowtalk-ai-gateway.<your-subdomain>.workers.dev`.

### Wire it into the app

Set the deployment env var (Cloudflare Pages → Settings → Environment
variables, or your host's equivalent):

```
VITE_AI_GATEWAY_URL=https://shadowtalk-ai-gateway.<your-subdomain>.workers.dev
```

Resolution order in `src/integrations/firebase/app.ts`:
`VITE_AI_GATEWAY_URL` → `VITE_FIREBASE_FUNCTIONS_URL` → email-worker default.
Use the narrow `VITE_AI_GATEWAY_URL` so the branded email endpoints stay on
the email worker.

If a Firebase Cloud Functions host is set instead, the app prefers... nothing
changes: the same URL serves both, whichever you pick.

### Firebase Auth side

No setup needed — the worker verifies the same ID tokens the Functions do.
Just make sure the frontend origin (e.g. `<your-project>.pages.dev`) is in
Firebase Authentication → Settings → Authorized domains (same step as the
Pages migration in `DEPLOY-CLOUDFLARE.md` §3).

## Verify

```bash
GW=https://shadowtalk-ai-gateway.<your-subdomain>.workers.dev
curl "$GW/"                                # → {"ok":true,...}
curl "$GW/chat"                            # → 405 (GET not allowed)
curl "$GW/does-not-exist"                  # → 404 {"error":"Not found."}
curl -X POST "$GW/chat" -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"hi"}]}'
# → 401 {"error":"Unauthorized. Sign in to continue."}   (no token)

# Real request (token from a signed-in session):
TOKEN=$(node -e '…getIdToken()…')
curl -N -X POST "$GW/chat" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"hello!"}],"stream":true}'
# → SSE: data: {"choices":[{"delta":{"content":"..."}}]} … data: [DONE]
```

## Local development

```bash
cp .dev.vars.example .dev.vars   # paste a real OpenRouter key
npm run dev                      # wrangler dev on http://localhost:8787
```

## Tests

21 contract tests (real RS256 JWTs minted in-process, mocked JWKS +
OpenRouter, mocked KV) — run from the repo root:

```bash
npm run test:worker
```

They lock down: the router + CORS + 404 contract, auth (missing/garbage/
tampered/wrong-issuer tokens → 401), chat validation + system-prompt
injection + SSE passthrough with `X-Provider`/`X-Model` headers + upstream
failure → `{error}` with quota release, image validation + response shape,
and the KV quota (429 at the limit, increment on success, skip without the
binding).
