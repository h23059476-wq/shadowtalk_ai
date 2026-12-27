# Deploy ShadowTalk to Cloudflare Pages — $0, full-feature runbook

> **Status 2026-11-29:** Firebase Hosting (`shadowtalk-ai-7a513.web.app` /
> `.firebaseapp.com`) returns **HTTP 509 — Bandwidth Quota Exceeded** on every
> path (Spark plan's 10 GB/month is used up). The deployment itself is intact;
> Firebase refuses to serve until the plan is upgraded (Blaze) or the monthly
> quota resets (start of the next month). This runbook moves the frontend to
> Cloudflare Pages so ShadowTalk runs again immediately, at $0, without
> touching anything else.
>
> **Status 2026-12-25:** the Git-connected Pages build in section 2 is dead —
> Cloudflare's ~4 GB build machines can no longer finish `npm run build` (OOM,
> see section 2b), so `shadowtalk-ai.pages.dev` and `www.shadowtalk-ai.com`
> froze on a pre-Shadow-Core build. Firebase is still 509 (re-probed). The
> serving path going forward is the GitHub Actions deploy in section 2b.
>
> **Status 2026-12-28 — FIXED, production is live again.** The Pages project
> was verified via the Cloudflare API to be a **direct-upload project
> already** (`GET /accounts/{id}/pages/projects/shadowtalk-ai` →
> `source: null`), so
> the old "disconnect the Git integration" step was never needed. A bridge
> deploy from the build sandbox (4 GB RAM) shipped `dist/` to production with
> `wrangler pages deploy` using the stored Cloudflare API token:
> deployment `e1705671.shadowtalk-ai.pages.dev`, live on
> `shadowtalk-ai.pages.dev` **and** `www.shadowtalk-ai.com` (both serve the
> new bundle — re-crawl found Shadow-Core / wllama / GA4-guard markers). The
> sandbox build only succeeded with `vite.config.deploy.mts` (wraps
> `vite.config.ts`, sets `build.reportCompressedSize: false` — the gzip size
> report was the post-render memory spike that OOM-killed the build; output
> bytes are identical). For continuous deployment, section 2b's GitHub
> Actions workflow remains the long-term path once repo secrets exist; until
> then repeat the bridge deploy (`scripts/deploy_pages_bridge.sh`). Apex
> `shadowtalk-ai.com` still 509s (zone `pending` at Cloudflare — apex DNS is
> still parked at Firebase; see section 4).

## 1. Why this works — what actually runs where

ShadowTalk is a static SPA + domain-independent backend. Every moving part was
audited on 2026-11-29:

| Component | Where it runs | Independent of Firebase Hosting? |
|---|---|---|
| Frontend (Vite SPA, PWA, prerendered SEO routes) | static `dist/` — now Cloudflare Pages | yes (this migration) |
| Chat backend (branded email endpoints) | Cloudflare Worker `shadowtalk-email.z67061935.workers.dev` (default since 2026-11-24 in `src/integrations/firebase/app.ts`) | yes — live-probed: reflects **any** Origin (`access-control-allow-origin: <echo>`, `vary: Origin`) |
| Email/password auth | Identity Toolkit REST (`identitytoolkit.googleapis.com`) | yes — live-probed: alive |
| Google sign-in popup / OAuth handler | `shadowtalk-ai-7a513.firebaseapp.com/__/auth/handler` | **yes — live-probed HTTP 200**: the quota block does not touch `__/auth/*` |
| Firestore + Storage | client SDKs → `googleapis.com`, access governed by `firestore.rules` / `storage.rules` | yes |
| On-device WebLLM weights + WASMs | HF CDN + orphan `weights` branch on raw.githubusercontent.com (`MODEL_MIRROR_SETUP.md`) | yes |
| Shared-mode server chat (`/chat`) | deliberate 404 contract on the Worker (`app.ts` header comment); chat today = on-device + BYOK | unchanged by this migration |
| Dead `cloudfunctions.net` endpoints | already 404 in production, already bypassed | irrelevant |
| Capacitor desktop/mobile | bundles `dist/` at build time | yes |

