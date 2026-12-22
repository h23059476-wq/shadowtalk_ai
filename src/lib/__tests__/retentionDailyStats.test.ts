/**
 * Retention engine unit tests — the device-local daily stats store.
 *
 * Covers the spec's daily flows: session counting with the hourly throttle,
 * UTC-day rollover (stats reset at midnight), counter caps, prompt
 * dismissals, and the social-proof consent tri-state. The Firestore mirror
 * is skipped under vitest (MODE === "test").
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const DAY = "2026-12-23";
const NEXT_DAY = "2026-12-24";

function mockClock(iso: string) {
  vi.setSystemTime(new Date(`${iso}T12:00:00.000Z`));
}

describe("retention dailyStats", () => {
  let dailyStats: typeof import("@/lib/retention/dailyStats");

  beforeEach(async () => {
    vi.useFakeTimers();
    mockClock(DAY);
    window.localStorage.clear();
    vi.resetModules();
    dailyStats = await import("@/lib/retention/dailyStats");
  });

  it("starts a fresh record for a new day", () => {
    const rec = dailyStats.getDailyRetention();
    expect(rec.day).toBe(DAY);
    expect(rec.sessionCount).toBe(0);
    expect(rec.agenticWorkflows).toBe(0);
    expect(rec.modelSwaps).toBe(0);
  });

  it("counts the first chat session, then throttles within the hour", () => {
    const first = dailyStats.markRetentionChatSession();
    expect(first.sessionCount).toBe(1);

    // Immediate re-mark (page refresh / remount) must NOT inflate.
    const second = dailyStats.markRetentionChatSession();
    expect(second.sessionCount).toBe(1);

    // Past the throttle window → the next session counts.
    mockClock(DAY);
    vi.setSystemTime(new Date(`${DAY}T13:30:00.000Z`));
    const third = dailyStats.markRetentionChatSession();
    expect(third.sessionCount).toBe(2);
  });

  it("caps sessions at MAX_SESSIONS_PER_DAY", () => {
    // Start at 00:30 UTC so all 15 iterations (61 min apart) stay inside the
    // same UTC day — crossing midnight is covered by the rollover test.
    const start = new Date(`${DAY}T00:30:00.000Z`).getTime();
    let rec = dailyStats.getDailyRetention();
    for (let i = 0; i < dailyStats.MAX_SESSIONS_PER_DAY + 3; i++) {
      vi.setSystemTime(start + i * 61 * 60 * 1000);
      rec = dailyStats.markRetentionChatSession();
    }
    expect(rec.sessionCount).toBe(dailyStats.MAX_SESSIONS_PER_DAY);
  });

  it("resets every counter at midnight UTC", () => {
    dailyStats.bumpRetentionCounter("agenticWorkflows");
    dailyStats.bumpRetentionCounter("modelSwaps", dailyStats.DAILY_MODEL_SWAPS_LIMIT);
    dailyStats.markRetentionChatSession();

    mockClock(NEXT_DAY);
    const rec = dailyStats.getDailyRetention();
    expect(rec.day).toBe(NEXT_DAY);
    expect(rec.sessionCount).toBe(0);
    expect(rec.agenticWorkflows).toBe(0);
    expect(rec.modelSwaps).toBe(0);
  });

  it("bounds counters at maxPerDay (model swap = 1 per day)", () => {
    dailyStats.bumpRetentionCounter("modelSwaps", dailyStats.DAILY_MODEL_SWAPS_LIMIT);
    const rec = dailyStats.bumpRetentionCounter("modelSwaps", dailyStats.DAILY_MODEL_SWAPS_LIMIT);
    expect(rec.modelSwaps).toBe(1);
  });

  it("silences a prompt for the rest of the day only", () => {
    expect(dailyStats.isRetentionPromptDismissedToday("byok")).toBe(false);
    dailyStats.dismissRetentionPromptToday("byok");
    expect(dailyStats.isRetentionPromptDismissedToday("byok")).toBe(true);

    // Next UTC day the prompt may return.
    mockClock(NEXT_DAY);
    expect(dailyStats.isRetentionPromptDismissedToday("byok")).toBe(false);
  });

  it("keeps the social-proof consent tri-state in the daily doc", () => {
    expect(dailyStats.getDailyRetention().socialProofOptIn).toBeUndefined();
    dailyStats.patchDailyRetention({ socialProofOptIn: true });
    expect(dailyStats.getDailyRetention().socialProofOptIn).toBe(true);
    dailyStats.patchDailyRetention({ socialProofShown: true });
    expect(dailyStats.getDailyRetention().socialProofShown).toBe(true);

    // Consent itself is daily-scoped: an unanswered question returns tomorrow.
    mockClock(NEXT_DAY);
    expect(dailyStats.getDailyRetention().socialProofOptIn).toBeUndefined();
  });

  it("notifies subscribers on every write", () => {
    const listener = vi.fn();
    window.addEventListener(dailyStats.RETENTION_UPDATED_EVENT, listener);
    dailyStats.markRetentionChatSession();
    expect(listener).toHaveBeenCalled();
    window.removeEventListener(dailyStats.RETENTION_UPDATED_EVENT, listener);
  });
});
