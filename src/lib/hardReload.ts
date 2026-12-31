/**
 * Full-document navigation indirection.
 *
 * CrossOriginIsolationGate uses this to replace the SPA document with a
 * fresh server response of the SAME URL — the only way to pick up the
 * strict COOP/COEP response headers that unlock SharedArrayBuffer and
 * wllama's multi-thread WASM build (see the gate component for the full
 * story). HTTP response headers ride on the document response, so a
 * client-side route change can never apply them.
 *
 * Extracted into its own module solely so tests can mock the reload:
 * happy-dom/jsdom `window.location.replace` cannot be spied on directly.
 */
export function hardReloadCurrentDocument(href: string): void {
  window.location.replace(href);
}