SEO/canonical URLs in `index.html` already point at `www.shadowtalk-ai.com`
(not `web.app`), so nothing breaks and the custom domain (section 4) makes
them true.

## 2. Deploy the frontend (exact clicks)

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
2. Authorize GitHub, pick **`h23059476-wq/shadowtalk_ai`**.
3. Build configuration:
   - **Framework preset:** `Vite` (or None — same result)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. **Environment variables (Production)** — add both:
   - `NODE_VERSION` = `20`  (repo also ships `.nvmrc` = 20)
   - `PUPPETEER_SKIP_DOWNLOAD` = `true`
     (keeps `npm ci` from pulling ~170 MB of Chrome in the CF build sandbox;
     `prerender.cjs` is designed to skip gracefully — exit 0, build continues)
5. **Save and Deploy.** First build takes a few minutes. Every push to `main`
   now deploys automatically; PRs get preview URLs.

`npm run build` = `prebuild` (copies onnxruntime WASMs) → `vite build` →
sitemap → optional puppeteer prerender of `/blog/<slug>` routes. The
`public/_redirects` and `public/_headers` files ship into `dist/` and are
honored by Cloudflare Pages automatically.

## 2b. Continuous deployment — GitHub Actions → wrangler direct upload (2026-12-25)

The Git-connected build above stopped working: Cloudflare Pages build
machines have ~4 GB of RAM and the Vite module graph (echarts + mermaid +
monaco + web-llm + wllama, 7457 modules) outgrew them — the same OOM exit 134
documented in `.github/workflows/ci.yml`, which needs
`NODE_OPTIONS=--max-old-space-size=6144` even on GitHub's 7 GB runners.
Every Cloudflare build since has died mid-build, and the live bundle verified
2026-12-25 contains **zero** Shadow-Core / wllama code: the on-device model
cannot download for any production user.

`.github/workflows/deploy-cloudflare-pages.yml` replaces that pipeline:

1. Builds `dist/` on GitHub's runner with the proven 6 GB heap flag.
2. Direct-uploads `dist/` to the Pages project with `wrangler pages deploy`.

One-time setup:

1. Repo → **Settings → Secrets and variables → Actions** → add
   `CLOUDFLARE_API_TOKEN` (Cloudflare API token with **Cloudflare Pages:
   Edit** permission) and `CLOUDFLARE_ACCOUNT_ID` (dashboard → Workers &
   Pages → right sidebar → Account ID).
2. ~~Disconnect the Git integration~~ — **not needed**: the project was
   verified direct-upload on 2026-12-28 (`source: null` via the API). If it
   ever gets re-connected to Git, `wrangler pages deploy` will fail until it
   is disconnected again in Pages → Settings → Build & deployments.
