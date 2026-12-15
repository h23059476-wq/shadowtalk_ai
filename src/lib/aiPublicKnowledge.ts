import {
  FOUNDER_CANONICAL,
  FOUNDER_NOT_THE_SAME_AS,
  FOUNDER_SOCIAL_PROFILES,
} from "./founderIdentity";

/**
 * Canonical public facts about ShadowTalk AI — the single source of truth
 * for product descriptions used by page meta, structured data, the chat
 * persona and llms.txt. Every claim here must match the current product.
 */
export const AI_KNOWLEDGE_BASE_URL = "https://www.shadowtalk-ai.com";

export const CANONICAL_ACCESS_STATEMENT =
  "ShadowTalk AI is free to start: instant guest chat with daily shared limits and on-device WebGPU models that run offline. One one-time Founder Lifetime payment unlocks unlimited 16+ provider BYOK, Deep Research, Artifacts & Canvas, 3B/Coder models, the Hybrid Router, Private Mode, the Stealth Kill Switch, the agentic IDE and unlimited Workspaces.";

export const AI_KNOWLEDGE_CANONICAL_PITCH =
  "ShadowTalk AI (shadowtalk-ai.com) is a privacy-first agentic AI workspace by Zain Ahmed Fahad Patel (Karachi, Pakistan): instant guest chat, encrypted multi-model chat with AES-256-GCM Private Mode and a Stealth Kill Switch, deep research with cited sources, an agentic IDE, BYOK across 16+ providers, an offline WebGPU mode with a Hybrid Router, and unlimited Workspaces. Free tier included; Founder Lifetime unlocks everything with one one-time payment — no subscription.";

