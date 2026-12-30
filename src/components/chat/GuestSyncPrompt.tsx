import { useEffect, useState } from "react";
import { CloudUpload, Mail, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { backend } from "@/integrations/local/client";
import { useToast } from "@/hooks/use-toast";
import { trackEvent } from "@/lib/ga4";
import { isCrossOriginIsolated } from "@/lib/crossOriginIsolation";

/**
 * Floating guest-upgrade pill — the "One Tap in the corner".
 *
 * Shown only inside the workspace to anonymous (instant-access) users: one
 * click links Google to the CURRENT uid via Firebase account linking, so
 * every chat, key and setting survives the upgrade — no form, no page
 * change, no data loss. Email upgrade routes to /auth, which doubles as the
 * guest upgrade surface (emerald banner + linking form).
 *
 * Dismiss is remembered per install; the pill also auto-hides offline
 * (linking needs the network) and once the user is no longer anonymous.
 */
const DISMISS_FLAG = "shadowtalk_guest_sync_dismissed_v1";

export default function GuestSyncPrompt({ isAnonymous }: { isAnonymous: boolean }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [dismissed, setDismissed] = useState(true); // SSR/first-paint safe
  const [linking, setLinking] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_FLAG) === "1");
    } catch {
      setDismissed(true); // storage unavailable — stay out of the way
    }
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!isAnonymous || dismissed || offline) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_FLAG, "1");
    } catch {
      /* non-fatal */
    }
  };

  const goToUpgradePage = () => {
    // Full document navigation when cross-origin isolated (/chatbot sets
    // COOP: same-origin for multi-threaded wllama WASM), so /auth loads with
    // popup-friendly COOP: same-origin-allow-popups and Google OAuth works.
    if (isCrossOriginIsolated()) {
      window.location.assign("/auth?flow=upgrade");
      return;
    }
    navigate("/auth?flow=upgrade");
  };

  const linkGoogle = async () => {
    // GA4 (privacy-safe: no params) — sync intent clicked.
    trackEvent("sync_or_export_clicked");
    if (isCrossOriginIsolated()) {
      window.location.assign("/auth?flow=upgrade");
      return;
    }
    setLinking(true);
    try {
      const { data, error } = await backend.auth.linkIdentity({ provider: "google" });
      if (error) throw error;
      if (data?.switchedToExistingAccount) {
        // This Google login already owns a ShadowTalk account — reload so
        // AuthProvider re-initializes with the switched session.
        toast({
          title: "Welcome back",
          description: "Signed in to your existing Google account. Guest chats stay on this device.",
        });
        window.location.reload();
        return;
      }
      toast({
        title: "Sync enabled",
        description: "Google is linked to your account — every chat and key stays with you.",
      });
      // uid unchanged → AuthProvider hydrates in place; isAnonymous flips
      // false and this pill disappears on its own.
    } catch (err: any) {
      const code: string = err?.code || err?.message || "";
      if (code.includes("popup") || code.includes("cancelled")) {
        // User closed the popup — not an error worth a red toast.
      } else {
        toast({
          title: "Couldn't link Google",
          description: "Try again in a moment, or use email instead.",
          variant: "destructive",
        });
      }
    } finally {
      setLinking(false);
    }
  };

  return (
    <div
      role="complementary"
      aria-label="Upgrade guest account"
      className="fixed bottom-4 left-4 z-40 hidden sm:flex items-center gap-2 rounded-full border border-emerald-400/25 bg-card/90 backdrop-blur-md pl-3 pr-1.5 py-1.5 shadow-lg shadow-emerald-500/5"
    >
      <CloudUpload className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
      <span className="text-[11px] text-muted-foreground whitespace-nowrap">
        Free account ready —
        <span className="text-foreground font-medium"> sync it?</span>
      </span>
      <button
        type="button"
        onClick={linkGoogle}
        disabled={linking}
        className="rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition-colors disabled:opacity-50 cursor-pointer"
      >
        {linking ? "Linking…" : "Google"}
      </button>
      <button
        type="button"
        onClick={() => {
          // GA4 (privacy-safe: no params) — email-link intent clicked.
          trackEvent("sync_or_export_clicked");
          goToUpgradePage();
        }}
        aria-label="Link with email instead"
        className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
        title="Link with email"
      >
        <Mail className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss sync prompt"
        className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
