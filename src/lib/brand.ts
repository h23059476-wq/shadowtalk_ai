/**
 * ShadowTalk brand system — one voice everywhere (marketing, chat, SEO, product).
 * Keep claims honest; lead with what we actually ship.
 */

export const BRAND = {
  name: "ShadowTalk",
  fullName: "ShadowTalk AI",
  domain: "shadowtalk-ai.com",
  founder: "Zain",
  /** Memorable mnemonic — same words as tagline; use everywhere */
  mnemonic: "Think AI. Think ShadowTalk.",
  /** Primary brand line — landing hero, manifesto, chat empty state, SEO */
  tagline: "Think AI. Think ShadowTalk.",
  /** Category claim — THE differentiator. One sentence, said the same way
   *  everywhere (hero eyebrow, landing bands, FAQ, docs, SEO, chat). The
   *  offline-first stack makes it true: zero third-party app shell,
   *  resumable on-device model install, on-device WebGPU inference, and a
   *  durable cache that queues offline chats and syncs on reconnect.
   *
   *  Defensibility (landscape scan, Nov 2026): offline AI apps don't sync
   *  (LM Studio device sync = open feature request #2467; ChatterUI WebDAV
   *  merge unshipped), encrypted assistants (Lumo, Confer) are cloud-only,
   *  and local+sync attempts (Locra, Pal Chat, LocalMind) are native apps
   *  or bring-your-own-server — never a browser. The intersection is empty. */
  offlineLine: "The first AI chat in a browser that works offline — and syncs when you're back.",
  offlineSubline:
    "The AI runs on your device. Chats you send with no signal queue up and arrive the moment you're back — no setup, no other servers.",
  shortPitch:
    "Stop juggling AI tabs. ShadowTalk finishes the job—voice & code, deep research, and a desktop app in one workspace.",
  manifesto:
    "AI should execute — not just chat. ShadowTalk turns goals into actions, chains tools, and keeps you in control at every step.",
  /** Landing hero — tagline as headline for maximum recall */
  heroHeadline: ["Don't just get an answer.", "Get it done."],
  heroSubtitle:
    "ShadowTalk turns ideas into actions through agentic workflows.",
  heroBadge: "Free to start · Founder Lifetime for everything · Works without internet",
} as const;

/** Section headlines & subcopy for the home page */
export const LANDING_COPY = {
  manifesto: {
    kicker: "One line. One workspace.",
    title: ["You will forget", "most AI names."],
    body: "Not this one. Think AI. Think ShadowTalk. — finish research, code, voice, and deep work in one flow. No five-tab copy-paste grind.",
    traction: "Join builders who made the name stick and the work leave the chat window.",
  },
  comparison: {
    badge: "Feature-for-feature, honest",
    title: ["They reply.", "We run the playbook."],
    subtitle:
      "Side-by-side on agents, tools, performance, and price — sourced from our docs, not hype. Confirm competitor pricing on their sites before you switch.",
  },
  features: {
    badge: "What you actually get",
    title: ["One workspace.", "Every tool you need."],
    subtitle:
      "Marketplace agents, IDE, research, presentations, and optional on-device models — listed in /docs, shipped in product.",
  },
  pricing: {
    badge: "Free & Founder Lifetime",
    title: ["Free to start.", "Founder Lifetime for the rest."],
    subtitle:
      "Free: instant guest chat with daily shared limits and offline on-device models. Founder Lifetime: one one-time payment unlocks unlimited 16+ provider BYOK at cost, Deep Research, Artifacts & Canvas, 3B/Coder models, the Hybrid Router, Private Mode and the IDE — no subscription.",
  },
  testimonials: {
    badge: "How early users work",
    title: ["No fake quotes.", "Real workflows."],
    subtitle:
      "Founder-led product: try the free tier, read the changelog, send feedback — we publish what ships instead of invented testimonials.",
  },
  community: {
    badge: "Live product, live metrics",
    title: ["Build in public", "with us."],
    subtitle:
      "Community numbers come from real workspace activity when available — plus public status, roadmap in changelog, and direct founder feedback.",
  },
  faq: {
    badge: "Straight answers",
    title: ["Know the product", "before you pay."],
    subtitle:
      "Limits, billing, privacy, and integrations — answered here and in /docs so you can choose ShadowTalk with confidence.",
  },
  founder: {
    line: "Built by Zain Ahmed Fahad Patel — founder obsessed with agentic AI that actually ships.",
  },
} as const;

/** Real traction — sync with productClaims COMMUNITY_METRICS */
export const BRAND_TRACTION = {
  usersLabel: "Loading…",
  dailyLabel: "Loading…",
} as const;

export const BRAND_PILLARS = [
  {
    title: "Think, Plan, Execute",
    description: "Give it a goal. The agent breaks it down into steps, writes the code, and runs it.",
    emoji: "🧠",
  },
  {
    title: "A Real Terminal",
    description: "It doesn't just output bash snippets. It executes them securely in your workspace.",
    emoji: "⌨️",
  },
  {
    title: "Tool Chaining",
    description: "It scrapes the web, reads files, writes code, and analyzes data — all in one continuous flow.",
    emoji: "🔗",
  },
] as const;

/** Rotating hero / chat hooks — memorable, specific */
export const BRAND_HOOKS = [
  "Think AI. Think ShadowTalk.",
  "The first AI chat in a browser that works offline — and syncs when you're back.",
  "Stop juggling tabs — finish the job here.",
  "Chat suggests. ShadowTalk ships.",
  "One workspace. Every tool. Zero tab marathon.",
  "From idea to output — without leaving the workspace.",
  "Try it free — remember the name when generic AI fades.",
  "Premium power without the $200 ChatGPT Pro tax.",
  "Proof in /changelog — not marketing wallpaper.",
] as const;

export const CHAT_WELCOME_LINES = [
  "Think AI. Think ShadowTalk. What are we building today?",
  "Your agentic workspace is live. Give me a goal — I'll plan the steps.",
  "Workspace-ready. Drop a task, research question, or 'run this for me'.",
  "Intelligent tools unlocked. Let's turn intent into output.",
] as const;

export const CHAT_EMPTY_HEADLINE = "What should ShadowTalk execute for you?";

export function pickBrandHook(seed?: number): string {
  const i = seed ?? Math.floor(Math.random() * BRAND_HOOKS.length);
  return BRAND_HOOKS[i % BRAND_HOOKS.length];
}

export function pickChatWelcome(seed?: number): string {
  const i = seed ?? Math.floor(Math.random() * CHAT_WELCOME_LINES.length);
  return CHAT_WELCOME_LINES[i % CHAT_WELCOME_LINES.length];
}
