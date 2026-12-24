import { Link } from "react-router-dom";
import { Info } from "lucide-react";
import { trackFounderBeginCheckout } from "@/lib/ga4Commerce";

type FreeTierLimitsStripProps = {
  className?: string;
  showUpgradeLink?: boolean;
};

/** Free access strip — ShadowTalk AI is free, BYOK for AI usage. */
export function FreeTierLimitsStrip({ className = "", showUpgradeLink = true }: FreeTierLimitsStripProps) {
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 rounded-xl border border-border/50 bg-muted/20 px-4 py-3 text-xs sm:text-sm text-muted-foreground ${className}`}
      role="note"
    >
      <div className="flex items-start gap-2 min-w-0">
        <Info className="h-4 w-4 shrink-0 text-primary mt-0.5" aria-hidden />
        <div className="min-w-0">
          <p className="text-foreground/90 font-medium">Free to start — Founder Lifetime for the full stack</p>
          <p>
            Guest chat works instantly with daily shared limits, and the
            on-device model (Shadow-Core-1.7B) runs offline in your browser —
            no WebGPU needed. One one-time Founder Lifetime payment unlocks
            unlimited BYOK, Deep Research, Artifacts & Canvas, Private Mode and
            the IDE.
          </p>
        </div>
      </div>
      {showUpgradeLink && (
        <Link
          to="/pricing"
          onClick={() => trackFounderBeginCheckout("free_tier_strip")}
          className="shrink-0 text-primary font-medium hover:underline sm:ml-auto"
        >
          Compare Free & Founder Lifetime →
        </Link>
      )}
    </div>
  );
}

export default FreeTierLimitsStrip;
