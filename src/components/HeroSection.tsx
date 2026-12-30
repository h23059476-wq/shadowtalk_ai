import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Cloud,
  Cpu,
  Key,
  MessageCircle,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import { usePlatformMetrics } from "@/hooks/usePlatformMetrics";
import { formatTractionDaily, formatTractionUsers } from "@/lib/formatMetrics";
import { trackShadowTalkEvent } from "@/lib/analyticsEventTracker";
import { enterChatbotInstantly } from "@/lib/instantAccess";
import { stagePromptPrefill } from "@/lib/promptPrefill";

const VERIFIED_GUIDE_LINKS = [
  { label: "Offline AI Chat", to: "/offline-ai-chat" },
  { label: "AI for Students", to: "/ai-chat-for-students" },
  { label: "Prompt Library", to: "/prompt-library" },
  { label: "Compare", to: "/compare" },
] as const;

const TRUST_BADGES = [
  { icon: WifiOff, label: "Offline on-device" },
  { icon: Key, label: "Zero-proxy BYOK" },
  { icon: Sparkles, label: "No signup required" },
] as const;

const HeroSection = () => {
  const navigate = useNavigate();
  const [heroPrompt, setHeroPrompt] = useState("");
  const metrics = usePlatformMetrics();

  const handleHeroPromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = heroPrompt.trim();
    trackShadowTalkEvent("cta_clicked", { cta_name: "hero_inline_prompt" });
    if (trimmed) stagePromptPrefill(trimmed);
    enterChatbotInstantly(navigate, "/chatbot");
  };

  return (
    <section className="shadowtalk-hero neural-bg relative min-h-[100dvh] flex items-center justify-center overflow-hidden">
      <div className="absolute inset-0 bg-grid-dense opacity-20 z-[2]" aria-hidden />
      <div
        className="absolute top-1/4 left-1/4 w-[360px] h-[360px] blur-[60px] bg-primary/15 rounded-full z-[2] pointer-events-none"
        aria-hidden
        data-decorative="ambient"
      />
      <div
        className="absolute bottom-1/4 right-1/4 w-[280px] h-[280px] blur-[50px] bg-secondary/10 rounded-full z-[2] pointer-events-none"
        aria-hidden
        data-decorative="ambient"
      />

      <div className="container mx-auto px-4 sm:px-6 text-center relative z-10 pt-24 sm:pt-28 pb-14">
        <div className="max-w-4xl mx-auto">
          {/* 1. Eyebrow — canonical offline category claim */}
          <div className="inline-flex items-center justify-center gap-2 glass-subtle rounded-full px-4 py-1.5 mb-6 max-w-[95vw] border-primary/30">
            <WifiOff className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="text-xs sm:text-sm font-medium tracking-wide text-foreground">
              The first AI chat in a browser that works offline — and syncs when you're back
            </span>
          </div>

          {/* 2. Headline + crisp 1-line subtitle separating Offline vs BYOK Cloud */}
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold mb-4 leading-[1.1] tracking-tight">
            <span className="gradient-text inline-block">{BRAND.heroHeadline[0]}</span>{" "}
            <br className="hidden sm:block" />
            <span className="gradient-text inline-block">{BRAND.heroHeadline[1]}</span>
          </h1>

          <p className="text-sm sm:text-base text-muted-foreground mb-7 max-w-2xl mx-auto leading-relaxed">
            Run <span className="text-foreground font-medium">Shadow-Core-1.7B offline on CPU</span> (via wllama, no WebGPU needed) — or switch to{" "}
            <span className="text-foreground font-medium">zero-proxy BYOK cloud</span> across 16+ providers.
          </p>

          {/* 3. Inline prompt bar + 1 secondary link */}
          <form
            onSubmit={handleHeroPromptSubmit}
            className="w-full max-w-2xl mx-auto"
            aria-label="Start chatting instantly"
          >
            <div className="flex items-center gap-2 rounded-2xl border border-primary/35 bg-card/85 backdrop-blur-md p-1.5 pl-4 shadow-lg focus-within:border-primary/70 transition-colors">
              <MessageCircle className="h-4 w-4 text-primary shrink-0" />
              <input
                type="text"
                value={heroPrompt}
                onChange={(e) => setHeroPrompt(e.target.value)}
                placeholder="Ask anything — jump straight into ShadowTalk chat..."
                aria-label="Ask anything to start chatting"
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none py-2.5"
              />
              <Button
                type="submit"
                size="sm"
                className="shrink-0 rounded-xl bg-gradient-to-r from-primary to-cyan-500 hover:from-primary/90 hover:to-cyan-500/90 text-white px-4 py-2 gap-1.5"
              >
                Chat now
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </form>

          <div className="mt-3.5 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <span>Prefer your own OpenAI, Claude, Gemini, or Groq key?</span>
            <button
              type="button"
              onClick={() => {
                trackShadowTalkEvent("cta_clicked", { cta_name: "connect_api_key_byok" });
                enterChatbotInstantly(navigate, "/chatbot?byok=true&view=settings");
              }}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              <Key className="h-3 w-3" />
              Connect API key
            </button>
          </div>

          {/* 4. Lightweight workspace preview */}
          <div
            className="mt-9 max-w-3xl mx-auto rounded-2xl border border-border/70 bg-card/75 backdrop-blur-xl shadow-2xl overflow-hidden text-left"
            aria-label="ShadowTalk workspace preview"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 bg-background/50">
              <div className="flex items-center gap-2 min-w-0">
                <Cpu className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-foreground truncate">Shadow-Core-1.7B</span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-500 shrink-0">
                  Works offline
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-medium text-sky-400 shrink-0">
                <Cloud className="h-3 w-3" />
                Zero-proxy BYOK ready
              </div>
            </div>
            <div className="p-4 sm:p-5 space-y-3.5">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-cyan-500/90 px-3.5 py-2 text-xs sm:text-sm text-white font-medium">
                  Chart Q1–Q4 signups: 120, 185, 240, 310.
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">
                    Here&apos;s your quarterly growth chart — generated locally on your device.
                  </p>
                  <div className="grid grid-cols-4 gap-2 items-end h-16 rounded-xl border border-border/50 bg-background/40 px-3 pb-2 pt-3">
                    {[
                      { label: "Q1", h: "h-5", val: "120" },
                      { label: "Q2", h: "h-7", val: "185" },
                      { label: "Q3", h: "h-9", val: "240" },
                      { label: "Q4", h: "h-11", val: "310" },
                    ].map((bar) => (
                      <div key={bar.label} className="flex flex-col items-center gap-1">
                        <div className={`w-full max-w-[36px] rounded-t-md bg-gradient-to-t from-primary/60 to-cyan-400 ${bar.h}`} />
                        <span className="text-[9px] text-muted-foreground font-mono">
                          {bar.label} · {bar.val}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Concise trust badges (3 max) */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            {TRUST_BADGES.map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="inline-flex items-center gap-1.5 glass-subtle rounded-full px-3.5 py-1.5 text-xs font-medium text-foreground/85 border-border/60"
              >
                <Icon className="h-3.5 w-3.5 text-primary" />
                {label}
              </div>
            ))}
          </div>

          {/* Render live traction only once loaded — no flash */}
          {!metrics.isLoading && metrics.totalUsers > 0 && (
            <p className="mt-4 text-xs text-muted-foreground/80">
              {formatTractionUsers(metrics.totalUsers)} · {formatTractionDaily(metrics.dailyActiveUsers)}
            </p>
          )}

          {/* Verified high-engagement internal routes */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {VERIFIED_GUIDE_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
