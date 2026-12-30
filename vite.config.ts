import { defineConfig } from 'vite';
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "node:fs";

import { VitePWA } from 'vite-plugin-pwa';
import { shadowTalkDemoChatPlugin } from './server/demoChat.mjs';

/**
 * COOP/COEP policy — auth popups vs. cross-origin isolation.
 *
 * signInWithPopup / linkWithPopup REQUIRE the opener relationship between
 * this document and the OAuth popup (accounts.google.com / apple.com):
 * the popup postMessages the credential back to `window.opener`.
 * `Cross-Origin-Opener-Policy: same-origin` severs that relationship — the
 * popup opens but Firebase can never receive the result (popup-blocked →
 * redirect fallback → session loss on browsers that block third-party
 * cookies). The document policy is therefore `same-origin-allow-popups`,
 * EXCEPT on routes that require FULL cross-origin isolation (COOP: same-origin
 * + COEP: credentialless) for SharedArrayBuffer:
 *   - /computer, /computer-frame.html (WebContainer)
 *   - /chatbot, /chatbot/* (multi-threaded wllama WASM for Shadow-Core-1.7B)
 *
 * Vite's static `server.headers` / `preview.headers` objects are flat —
 * they cannot scope per path — so this plugin applies the exact same rule
 * as firebase.json hosting.headers on every dev/preview response:
 *   default:                  COOP same-origin-allow-popups (no COEP)
 *   /computer, /computer-frame.html, /chatbot, /chatbot/*:
 *                             COOP same-origin + COEP credentialless
 */
function applyCrossOriginIsolationHeaders(middlewares: import("vite").Connect["server"]): void {
  middlewares.use((req, res, next) => {
    const path = (req.url || "/").split("?")[0].split("#")[0];
    const strictIsolation =
      path === "/computer" ||
      path === "/computer-frame.html" ||
      path === "/chatbot" ||
      path.startsWith("/chatbot/");
    res.setHeader(
      "Cross-Origin-Opener-Policy",
      strictIsolation ? "same-origin" : "same-origin-allow-popups",
    );
    if (strictIsolation) {
      res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    }
    next();
  });
}

/**
 * Dev/preview plugin that mounts the COOP/COEP policy above. configureServer
 * hooks run BEFORE vite's internal middlewares (SPA fallback, html serving),
 * so the headers are already on the response no matter which handler
 * finishes it. configurePreviewServer covers `vite preview` the same way.
 */
const shadowTalkCrossOriginIsolation = {
  name: "shadowtalk-cross-origin-isolation-headers",
  configureServer(server: import("vite").ViteDevServer) {
    applyCrossOriginIsolationHeaders(server.middlewares);
  },
  configurePreviewServer(server: import("vite").PreviewServer) {
    applyCrossOriginIsolationHeaders(server.middlewares);
  },
};

/**
 * DEV ONLY — serve the pinned onnxruntime-web loader files raw.
 *
 * onnxruntime-web loads its WASM backend with a runtime `import(<url>)`. In
 * vite dev the request arrives with the `?import` transform suffix, and vite
 * REFUSES to serve /public files as modules ("should not be imported from
 * source code" → HTTP 500), which made every Tier-1 pipeline init fail even
 * though the loader file itself is perfectly servable raw. Production is
 * unaffected (public/ is served as-is). The middleware intercepts /onnx/**
 * before vite's transform and streams the file bytes directly.
 */
