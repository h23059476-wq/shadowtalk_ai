/**
 * Engine compatibility classification for the ShadowTalk Prompt Library.
 *
 * Separates curated packs into two honest tiers based on what
 * `Shadow-Core-1.7B` was ACTUALLY trained on (653 SFT records: 43%
 * `shadowvisual` JSON, 19% short grounded RAG, 15% `mission` JSON plans,
 * 10% ShadowTalk identity, 13% brief chat; median reply 331 chars, max 4K
 * context in-browser) vs. tasks that genuinely need a frontier BYOK / cloud
 * model (long-form essays/reports, deep coding/debugging, SQL/data analysis,
 * strategy/finance/legal, vision/image generation).
 */

import type { PromptLibraryPackMeta } from "./index";

export type PromptEngineTier = "shadow-core" | "byok";

/**
 * Explicit allow-list of packs suited for `Shadow-Core-1.7B` (on-device /
 * offline). Everything else defaults to `"byok"` so heavy tasks are never
 * misrepresented as ideal for a 1.7B local model.
 */
export const SHADOW_CORE_PACK_SLUGS: ReadonlySet<string> = new Set([
  // Writing — short-form only
  "writing-email-essentials",
  "writing-short-form-captions",
  "writing-editing-proofreading",
  // Marketing — short copy & calendars
  "marketing-ad-copy",
  "marketing-email-marketing",
  "marketing-content-calendars",
  // Business — lightweight templates & ops checklists
  "business-customer-success",
  "business-operations",
  // Coding — short docs/concepts only
  "coding-learning-docs",
  // Education — quick explainers, flashcards, short plans
  "education-explain-analogies",
  "education-language-learning",
  "education-notes-memory",
  "education-kids-parents",
  "education-skill-practice",
  "education-study-plans",
  // Design — lightweight palettes & slide outlines
  "design-color-typography",
  "design-presentations",
  // Social Media — short posts & replies
  "social-instagram",
  "social-linkedin",
  "social-x-twitter",
  "social-tiktok-shorts",
  "social-community",
  "social-personal-branding",
  // Productivity — lists, routines, concise meetings
  "productivity-daily-planning",
  "productivity-habits-routines",
  "productivity-meetings-email",
  "productivity-goals-review",
  "productivity-retros-improvement",
  "productivity-energy-balance",
  "productivity-systems-minimalism",
  "productivity-focus-deep-work",
  // Sales — short outreach & objection replies
  "sales-cold-email",
  "sales-follow-up-sequences",
  "sales-objection-handling",
  "sales-social-selling",
  // Data — basic definitions, KPIs, small spreadsheet formulas
  "data-dashboards-kpis",
  "data-spreadsheets",
  "data-statistics-basics",
  // Personal Growth — brief reflection & habits
  "growth-journaling-reflection",
  "growth-confidence-mindset",
  "growth-relationships-communication",
  "growth-health-fitness",
  "growth-creativity",
  "growth-resilience-stress",
  "growth-purpose-values",
  // AI & ShadowTalk — matches Shadow-Core training focus (missions, chat, privacy)
  "ai-chat-masterclass",
  "ai-privacy-security",
  "ai-prompt-engineering",
  "ai-study-with-ai",
  "ai-agents-tools",
]);

/** Explicit set of all known BYOK packs (validated against manifest in tests). */
export const BYOK_PACK_SLUGS: ReadonlySet<string> = new Set([
  // Writing — long-form, formal, or creative depth
  "writing-blog-longform",
  "writing-academic-writing",
  "writing-storytelling-craft",
  "writing-technical-writing",
  "writing-resume-career",
  "writing-persuasive-copy",
  // Marketing — deep strategy, SEO, analytics, research
  "marketing-brand-positioning",
  "marketing-seo-content",
  "marketing-launch-campaigns",
  "marketing-growth-analytics",
  "marketing-customer-research",
  "marketing-partnerships-creators",
  // Business — high-stakes or multi-step analysis
  "business-strategy-planning",
  "business-finance-fundamentals",
  "business-hiring-people",
  "business-leadership-management",
  "business-negotiation",
  "business-startup-fundraising",
  "business-legal-compliance-basics",
  // Coding — debugging, architecture, DevOps, DBs, tests, perf
  "coding-code-review",
  "coding-debugging",
  "coding-api-integration",
  "coding-testing",
  "coding-devops-deployment",
  "coding-databases",
  "coding-frontend-ui",
  "coding-performance",
  // Education — deep exam prep & curriculum design
  "education-exam-prep",
  "education-teaching-design",
  "education-career-upskilling",
  // Design — image generation API, UX critique, case studies
  "design-brand-identity",
  "design-ui-ux-feedback",
  "design-image-generation",
  "design-product-design",
  "design-illustration-briefs",
  "design-design-critique",
  "design-portfolio-case-studies",
  // Social Media — full scripts, analytics, crisis PR
  "social-youtube",
  "social-social-analytics",
  "social-crisis-etiquette",
  // Productivity — complex cross-tool automation
  "productivity-tools-workflows",
  // Sales — discovery, proposals, CRM, closing, account plans
  "sales-discovery-calls",
  "sales-proposals-quotes",
  "sales-pipeline-crm",
  "sales-closing-negotiation",
  "sales-account-growth",
  // Data — SQL, cleaning, experimentation, forecasting, storytelling
  "data-analysis-workflows",
  "data-sql-help",
  "data-experimentation",
  "data-data-storytelling",
  "data-data-cleaning",
  "data-forecasting",
  // Personal Growth — financial & high-stakes decisions
  "growth-money-budgeting",
  "growth-decision-making",
  // AI & ShadowTalk — image APIs, long-form writing, deep coding
  "ai-image-generation-prompts",
  "ai-writing-with-ai",
  "ai-coding-with-ai",
]);

