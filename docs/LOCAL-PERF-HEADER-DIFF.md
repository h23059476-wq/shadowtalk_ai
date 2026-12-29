# Local-Perf Header Diff — SharedArrayBuffer for multi-threaded wllama

**Status: documented, NOT applied.** The current header policy is correct for
auth and was deliberately chosen; the diff below unlocks one extra local
inference win (multi-threaded WASM decode) but must be manually verified
before it ships, because it touches the auth-critical path.

## Why this matters

wllama ships `multi-thread/wllama.wasm`. Multi-threaded WASM decode of
Shadow-Core-1.7B is roughly 2–4× faster than single-thread on multi-core
devices — but it needs `SharedArrayBuffer`, and `SharedArrayBuffer` needs a
cross-origin-isolated document (COOP + COEP).

## Current policy (popup-friendly, keep for auth)

| Header | Value | Scope | Why |
| --- | --- | --- | --- |
| `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` | all routes | Keeps `window.opener` alive for Firebase `signInWithPopup` / `linkWithPopup` — `same-origin` severs it and breaks Google/Apple sign-in. |
| `Cross-Origin-Embedder-Policy` | *(none)* | all routes except `/computer*` | Without COEP the document is not cross-origin isolated, so `SharedArrayBuffer` is unavailable → wllama falls back to the single-thread build. |
| `Cross-Origin-Opener-Policy` | `same-origin` | `/computer`, `/computer-frame.html` | Full isolation for WebContainer. |
| `Cross-Origin-Embedder-Policy` | `credentialless` | `/computer`, `/computer-frame.html` | Enables SAB on those two surfaces only. |

Sources of truth: `public/_headers` (Cloudflare Pages + Netlify),
`firebase.json` `hosting.headers`, and the dev/preview plugin in
`vite.config.ts` (`shadowTalkCrossOriginIsolation`). All three must stay in
sync — they implement the identical rule today.

## Recommended diff to unlock SAB globally (manual test first)

```diff
  /*
    Cross-Origin-Opener-Policy: same-origin-allow-popups
+   Cross-Origin-Embedder-Policy: credentialless
```

Mirrored in `firebase.json` (add the same header to the global
`hosting.headers`) and in `vite.config.ts`
(`applyCrossOriginIsolationHeaders` — drop the `strictIsolation` condition
for COEP).

`credentialless` (not `require-corp`) is the right flavor: cross-origin
subresources load without credentials instead of requiring CORP headers, and
browsers that do not understand `credentialless` ignore the header entirely
(safe degradation to today's behavior).

## Why it is flagged instead of shipped

The change is only compatible if EVERY credential-bearing cross-origin call
keeps working from a COEP-enforcing document. Known surface that must be
manually verified (in this order) on a staging domain before enabling in
production:

1. **Firebase Auth popups** — Google + Apple `signInWithPopup` sign-in and
   account linking. COOP is already popup-safe, but verify end-to-end with
   COEP present (popup opens, credential postMessage reaches the opener,
   session persists after reload).
2. **Firestore/WebChannel + Cloud Functions** — shared-mode chat gateway,
   conversations/messages reads and writes, Firestore listeners.
3. **BYOK streaming** — OpenAI / OpenRouter / Gemini direct streaming with
   `Authorization` headers and no cookies (expected to pass — credentialless
   permits credential-less cross-origin fetches).
4. **Hugging Face model downloads** — wllama GGUF fetch + transformers.js
   shards from the Hub (CORS-enabled, no credentials).
5. **Embedded media/images** — user avatars, attachment previews, any
   cross-origin `<img>`/`<video>` that relied on cookies.
6. **Service worker + PWA install flow** — offline shell still boots.

If any of those break, the fallback is a scoped variant: serve the chat route
from a same-origin iframe with its own COOP/COEP (isolate the engine, keep
the app shell popup-friendly) — significantly more work, only worth it if
multi-thread decode is still a priority after measuring with the dev-only
perf logs (`localStorage.setItem("shadowtalk.perf", "1")`, reload, watch the
`[perf]` console lines).
