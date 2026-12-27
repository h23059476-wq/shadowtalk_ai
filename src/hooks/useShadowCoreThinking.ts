/**
 * React binding for the Shadow-Core thinking toggle (see
 * `src/lib/shadowCoreThinking.ts`). Re-renders subscribers whenever the
 * preference changes — the composer pill uses it to flip between
 * "Fast" and "Thinking".
 */
import { useEffect, useState } from "react";
import { isShadowCoreThinkingEnabled, setShadowCoreThinkingEnabled, subscribeShadowCoreThinking } from "@/lib/shadowCoreThinking";

export function useShadowCoreThinking(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabled] = useState(isShadowCoreThinkingEnabled());

  useEffect(() => {
    // Sync across components that mounted before a toggle elsewhere.
    setEnabled(isShadowCoreThinkingEnabled());
    return subscribeShadowCoreThinking(setEnabled);
  }, []);

  const toggle = (next: boolean) => {
    // Optimistic local state is enough — the module notifies all
    // subscribers anyway, but setting immediately keeps the pill snappy.
    setEnabled(next);
    setShadowCoreThinkingEnabled(next);
  };

  return [enabled, toggle];
}
