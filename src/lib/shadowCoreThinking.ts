/**
 * Shadow-Core thinking toggle — the "Fast answers" switch.
 *
 * Shadow-Core-1.7B (LFM3) is a controllable-reasoning model: its chat
 * template accepts `enable_thinking`. With thinking DISABLED the template
 * renders the trained instant empty think-close (`<think></think>` prefix),
 * so the model starts answering on the first token — that is the fastest
 * mode, and the default. With thinking ENABLED the model may reason in a
 * `<think>…</think>` block before answering (slower, sometimes deeper).
 *
 * Storage: device-local localStorage only — on-device inference speed is a
 * device property, and the privacy story (nothing about your local AI
 * leaves the device) extends to this preference. Key follows the
 * `shadowtalk.<feature>.v1` convention.
 */

const STORAGE_KEY = "shadowtalk.shadow-core-thinking.v1";
/**
 * Default OFF: the 1.7B is tuned for fast, light replies (the identity
 * shield itself says "keep every answer fast and light"), and the user
 * facing ask is "turn off the model thinking so it responds faster".
 */
const DEFAULT_ENABLED = false;

let cached: boolean | null = null;
const listeners = new Set<(enabled: boolean) => void>();

function readStored(): boolean {
  if (typeof localStorage === "undefined") return DEFAULT_ENABLED;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ENABLED;
    const parsed = JSON.parse(raw) as { enabled?: unknown };
    return typeof parsed?.enabled === "boolean" ? parsed.enabled : DEFAULT_ENABLED;
  } catch {
    return DEFAULT_ENABLED;
  }
}

/** Current preference. `true` = model may think; `false` = fast answers. */
export function isShadowCoreThinkingEnabled(): boolean {
  if (cached === null) cached = readStored();
  return cached;
}

export function setShadowCoreThinkingEnabled(enabled: boolean): void {
  cached = enabled;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled }));
    }
  } catch {
    // quota exceeded / storage disabled — the in-memory value still applies
  }
  listeners.forEach((cb) => cb(enabled));
}

/** Subscribe to preference changes. Returns an unsubscribe function. */
export function subscribeShadowCoreThinking(cb: (enabled: boolean) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Test helper — forget the cached value and any stored preference. */
export function __resetShadowCoreThinkingForTests(): void {
  cached = null;
  listeners.clear();
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
