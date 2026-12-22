import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { trackShadowTalkEvent } from "@/lib/analyticsEventTracker";
import {
  dismissRetentionPromptToday,
  getDailyRetention,
  isRetentionPromptDismissedToday,
  patchDailyRetention,
} from "@/lib/retention/dailyStats";

/** Permanent no-thanks (consent must be respected across days too). */
const OPT_OUT_KEY = "shadowtalk_social_proof_optout";
/** Public aggregate maintained by the analytics job — never a client guess. */
const PUBLIC_STATS_DOC: { col: string; id: string } = { col: "publicStats", id: "summary" };

/**
 * Retention loop — opt-in social proof.
 *
 * Rules (per the retention spec):
 * - Consent first: only users who completed a session today are ever asked,
 *   a "No thanks" is remembered permanently, and the line shows at most once
 *   per UTC day (socialProofShown flag in the daily stats doc).
 * - Honest number: the count is read from the publicStats/summary Firestore
 *   doc (offlineActiveUsers7d, populated from the first-party analytics
 *   pipeline). When the doc is missing the line renders nothing — it never
 *   invents a number.
 * - Privacy: aggregated count only, no user-identifiable data.
 */
export function SocialProof({ sessionCount }: { sessionCount: number }) {
  const [optIn, setOptIn] = useState<boolean | undefined>(
    () => getDailyRetention().socialProofOptIn,
  );
  const [count, setCount] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(() => isRetentionPromptDismissedToday("social-proof"));
  const shownTrackedRef = useRef(false);
  const optOutRef = useRef<boolean>(
    typeof window !== "undefined" && window.localStorage.getItem(OPT_OUT_KEY) === "1",
  );

  // Fetch the aggregated count only after opt-in.
  useEffect(() => {
    if (!optIn || count !== null) return;
    let cancelled = false;
    void (async () => {
      try {
        const [{ db }, { doc, getDoc }] = await Promise.all([
          import("@/lib/firebase"),
          import("firebase/firestore"),
        ] as const);
        const snap = await getDoc(doc(db, PUBLIC_STATS_DOC.col, PUBLIC_STATS_DOC.id));
        const value = snap.data()?.offlineActiveUsers7d;
        if (!cancelled && typeof value === "number" && value > 0) {
          setCount(Math.round(value));
        }
      } catch {
        /* silent — the line simply stays hidden */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [optIn, count]);

  // Once-per-day display guard (flag lives in the DAILY doc, so it resets at
  // midnight UTC and the consent question can come back the next day).
  useEffect(() => {
    if (optIn && count !== null && !getDailyRetention().socialProofShown) {
      patchDailyRetention({ socialProofShown: true });
    }
  }, [optIn, count]);

  if (optOutRef.current || dismissed) return null;

  // Consent question — only after the user completed a session today.
  if (optIn === undefined) {
    if (sessionCount < 1) return null;
    return (
      <div className="flex items-center justify-center gap-2 px-3 pt-1 pb-2 text-[11px] text-slate-500">
        <span>See how many people are chatting offline right now?</span>
        <button
          type="button"
          className="font-semibold text-slate-400 underline underline-offset-2 hover:text-slate-300"
          onClick={() => {
            patchDailyRetention({ socialProofOptIn: true });
            setOptIn(true);
          }}
        >
          Show
        </button>
        <button
          type="button"
          className="font-semibold text-slate-400 underline underline-offset-2 hover:text-slate-300"
          onClick={() => {
            try {
              window.localStorage.setItem(OPT_OUT_KEY, "1");
            } catch {
              /* quota — the daily dismissal still applies */
            }
            optOutRef.current = true;
            dismissRetentionPromptToday("social-proof");
            setDismissed(true);
          }}
        >
          No thanks
        </button>
      </div>
    );
  }

  if (!optIn || count === null) return null;

  if (!shownTrackedRef.current) {
    shownTrackedRef.current = true;
    void trackShadowTalkEvent("social_proof_shown", { count });
  }

  return (
    <div className="flex items-center justify-center gap-1.5 px-3 pt-1 pb-2 text-[11px] text-slate-500">
      <span>{count.toLocaleString()} people are using ShadowTalk offline right now</span>
      <button
        type="button"
        aria-label="Dismiss for today"
        className="text-slate-600 hover:text-slate-400"
        onClick={() => {
          dismissRetentionPromptToday("social-proof");
          setDismissed(true);
        }}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

export default SocialProof;