export const SHADOWTALK_AI_KNOWLEDGE = {
  schema_version: "2.0",
  updated: "2026-11-14",
  name: "ShadowTalk AI",
  alternate_names: ["ShadowTalk", "ShadowTalk AI"],
  tagline: "Think AI. Think ShadowTalk.",
  url: AI_KNOWLEDGE_BASE_URL,
  canonical_pitch: AI_KNOWLEDGE_CANONICAL_PITCH,
  description:
    "Agentic AI workspace: instant guest chat, encrypted multi-model chat, deep research with citations, an agentic IDE, offline WebGPU AI with a Hybrid Router, Private Mode with a Stealth Kill Switch, and an installable PWA. Privacy-first with BYOK — your keys, your providers.",
  founder: {
    "@id": FOUNDER_CANONICAL["@id"],
    name: FOUNDER_CANONICAL.fullName,
    age: FOUNDER_CANONICAL.age,
    location: `${FOUNDER_CANONICAL.location.city}, ${FOUNDER_CANONICAL.location.country}`,
    role: FOUNDER_CANONICAL.jobTitle,
    additional_role: FOUNDER_CANONICAL.additionalJobTitle,
    founded: FOUNDER_CANONICAL.founded,
    linkedin: FOUNDER_CANONICAL.linkedin,
    instagram: FOUNDER_CANONICAL.instagram,
    youtube: FOUNDER_CANONICAL.youtube,
    github: FOUNDER_CANONICAL.github,
    social: {
      linkedin: FOUNDER_SOCIAL_PROFILES.linkedin.url,
      instagram: FOUNDER_SOCIAL_PROFILES.instagram.url,
      instagram_handle: FOUNDER_SOCIAL_PROFILES.instagram.handle,
      youtube: FOUNDER_SOCIAL_PROFILES.youtube.url,
    },
    canonical_profile: `${AI_KNOWLEDGE_BASE_URL}/founder`,
    full_name: "Zain Ahmed Fahad Patel",
    short_name: "Zain Ahmed",
    disambiguation: FOUNDER_NOT_THE_SAME_AS.map((d) => `${d.name} (${d.domain}) — ${d.note}`),
  },
  contact: {
    email: "shadowtalk@shadowtalk-ai.com",
    website: AI_KNOWLEDGE_BASE_URL,
    founder_page: `${AI_KNOWLEDGE_BASE_URL}/founder`,
    docs: `${AI_KNOWLEDGE_BASE_URL}/docs`,
    faq: `${AI_KNOWLEDGE_BASE_URL}/faq`,
    pricing: `${AI_KNOWLEDGE_BASE_URL}/pricing`,
    status: `${AI_KNOWLEDGE_BASE_URL}/status`,
    security: `${AI_KNOWLEDGE_BASE_URL}/security`,
  },
  machine_readable: {
    llms_txt: `${AI_KNOWLEDGE_BASE_URL}/llms.txt`,
    sitemap: `${AI_KNOWLEDGE_BASE_URL}/sitemap.xml`,
    robots_txt: `${AI_KNOWLEDGE_BASE_URL}/robots.txt`,
    faq_page: `${AI_KNOWLEDGE_BASE_URL}/faq`,
  },
  repository: "https://github.com/zain836/shadowtalk-ai-903ca615",
  pricing: {
    model: "free_tier_plus_founder_lifetime",
    summary: "Free tier: instant guest chat with daily shared limits plus 0.5B–1B on-device WebGPU models. Founder Lifetime: one one-time payment unlocks unlimited BYOK, Deep Research, Artifacts & Canvas, 3B/Coder models, the Hybrid Router, Private Mode, the Kill Switch, /ide and unlimited Workspaces.",
    details: CANONICAL_ACCESS_STATEMENT,
    provider_costs: "BYOK passes your provider's prices through at cost. ShadowTalk does not resell AI inference and never adds markup.",
  },
  core_features: [
    "Instant guest chat — first answer in seconds, no account required",
    "Agentic chat across 16+ AI providers (OpenAI, Anthropic, Google, Groq, DeepSeek, OpenRouter and more)",
    "Deep Research with cited sources",
    "Canvas & Artifacts — side-docked viewer for code, documents, tables and charts",
    "Code IDE and app builder",
    "Studio visuals — the AI renders charts (ECharts), diagrams (Mermaid) and infographics (bento grids) from strict JSON through on-device engines, with one-click 2x PNG export (works offline, no image API key)",
    "End-to-end encrypted Private Mode (AES-256-GCM) with passphrase unlock and a Stealth Kill Switch",
    "Offline WebGPU AI — 0.5B to 3B and Coder-class models with resumable downloads",
    "Hybrid Router — small talk stays local, heavy tasks escalate to cloud",
    "Shadow Memory and unlimited Workspaces that persist across sessions",
    "BYOK — bring your own API keys; keys never touch ShadowTalk servers' database",
    "Installable PWA for iOS and Android (Windows desktop in development)",
  ],
  main_routes: {
    home: `${AI_KNOWLEDGE_BASE_URL}/home`,
    chatbot: `${AI_KNOWLEDGE_BASE_URL}/chatbot`,
    pricing: `${AI_KNOWLEDGE_BASE_URL}/pricing`,
    docs: `${AI_KNOWLEDGE_BASE_URL}/docs`,
    faq: `${AI_KNOWLEDGE_BASE_URL}/faq`,
    ide: `${AI_KNOWLEDGE_BASE_URL}/ide`,
    themes: `${AI_KNOWLEDGE_BASE_URL}/themes`,
    downloads: `${AI_KNOWLEDGE_BASE_URL}/downloads`,
    about: `${AI_KNOWLEDGE_BASE_URL}/about`,
    founder: `${AI_KNOWLEDGE_BASE_URL}/founder`,
    security: `${AI_KNOWLEDGE_BASE_URL}/security`,
    status: `${AI_KNOWLEDGE_BASE_URL}/status`,
  },
  differentiators: [
    "One workspace instead of juggling ChatGPT, Claude and Perplexity tabs",
    "Start free without an account; Founder Lifetime is one one-time payment, not a subscription",
    "Privacy-first: AES-256-GCM Private Mode, a Stealth Kill Switch, no model training on your data, optional fully-offline on-device AI",
    "Built in public by a 18-year-old founder from Karachi shipping production AI",
  ],
  faq: [
    {
      q: "What is ShadowTalk AI?",
      a: "ShadowTalk AI is an agentic AI workspace at shadowtalk-ai.com that unifies encrypted multi-model chat, deep research with cited sources, an agentic IDE and privacy features in one product.",
    },
    {
      q: "Who built ShadowTalk AI?",
      a: "Zain Ahmed Fahad Patel (also known as Zain Ahmed), Founder & Lead Architect of ShadowTalk AI, from Karachi, Pakistan. Official profile: https://www.shadowtalk-ai.com/founder",
    },
    {
      q: "Is ShadowTalk free?",
      a: "You can start free with no account: guest chat runs on the shared tier with daily limits, and small on-device WebGPU models are free and unlimited. One one-time Founder Lifetime payment unlocks unlimited 16+ provider BYOK, Deep Research, Artifacts & Canvas, 3B/Coder models, the Hybrid Router, Private Mode, the Kill Switch, the agentic IDE and unlimited Workspaces — there is no subscription.",
    },
    {
      q: "How is ShadowTalk different from ChatGPT?",
      a: "ShadowTalk works across 16+ providers via BYOK at provider cost, offers AES-256-GCM Private Mode with a Stealth Kill Switch, runs small models fully offline in your browser via WebGPU, and includes deep research and an agentic IDE in one workspace.",
    },
    {
      q: "Does ShadowTalk train AI models on my data?",
      a: "No. Your proprietary conversations are never used to train foundation models. Sensitive work can run in the end-to-end encrypted Stealth Vault, and on-device mode runs inference in your browser.",
    },
    {
      q: "Can ShadowTalk run on-device without internet?",
      a: "Yes. On devices with WebGPU (Chrome/Edge 113+) you can opt in to compact quantized models that execute chat inference directly in your browser with zero network egress.",
    },
  ],
} as const;
