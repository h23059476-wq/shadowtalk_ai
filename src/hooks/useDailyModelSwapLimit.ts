/**
 * useDailyModelSwapLimit — retention loop: the once-a-day model switch.
 *
 * Wraps the chat header's model-switch actions: enforces the daily limit
 * (one switch per UTC day), records completed swaps in today's retention
 * stats (device-local + user_streaks mirror) and tracks the funnel events
 * (model_swapped / model_swap_limited). A failed activation never consumes
 * the daily switch.
 */
import { useCallback, useEffect, useState } from "react";
import { trackShadowTalkEvent } from "@/lib/analyticsEventTracker";
import {
  bumpRetentionCounter,
  DAILY_MODEL_SWAPS_LIMIT,
  getDailyRetention,
  RETENTION_UPDATED_EVENT,
} from "@/lib/retention/dailyStats";

export type ModelSwapResult = "ok" | "limit-reached" | "failed";

export function useDailyModelSwapLimit() {
  const [swaps, setSwaps] = useState(() => getDailyRetention().modelSwaps);

  useEffect(() => {
    const refresh = () => setSwaps(getDailyRetention().modelSwaps);
    window.addEventListener(RETENTION_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(RETENTION_UPDATED_EVENT, refresh);
  }, []);

  /**
   * Attempt a model swap. `run` performs the actual switch and resolves
   * true on success. Returns "ok" (swap consumed + tracked),
   * "limit-reached" (caller shows the come-back-tomorrow toast) or
   * "failed" (the switch itself errored — caller shows its usual failure
   * toast; the daily switch is NOT consumed).
   */
  const trySwap = useCallback(
    async (
      run: () => Promise<boolean>,
      fromModel: string,
      toModel: string,
    ): Promise<ModelSwapResult> => {
      const used = getDailyRetention().modelSwaps;
      if (used >= DAILY_MODEL_SWAPS_LIMIT) {
        void trackShadowTalkEvent("model_swap_limited", {
          from_model: fromModel,
          to_model: toModel,
        });
        return "limit-reached";
      }
      let ok = false;
      try {
        ok = await run();
      } catch {
        ok = false;
      }
      if (!ok) return "failed";
      bumpRetentionCounter("modelSwaps", DAILY_MODEL_SWAPS_LIMIT);
      void trackShadowTalkEvent("model_swapped", {
        from_model: fromModel,
        to_model: toModel,
      });
      return "ok";
    },
    [],
  );

  return { swaps, limit: DAILY_MODEL_SWAPS_LIMIT, trySwap };
}
