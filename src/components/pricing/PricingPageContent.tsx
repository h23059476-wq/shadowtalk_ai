import { Link } from "react-router-dom";
import { KeyRound, ShieldCheck, Wallet, Gauge, Sparkles, Lock, Crown, WifiOff } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import PricingHero from "@/components/pricing/PricingHero";
import FreeTierLimitsStrip from "@/components/growth/FreeTierLimitsStrip";

/** What the FREE tier covers — no signup, no card. */
const FREE_TIER_FACTS = [
  {
    icon: Wallet,
    title: "Instant guest chat",
    body: "No signup — open the workspace and your first answer streams in seconds via the shared free gateway. Daily shared limits reset at midnight UTC.",
  },
  {
    icon: WifiOff,
    title: "On-device model (Shadow-Core-1.7B)",
    body: "One tuned model runs fully offline in your browser on CPU — chats never leave the machine, no WebGPU required. Progress checkpoints survive a lost connection via resumable downloads.",
  },
  {
    icon: Gauge,
    title: "Honest, visible limits",
    body: "The shared free tier is capped per day so it stays fast and free for everyone. Heavy tasks escalate gracefully or wait for the next reset.",
  },
  {
    icon: Lock,
    title: "Your keys stay yours",
    body: "API keys are encrypted before storage and are never shared, pooled, or used to serve other users. BYOK accounts never touch the shared key pool.",
  },
];

/** What FOUNDER LIFETIME adds — one payment, no subscription. */
const FOUNDER_TIER_FACTS = [
  {
    icon: Crown,
    title: "Unlimited 16+ provider BYOK",
    body: "Browser-direct connections to 16+ providers at cost — no ShadowTalk proxy, no markup, no rate card. Deep Research and the Hybrid Router included.",
  },
  {
    icon: Sparkles,
    title: "Artifacts & Canvas",
    body: "The side-docked Artifacts/Canvas viewer for code, documents and charts — creation surfaces that pair with the on-device model or any BYOK provider.",
  },
  {
    icon: ShieldCheck,
    title: "Private Mode + Stealth Kill Switch",
    body: "AES-256-GCM end-to-end encryption with an encrypt-or-null storage contract, and a one-tap Kill Switch that hides the workspace and wipes local traces.",
  },
  {
    icon: KeyRound,
    title: "Agentic IDE & unlimited Workspaces",
    body: "The in-browser agentic /ide studio with the agent panel and template picker, unlimited Workspaces, and Shadow Memory that persists across sessions.",
  },
];

const PricingPageContent = () => {
  return (
    <>
      <PricingHero />
      <div className="container mx-auto px-4 max-w-3xl mb-10">
        <FreeTierLimitsStrip className="mb-10" showUpgradeLink={false} />

        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Wallet className="h-5 w-5 text-primary" aria-hidden /> Free — start in seconds
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {FREE_TIER_FACTS.map((fact) => (
            <Card key={fact.title} className="border-border/60">
              <CardContent className="p-5">
                <fact.icon className="h-5 w-5 text-primary mb-3" aria-hidden />
                <h3 className="text-sm font-semibold mb-1.5">{fact.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{fact.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <h2 className="text-lg font-semibold mt-12 mb-4 flex items-center gap-2">
          <Crown className="h-5 w-5 text-primary" aria-hidden /> Founder Lifetime — one payment, everything unlocked
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {FOUNDER_TIER_FACTS.map((fact) => (
            <Card key={fact.title} className="border-primary/30">
              <CardContent className="p-5">
                <fact.icon className="h-5 w-5 text-primary mb-3" aria-hidden />
                <h3 className="text-sm font-semibold mb-1.5">{fact.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{fact.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <p className="text-center text-sm text-muted-foreground mt-10">
          Questions? See the <Link to="/faq" className="text-primary hover:underline">FAQ</Link> or{" "}
          <Link to="/docs" className="text-primary hover:underline">documentation</Link>.
        </p>
      </div>
    </>
  );
};

export default PricingPageContent;
