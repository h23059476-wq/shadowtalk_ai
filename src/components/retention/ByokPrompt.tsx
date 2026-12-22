import { useEffect, useState } from "react";
import { KeyRound, X } from "lucide-react";
import { trackShadowTalkEvent } from "@/lib/analyticsEventTracker";
import {
  AGENTIC_BYOK_TRIGGER,
  BYOK_PROMPT_SESSIONS,
  dismissRetentionPromptToday,
  isRetentionPromptDismissedToday,
} from "@/lib/retention/dailyStats";

interface ByokPromptProps {
  /** Chat sessions counted today (throttled in dailyStats). */
  sessionCount: number;
  /** Completed agentic workflows today (early trigger at 3). */
  agenticWorkflows: number;
  /** Opens the existing BYOK dialog on the chat page. */
  onOpenByok: () => void;
}

/**
 * Retention loop — the BYOK prestige prompt.
 *
 * Surfaces from the 5th chat session of the day, or early once 3 agentic
 * workflows completed; never for users who already added a key; at most once
 * per UTC day after a dismissal. Free-tier copy by design: BYOK is free and
 * there is no upgrade to sell (Free Access Transition — "Upgrade buttons
 * removed").
 */
export function ByokPrompt({ sessionCount, agenticWorkflows, onOpenByok }: ByokPromptProps) {
  const [dismissed, setDismissed] = useState(() => isRetentionPromptDismissedToday("byok"));
  const [hasKey, setHasKey] = useState(true); // assume yes until probed — avoids a flash

  // Probe for an existing key lazily (keeps firebase/byok out of the initial
  // chat bundle). Re-checks as the day's activity changes and whenever the
  // parent re-renders around the BYOK dialog (new onOpenByok identity), so a
  // freshly added key retires the banner on dialog close.
  useEffect(() => {
    let cancelled = false;
    void import("@/lib/byok")
      .then((m) => {
        if (!cancelled) setHasKey(!!m.getByokConfig()?.apiKey);
      })
      .catch(() => {
        /* probe failure keeps the banner hidden (hasKey stays true) */
      });
    return () => {
      cancelled = true;
    };
  }, [sessionCount, agenticWorkflows, onOpenByok]);

  if (dismissed || hasKey) return null;
  if (sessionCount < BYOK_PROMPT_SESSIONS && agenticWorkflows < AGENTIC_BYOK_TRIGGER) return null;

  return (
    <div className="fixed top-16 right-4 z-40 max-w-xs" role="status">
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-gray-900/95 px-3.5 py-3 text-sm text-white shadow-xl backdrop-blur">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div className="flex-1">
          <p className="leading-snug">
            Bring your own API key — faster cloud models and unlimited chats, still free.
          </p>
          <button
            type="button"
            className="mt-1.5 text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
            onClick={() => {
              void trackShadowTalkEvent("byok_prompt_clicked", {});
              onOpenByok();
            }}
          >
            Add key
          </button>
        </div>
        <button
          type="button"
          aria-label="Dismiss for today"
          className="text-slate-400 hover:text-white"
          onClick={() => {
            dismissRetentionPromptToday("byok");
            setDismissed(true);
          }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export default ByokPrompt;
