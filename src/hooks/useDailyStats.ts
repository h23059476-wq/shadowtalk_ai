/**
 * useDailyStats — live view of today's retention record.
 *
 * Re-renders whenever any retention loop bumps the store (custom event from
 * dailyStats) or another tab writes it (storage event). Reads are cheap —
 * the record is one small JSON blob in localStorage.
 */
import { useEffect, useState } from "react";
import {
  getDailyRetention,
  RETENTION_UPDATED_EVENT,
  type RetentionDaily,
} from "@/lib/retention/dailyStats";

export function useRetentionSnapshot(): RetentionDaily {
  const [stats, setStats] = useState<RetentionDaily>(() => getDailyRetention());
  useEffect(() => {
    const refresh = () => setStats(getDailyRetention());
    window.addEventListener(RETENTION_UPDATED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(RETENTION_UPDATED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return stats;
}
