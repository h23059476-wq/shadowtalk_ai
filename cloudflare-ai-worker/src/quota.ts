/**
 * Best-effort daily quota — soft port of the Functions `daily_usage` counter
 * (functions/src/index.ts `reserveSharedAiRequest`, 100 requests/day per uid).
 *
 * The Functions gateway enforces the quota transactionally in Firestore and
 * also gates on `user_settings.ai_access_mode === "shared"`. A free-plan
 * worker has no Firestore admin credentials, so when the optional
 * `QUOTA_KV` binding is present this module keeps a `d:<uid>:<date>`
 * counter in KV instead:
 *
 *   - reads/writes are NOT atomic → the cap is approximate under races
 *   - KV is eventually consistent → brief overages are possible
 *
 * It is deliberately honest: strict quota enforcement remains the Firebase
 * Functions path's job; this worker keeps free deployments usable without
 * pretending to be transactional. When the binding is absent the check is
 * skipped entirely.
 */

import { GatewayError } from "./types";

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function quotaKey(uid: string): string {
  return `d:${uid}:${todayUtc()}`;
}

export async function reserveDailyRequest(
  kv: KVNamespace | undefined,
  uid: string,
  dailyLimit: number,
): Promise<void> {
  if (!kv || !(dailyLimit > 0)) return;

  const key = quotaKey(uid);
  const used = Number((await kv.get(key)) ?? 0);
  if (used >= dailyLimit) {
    throw new GatewayError(
      `Daily AI limit reached (${dailyLimit} requests). Your limit resets at 00:00 UTC.`,
      429,
    );
  }
  // Reserve first, settle later — callers release on pre-upstream failure
  // exactly like the Functions gateway does.
  await kv.put(key, String(used + 1), { expirationTtl: 60 * 60 * 48 });
}

export async function releaseDailyRequest(
  kv: KVNamespace | undefined,
  uid: string,
): Promise<void> {
  if (!kv) return;
  const key = quotaKey(uid);
  const used = Number((await kv.get(key)) ?? 0);
  if (used > 0) {
    await kv.put(key, String(used - 1), { expirationTtl: 60 * 60 * 48 });
  }
}
