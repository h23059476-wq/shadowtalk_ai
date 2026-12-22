/**
 * Daily retention stats — the device-local state behind ShadowTalk's
 * daily-comeback loops (BYOK prompt cadence, agentic badge, the once-a-day
 * model switch, opt-in social proof).
 *
 * Design:
 * - localStorage-first: guests and offline users get identical behavior; no
 *   auth or network required. The record keys on the UTC day and resets
 *   automatically at midnight UTC (a stale-day record is replaced lazily on
 *   first read).
 * - Best-effort Firestore mirror to `user_streaks/{fbUid}` — a whitelisted
 *   per-user collection in firestore.rules (user_id == auth.uid enforced by
 *   the rules' ownsIncoming()/ownsExisting() guards). The mirror uses the
 *   FIREBASE auth uid (not the local-backend id, which the rules never see)
 *   and can never throw into the UI; the device copy is always the source of
 *   truth. Doc fields match the retention spec: sessionCount,
 *   agenticWorkflows, modelSwaps, socialProofShown.
 */

import { RETENTION_UPDATED_EVENT } from "./events";

const DAILY_KEY = "shadowtalk_retention_daily_v1";
const DISMISS_KEY = "shadowtalk_retention_dismissals_v1";
export { RETENTION_UPDATED_EVENT };

/** A chat session counts at most once per hour — refreshes don't inflate. */
const SESSION_THROTTLE_MS = 60 * 60 * 1000;
export const MAX_SESSIONS_PER_DAY = 12;

/** Daily comeback loops — thresholds live in one place. */
export const BYOK_PROMPT_SESSIONS = 5; // banner from the 5th chat session…
export const AGENTIC_BYOK_TRIGGER = 3; // …or early, at 3 agentic workflows
export const DAILY_MODEL_SWAPS_LIMIT = 1; // one model switch per UTC day

export interface RetentionDaily {
  /** UTC yyyy-mm-dd — a record stamped with another day is stale. */
  day: string;
  sessionCount: number;
  agenticWorkflows: number;
  modelSwaps: number;
  /** Social-proof consent: undefined = not asked yet (tri-state). */
  socialProofOptIn?: boolean;
  /** The community count was displayed today (at most once per day). */
  socialProofShown?: boolean;
  /** Epoch ms of the last COUNTED chat session (throttle anchor). */
  lastSessionAt?: number;
}

export function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function freshRecord(): RetentionDaily {
  return { day: utcDay(), sessionCount: 0, agenticWorkflows: 0, modelSwaps: 0 };
}

function readRecord(): RetentionDaily {
  if (typeof window === "undefined") return freshRecord();
  try {
    const raw = window.localStorage.getItem(DAILY_KEY);
    if (!raw) return freshRecord();
    const rec = JSON.parse(raw) as RetentionDaily;
    if (!rec || rec.day !== utcDay()) return freshRecord(); // midnight UTC rollover
    return { ...freshRecord(), ...rec, day: utcDay() };
  } catch {
    return freshRecord();
  }
}

function writeRecord(rec: RetentionDaily): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DAILY_KEY, JSON.stringify(rec));
  } catch {
    /* quota exceeded — retention must never break UX */
  }
  try {
    window.dispatchEvent(new CustomEvent(RETENTION_UPDATED_EVENT));
  } catch {
    /* non-fatal */
  }
  void mirrorDailyStats(rec);
}

export function getDailyRetention(): RetentionDaily {
  return readRecord();
}

/** Merge a patch into today's record (and mirror it). */
export function patchDailyRetention(patch: Partial<RetentionDaily>): RetentionDaily {
  const next = { ...readRecord(), ...patch, day: utcDay() };
  writeRecord(next);
  return next;
}

export type BumpableField = "sessionCount" | "agenticWorkflows" | "modelSwaps";

/** Increment a numeric counter for today, bounded by maxPerDay. */
export function bumpRetentionCounter(field: BumpableField, maxPerDay = 99): RetentionDaily {
  const rec = readRecord();
  const nextValue = Math.min((rec[field] ?? 0) + 1, maxPerDay);
  return patchDailyRetention({ [field]: nextValue } as Partial<RetentionDaily>);
}

/**
 * Count a chat session toward the daily cadence — at most one per hour and
 * MAX_SESSIONS_PER_DAY per UTC day, so reloads and tab juggling stay honest.
 * Returns the (possibly unchanged) record.
 */
export function markRetentionChatSession(): RetentionDaily {
  const rec = readRecord();
  const now = Date.now();
  if (rec.lastSessionAt && now - rec.lastSessionAt < SESSION_THROTTLE_MS) return rec;
  const bounded = rec.sessionCount >= MAX_SESSIONS_PER_DAY;
  return patchDailyRetention({
    lastSessionAt: now,
    ...(bounded ? {} : { sessionCount: rec.sessionCount + 1 }),
  });
}

// ── Per-UTC-day prompt dismissals ───────────────────────────────────────────

export type RetentionPromptKind = "byok" | "social-proof";

function readDismissals(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(DISMISS_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

/** Silence a retention prompt until the next UTC midnight. */
export function dismissRetentionPromptToday(kind: RetentionPromptKind): void {
  if (typeof window === "undefined") return;
  try {
    const next = { ...readDismissals(), [kind]: utcDay() };
    window.localStorage.setItem(DISMISS_KEY, JSON.stringify(next));
  } catch {
    /* quota — non-fatal */
  }
}

export function isRetentionPromptDismissedToday(kind: RetentionPromptKind): boolean {
  return readDismissals()[kind] === utcDay();
}

// ── Best-effort Firestore mirror (user_streaks — whitelisted per-user) ──────

async function mirrorDailyStats(rec: RetentionDaily): Promise<void> {
  try {
    if (import.meta.env?.MODE === "test") return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const [{ db }, { doc, setDoc }, { getAuth }] = await Promise.all([
      import("@/lib/firebase"),
      import("firebase/firestore"),
      import("firebase/auth"),
    ] as const);
    // Rules: user_streaks rows carry user_id == request.auth.uid — the doc id
    // and the user_id field MUST be the Firebase auth uid, never the local
    // backend id (which the security rules never observe).
    const fbUid = getAuth().currentUser?.uid;
    if (!fbUid) return; // guest/offline — the device copy remains the record
    await setDoc(
      doc(db, "user_streaks", fbUid),
      { user_id: fbUid, ...rec, updatedAt: new Date().toISOString() },
      { merge: true },
    );
  } catch {
    /* mirror is best-effort by design — never surfaces into the UI */
  }
}