/** Return the recommended engine tier for a pack slug. */
export function getPackEngineTier(slug: string): PromptEngineTier {
  return SHADOW_CORE_PACK_SLUGS.has(slug) ? "shadow-core" : "byok";
}

/** Partition a pack list into Shadow-Core vs. BYOK counts. */
export function countPacksByEngine(packs: PromptLibraryPackMeta[]): {
  shadowCore: number;
  byok: number;
} {
  let shadowCore = 0;
  let byok = 0;
  for (const pack of packs) {
    if (getPackEngineTier(pack.slug) === "shadow-core") shadowCore += 1;
    else byok += 1;
  }
  return { shadowCore, byok };
}

/** Short guidance shown inside the pack detail modal. */
export function getEngineTierGuidance(tier: PromptEngineTier): string {
  if (tier === "shadow-core") {
    return "Runs well offline on Shadow-Core-1.7B. Keep prompts concise and paste only short snippets (under ~1,200 words) for fast, accurate replies.";
  }
  return "Recommended for BYOK / Cloud (OpenAI, Anthropic, Gemini, Groq, OpenRouter). These tasks need a larger context window, deeper reasoning, or external APIs.";
}

export interface ShadowCoreStarterPrompt {
  id: string;
  group: "Visuals" | "Mission Plans" | "Short Q&A" | "Quick Drafts";
  title: string;
  text: string;
}

/**
 * Curated prompts aligned directly with Shadow-Core-1.7B's actual fine-tune
 * distribution (`shadowvisual` JSON, ProofLoop `mission` JSON, short grounded
 * Q&A, and brief everyday drafts).
 */
export const SHADOW_CORE_STARTER_PROMPTS: ShadowCoreStarterPrompt[] = [
  {
    id: "sc-visual-chart",
    group: "Visuals",
    title: "Bar chart visual",
    text: "Create a bar chart of quarterly signups: Q1 120, Q2 185, Q3 240, Q4 310.",
  },
  {
    id: "sc-visual-diagram",
    group: "Visuals",
    title: "Flowchart diagram",
    text: "Draw a flowchart showing user signup, email verification, onboarding, and first chat.",
  },
  {
    id: "sc-visual-infographic",
    group: "Visuals",
    title: "3-card comparison infographic",
    text: "Make a 3-card infographic comparing offline chat, BYOK cloud mode, and encrypted private mode.",
  },
  {
    id: "sc-mission-research",
    group: "Mission Plans",
    title: "Structured research mission",
    text: "Plan a mission to compare 5 note-taking apps on offline support, encryption, and pricing with verifiable checks.",
  },
  {
    id: "sc-mission-ops",
    group: "Mission Plans",
    title: "Weekly ops mission plan",
    text: "Create a mission checklist for launching a landing page: mobile layout check, broken links check, and Lighthouse speed check.",
  },
  {
    id: "sc-mission-bugfix",
    group: "Mission Plans",
    title: "Test-verified fix plan",
    text: "Plan a mission to fix a login timeout bug with clear pass/fail conditions and automated test evidence.",
  },
  {
    id: "sc-rag-summary",
    group: "Short Q&A",
    title: "Answer from pasted snippet",
    text: "Using only the snippet I paste next, answer my question in 2 short sentences and say if the answer is missing.",
  },
  {
    id: "sc-rag-bullets",
    group: "Short Q&A",
    title: "Extract 3 key facts",
    text: "Read this short note and extract the 3 most important facts as concise bullet points with no extra fluff.",
  },
  {
    id: "sc-rag-eli5",
    group: "Short Q&A",
    title: "Quick plain-English explainer",
    text: "Explain how WebAssembly runs AI models in the browser in 3 simple sentences.",
  },
  {
    id: "sc-draft-email",
    group: "Quick Drafts",
    title: "Short follow-up email",
    text: "Write a polite 4-sentence follow-up email checking on the proposal I sent last Tuesday.",
  },
  {
    id: "sc-draft-rewrite",
    group: "Quick Drafts",
    title: "Tighten rough text",
    text: "Rewrite the message I paste next to sound friendly, clear, and under 60 words.",
  },
  {
    id: "sc-draft-outline",
    group: "Quick Drafts",
    title: "Quick bullet outline",
    text: "Give me a 5-bullet outline for a short blog post about keeping AI chats private on-device.",
  },
];