const rawOrtOnnxDevServer = {
  name: "shadowtalk-raw-ort-onnx-dev",
  configureServer(server: import("vite").ViteDevServer) {
    server.middlewares.use((req, res, next) => {
      const url = req.url || "";
      if (!url.startsWith("/onnx/") || !url.includes("import")) return next();
      const cleanUrl = url.split("?")[0];
      const file = path.resolve(__dirname, "public", cleanUrl.replace(/^\//, ""));
      if (!fs.existsSync(file)) return next();
      res.setHeader("Content-Type", file.endsWith(".wasm") ? "application/wasm" : "text/javascript");
      res.setHeader("Cache-Control", "no-cache");
      fs.createReadStream(file).pipe(res);
    });
  },
};

// ShadowTalk AI — Vite build configuration.
// (Historical note: this file was once part of a "ShadowScan MVP" experiment
// whose original was backed up as vite.config.ts.full-backup. That backup is
// no longer in the repository. This is the canonical ShadowTalk config.)
export default defineConfig(({ mode }) => {
  const isProduction = mode === 'production';

  return {
    base: '/',
    // Tier-1 inference loads @huggingface/transformers dynamically INSIDE a
    // module worker — the dev dep-optimizer's scan never discovers that path,
    // so a fresh cache (clean clone / wiped node_modules/.vite) 404s the dep
    // chunk at runtime. Declaring it here makes the chunk always exist.
    optimizeDeps: {
      include: ["@huggingface/transformers"],
    },
    server: {
      host: "::",
      port: 8080,
      // COOP/COEP are set per-path by shadowTalkCrossOriginIsolation (above)
      // — the flat `headers` object cannot scope /computer strictly while
      // keeping OAuth popups working on every other route.
    },
    build: {
      target: 'es2020',
      minify: isProduction ? 'esbuild' : false,
      sourcemap: isProduction ? false : true,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage', 'firebase/analytics', 'firebase/remote-config'],
            'vendor-ui': ['lucide-react', 'framer-motion', '@radix-ui/react-dialog', '@radix-ui/react-toast', 'sonner'],
            'vendor-query': ['@tanstack/react-query'],
            'vendor-editor': ['@monaco-editor/react'],
            'vendor-ai': ['@mlc-ai/web-llm']
          }
        }
      }
    },
    plugins: [
      shadowTalkCrossOriginIsolation,
      rawOrtOnnxDevServer,
      // Landing-page "Try Demo — No Signup" gateway: same-origin POST
      // /api/demo-chat streams the platform-funded GLM model to guests. Dev
      // and preview servers both mount it (see server/demoChat.mjs).
      shadowTalkDemoChatPlugin as any,
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        // Batch 5: removed 'masked-icon.svg' — the file does not exist in
        // public/, so including it made the precache manifest reference a 404.
        includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
        manifest: {
          name: 'ShadowTalk AI',
          short_name: 'ShadowTalk',
          description: 'Agentic AI workspace with offline support',
          // Batch 5: stable install identity (recommended for PWA updates to
          // target the same installed app across manifest revisions).
          id: '/',
          // Install criteria fix: Chrome refuses to fire `beforeinstallprompt`
          // unless the manifest declares display: standalone (the default is
          // 'browser', which fails Chrome's installability requirements), so
          // the in-app install button could never trigger the native prompt.
          // start_url and scope pin the installed app to the site root.
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          start_url: '/',
          scope: '/',
          orientation: 'any',
          lang: 'en',
          dir: 'ltr',
          categories: ['productivity', 'utilities'],
          prefer_related_applications: false,
          // Batch 5: align theme_color with index.html (#050508). The old
          // value (#000000) disagreed with the <meta name="theme-color">,
          // producing a mismatched title-bar/splash color on Android.
          theme_color: '#050508',
          background_color: '#000000',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              // Batch 5: mark icons as maskable so Android adaptive icons
              // render without cropping the artwork.
              purpose: 'any maskable'
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable'
            }
          ]
        },
        workbox: {
          // Pre-caches the app shell ONLY: hashed js/css/html, icons, and the
          // two small latin text fonts (inter, jetbrains ~0.4MB combined).
          // Largest precached file is the wllama (llama.cpp WASM) engine
          // binary, ~10.1MB — it MUST be precached because offline chat
          // restarts need it before any network request fires. Model weights
          // are never precached: the multi-GB GGUF flows through wllama's
          // OPFS install (see src/services/shadowCoreEngine.ts) and web-llm's
          // per-shard Cache API at runtime (see src/services/modelManager.ts),
          // so PWA install stays fast even on slow networks.
          //
          // 2026-11-26 quota incident: the previous glob precached EVERYTHING
          // under dist — including the 3.9MB Material Symbols icon font, the
          // 4MB of /docs PDFs and the 436KB og-image — pushing every
          // first-time visit to ~10MB and exhausting the Spark plan's
          // 360MB/day Hosting quota after ~35 visitors (HTTP 509
          // 'Quota Exceeded'). Heavy assets are now runtime-cached instead:
          // fetched once on demand, then offline-available from the SW cache
          // plus the new 30-day immutable HTTP headers (firebase.json).
          globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,json,wasm,woff,woff2,webmanifest,webp,webm,mp4}'],
          // Marketing media and documents are NOT app shell:
          // - shadowtalk-trailer-30s.mp4 (2.2MB) streams on demand on the
          //   home page; its tiny poster webp still precaches so the offline
          //   player shows artwork.
          // - material-symbols-outlined (3.9MB) is only used by
          //   LiveVoiceMode; runtime-cached on first voice-mode render.
          // - /docs PDFs (4MB) are downloads, runtime-cached on demand.
          // - og-image.png (436KB) is fetched by link unfurlers, never
          //   needed offline.
          globIgnores: [
            '**/shadowtalk-trailer-30s.mp4',
            '**/fonts/material-symbols-outlined-*.woff2',
            '**/docs/**',
            '**/og-image.png',
            // Tier-1 local inference runtime (scripts/copy-ort-wasm.mjs →
            // public/onnx/): ~24MB of onnxruntime WASM downloaded on demand
            // with the first pipeline, runtime-cached — never precached, or
            // every first visit would re-kill the Hosting bandwidth quota.
            '**/onnx/**',
          ],
          // 12 MB — covers the wllama engine wasm (10,126,184 bytes in
          // @wllama/wllama 4.1.0). The previous value (10,000,000) was 126KB
          // too small and workbox build fails fatally when a glob-matched
          // asset exceeds the limit. The ort runtime (/onnx/**, 11-22MB per
          // file) stays excluded via globIgnores, so this limit only guards
          // accidental app-shell bloat. If a wllama upgrade outgrows it, the
          // build fails loudly here — raise deliberately, never "just in case".
          maximumFileSizeToCacheInBytes: 12000000,
          runtimeCaching: [
            {
              // Self-hosted heavy fonts (Material Symbols icon font, any
              // future display faces): CacheFirst so voice mode renders
              // offline after the first use without re-downloading 3.9MB.
              urlPattern: /\/fonts\//,
              handler: 'CacheFirst',
              options: {
                cacheName: 'st-fonts',
                expiration: { maxEntries: 16, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              // Documentation PDFs: downloaded on demand, kept offline after
              // first fetch (CacheFirst mirrors how users treat a download).
              urlPattern: /\/docs\//,
              handler: 'CacheFirst',
              options: {
                cacheName: 'st-docs',
                expiration: { maxEntries: 8, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              // Model infrastructure on raw.githubusercontent.com: the
              // built-in weights mirror (orphan `weights` branch) and the
              // web-llm model_lib WASMs (mlc-ai binary-mlc-llm-libs).
              // Stale-while-revalidate keeps small downloads working even
              // when the network is flaky mid-session, and refreshes in the
              // background once a connection is back. Responses are
              // CORS-clean (ACAO: *), so nothing opaque enters the cache.
              // NOTE: `.bin` weight shards are EXCLUDED — web-llm already
              // stores every shard in its own Cache API under "webllm/model",
              // and double-caching them here burned ~2x storage (~1.2GB for
              // the 0.5B twins) and accelerated eviction pressure on
              // low-disk Android devices.
              urlPattern: /^https:\/\/raw\.githubusercontent\.com\/(?!.*\.bin(?:\?|$)).*$/,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'st-raw-github',
                expiration: { maxEntries: 64, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        }
      })
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
