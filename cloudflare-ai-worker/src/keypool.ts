/**
 * OpenRouter key pool — port of the Functions KeyPool (functions/src/index.ts).
 *
 * Round-robin rotation across OPENROUTER_API_KEY..OPENROUTER_API_KEY_5 with a
 * per-key cooldown on 429/5xx. State is module-scope, so it survives across
 * warm isolate invocations exactly like the Functions counterpart.
 */

const KEY_COOLDOWN_MS = 60_000;

const cooldowns = new Map<string, number>();
let keys: string[] = [];
let nextIndex = 0;

/**
 * Loads all available keys from the worker environment. Missing keys simply
 * leave the pool empty — AI endpoints then answer 503 with a clear
 * "not configured" message (same contract as the Functions gateway).
 */
export function loadKeyPool(env: {
  OPENROUTER_API_KEY: string;
  OPENROUTER_API_KEY_2: string;
  OPENROUTER_API_KEY_3: string;
  OPENROUTER_API_KEY_4: string;
  OPENROUTER_API_KEY_5: string;
}): string[] {
  const candidates = [
    env.OPENROUTER_API_KEY,
    env.OPENROUTER_API_KEY_2,
    env.OPENROUTER_API_KEY_3,
    env.OPENROUTER_API_KEY_4,
    env.OPENROUTER_API_KEY_5,
  ].filter((v) => typeof v === "string" && v.length > 10);

  const seen = new Set<string>();
  keys = candidates.filter((k) => {
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return keys;
}

export function nextKey(): string | null {
  if (keys.length === 0) return null;
  const now = Date.now();
  for (let i = 0; i < keys.length; i++) {
    const idx = (nextIndex + i) % keys.length;
    const key = keys[idx];
    const cooldownUntil = cooldowns.get(key) || 0;
    if (now >= cooldownUntil) {
      nextIndex = (idx + 1) % keys.length;
      return key;
    }
  }
  // All in cooldown — return the one whose cooldown expires soonest.
  let soonestKey: string | null = null;
  let soonestExpiry = Infinity;
  for (const key of keys) {
    const expiry = cooldowns.get(key) || 0;
    if (expiry < soonestExpiry) {
      soonestExpiry = expiry;
      soonestKey = key;
    }
  }
  return soonestKey;
}

export function markCooldown(key: string, durationMs: number = KEY_COOLDOWN_MS): void {
  cooldowns.set(key, Date.now() + durationMs);
}

export function poolSize(): number {
  return keys.length;
}