3. Push to `main` (or trigger the workflow's **Run workflow** button). Until
   both secrets exist the job skips itself with a notice, and the Firebase
   Hosting pipeline keeps running unchanged.

## 3. Authorize the new domain in Firebase Auth (the #1 gotcha)

Without this step Google sign-in from the Pages origin throws
`auth/unauthorized-domain`.

1. Firebase console → project **shadowtalk-ai-7a513** → **Authentication →
   Settings → Authorized domains → Add domain**.
2. Add `<your-project>.pages.dev` (find the exact hostname on the Pages
   success screen).
3. After section 4, add `shadowtalk-ai.com` and `www.shadowtalk-ai.com` too.

Email/password auth does **not** need this (REST-based), but add the domain
anyway for popup flows.

> **2026-12-23 live audit (probed via the Identity Toolkit config endpoint):**
> `shadowtalk-ai.pages.dev` is STILL MISSING from the project's authorized
> domains — Google/Apple sign-in fails on the Pages origin today. Current
> live list: `localhost`, `shadowtalk-ai-7a513.firebaseapp.com`,
> `shadowtalk-ai-7a513.web.app`, `shadowtalk-ai.com`, `www.shadowtalk-ai.com`,
> `shadowtalk-ai.lovable.app`. **Action: add `shadowtalk-ai.pages.dev`.**
> The auth page now self-diagnoses this (`src/lib/auth/domainGuard.ts`):
> before opening the OAuth popup it fetches the live authorized-domains list
> and, if the current host is missing, shows the exact console fix instead
> of a failed-popup error. Email/password is unaffected.

## 4. Custom domain (restores `www.shadowtalk-ai.com`)

1. Cloudflare Pages project → **Custom domains → Set up a custom domain**.
2. Add `shadowtalk-ai.com` and `www.shadowtalk-ai.com`. If the domain's DNS is
   already on Cloudflare, records are suggested automatically; otherwise add
   the shown CNAME at the registrar.
3. SSL is issued automatically. `index.html`'s canonical/OG URLs become true
   again with zero code changes.

> **2026-12-23 live status:** `www.shadowtalk-ai.com` serves the Cloudflare
> Pages app (HTTP 200). The APEX `shadowtalk-ai.com` still points at Firebase
> Hosting and serves its **"Quota Exceeded"** page (HTTP 509 — Spark-plan
> bandwidth exhausted, Fastly `x-fh-requested-host` headers). Users landing
> on the apex get no app at all. **Action (pick one):** repoint the apex DNS
> to Cloudflare Pages (section 4 above — both hosts were already added to
> Firebase's authorized list, which the apex no longer uses), or upgrade the
> Firebase project off the Spark plan.

## 5. If your Firebase API key is referrer-restricted

The web API key (`AIzaSyAOKV…`, public by design) may have **HTTP referrer
restrictions** in Google Cloud Console → APIs & Services → Credentials. If so,
add `https://<project>.pages.dev/*` (and later the custom domains) to the
allowed referrers. If restrictions were never set, skip this.

## 6. Verify after the first deploy

Replace `SITE` with the Pages URL:

```bash
SITE=https://<project>.pages.dev
curl -sI $SITE/ | rg "HTTP|cross-origin"          # 200 + COOP/COEP present
curl -sI $SITE/pricing | rg "HTTP"                # deep link → 200 (SPA fallback)
curl -s $SITE/ | head -c 300                      # prerendered/HTML shell renders
curl -sI $SITE/sw.js | rg "HTTP|cache-control"    # 200 + no-cache
curl -sI $SITE/fonts/$(ls public/fonts | head -1) | rg "HTTP|cache-control"
```

Then in a browser on the new origin:

1. Sign up / sign in (email + Google).
2. Send a chat message with BYOK **and** with the on-device model (Offline AI).
3. Open Computer Mode (WebContainer needs COOP/COEP — check DevTools console).
4. Confirm Firestore persistence: go offline (DevTools → Network → Offline),
   send a message, reload, verify it flushed after reconnect.

## 7. Known notes (pre-audited, no action needed)

- **Clickjacking guard** (`SecurityProvider.tsx`): only activates when the app
  is *framed*; direct visits on `pages.dev` return early. If you ever iframe
  the app from a new host, add that host to `isAllowedHost()`.
- **Firebase Functions** (`functions/`) still carry a hardcoded origin list at
  `functions/src/index.ts:932`, but the functions are dead in production — the
  Worker replaced them. No change required.
- **`scripts/upload-weights-*.sh`** probe CORS with a `web.app` Origin header;
  the mirror serves `access-control-allow-origin: *`, so the scripts stay
  correct from any origin.
- **Bandwidth self-defense**: the heavy assets that could re-burn a quota do
  not live on Firebase Hosting (weights on HF/GitHub raw, ONNX package on Hugging
  Face). `dist/` is ~few MB per cold visitor; `/assets/*` is immutable-cached.

## 8. What happens to Firebase Hosting

Nothing needs it. Options, pick freely:

- **Leave it** — it starts serving again after the quota reset; it becomes a
  stale mirror. To avoid split-canonical confusion, keep `index.html`
  canonical on `shadowtalk-ai.com` (already true) and consider the Pages
  deployment primary.
- **Upgrade to Blaze** if you want it live immediately as a secondary domain.
- **Delete the Hosting site** once Pages + custom domain are verified.
