import { useState, useEffect, useRef, lazy, Suspense, useCallback, useMemo } from "react";
import { Loader2, TriangleAlert, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate, useSearchParams } from "react-router-dom";
// Removed broken imports
import { useAuth } from "@/components/AuthProvider";
import { backend } from "@/integrations/local/client";
import {
  ensureInstantSession,
  hasShownInstantWelcome,
  markInstantWelcomeShown,
} from "@/lib/instantAccess";
import { hasExplicitSignOut } from "@/lib/persistentAuth";
import { trackEvent } from "@/lib/ga4";
import { useToast } from "@/hooks/use-toast";
import { ChatMode, getModePrompt } from "@/components/chat/ModeSelector";
type AIProvider = "turbo" | string;
import { ChatHeader } from "@/components/chat/ChatHeader";
import GuestSyncPrompt from "@/components/chat/GuestSyncPrompt";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AiAccessOnboarding } from "@/components/chat/AiAccessOnboarding";
import { ZeroSetupCard } from "@/components/chat/ZeroSetupCard";
import { PrivateAiBanner } from "@/components/chat/PrivateAiBanner";
import { ModelManagerDrawer } from "@/components/ModelManagerDrawer";
import { GUEST_LOCAL_UID } from "@/hooks/useLocalChatModels";
import { LOCAL_MODEL_READY_EVENT } from "@/offline/BackgroundInstall";
import { initModelManager } from "@/services/modelManager";
const SettingsByokCard = lazy(() => import("@/components/settings/SettingsByokCard").then(m => ({ default: m.SettingsByokCard })));
import { ChatToolbar } from "@/components/chat/ChatToolbar";
import { ContextIndicator } from "@/components/chat/ContextIndicator";
import { McpApprovalDialog, type McpApprovalRequest } from "@/components/chat/McpApprovalDialog";
import { EnterpriseWelcomeBanner } from "@/components/chat/EnterpriseWelcomeBanner";
import { ChatShadowSidebar } from "@/components/chat/ChatShadowSidebar";
import { isOffline, withNetworkTimeout } from "@/lib/offlineGuards";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessages } from "@/components/chat/ChatMessages";
import type { UserContext } from "@/components/chat/UserContextPanel";
import { inferDocumentTypeFromMessage } from "@/lib/kimiDocumentGeneration";






import { streamCloudChat, isCloudChatConfigured, shouldEscalateToCloud, fitMessagesToLocal, prepareLocalMessages, type CloudChatMessage, type CloudChatResult } from "@/lib/cloudChat";
import { SHADOW_CORE_MODEL_ID, type ShadowCoreChatMessage } from "@/ai/shadowCoreModel";
import { buildChatSystemPrompt, buildChatSystemPromptParts } from "@/lib/shadowTalkPersona";
import { logTtftMs, logVaultCommitMs, perfNow } from "@/lib/perf/localPerf";
import { loadAiAccessMode, saveAiAccessMode, getPreferLocal } from "@/lib/aiAccessMode";

import { ChatEmptyState } from "@/components/chat/ChatEmptyState";
import { ChatMainPanel } from "@/components/chat/ChatMainPanel";
import { LegacyVaultRecoveryDialog } from "@/components/chat/LegacyVaultRecoveryDialog";
import { SETTINGS_SPRING } from "@/lib/settingsMotion";
import { useChatSidebarCollapse } from "@/hooks/useChatSidebarCollapse";
import { useIsMobile } from "@/hooks/use-mobile";
import { useShadowCoreThinking } from "@/hooks/useShadowCoreThinking";
import { getShadowCoreStatus, subscribeShadowCore } from "@/services/shadowCoreEngine";
import { useIosKeyboard } from "@/hooks/useIosKeyboard";
import { ChatMobileNavDrawer } from "@/components/chat/ChatMobileNavDrawer";
import { useShadowMemoryContext } from "@/contexts/ShadowMemoryContext";
import { useIntelligenceHub } from "@/hooks/useIntelligenceHub";
import { useAutoImproveContext } from "@/contexts/AutoImproveContext";

/**
 * Firestore (or the backend adapter) rejected a persistence write/read.
 * Matches both the FirestoreError code and the PostgREST-style error shape.
 */
const isPermissionDeniedError = (err: unknown): boolean => {
  const e = err as { code?: string; message?: string } | null | undefined;
  if (!e) return false;
  return e.code === "permission-denied" || /insufficient permissions|permission denied/i.test(e.message || "");
};




import { prewarmFastestLocalPath, warmHardwareProfile } from "@/lib/hardwareIntelligence";
import { useTokenCostTracker } from "@/hooks/useTokenCostTracker";
import { useSessionActivation } from "@/hooks/useSessionActivation";
import { useGlobalHotkeys } from "@/hooks/useGlobalHotkeys";
import { useToolOrchestrator } from "@/hooks/useToolOrchestrator";
import { executeShadowTool } from "@/lib/shadowTools/executeShadowTool";
import { generateImageWithFallback, isImageGenerationReady } from "@/lib/imageGen";
// Lazy-load document + video intelligence (saves ~800KB from initial chat load)
// These are only needed when a user attaches a file, not on every page visit.
const lazyDocIntel = () => import("@/lib/documentIntelligence");
const lazyVidIntel = () => import("@/lib/videoIntelligence");


// Removed broken imports
import { useUserSettings } from "@/hooks/useUserSettings";
import {
  getGuestArchivedIds,
  isConversationArchived,
  setGuestArchivedIds,
} from "@/lib/chatArchive";
import { CHAT_COMMAND_MODAL_ACTIONS, CHAT_COMMAND_NAV_ROUTES } from "@/lib/chatCommandRoutes";
import { consumePromptPrefill } from "@/lib/promptPrefill";
import { consumePendingChatInsert } from "@/lib/pendingChatInsert";
import { useChatSpeech } from "@/hooks/useChatSpeech";

const IntelligenceHub = lazy(() =>
  import("@/components/chat/IntelligenceHub").then((m) => ({ default: m.IntelligenceHub })),
);


import { useSubscriptionNudge } from "@/hooks/useSubscriptionNudge";
import { CHAT_LIMIT_TOAST } from "@/lib/conversionCopy";
import { openProjectInIde, saveIdePayload } from "@/lib/idePayloadStorage";
import { detectAppBuilderIntent, generateAppProject } from "@/lib/appBuilder";
import { useShadowTalkModel } from "@/hooks/useShadowTalkModel";
import { SEOHead } from "@/components/SEOHead";
import { PAGE_SEO, getFounderHomeStructuredData, getChatbotFAQSchema, getSpeakableSchema, getWebSiteWithSearchSchema } from "@/lib/seo";

import { BRAND } from "@/lib/brand";
import { recordSuccessfulChatSession, getSuccessfulSessionCount } from "@/lib/growth/sessionMilestones";
import { markHasChatted, completeQuickPrompt, hasChattedBefore } from "@/lib/growth/firstVisit";
import { recordFunnelEvent, recordChatbotView } from "@/lib/growth/funnelEvents";
import { trackShadowTalkEvent } from "@/lib/analyticsEventTracker";
import { useRetentionSnapshot } from "@/hooks/useDailyStats";
import { bumpRetentionCounter, markRetentionChatSession } from "@/lib/retention/dailyStats";
import { ByokPrompt } from "@/components/retention/ByokPrompt";
import { AgenticBadge } from "@/components/retention/AgenticBadge";
import { SocialProof } from "@/components/retention/SocialProof";

import { useChatSettings } from "@/hooks/useChatSettings";
import { useE2EE } from "@/hooks/useE2EE";
import { useChatPrivateMode } from "@/hooks/useChatPrivateMode";
import { buildMemoryContextForUser } from "@/lib/memory/promptInjector";
import {
  isCloudConfigured,
  DESKTOP_ENV_SETUP_HINT,
  formatChatFetchError,
} from "@/lib/cloudEnv";
import { reflectOnConversation, shouldReflect, type MemoryReflection } from "@/lib/memory/reflectionEngine";
import { getActiveMemories, maybeReflectAndPersist } from "@/lib/memory/agentMemories";
import { buildMemoryContext } from "@/lib/memory/promptInjector";
// Research capture — structured research citations + ```shadowdata datasets.
import type { Citation, ResearchDataBlock } from "@/lib/research/types";
import { extractResearchDataBlocks } from "@/lib/research/dataDoc";
// Studio visuals — the self-correcting message handler + JSON-to-engine contract.
import { buildMessageMetadata, encodeMessageMetadata, decodeMessageMetadata, type ChatMessageMetadata, type TokenTelemetry } from "@/lib/chatMessageMetadata";
// Intelligent Workspace Batch 1 — Dynamic Token Optimizer.
import {
  compactForBudget,
  resolveContextBudget,
  estimateTokens,
  TOKEN_ESTIMATION_METHOD,
} from "@/lib/tokenOptimizer";
import { saveCompactionBlocks } from "@/lib/tokenOptimizer/compactionStore";
import { getCachedAiAccessMode } from "@/lib/aiAccessMode";
import { getByokConfig } from "@/lib/byok";
import {
  McpBridgeClient,
  loadConnection,
  permissionCategory,
  checkPermission,
  loadGrants,
  matchMessageToTool,
  extractArgsFromMessage,
  recordActivity,
} from "@/lib/mcpBridge";
// Types
interface Message { 
  id: string; 
  type: "user" | "ai"; 
  content: string; 
  timestamp: Date;
  attachment?: { type: 'image' | 'file'; data: string; name: string; mimeType: string };
  imageUrl?: string;
  toolExecution?: { tool: string; status: string; result?: string; params?: Record<string, string> };
  isShadowTwin?: boolean;
  shadowTwinName?: string;
  /** Batch 4 — provider-source label. Values: "byok" | "shared" | "local" | "omniroute". */
  source?: string;
  /** Batch 4 — model actually used. */
  modelUsed?: string;
  /** Batch 4 — upstream provider name (e.g. "openai", "openrouter"). */
  provider?: string;
  /** Batch R1 — provider-reported citations (web research), preserved from the SSE layer. */
  citations?: Citation[];
  /** Intelligent-workspace Batch 2 — Stealth RAG context used for this reply. */
  ragContext?: { sources: Array<{ name: string; chunks: number }>; localProcessing: boolean; providerIds: string[] };
  /** Cross-chat linking — other conversations consulted for this reply. */
  crossChat?: { chats: number; passages: number };
  /** Intelligent-workspace Batch 1 — honest per-turn token/cost accounting. */
  tokenTelemetry?: TokenTelemetry;
  /** Batch R1 — structured research datasets captured from ```shadowdata blocks. */
  researchData?: ResearchDataBlock[];
}
type Conversation = {
  id: string;
  title: string;
  created_at: string;
  archived_at?: string | null;
};
type Personality = "friendly" | "sarcastic" | "professional" | "creative" | "meticulous" | "curious" | "diplomatic" | "witty" | "pragmatic" | "inquisitive" | "spicy";

function parseSseContentLines(
  lines: string[],
  assistantContent: string,
): string {
  let content = assistantContent;
  for (const line of lines) {
    if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
    try {
      const data = JSON.parse(line.slice(6));
      const delta = data.choices?.[0]?.delta?.content;
      if (delta) content += delta;
    } catch {
      /* ignore malformed SSE chunk */
    }
  }
  return content;
}

/**
 * GA4-safe chat mode enum for analytics metadata — NEVER anything derived
 * from the message text. Mapping: a configured BYOK key → "byok"; the
 * prefer-local (on-device) switch → "local_webgpu"; the shared free tier →
 * "free". Computed at send time so the event reflects the engine actually
 * about to serve the message.
 */
type Ga4ChatMode = "local_webgpu" | "byok" | "free";
function resolveChatModeForAnalytics(): Ga4ChatMode {
  try {
    if (getByokConfig()?.apiKey) return "byok";
  } catch {
    /* fall through to the local/free checks */
  }
  try {
    if (getPreferLocal()) return "local_webgpu";
  } catch {
    /* fall through */
  }
  return "free";
}

const ChatbotPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Landing-page open demo (/chatbot?demo=true): visitors chat WITHOUT an
  // account. Replies stream from the same-origin demo gateway
  // (/api/demo-chat → platform-funded GLM) via cloudChat's demo routing.
  const isDemoMode = searchParams.get("demo") === "true";
  const { user, userPlan, signOut, checkSubscription, isAnonymous, loading: authLoading } = useAuth();
  const { toast } = useToast();

  // Daily retention snapshot — drives the agentic badge, the BYOK prompt
  // cadence and the opt-in social-proof line (device-local, resets at
  // midnight UTC). See lib/retention/dailyStats.ts.
  const retention = useRetentionSnapshot();

  // Gemini-style instant access: a visitor landing directly on /chatbot gets
  // a real (anonymous) account silently — no form, no email. Explicit
  // sign-outs are respected, offline visitors keep pure guest mode, and any
  // failure is silent (the existing guest flow covers it). First success
  // shows a one-time welcome toast pointing at the upgrade path.
  useEffect(() => {
    if (authLoading) return;
    if (user) return;
    let cancelled = false;
    void ensureInstantSession().then((result) => {
      if (cancelled) return;
      if (result === "created" && !hasShownInstantWelcome()) {
        markInstantWelcomeShown();
        toast({
          title: "You're in — no signup needed",
          description: "A free account was created for you, so your chats are saved. Add Google or email anytime to sync across devices.",
          duration: 6000,
        });
      }
    });
    return () => { cancelled = true; };
  }, [authLoading, user, toast]);

  // GA4 activation funnel: /chatbot mounted. Privacy-safe — no params.
  useEffect(() => {
    trackEvent("chatbot_entered");
  }, []);

  // Freshest auth state for async flows: handleSendMessage freezes `user` at
  // send time, but the silent anonymous sign-in below resolves AFTER the
  // closure was created — this ref carries the hydrated value across.
  const userRef = useRef(user);
  const instantAuthRetriedRef = useRef(false);
  useEffect(() => {
    userRef.current = user;
    if (user) instantAuthRetriedRef.current = false;
  }, [user]);

  // ── Daily retention loops ──────────────────────────────────────────────
  // #1 Sessions: each /chatbot mount counts toward today's session cadence
  // (throttled to one per hour in dailyStats — reloads don't inflate).
  useEffect(() => {
    markRetentionChatSession();
  }, []);

  // Shared recorder for completed agentic workflows (main send flow +
  // regeneration/attachment flows): feeds the daily counter behind the
  // AgenticBadge and the BYOK prompt's early trigger.
  const recordAgenticWorkflow = useCallback((conversationId?: string) => {
    try {
      bumpRetentionCounter("agenticWorkflows");
      void trackShadowTalkEvent("agentic_workflow_completed", {
        mission_id: conversationId,
        user_id: userRef.current?.id,
        success: true,
      });
    } catch {
      /* retention must never break chat */
    }
  }, []);

  // Hooks
  const {
    captureChatSend,
    capture: captureAutoImprove,
    applyChatDefaultsOnce,
    preferSeeRouting,
    getChatDefaults,
  } = useAutoImproveContext();
  const { extractMemories, extractKnowledge, getMemoryContext } = useIntelligenceHub();
  // Privacy ledger — on-device inference events are journaled so the user can
  // verify which replies never left their machine.
  const { log: logMemoryEvent } = useShadowMemoryContext();

  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  // Intelligent-workspace Batch 4 — unified experience state.
  /** Bumped after (drag-drop) ingestion so the context indicator re-reads the index. */
  const [ragRefreshKey, setRagRefreshKey] = useState(0);
  /** Files currently being indexed from a drag-drop (drives the progress toast). */
  const [ragIndexingCount, setRagIndexingCount] = useState(0);
  /** Pending MCP tool approval — resolved by the McpApprovalDialog. */
  const [mcpApproval, setMcpApproval] = useState<McpApprovalRequest | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [personality, setPersonality] = useState<Personality>("friendly");
  const [chatMode, setChatMode] = useState<ChatMode>("general");
  const { preferences: chatPreferences, isLoading: chatPrefsLoading } = useChatSettings();
  const [localModelReady, setLocalModelReady] = useState(false);
  const hasLocalDesktop = typeof window !== 'undefined' && (window as any).__TAURI__ && localModelReady;
  const e2ee = useE2EE();
  const chatPrivate = useChatPrivateMode(e2ee);
  const appliedChatDefaults = useRef(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);
  const { collapsed: sidebarCollapsed, toggle: toggleSidebar, width: sidebarWidth } =
    useChatSidebarCollapse();
  const isMobile = useIsMobile();
  // Keyboard handling: the conversation composer dock lifts via CSS only
  // (--kbd from MobileViewportFix + translateY in index.css) — the previous
  // inline useIosKeyboard padding there DOUBLED the lift on iOS. The
  // empty-state hero capsule is NOT that CSS dock, so it keeps the inline
  // padding as its only lift mechanism.
  const keyboardOffset = useIosKeyboard();
  const heroDockStyle = keyboardOffset > 0 ? { paddingBottom: keyboardOffset } : undefined;
  const historyPanelLeft = isMobile ? 0 : sidebarWidth;
  const { isListening, toggleDictation, isSpeaking, speakingMessageId, speakMessage } = useChatSpeech();
  const [selectedFile, setSelectedFile] = useState<{ type: 'image' | 'file'; data: string; name: string; mimeType: string } | null>(null);
  
  // Modals
  const [showImageGenerator, setShowImageGenerator] = useState(false);
  const [showByok, setShowByok] = useState(false);
  /** Free-AI router exhausted all routes → show the ZeroSetupCard recovery UI. */
  const [zeroSetupNeeded, setZeroSetupNeeded] = useState(false);
  // Opened from the chat header's model dropdown ("Manage downloaded models").
  const [showModelManager, setShowModelManager] = useState(false);
  const [showMusicGenerator, setShowMusicGenerator] = useState(false);
  const [musicPrompt, setMusicPrompt] = useState("");
  const [musicAutoGenerate, setMusicAutoGenerate] = useState(false);
  const [showDocumentGenerator, setShowDocumentGenerator] = useState(false);
  const [documentTopic, setDocumentTopic] = useState("");
  /**
   * 2026-11-09 incident: the deployed Firestore rules denied every
   * conversations/messages write, chats kept working in memory only, and a
   * refresh silently wiped them. When persistence is rejected we now show an
   * honest, persistent hint instead of letting the user lose history unseen.
   */
  const [persistenceBlocked, setPersistenceBlocked] = useState(false);
  const [showWordle, setShowWordle] = useState(false);
  const [showGoogleIntegration, setShowGoogleIntegration] = useState(false);

  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showShadowBrowser, setShowShadowBrowser] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  // Final completion phase — consent-gated legacy E2EE vault recovery.
  const [legacyVaultRecoveryOpen, setLegacyVaultRecoveryOpen] = useState(false);
  const [showMultiModel, setShowMultiModel] = useState(false);
  const [showVisualReasoning, setShowVisualReasoning] = useState(false);
  const [showImageDecoder, setShowImageDecoder] = useState(false);
  const [showDailyPlanner, setShowDailyPlanner] = useState(false);
  const [showPlanetaryActions, setShowPlanetaryActions] = useState(false);
  const [showScreenAgent, setShowScreenAgent] = useState(false);
  const [showIntelligenceHub, setShowIntelligenceHub] = useState(false);

  const [showAgenticRunner, setShowAgenticRunner] = useState(false);
  const [showAgentWorkflows, setShowAgentWorkflows] = useState(false);
  const [showGeminiAnalytics, setShowGeminiAnalytics] = useState(false);
  const [showDataOrganizer, setShowDataOrganizer] = useState(false);
  const [showUncensoredArena, setShowUncensoredArena] = useState(false);
  const [showShadowCowork, setShowShadowCowork] = useState(false);
  const [showSwarmMode, setShowSwarmMode] = useState(false);
  const [swarmPrompt, setSwarmPrompt] = useState("");
  const [showSignInPrompt, setShowSignInPrompt] = useState(false);
  const [signInPromptReason, setSignInPromptReason] = useState<"chats" | "images" | "deepResearch" | "general">("chats");
  const [showBrowseActivity, setShowBrowseActivity] = useState(false);

  const pushPermissionAskedRef = useRef(false);
  const [guestArchivedIds, setGuestArchivedIdsState] = useState<Set<string>>(() =>
    getGuestArchivedIds(),
  );
  const DEFAULT_USER_CONTEXT: UserContext = {
    country: "",
    city: "",
    incomeRange: "",
    employmentStatus: "",
    familyStatus: "",
    interests: [],
    recentLifeEvents: [],
  };
  const {
    value: savedUserContext,
    save: saveUserContext,
    isLoading: userContextLoading,
  } = useUserSettings<UserContext>("user_context_profile", DEFAULT_USER_CONTEXT);
  const [userContext, setUserContext] = useState<UserContext>(DEFAULT_USER_CONTEXT);

  useEffect(() => {
    if (!userContextLoading) setUserContext(savedUserContext);
  }, [savedUserContext, userContextLoading]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<Message[]>([]);
  // Final completion phase: shown at most once per mount when prefer-local is
  // enabled but the local engine is not loaded, so a cloud reply is never a
  // SILENT provider switch.
  const preferLocalNoticeShownRef = useRef(false);
  // Shadow-Core thinking toggle — shown in the composer while the on-device
  // engine is the active responder. The preference itself lives in
  // shadowCoreThinking (device-local) and is applied inside the engine.
  const [scEngineActive, setScEngineActive] = useState(
    getShadowCoreStatus().state === "ready" || getShadowCoreStatus().state === "generating",
  );
  useEffect(() => {
    const apply = (s: { state: string }) => setScEngineActive(s.state === "ready" || s.state === "generating");
    apply(getShadowCoreStatus());
    return subscribeShadowCore(apply);
  }, []);
  const [thinkingEnabled, setThinkingEnabled] = useShadowCoreThinking();
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  // Background install just landed — announce the silent flip to on-device
  // (the flip itself is done by BackgroundInstall via setPreferLocal) and
  // journal it in the tamper-evident privacy ledger.
  useEffect(() => {
    const onReady = (event: Event) => {
      const modelId = (event as CustomEvent<{ modelId?: string }>).detail?.modelId;
      toast({
        title: "Private AI installed",
        description: "Your chats now run on-device. Heavy tasks still use your cloud key.",
      });
      if (user) {
        void logMemoryEvent(
          "chat",
          "Private AI installed in background",
          `The on-device model (${modelId || "starter"}) finished downloading — ordinary chats now run locally.`,
          { deviceRun: true, cloudUpload: false, model: modelId },
        ).catch(() => {});
      }
    };
    window.addEventListener(LOCAL_MODEL_READY_EVENT, onReady);
    return () => window.removeEventListener(LOCAL_MODEL_READY_EVENT, onReady);
  }, [user, toast, logMemoryEvent]);

  // Tiered pre-installed model manager: persistent storage + idle bootstrap
  // (embeddings immediately, then the instant chat model in the background).
  // Idempotent — safe across re-mounts and account switches.
  useEffect(() => {
    initModelManager({ uid: user?.id });
  }, [user?.id]);

  // Prewarm the on-device engine for prefer-local users. The bootstrap only
  // initializes the engine while the snapshot is idle/downloading — once the
  // install finished, the snapshot stays "ready" and NOTHING warmed the
  // engine on a fresh page load: the first prefer-local message of every
  // session silently bounced to cloud while the downloaded model sat idle.
  // Weights are already on disk by then, so warming costs seconds of
  // worker-spawn + shader compile and needs no network. The warm-up loads
  // the tier that is ACTUALLY cached — the device-tier pick may point at a
  // different (uncached) tier than the one the user installed.
  useEffect(() => {
    if (!getPreferLocal(user?.id ?? GUEST_LOCAL_UID)) return;
    let cancelled = false;
    void (async () => {
      try {
        const { localInferenceEngine } = await import("@/offline/LocalInferenceEngine");
        if (cancelled) return;
        const state = localInferenceEngine.getState();
        if (state === "idle" || state === "error") {
          // Cache-gated warm-up across BOTH engines — Shadow-Core-1.7B
          // (wllama/OPFS, the single-model catalog) first, then any legacy
          // web-llm tier in the Cache API. Cache hits only: a cold download
          // is owned by the consent surfaces (background install / setup
          // card), not a mount prewarm.
          const { warmCachedLocalEngine } = await import("@/services/modelManager");
          await warmCachedLocalEngine().catch(() => {});
        }
      } catch {
        // Engine module unavailable — the cloud path still serves this user.
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  // Abort any in-flight chat request when the chat page unmounts — otherwise
  // the SSE reader keeps streaming (and may still write to the DB) after the
  // user has navigated away.
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    warmHardwareProfile();
    prewarmFastestLocalPath();
  }, []);

  useEffect(() => {
    recordChatbotView();
  }, []);

  // Prompt Library handoff: "Use in Chat" on /prompt-library stages the
  // chosen prompt in localStorage and navigates here; prefill the composer
  // with it once and clear the staging key.
  useEffect(() => {
    const staged = consumePromptPrefill();
    if (staged) setMessage(staged);
  }, []);

  useEffect(() => {
    if (currentConversationId || user) return;
    const guestConvId = `guest-${Date.now()}`;
    setCurrentConversationId(guestConvId);
    setConversations([
      { id: guestConvId, title: "Guest Conversation", created_at: new Date().toISOString() },
    ]);
  }, [currentConversationId, user]);


  useEffect(() => {
    if (chatPrefsLoading || appliedChatDefaults.current) return;
    appliedChatDefaults.current = true;

    setPersonality(chatPreferences.defaultPersonality as Personality);
    setChatMode(chatPreferences.defaultMode);
    applyChatDefaultsOnce((defaults) => {
      if (defaults.mode) setChatMode(defaults.mode as ChatMode);
      if (defaults.personality) setPersonality(defaults.personality as Personality);
    });
  }, [chatPrefsLoading, chatPreferences, applyChatDefaultsOnce]);

  const learnFromTurn = useCallback(
    (userMsg: string, assistantReply: string | undefined, conversationId: string) => {
      if (!assistantReply?.trim()) return;
      if (user) {
        void extractMemories(userMsg, assistantReply);
        void extractKnowledge(userMsg, assistantReply, conversationId);
      }
    },
    [extractMemories, extractKnowledge, user],
  );

  useEffect(() => {
    const prompt = searchParams.get("q");
    if (prompt?.trim()) {
      setMessage(prompt.trim());
    }
  }, [searchParams]);

  useEffect(() => {
    const convId = searchParams.get("conversation");
    if (user) {
      loadConversations();
      checkSubscription();
    }
  }, [user]);

  const conversationIsArchived = (conv: Conversation) =>
    isConversationArchived(conv.id, conv.archived_at, guestArchivedIds);

  const loadConversations = async () => {
    if (!user) return;
    const { data, error } = await backend
      .from('conversations')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    
    if (error) {
      console.error("[chat] loadConversations FAILED:", error?.message || error);
      if (isPermissionDeniedError(error)) setPersistenceBlocked(true);
    }
    if (data && !error) {
      setPersistenceBlocked(false);
      const rows = await Promise.all(
        data.map(async (c) => ({
          ...c,
          title: await chatPrivate.resolveDisplayText(c.title || "Untitled"),
          archived_at: (c as Conversation).archived_at ?? null,
        })),
      );
      setConversations(rows.filter(r => r && r.id));

      // Cross-chat linking — one-shot back-fill of PAST conversations into
      // the on-device corpus, so existing chats are linked too. Bounded and
      // idempotent (runs once per owner per browser); E2EE-wrapped rows are
      // refused inside the module, never decrypted into the index.
      void (async () => {
        const cc = await import("@/lib/memory/crossChatMemory");
        await cc.backfillChatMemoryIndex({
          ownerId: user.id,
          conversations: rows
            .filter(r => r && r.id)
            .map(r => ({ id: r.id, title: r.title || "Chat", createdAt: r.created_at })),
          fetchMessages: async (cid) => {
            const { data: msgs, error: msgErr } = await backend
              .from("messages")
              .select("*")
              .eq("conversation_id", cid)
              .eq("user_id", user.id)
              .order("created_at", { ascending: true });
            if (msgErr || !msgs) return [];
            return (msgs as Array<Record<string, unknown>>).map(m => ({
              id: String(m.id ?? ""),
              role: typeof m.role === "string" ? m.role : undefined,
              content: typeof m.content === "string" ? m.content : "",
              createdAt: typeof m.created_at === "string" ? m.created_at : undefined,
            }));
          },
          isPrivateActive: () => chatPrivate.active,
        });
      })().catch((e) => console.warn("[cross-chat memory] back-fill failed (non-fatal)", e));

      const active = rows.filter(
        (c) => c && c.id && !isConversationArchived(c.id, c.archived_at, guestArchivedIds),
      );
      if (active.length > 0 && !currentConversationId) {
        loadConversation(active[0].id);
      } else if (active.length === 0) {
        setMessages([{ id: 'welcome', type: 'ai', content: getWelcomeMessage(), timestamp: new Date() }]);
      }
    }
  };

  const loadConversation = async (conversationId: string) => {
    setCurrentConversationId(conversationId);
    const { data, error } = await backend
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('user_id', user?.id ?? '')
      .order('created_at', { ascending: true });
    
    if (error) {
      console.error("[chat] loadConversation FAILED:", error?.message || error);
    }
    if (data && !error) {
      const loadedMessages: Message[] = await Promise.all(
        data.map(async (m) => {
          // Batch R1 — restore structured research metadata (citations,
          // shadowdata datasets, provider provenance) through the SAME
          // decrypt-or-passthrough resolver used for message content.
          const meta = await decodeMessageMetadata(
            (m as Record<string, unknown>).metadata,
            (raw) => chatPrivate.resolveDisplayText(raw),
          );
          return {
            id: m.id,
            type: m.role === "user" ? "user" : "ai",
            content: await chatPrivate.resolveDisplayText(m.content),
            timestamp: new Date(m.created_at),
            ...(meta?.citations?.length ? { citations: meta.citations } : {}),
            ...(meta?.researchData?.length ? { researchData: meta.researchData } : {}),
            ...(meta?.source ? { source: meta.source } : {}),
            ...(meta?.modelUsed ? { modelUsed: meta.modelUsed } : {}),
            ...(meta?.provider ? { provider: meta.provider } : {}),
          };
        }),
      );
      setMessages(
        loadedMessages.length === 0
          ? [{ id: "welcome", type: "ai", content: getWelcomeMessage(), timestamp: new Date() }]
          : loadedMessages,
      );
    }
  };

  const getWelcomeMessage = () => {
    if (!hasChattedBefore() && getSuccessfulSessionCount() === 0) {
      return "👋 Welcome to ShadowTalk! Tap a prompt below or type a message — I'll reply in seconds.";
    }
    return "👋 Welcome back! Your neural workspace is ready.";
  };

  const welcomeMessage = (): Message => ({
    id: "welcome",
    type: "ai",
    content: getWelcomeMessage(),
    timestamp: new Date(),
  });

  const isGuestConversationId = (id: string | null) =>
    !!id && (id.startsWith("guest-") || !user);

  const resetToNewChat = () => {
    setCurrentConversationId(null);
    setMessages([welcomeMessage()]);
    setMessage("");
    setSelectedFile(null);
  };

  const handleNewChat = () => {
    resetToNewChat();
    setShowSidebar(false);
    toast({ title: "New chat", description: "Started a fresh conversation." });
  };

  const handleClearCurrentChat = async () => {
    const convId = currentConversationId;
    if (!convId) {
      resetToNewChat();
      return;
    }

    if (isGuestConversationId(convId)) {
      resetToNewChat();
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      const guestConvId = `guest-${Date.now()}`;
      setCurrentConversationId(guestConvId);
      setConversations([{ id: guestConvId, title: "Guest Conversation", created_at: new Date().toISOString() }]);
      toast({ title: "Chat cleared" });
      return;
    }

    if (!user) return;

    // Try deleting messages first. If that fails (permission issue on a
    // legacy doc), fall back to deleting the whole conversation.
    const { error: msgError } = await backend
      .from("messages")
      .delete()
      .eq("conversation_id", convId)
      .eq("user_id", user.id);

    if (msgError) {
      // Messages delete failed — try removing the whole conversation instead.
      const { error: convError } = await backend
        .from("conversations")
        .delete()
        .eq("id", convId)
        .eq("user_id", user.id);
      if (convError) {
        // Both failed — clear local state so the user isn't stuck. The server
        // docs may persist but the user's intent (clear the current chat view)
        // is honored.
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        resetToNewChat();
        setMessages([welcomeMessage()]);
        toast({
          title: "Chat cleared locally",
          description: "Server delete failed (permission issue). Your view is cleared; the chat may reappear on refresh.",
        });
        setShowSidebar(false);
        return;
      }
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      resetToNewChat();
    } else {
      // Messages deleted — keep the conversation row but reset its title.
      await backend
        .from("conversations")
        .update({ title: "New Chat", updated_at: new Date().toISOString() })
        .eq("id", convId)
        .eq("user_id", user.id)
        .catch(() => {}); // non-fatal — title update isn't critical
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, title: "New Chat" } : c)),
      );
      setMessages([welcomeMessage()]);
    }

    toast({ title: "Chat cleared", description: "Messages in this conversation were removed." });
    setShowSidebar(false);
  };

  const handleDeleteConversation = async (conversationId: string) => {
    if (isGuestConversationId(conversationId)) {
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (currentConversationId === conversationId) resetToNewChat();
      // Cross-chat linking: drop the deleted conversation from the corpus so
      // it can no longer be recalled into other chats.
      void import("@/lib/memory/crossChatMemory")
        .then((m) => m.deleteConversationMemory(GUEST_LOCAL_UID, conversationId))
        .catch(() => {});
      return;
    }

    if (!user) return;

    const { error } = await backend
      .from("conversations")
      .delete()
      .eq("id", conversationId)
      .eq("user_id", user.id);

    if (error) {
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
      return;
    }

    // Cross-chat linking: remove the conversation's passages from the
    // on-device corpus (deleted chats must never surface as memory).
    void import("@/lib/memory/crossChatMemory")
      .then((m) => m.deleteConversationMemory(user.id, conversationId))
      .catch(() => {});

    const wasActive = currentConversationId === conversationId;
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== conversationId);
      if (wasActive) {
        if (next.length > 0) {
          void loadConversation(next[0].id);
        } else {
          resetToNewChat();
        }
      }
      return next;
    });
    toast({ title: "Conversation deleted" });
  };

  const switchAfterArchive = (archivedId: string, guestArchiveSet = guestArchivedIds) => {
    if (currentConversationId !== archivedId) return;
    const active = conversations.filter(
      (c) =>
        c.id !== archivedId &&
        !isConversationArchived(c.id, c.archived_at, guestArchiveSet),
    );
    if (active.length > 0) {
      void loadConversation(active[0].id);
    } else {
      resetToNewChat();
    }
  };

  const handleArchiveConversation = async (conversationId: string) => {
    const archivedAt = new Date().toISOString();

    if (isGuestConversationId(conversationId)) {
      const next = new Set(guestArchivedIds);
      next.add(conversationId);
      setGuestArchivedIdsState(next);
      setGuestArchivedIds(next);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, archived_at: archivedAt } : c)),
      );
      switchAfterArchive(conversationId, next);
      toast({ title: "Chat archived", description: "Find it under Archived in history." });
      return;
    }

    if (!user) return;

    const { error } = await backend
      .from("conversations")
      .update({ archived_at: archivedAt } as never)
      .eq("id", conversationId)
      .eq("user_id", user.id);

    if (error) {
      toast({ title: "Could not archive", description: error.message, variant: "destructive" });
      return;
    }

    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, archived_at: archivedAt } : c)),
    );
    switchAfterArchive(conversationId);
    toast({ title: "Chat archived", description: "Find it under Archived in history." });
  };

  const handleUnarchiveConversation = async (conversationId: string) => {
    if (isGuestConversationId(conversationId)) {
      const next = new Set(guestArchivedIds);
      next.delete(conversationId);
      setGuestArchivedIdsState(next);
      setGuestArchivedIds(next);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, archived_at: null } : c)),
      );
      toast({ title: "Chat restored", description: "Moved back to your active chats." });
      return;
    }

    if (!user) return;

    const { error } = await backend
      .from("conversations")
      .update({ archived_at: null } as never)
      .eq("id", conversationId)
      .eq("user_id", user.id);

    if (error) {
      toast({ title: "Could not restore", description: error.message, variant: "destructive" });
      return;
    }

    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, archived_at: null } : c)),
    );
    toast({ title: "Chat restored", description: "Moved back to your active chats." });
  };

  const handleClearAllChats = async () => {
    if (!user) {
      const guestConvId = `guest-${Date.now()}`;
      setConversations([{ id: guestConvId, title: "Guest Conversation", created_at: new Date().toISOString() }]);
      setCurrentConversationId(guestConvId);
      setMessages([
        {
          id: "welcome",
          type: "ai",
          content: "👋 Welcome to ShadowTalk AI! Your neural workspace is ready for guest access.",
          timestamp: new Date(),
        },
      ]);
      setShowSidebar(false);
      toast({ title: "All chats cleared" });
      return;
    }

    // Delete messages first (orphaned messages are useless without conversations).
    // Errors here are non-fatal — we still want to delete the conversations.
    await backend.from("messages").delete().eq("user_id", user.id).catch(() => {});

    // Cross-chat linking: clearing all chats clears the whole on-device
    // corpus too (and the back-fill flag, so a future back-fill starts fresh).
    void import("@/lib/memory/crossChatMemory")
      .then((m) => m.deleteAllChatMemory(user.id))
      .catch(() => {});

    // Try the batch delete. If it fails (often due to legacy docs with missing
    // user_id failing the Firestore delete rule), fall back to per-doc delete
    // and skip the failures so the user gets a partial-success result.
    const { error } = await backend.from("conversations").delete().eq("user_id", user.id);

    if (error) {
      // Fallback: fetch conversation IDs, delete each one individually.
      const { data: convs } = await backend
        .from("conversations")
        .select("id")
        .eq("user_id", user.id)
        .catch(() => ({ data: null, error: null }));

      const convList = Array.isArray(convs) ? convs : [];
      if (convList.length > 0) {
        let deleted = 0;
        let failed = 0;
        for (const c of convList) {
          const { error: docErr } = await backend
            .from("conversations")
            .delete()
            .eq("id", c.id)
            .eq("user_id", user.id);
          if (docErr) failed++;
          else deleted++;
        }

        // Always clear local state — the user asked to delete all chats, so
        // the UI should reflect that intent even if some server docs remain.
        setConversations([]);
        resetToNewChat();
        setShowSidebar(false);

        if (deleted > 0 && failed === 0) {
          toast({ title: "All chats deleted", description: "Your conversation history was cleared." });
        } else if (deleted > 0 && failed > 0) {
          toast({
            title: `Deleted ${deleted} of ${convList.length} chats`,
            description: `${failed} chat(s) could not be deleted due to a permission issue. They may reappear on refresh.`,
            variant: "default",
          });
        } else {
          toast({
            title: "Could not delete chats",
            description: "Permission denied. Try refreshing the page and signing in again — your session may have expired.",
            variant: "destructive",
          });
        }
        return;
      }

      // No conversations to fetch (maybe a read permission issue too) — clear
      // local state anyway so the user isn't stuck looking at chats they can't delete.
      setConversations([]);
      resetToNewChat();
      setShowSidebar(false);
      toast({
        title: "Could not delete chats from server",
        description: "Your local chat list has been cleared. Refresh the page to reload server state.",
        variant: "default",
      });
      return;
    }

    setConversations([]);
    resetToNewChat();
    setShowSidebar(false);
    toast({ title: "All chats deleted", description: "Your conversation history was cleared." });
  };

  const ensureConversation = async (): Promise<string | null> => {
    if (currentConversationId) return currentConversationId;

    if (!user || isAnonymous) {
      const localId = `local-${(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }))}`;
      setCurrentConversationId(localId);
      setConversations((prev) => [
        { id: localId, title: "Private Chat", created_at: new Date().toISOString() },
        ...prev,
      ]);
      return localId;
    }

    // OFFLINE SHORT-CIRCUIT — never let a signed-in user's first message hang
    // on a Firestore insert that cannot settle without a connection (the
    // Firestore SDK retries network failures indefinitely). Go straight to
    // the local conversation; it syncs when the connection returns.
    if (isOffline()) {
      const localId = `local-${Date.now()}`;
      setCurrentConversationId(localId);
      setConversations((prev) => [
        { id: localId, title: chatPrivate.active ? "Private Chat" : "New Chat", created_at: new Date().toISOString() },
        ...prev,
      ]);
      toast({
        title: "Offline — chatting on-device",
        description:
          "No connection right now. Chatting still works; history saved to the cloud catches up when you reconnect (keep this tab open).",
      });
      return localId;
    }

    const titleToSave = chatPrivate.active
      ? await chatPrivate.wrapForStorage("New Chat")
      : "New Chat";

    // Private mode encryption failed — never create a remote conversation
    // that would persist plaintext titles. Fall through to the local fallback.
    let insertDenied = false;
    if (titleToSave !== null) {
      try {
      // A stalled insert (captive portal, dead cell link) used to hang the
      // first message forever — the 10s ceiling routes it to the local
      // fallback below instead.
      const { data, error } = await withNetworkTimeout(
        backend
          .from('conversations')
          .insert({ user_id: user.id, title: titleToSave })
          .select()
          .single(),
        10_000,
        "Conversation creation",
      );

      if (!error && data?.id) {
        setCurrentConversationId(data.id);
        const displayTitle = chatPrivate.active
          ? "Private Chat"
          : (await chatPrivate.resolveDisplayText(data.title || "New Chat")) || "New Chat";
        setConversations((prev) => [
          { id: data.id, title: displayTitle, created_at: data.created_at },
          ...prev,
        ]);
        return data.id;
      }
      if (error) {
        insertDenied = isPermissionDeniedError(error);
        console.error("[chat] remote conversation insert FAILED:", {
          message: error?.message || String(error),
          code: (error as any)?.code || 'unknown',
          name: error?.name || 'Error',
          userId: user?.id || 'none',
        });
      }
      } catch (err: any) {
        insertDenied = isPermissionDeniedError(err);
        console.error("[chat] exception creating remote conversation:", err);
      }
    }
    if (insertDenied) setPersistenceBlocked(true);

    // RESILIENT FALLBACK: Create a local conversation ID so the user can still chat.
    // Messages saved with this ID will be stored in Firestore (if rules allow) but
    // won't appear in the sidebar (no conversation doc). When the rules are fixed,
    // new conversations will be created properly.
    // Show a SUBTLE warning (not destructive — don't scare the user), and be
    // HONEST about the cause: a permission denial is a rules problem, not a
    // connection problem (2026-11-09 incident).
    toast({
      title: insertDenied ? "Chat history can't be saved" : "Using local chat",
      description: insertDenied
        ? "The server's security rules rejected saving your chats. Messaging still works, but this conversation will not survive a refresh until the database rules are updated."
        : "Your messages will work. Chat history may not be saved until the database connection is restored.",
    });
    const localId = `local-${Date.now()}`;
    setCurrentConversationId(localId);
    setConversations((prev) => [
      { id: localId, title: "New Chat", created_at: new Date().toISOString() },
      ...prev,
    ]);
    return localId;
  };

  const resolveConversationId = async (): Promise<string> => {
    if (currentConversationId) return currentConversationId;
    const hasRealUser = user && !isAnonymous;
    if (hasRealUser) {
      const id = await ensureConversation();
      if (id) return id;
    }
    // Guest or fallback — user can still chat
    const guestConvId = `guest-${Date.now()}`;
    setCurrentConversationId(guestConvId);
    setConversations((prev) => [
      { id: guestConvId, title: "Guest Conversation", created_at: new Date().toISOString() },
      ...prev,
    ]);
    return guestConvId;
  };

  const saveMessage = async (
    content: string,
    role: 'user' | 'assistant',
    conversationId: string,
    metadata?: ChatMessageMetadata | null,
  ) => {
    if (!user || !conversationId) return null;
    // Skip saving for guest conversations (no user account)
    if (isGuestConversationId(conversationId)) return null;

    try {
      const contentToSave = await chatPrivate.wrapForStorage(content);
      // Strict encrypt-or-null: while private mode is engaged, a failed
      // encryption must skip the DB write — never persist plaintext.
      if (contentToSave === null) {
        console.warn("[chat] private-mode encryption failed — message not persisted");
        return null;
      }
      // Batch R1 — optional structured metadata (citations, research datasets,
      // provenance) goes through the SAME encrypt-or-null gate as content.
      // If encryption fails in private mode, the metadata field is skipped —
      // it is never written as plaintext fallback (D4 security condition).
      const metadataToSave = await encodeMessageMetadata(metadata, (plain) =>
        chatPrivate.wrapForStorage(plain),
      );
      const { data, error: insertError } = await backend
        .from('messages')
        .insert({
          conversation_id: conversationId,
          user_id: user.id,
          content: contentToSave,
          role,
          personality,
          ...(metadataToSave ? { metadata: metadataToSave } : {}),
        })
        .select().single();

      // A denied message write used to disappear without a trace — surface it
      // at least once so the user understands why refresh loses history.
      if (insertError) {
        console.error("[chat] message insert FAILED:", insertError?.message || insertError);
        if (isPermissionDeniedError(insertError)) setPersistenceBlocked(true);
      }
      
      // Title the conversation from the first user message. The previous
      // guard (messages.length <= 1) was never true after the welcome
      // message, so every conversation stayed titled "New Chat" — making
      // real, persisted chats unrecognizable (and easy to mistake for lost
      // data) in the sidebar after a reload.
      const convRow = conversations.find((c) => c.id === conversationId);
      const needsTitle = role === 'user' && (!convRow || convRow.title === "New Chat" || convRow.title === "Private Chat" || !convRow.title);
      if (data && needsTitle) {
        const titlePlain = content.trim().split(/\s+/).slice(0, 3).join(' ').slice(0, 25) || 'New Chat';
        const title = await chatPrivate.wrapForStorage(titlePlain);
        if (title !== null) {
          await backend.from('conversations').update({ title, updated_at: new Date().toISOString() }).eq('id', conversationId);
        }
        const displayTitle = chatPrivate.active
          ? "Private Chat"
          : titlePlain;
        setConversations(prev => prev.map(c => c.id === conversationId ? { ...c, title: displayTitle } : c));
      }
      return data;
    } catch (err: any) {
      console.error("[chat] saveMessage FAILED:", err?.message || err);
      // Don't show a toast here — it would spam the user on every message.
      // The conversation-creation toast above is sufficient.
      return null;
    }
  };

  // ── Opt-1: single vault commit for a streamed assistant turn ─────────────
  //
  // While a reply streams, the full text lives ONLY in memory (rAF-batched
  // React state); nothing is encrypted or written per token. At turn end the
  // reply is encrypted exactly once and committed via commitAssistantMessage.
  // If the visibility/pagehide safety flush already inserted a marked partial
  // row for this turn, that row is UPDATED in place — the flush and the
  // commit are the same row, never duplicates. Private mode / Kill Switch
  // behavior is unchanged: the same encrypt-or-null gate applies everywhere
  // (a failed encryption still skips the DB write entirely).
  interface InFlightAssistantTurn {
    conversationId: string;
    content: string;
    partialRowId: string | null;
    /** Synchronous latch — a turn flushes at most once. */
    flushed: boolean;
    /** True only while the stream is in flight (cleared when it settles). */
    active: boolean;
    /** Set while the flush insert is pending; the final commit awaits it. */
    flushPromise: Promise<void> | null;
  }
  const inFlightAssistantRef = useRef<InFlightAssistantTurn | null>(null);

  /**
   * Insert a marked PARTIAL row for an in-flight streamed reply when the tab
   * is being hidden (visibilitychange → hidden / pagehide). The row carries
   * an explicit interruption marker and is never a complete reply; the turn's
   * final commitAssistantMessage updates it in place. Best-effort by design:
   * signed-out users, guest conversations, private-mode encryption failures
   * and DB errors all leave the turn unflushed — the final commit then
   * inserts normally.
   */
  const flushPartialAssistantRow = (): Promise<void> => {
    const inFlight = inFlightAssistantRef.current;
    if (!inFlight || !inFlight.active || inFlight.flushed || !inFlight.content.trim()) {
      return Promise.resolve();
    }
    const currentUser = userRef.current;
    if (!currentUser || isGuestConversationId(inFlight.conversationId)) {
      return Promise.resolve();
    }
    // Synchronous latch: concurrent visibility events flush exactly once.
    inFlight.flushed = true;
    const flushPromise = (async () => {
      const marked = `${inFlight.content}\n\n_[Response interrupted — the tab was hidden mid-stream]_`;
      try {
        const contentToSave = await chatPrivate.wrapForStorage(marked);
        // Strict encrypt-or-null: private-mode failures must skip the write.
        if (contentToSave === null) {
          console.warn("[chat] private-mode encryption failed — partial flush skipped");
          return;
        }
        const { data, error: insertError } = await backend
          .from('messages')
          .insert({
            conversation_id: inFlight.conversationId,
            user_id: currentUser.id,
            content: contentToSave,
            role: 'assistant',
            personality,
          })
          .select().single();
        if (!insertError && data) {
          inFlight.partialRowId = data.id;
        } else if (insertError) {
          console.warn("[chat] partial flush insert failed — final commit will insert normally");
        }
      } catch (e) {
        console.warn("[chat] partial flush failed — final commit will insert normally", e);
      }
    })();
    inFlight.flushPromise = flushPromise;
    return flushPromise;
  };

  // Safety-flush wiring — a mid-stream tab-hide or unload would otherwise
  // lose the whole memory-buffered reply. Intentionally NO deps array: the
  // listeners re-subscribe with a fresh closure each render, so the flush
  // always sees the current user/personality/private-mode state.
  useEffect(() => {
    const onHide = () => { void flushPartialAssistantRow(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  });

  /**
   * THE single vault commit for an assistant turn. When the safety flush
   * already inserted this turn's partial row, the full content updates that
   * row IN PLACE (same encrypt-or-null gate); otherwise it inserts through
   * the normal saveMessage path exactly once.
   */
  const commitAssistantMessage = async (
    content: string,
    conversationId: string,
    metadata?: ChatMessageMetadata | null,
  ): Promise<void> => {
    const inFlight = inFlightAssistantRef.current;
    // The flush may still be inserting — wait it out so the in-place update
    // below can never race a duplicate insert.
    if (inFlight?.flushPromise) await inFlight.flushPromise;
    if (inFlight && inFlight.partialRowId && inFlight.conversationId === conversationId) {
      try {
        const contentToSave = await chatPrivate.wrapForStorage(content);
        if (contentToSave === null) {
          console.warn("[chat] private-mode encryption failed — in-flight row left as flushed partial");
          return;
        }
        const metadataToSave = await encodeMessageMetadata(metadata, (plain) =>
          chatPrivate.wrapForStorage(plain),
        );
        const { error: updateError } = await backend
          .from('messages')
          .update({
            content: contentToSave,
            ...(metadataToSave ? { metadata: metadataToSave } : {}),
          })
          .eq('id', inFlight.partialRowId);
        if (updateError) {
          console.error("[chat] in-flight row update FAILED:", updateError?.message || updateError);
        }
      } catch (e) {
        console.error("[chat] commitAssistantMessage(update) failed:", e);
      }
      return;
    }
    // No flush happened — this is the turn's ONE insert.
    await saveMessage(content, 'assistant', conversationId, metadata ?? null);
  };

  /** Engage private mode for the current (or newly ensured) conversation. */
  const startPrivateModeForCurrentConversation = async () => {
    let conversationId = currentConversationId;
    if (user && !conversationId) {
      conversationId = await ensureConversation();
    }
    if (!conversationId && !user) {
      const guestConvId = `guest-${Date.now()}`;
      setCurrentConversationId(guestConvId);
      setConversations((prev) => [
        { id: guestConvId, title: "Private Chat", created_at: new Date().toISOString() },
        ...prev,
      ]);
      conversationId = guestConvId;
    }
    if (!conversationId) return;

    const ok = await chatPrivate.enablePrivateMode({
      conversationId,
      messages: messages.filter((m) => m.id !== "welcome"),
      isGuest: isGuestConversationId(conversationId),
    });
    if (!ok) return;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId ? { ...c, title: "Private Chat" } : c,
      ),
    );
    if (user && !isGuestConversationId(conversationId)) {
      await loadConversation(conversationId);
    }
  };

  const handleEnableChatEncryption = async () => {
    // Final completion phase: if this account has no vault yet but legacy
    // device-global vault material exists, offer passphrase-verified recovery
    // instead of silently minting a fresh vault (which would permanently
    // orphan the legacy ciphertext). Recovery restores the legacy key, so
    // startPrivateModeForCurrentConversation keeps it (enablePrivateMode skips
    // re-engagement when the vault is already unlocked).
    if (e2ee.legacyVaultAvailable && !e2ee.isUnlocked) {
      setLegacyVaultRecoveryOpen(true);
      return;
    }
    await startPrivateModeForCurrentConversation();
  };

  const handleLegacyVaultRestore = async (passphrase: string): Promise<boolean> => {
    const recovered = await e2ee.recoverLegacyVault(passphrase);
    if (recovered) {
      setLegacyVaultRecoveryOpen(false);
      await startPrivateModeForCurrentConversation();
    }
    return recovered;
  };

  const handleLegacyVaultStartFresh = async () => {
    setLegacyVaultRecoveryOpen(false);
    await startPrivateModeForCurrentConversation();
  };

  type ChatCompletionMessage = {
    role: string;
    content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
    /** Stable message id — compaction traceability anchor (Intelligent Workspace Batch 1). */
    id?: string;
  };

  // === Intelligent-workspace Batch 2/4 — Stealth RAG ingestion ===
  // Drag-and-drop onto the chat ingests documents into the local index
  // (extraction reuses documentIntelligence; embeddings follow the user's
  // preference). Does NOT attach the file to a message — that remains the
  // composer's paperclip flow. Cancellable per file; failures are per-file.
  const ingestFiles = useCallback(
    async (files: File[]) => {
      if (!user || files.length === 0) return;
      const rag = await import("@/lib/rag");
      const preference = rag.getEmbeddingPreference(user.id);
      // Tier-1: preference drives the embedder (lexical default, on-device
      // neural when opted in + cached, BYOK remote when consented).
      const byok = getByokConfig();
      const { embedder } = await rag.resolveEmbedderForPreference(preference, {
        apiKey: byok?.apiKey,
        provider: byok?.provider,
      });
      setRagIndexingCount(files.length);
      const results = await Promise.allSettled(
        files.map(async (file) => {
          try {
            const ingested = await rag.ingestDocument(file, {
              userId: user.id,
              projectId: null,
              embedder,
            });
            // GA4 (privacy-safe: extension enum only — never the filename).
            const rawExt = file.name.includes(".") ? file.name.split(".").pop() : null;
            const fileExt =
              rawExt && /^[a-zA-Z0-9]{1,8}$/.test(rawExt) ? rawExt.toLowerCase() : "unknown";
            trackEvent("rag_doc_uploaded", { file_ext: fileExt });
            return ingested;
          } catch (error) {
            const message = error instanceof Error ? error.message : "Indexing failed.";
            toast({ title: `Could not index ${file.name}`, description: message, variant: "destructive" });
            throw error;
          }
        }),
      );
      setRagIndexingCount(0);
      const fulfilled = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
      const dupes = fulfilled.filter((r) => r.duplicate).length;
      const fresh = fulfilled.length - dupes;
      if (fulfilled.length > 0) {
        setRagRefreshKey((k) => k + 1);
        toast({
          title: `Indexed ${fresh} document${fresh === 1 ? "" : "s"}${dupes ? ` · ${dupes} already indexed` : ""}`,
          description: "Relevant passages are now retrieved automatically while you chat.",
        });
      }
    },
    [user],
  );

  // Window-level drag-and-drop: drop anywhere on the chat page to index.
  // (The composer paperclip keeps its own attachment flow.)
  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types?.includes("Files")) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.types?.includes("Files")) return;
      event.preventDefault();
      const files = Array.from(event.dataTransfer.files ?? []);
      if (files.length > 0) void ingestFiles(files);
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [ingestFiles]);

  // === Intelligent-workspace Batch 3/4 — MCP intent-based invocation ===
  // Returns "handled" when the message was routed to a local tool (approved,
  // denied, or failed visibly), "skip" when no authorized tool matched.
  const tryMcpInvocation = useCallback(
    async (messageText: string): Promise<"handled" | "skip"> => {
      const connection = loadConnection();
      if (!connection) return "skip";
      const client = new McpBridgeClient(connection);
      let servers;
      try {
        servers = await client.listServers();
      } catch {
        return "skip"; // bridge not running — chat proceeds; Settings shows status
      }
      const authorized = servers
        .filter((s) => s.status === "ready")
        .flatMap((s) => s.tools.map((tool) => ({ server: s.server, tool })));
      const match = matchMessageToTool(messageText, authorized);
      if (!match) return "skip";

      const toolKey = `${match.server}/${match.tool.name}`;
      const category = permissionCategory(match.tool);
      const args = extractArgsFromMessage(messageText, match.tool);
      const grants = loadGrants();
      const permission = checkPermission(toolKey, match.tool, grants);

      const finishWithCard = (content: string, outcome: "ok" | "error" | "denied") => {
        recordActivity({
          ts: new Date().toISOString(),
          server: match.server,
          tool: match.tool.name,
          outcome,
          detail: content.slice(0, 120),
        });
        const cardId = `mcp-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: cardId,
            type: "ai",
            content,
            timestamp: new Date(),
            toolExecution: { tool: `local:${match.server}/${match.tool.name}`, status: outcome === "ok" ? "completed" : outcome === "denied" ? "failed" : "failed", params: {} },
          },
        ]);
        if (user) {
          void (async () => {
            const convId = await resolveConversationId();
            if (!convId || isGuestConversationId(convId)) return;
            void saveMessage(content, "assistant", convId, buildMessageMetadata({
              tool: `local:${match.server}/${match.tool.name}`,
            })).catch(() => {});
          })();
        }
      };

      if (permission.decision === "denied-by-user") {
        finishWithCard(`Local tool \`${toolKey}\` is currently denied in Settings → Local Tools. Re-allow it there to use it here.`, "denied");
        return "handled";
      }

      let approved = permission.decision === "allowed";
      if (!approved) {
        approved = await new Promise<boolean>((resolve) => {
          setMcpApproval({
            server: match.server,
            tool: match.tool.name,
            category,
            args,
            description: match.tool.description,
            resolve,
          });
        });
        setMcpApproval(null);
      }
      if (!approved) {
        recordActivity({ ts: new Date().toISOString(), server: match.server, tool: match.tool.name, outcome: "denied" });
        finishWithCard(`Not executed — you declined the \`${match.tool.name}\` tool call. Nothing was sent to your local bridge.`, "denied");
        return "handled";
      }

      try {
        const result = await client.invoke(match.server, match.tool.name, args);
        const text = (result.content ?? []).map((c) => (typeof c.text === "string" ? c.text : "")).filter(Boolean).join("\n") || "(tool returned no content)";
        if (result.isError) {
          finishWithCard(`The local tool \`${toolKey}\` reported a failure:\n\n${text}`, "error");
        } else {
          finishWithCard(`**Local tool result — \`${toolKey}\`**\n\n${text}`, "ok");
        }
        return "handled";
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Invocation failed.";
        finishWithCard(`Local tool \`${toolKey}\` failed: ${detail}`, "error");
        return "handled";
      }
    },
    [user, resolveConversationId, isGuestConversationId],
  );

  // Cross-chat linking — resolved titles for citation labels. Kept in a ref
  // so the turn-commit path can cite the source chat without re-rendering
  // runChatCompletion's dependency list.
  const conversationTitlesRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    const map = new Map<string, string>();
    for (const c of conversations) map.set(c.id, c.title);
    conversationTitlesRef.current = map;
  }, [conversations]);

  const runChatCompletion = useCallback(
    async (
      chatMessages: ChatCompletionMessage[],
      conversationId: string,
      chatFlags?: {
        webSearch?: boolean;
        searchQuery?: string;
        deepResearch?: boolean;
        researchQuery?: string;
      },
    ): Promise<string | undefined> => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Opt-7 (dev-only, zero network) — turn timing: TTFT is measured from
      // the runner's start to the FIRST streamed delta (local or cloud).
      const turnT0 = perfNow();
      let ttftLogged = false;

      let augmented = chatMessages;
      const lastUserMsg = [...chatMessages].reverse().find((m) => m.role === "user");
      const lastUser =
        typeof lastUserMsg?.content === "string"
          ? lastUserMsg.content.trim()
          : Array.isArray(lastUserMsg?.content)
            ? (lastUserMsg.content.find((p) => p.type === "text") as { text?: string } | undefined)?.text?.trim() ?? ""
            : "";

      // Intelligent-workspace Batch 1/2: resolve the ACTUAL provider context
      // once, up front — used by the token budget AND by Stealth RAG's
      // remote-embedding decision (which must never switch providers).
      const accessModeForBudget = getCachedAiAccessMode();
      const byokForBudget = accessModeForBudget === "byok" ? getByokConfig() : null;

      const userMemoryContext = await buildMemoryContextForUser(user);
      if (userMemoryContext) {
        augmented = [{ role: "system", content: userMemoryContext }, ...augmented];
      }

      // Intelligent-workspace Batch 2 (Stealth RAG): automatic retrieval.
      // When the user has indexed documents, relevant passages are retrieved
      // for THIS message and injected as one system block (with source
      // references). Rules: relevance threshold + top-K + char budget decide
      // what is sent; unrelated content is rejected; retrieval failure is
      // non-fatal (chat proceeds without context). The RAG module is
      // dynamically imported so it stays out of the initial chat bundle.
      let ragContext: { sources: Array<{ name: string; chunks: number }>; localProcessing: boolean; providerIds: string[] } | null = null;
      if (user && lastUser.length >= 3) {
        try {
          const rag = await import("@/lib/rag");
          const preference = rag.getEmbeddingPreference(user.id);
          const { embedder } = await rag.resolveEmbedderForPreference(preference, {
            apiKey: byokForBudget?.apiKey,
            provider: byokForBudget?.provider,
          });
          const result = await rag.retrieveContext(lastUser, {
            userId: user.id,
            projectId: null, // chat-level scope; project-scoped retrieval ships with the workspace wiring
            embedder,
            signal: controller.signal,
          });
          if (result) {
            const formatted = rag.formatRetrievedContext(result);
            augmented = [{ role: "system", content: formatted.systemContent }, ...augmented];
            ragContext = {
              sources: rag.summarizeSources(result),
              localProcessing: result.localProcessing,
              providerIds: result.embeddingProviders,
            };
          }
        } catch (error) {
          // Retrieval must never break chat.
          console.warn("[rag] retrieval failed (non-fatal)", error);
        }
      }

      // Cross-chat linking: recall relevant passages from ALL of the user's
      // OTHER conversations and inject them as one system block. The offline
      // model then answers with context from every linked chat, not just the
      // current thread (the block reaches the local payload through
      // prepareLocalMessages' system-block folding and the cloud payload as
      // a system message). Privacy: skipped entirely while private mode is
      // active; the corpus is on-device and lexical (zero network). One
      // passage per conversation keeps several chats represented.
      let crossChatMemory: { chats: number; passages: number } | null = null;
      if (!chatPrivate.active && lastUser.length >= 3) {
        try {
          const cc = await import("@/lib/memory/crossChatMemory");
          const recalled = await cc.recallCrossChat(lastUser, {
            ownerId: user?.id ?? GUEST_LOCAL_UID,
            excludeConversationId: conversationId,
          });
          if (recalled) {
            augmented = [{ role: "system", content: recalled.block }, ...augmented];
            crossChatMemory = { chats: recalled.chats, passages: recalled.passages };
          }
        } catch (error) {
          // Linking must never break chat either.
          console.warn("[cross-chat memory] recall failed (non-fatal)", error);
        }
      }

      // Document generation — ONLY on explicit slash command (/doc, /draft,
      // /write, /document). Removed the auto-detection that matched casual
      // mentions of "report", "email", "memo", "article" etc. — that caused
      // unwanted document generation (audit fix, see commit ea8e98f).
      const isExplicitDocCommand = /^\/(doc|draft|write|document)\b/i.test(lastUser);

      if (isExplicitDocCommand) {
        const docTypeMatch = inferDocumentTypeFromMessage(lastUser);
        const inferredType = docTypeMatch || "report";
        const docDirective = `[PUBLICATION-QUALITY DOCUMENT STANDARDS]
You are generating a world-class, publication-grade ${inferredType}.
Structure and Content Guidelines:
- Line 1: '# Title' (descriptive, authoritative)
- Line 2: '*Subtitle with key scope or date*'
- Include an '## Executive Summary' or '## Abstract'
- Where relevant, include key metrics using [STAT: value | label] syntax (e.g. [STAT: 99.9% | Availability SLA] or [STAT: +45% | Projected ROI])
- Use clean Markdown tables with aligned headers for data or comparisons
- Use structured headings: ## for major sections, ### for subsections
- Include concrete recommendations or next steps
- Include a '## References' section if data or research is cited
- NO throat-clearing opening (e.g. 'Sure!', 'Here is your document', 'Below is...'). Begin immediately with '# Title'.
- Output ONLY the finished Markdown document.`;
        augmented = [{ role: "system", content: docDirective }, ...augmented];
      }



      const routerMessages = augmented.map((m) => ({
        role: m.role as "user" | "assistant" | "system",
        content: m.content,
        ...(m.id ? { id: m.id } : {}),
      }));

      const shadowMatchInitial = lastUser.match(/@([a-zA-Z0-9_-]+)-shadow/i);
      if (shadowMatchInitial) {
        const shadowName = shadowMatchInitial ? shadowMatchInitial[1] : "User";
        routerMessages.unshift({
          role: "system",
          content: `You are acting as the Shadow Twin for ${shadowName}. You must speak and act entirely on their behalf based on their specific context, tone, and knowledge. Do not break character. Do not say you are an AI.`
        });
        augmented.unshift({
          role: "system",
          content: `You are acting as the Shadow Twin for ${shadowName}. You must speak and act entirely on their behalf based on their specific context, tone, and knowledge. Do not break character. Do not say you are an AI.`
        });
      }

      const hasMultimodalImage = chatMessages.some((m) => Array.isArray(m.content));

      if (!isCloudChatConfigured() && !isDemoMode) {
        throw new Error(
          `Chat is not configured for this build. ${DESKTOP_ENV_SETUP_HINT}`,
        );
      }

      const learnedHint = getChatDefaults()?.systemHintAddon;
      const memoryContext = getMemoryContext();
      const businessMemory = [learnedHint, memoryContext].filter(Boolean).join("\n").trim();


      const raiseChatHttpError = async (status: number, rawBody: string) => {
        let detail = "Chat request failed";
        try {
          const errJson = JSON.parse(rawBody);
          detail = typeof errJson.error === "string" ? errJson.error : detail;
        } catch {
          detail = rawBody || detail;
        }
        if (status === 402) {
          throw new Error(
            "The free platform quota is temporarily exhausted. Add your own AI provider API key in Settings (BYOK) to keep chatting — it is free and unlimited.",
          );
        }
        throw new Error(detail);
      };

      const aiMessageId = (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }));
      let assistantContent = "";

      // SPEED: coalesce setMessages calls to one per frame so streaming
      // doesn't trigger a full React reconcile on every SSE chunk.
      let pendingContent: string | null = null;
      let rafId: number | null = null;
      const shadowMatch = lastUser.match(/@([a-zA-Z0-9_-]+)-shadow/i);
      const isShadowTwin = !!shadowMatch;
      const shadowTwinName = shadowMatch ? `${shadowMatch[1]}-shadow` : undefined;

      // Batch 4: provider-source label captured from streamCloudChat's result.
      // Set on the final assistant message so MessageBubble can render the
      // source provenance (BYOK provider / shared / local / omniroute).
      let assistantSource: string | undefined;
      let assistantModelUsed: string | undefined;
      let assistantProvider: string | undefined;

      const flushAssistant = () => {
        rafId = null;
        if (pendingContent === null) return;
        const content = pendingContent;
        pendingContent = null;
        setMessages((prev) => {
          const exists = prev.find((m) => m.id === aiMessageId);
          if (exists) {
            return prev.map((m) =>
              m.id === aiMessageId ? { ...m, content,
                source: assistantSource ?? m.source,
                modelUsed: assistantModelUsed ?? m.modelUsed,
                provider: assistantProvider ?? m.provider } : m,
            );
          }
          return [
            ...prev,
            { id: aiMessageId, type: "ai", content, timestamp: new Date(), isShadowTwin, shadowTwinName,
              source: assistantSource, modelUsed: assistantModelUsed, provider: assistantProvider },
          ];
        });
      };
      const pushAssistant = (content: string) => {
        assistantContent = content;
        pendingContent = content;
        if (rafId === null) {
          rafId = typeof requestAnimationFrame !== "undefined"
            ? requestAnimationFrame(flushAssistant)
            : (setTimeout(flushAssistant, 16) as unknown as number);
        }
      };
      const finalizeAssistant = () => {
        if (rafId !== null) {
          if (typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(rafId);
          else clearTimeout(rafId as unknown as number);
          rafId = null;
        }
        if (pendingContent !== null) flushAssistant();
      };

      // Intelligent-workspace Batch 1: replace the fixed `slice(-14)` cap
      // with a provider-aware context budget + non-destructive compaction.
      //  - resolveContextBudget reads the ACTUAL provider/model (BYOK config
      //    or the shared gateway) instead of assuming one window fits all.
      //  - compactForBudget always keeps a verbatim recent tail (14 messages,
      //    matching the old window) plus every continuity-protected message
      //    (decisions, requirements, constraints, tasks, questions, file/
      //    research references) regardless of age; older unprotected runs
      //    become locally-computed extractive summaries with source-message
      //    traceability. Original history is never mutated or deleted.
      //  - When everything fits the budget, the full history is sent — the
      //    old behavior, unchanged.
      const systemPromptContent = `${buildChatSystemPrompt({
        personality,
        businessMemory,
      })}\n\n${getModePrompt(chatMode)}`;

      const budget = resolveContextBudget(
        byokForBudget ? byokForBudget.provider : "shared",
        byokForBudget?.model,
        { requestedMaxOutputTokens: 8192 },
      );

      const compaction = compactForBudget({
        messages: routerMessages.map((m, i) => ({
          id: m.id ?? `hist-${i}`,
          role: m.role,
          content:
            typeof m.content === "string"
              ? m.content
              : m.content.map((p) => (p.type === "text" ? p.text : "")).join("\n"),
        })),
        budget,
        fixedPrefixTokens: estimateTokens(systemPromptContent),
        recentKeepCount: 14,
      });

      const trimmedRouterMessages: typeof routerMessages = [];
      for (const entry of compaction.outgoing) {
        if (entry.kind === "message") {
          // Reference the ORIGINAL router message — rich array content
          // (vision image parts) passes through untouched.
          trimmedRouterMessages.push(routerMessages[entry.sourceIndex]);
        } else {
          trimmedRouterMessages.push({
            role: "system" as const,
            content:
              `[Compacted earlier conversation — ${entry.block.sourceCount} messages summarized; originals remain in history]\n${entry.block.summary}`,
          });
        }
      }

      // Compaction summaries persist separately from the conversation for
      // traceability and later inspection; originals are never overwritten.
      if (compaction.blocks.length > 0 && user && conversationId && !isGuestConversationId(conversationId)) {
        void saveCompactionBlocks(user.id, conversationId, compaction.blocks).catch((e) =>
          console.warn("[chat] compaction persistence failed", e),
        );
      }

      const cloudMessages: CloudChatMessage[] = [
        {
          role: 'system',
          content: systemPromptContent,
        },
        ...trimmedRouterMessages.map((m) => ({
          role: (m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user') as CloudChatMessage['role'],
          content: m.content as CloudChatMessage['content'],
        })),
      ];

      // Opt-4 — on-device payload: ONE byte-stable system message (persona
      // head + format rules — the KV-cache-reusable prefix), with the
      // turn-scoped context (date line, memory, mode prompt) moved into the
      // newest user turn, an 8-turn sliding window, and RAG/doc/compaction
      // system blocks folded into the user-turn context automatically. The
      // cloud payload above is untouched — cloud prompts keep their shape.
      const scParts = buildChatSystemPromptParts({ personality, businessMemory });
      const localStaticSystem = `${scParts.head}\n${scParts.tail}`;
      const localDynamicContext = [scParts.dateLine, scParts.memoryBlock.trim()]
        .filter(Boolean)
        .join("\n\n");
      const localMessages = fitMessagesToLocal(
        prepareLocalMessages(cloudMessages, {
          staticSystem: localStaticSystem,
          dynamicContext: localDynamicContext || undefined,
        }),
      );
      // Mode-aware sampling: precision modes run cold, everyday chat warm.
      const localTemperature = chatMode === "reasoning" || chatMode === "document" ? 0.15 : 0.7;

      // --- Prefer-local routing (final completion phase) --------------------
      // Honors the explicit "Prefer on-device AI" opt-in (Settings → Chat
      // behavior → ChatAIPreferencesCard). Contract:
      //  - The engine module is dynamically imported so @mlc-ai/web-llm stays
      //    out of the chat bundle unless the user actually opted in.
      //  - Local replies carry source:"local" — MessageBubble renders the
      //    on-device provenance shield — cloud replies keep their provider
      //    label.
      //  - Escalation: hard frontier tasks (vision, web search/fetch,
      //    structured/agentic output, explicit cloud model) skip the local
      //    engine and run on the cloud tier — the user's BYOK key when
      //    present, else a clear "add your key" prompt. Size-only overflows
      //    degrade to a context-fitted local run instead of failing, and
      //    greetings/small talk always stay on-device — a plain "hi" must
      //    never dead-end with "Message failed".
      //  - NO silent provider switch: if the local engine fails mid-turn the
      //    error is surfaced instead of quietly retrying on cloud; while
      //    OFFLINE it fails with actionable guidance.
      // Guests share the "guest" routing slot so the header's model switcher
      // works before sign-in too — the switcher writes the same key.
      const preferLocal = getPreferLocal(user?.id ?? GUEST_LOCAL_UID);
      if (preferLocal && shouldEscalateToCloud(cloudMessages)) {
        // Heavy task — the private tier only covers everyday chat. Fall
        // through to the cloud path: streamCloudChat routes it to the BYOK
        // key when present, degrades size-only overflows to a context-fitted
        // local run, and only surfaces the honest escalation error for hard
        // frontier tasks (vision / web / structured / explicit cloud model).
        console.info("[chat] prefer-local: task exceeds on-device scope — cloud tier or fitted local fallback");
      }
      if (preferLocal && !shouldEscalateToCloud(cloudMessages)) {
        const { localInferenceEngine, waitForLocalEngineReady } = await import("@/offline/LocalInferenceEngine");
        const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;

        // Make the engine actually usable for THIS message:
        //  1. An init already in flight (mount prewarm / background install)
        //     gets a bounded chance to finish — this message stays on-device
        //     instead of bouncing to cloud while the engine compiles.
        //  2. An idle/errored engine gets a prewarm kick. It is awaited only
        //     when the weights are already cached (warm-up needs no network —
        //     this is what makes OFFLINE private chat work instead of
        //     dead-ending); a cold download runs in the background and this
        //     message goes to cloud under the notice below.
        let engineState = localInferenceEngine.getState();
        if (engineState === "downloading" || engineState === "loading") {
          await waitForLocalEngineReady(25_000, controller.signal);
          engineState = localInferenceEngine.getState();
        }
        if (engineState === "idle" || engineState === "error") {
          // Cache-gated warm-up across BOTH engines: Shadow-Core-1.7B
          // (wllama/OPFS — the single-model catalog) and any legacy web-llm
          // tier still in the Cache API. Never a cold download — the old
          // unconditional initialize() here kicked off a doomed web-llm load
          // of "shadow-core-1.7b" (an id web-llm has never known), so every
          // prefer-local message burned 30s and bounced to cloud.
          const { warmCachedLocalEngine } = await import("@/services/modelManager");
          const warmed = await warmCachedLocalEngine(controller.signal).catch(() => false);
          if (warmed) engineState = "ready";
        }

        if (engineState === "ready") {
          // Dispatch to the engine that actually warmed: Shadow-Core runs on
          // wllama, whose state machine is separate from web-llm's — the
          // legacy engine below would report "not loaded" against it.
          const scApi = await import("@/services/shadowCoreEngine");
          let localResult: CloudChatResult;
          if (scApi.isShadowCoreLoaded()) {
            try {
              // Opt-4: the prepared payload (single static system + windowed
              // history — the KV-cache-stable prefix), a mode-aware
              // temperature, and the catalog output cap.
              const { content } = await scApi.generateShadowCoreChat(localMessages as ShadowCoreChatMessage[], {
                signal: controller.signal,
                temperature: localTemperature,
                maxTokens: 1024,
                onDelta: (accumulated) => {
                  if (!ttftLogged) { ttftLogged = true; logTtftMs(perfNow() - turnT0, { source: "local" }); }
                  pushAssistant(accumulated);
                },
              });
              localResult = { content, source: "local", modelUsed: SHADOW_CORE_MODEL_ID };
            } catch (error) {
              localResult = {
                content: "",
                error: `On-device generation failed: ${error instanceof Error ? error.message : String(error)}`,
                source: "local",
                modelUsed: SHADOW_CORE_MODEL_ID,
              };
            }
          } else {
            localResult = await localInferenceEngine.generate(localMessages, {
              signal: controller.signal,
              temperature: 0.7,
              onDelta: (accumulated) => pushAssistant(accumulated),
            });
          }

          // The web-llm engine acknowledged ready but failed to serve the
          // turn (GPU-lost, OOM, crashed mid-init). Before dead-ending, offer
          // the Tier-1 HF worker (WASM) when its weights are already cached.
          if (localResult.error && !localResult.content) {
            const { generateHfChatFallback } = await import("@/services/modelManager");
            const hfFallback = await generateHfChatFallback(localMessages, {
              signal: controller.signal,
              temperature: 0.7,
              onDelta: (accumulated) => pushAssistant(accumulated),
            });
            if (hfFallback && (hfFallback.content || hfFallback.error)) localResult = hfFallback;
          }

          if (localResult.error && !localResult.content) {
            // Local generation failed — surface the error honestly.
            finalizeAssistant();
            throw new Error(localResult.error);
          }
          if (localResult.error && localResult.content) {
            // Partial on-device reply (output-cap trim / mid-generation
            // failure): previously the error was silently dropped and the
            // truncated text looked like a complete answer. Mirror the cloud
            // path — show what arrived, mark it incomplete, never persist
            // the truncation as if it were the full reply.
            pushAssistant(`${localResult.content}\n\n_[Response interrupted — ${localResult.error}]_`);
            finalizeAssistant();
            toast({ title: "Response incomplete", description: localResult.error, variant: "destructive" });
          } else if (localResult.content) {
            pushAssistant(localResult.content);
          }
          finalizeAssistant();

          // Batch R1 — capture structured shadowdata blocks from local replies
          // (no citations: local inference has no web access).
          const localResearchBlocks = extractResearchDataBlocks(localResult.content).blocks;
          if (localResearchBlocks.length) {
            setMessages((prev) => prev.map((m) =>
              m.id === aiMessageId ? { ...m, researchData: localResearchBlocks } : m,
            ));
          }

          // Product bookkeeping (no cloud cost tracking — local is free).
          session.recordModelCall();
          if (localResult.content && user) {
            void saveMessage(localResult.content, "assistant", conversationId, buildMessageMetadata({
              researchData: localResearchBlocks.length ? localResearchBlocks : undefined,
              source: "local",
            })).catch((e) =>
              console.warn("[chat] saveMessage(assistant/local) failed", e),
            );
          }
          if (localResult.content.trim().length > 0) {
            recordSuccessfulChatSession();
            recordFunnelEvent("first_reply");
            markHasChatted();
          }
          // Privacy ledger: journal the on-device run so the user can verify
          // that this reply never left the browser (tamper-evident journal).
          void logMemoryEvent(
            "chat",
            "On-device inference completed",
            `Reply generated locally by ${localResult.modelUsed || "the on-device model"} — nothing left this browser.`,
            { deviceRun: true, cloudUpload: false, model: localResult.modelUsed },
          ).catch(() => {});
          return localResult.content || undefined;
        }

        // Legacy path (or web-llm engine never activated): the HF transformers
        // worker — Qwen2.5 q4 on WASM — still answers on devices that cached
        // it BEFORE the single-model catalog (it is no longer installable).
        // Runs ONLINE and OFFLINE alike (cached weights need no network);
        // never a surprise multi-hundred-MB download.
        {
          const { generateHfChatFallback } = await import("@/services/modelManager");
          const hfFallback = await generateHfChatFallback(localMessages, {
            signal: controller.signal,
            temperature: 0.7,
            onDelta: (accumulated) => pushAssistant(accumulated),
          });
          if (hfFallback && !hfFallback.error && hfFallback.content) {
            pushAssistant(hfFallback.content);
            finalizeAssistant();
            session.recordModelCall();
            if (user) {
              void saveMessage(hfFallback.content, "assistant", conversationId, buildMessageMetadata({
                source: "local",
              })).catch((e) => console.warn("[chat] saveMessage(assistant/local) failed", e));
            }
            if (hfFallback.content.trim().length > 0) {
              recordSuccessfulChatSession();
              recordFunnelEvent("first_reply");
              markHasChatted();
            }
            void logMemoryEvent(
              "chat",
              "On-device inference completed",
              `Reply generated locally by ${hfFallback.modelUsed || "the on-device fallback model"} — nothing left this browser.`,
              { deviceRun: true, cloudUpload: false, model: hfFallback.modelUsed },
            ).catch(() => {});
            return hfFallback.content;
          }
        }

        if (isOffline) {
          throw new Error(
            "You're offline and the on-device model isn't installed yet. Reconnect once to install it " +
            "from the model manager (chat header → model switcher, one-time download) — after that, chat works fully offline.",
          );
        }

        // Online but engine not loaded — fall through to cloud with an
        // explicit one-time notice (never a silent provider switch).
        if (!preferLocalNoticeShownRef.current) {
          preferLocalNoticeShownRef.current = true;
          toast({
            title: "Local AI not loaded",
            description:
              "Using the cloud provider for this message. Open the model manager (chat header → model switcher) to load the on-device engine and chat locally.",
          });
        }
      }

      // Opt-1 — register the in-flight turn: the streamed reply lives ONLY in
      // memory while this runs, so a mid-stream tab-hide flushes a marked
      // partial row (once), and the final commit updates that row in place
      // instead of inserting a duplicate.
      inFlightAssistantRef.current = {
        conversationId,
        content: "",
        partialRowId: null,
        flushed: false,
        active: true,
        flushPromise: null,
      };
      const { content: streamedContent, error: cloudError, source: resultSource, modelUsed: resultModel, provider: resultProvider, citations: resultCitations, usage: resultUsage, needsSetup: resultNeedsSetup } = await streamCloudChat(cloudMessages, {
        signal: controller.signal,
        temperature: 0.7,
        // Landing-page open demo: route to the same-origin gateway so a guest
        // gets a real streamed answer instead of a sign-in wall.
        demo: isDemoMode,
        // Intelligent-workspace Batch 1: clamp the requested completion cap to
        // the selected provider's documented output limit instead of a fixed
        // 8192 that exceeded some providers' entire context windows.
        maxTokens: budget.reservedOutput,
        onDelta: (accumulated) => {
          if (!ttftLogged) { ttftLogged = true; logTtftMs(perfNow() - turnT0, { source: "cloud" }); }
          pushAssistant(accumulated);
          // Opt-1: the buffer mirrors the latest text for the safety flush.
          if (inFlightAssistantRef.current) inFlightAssistantRef.current.content = accumulated;
          // Fire token-cost tracker — one call per delta chunk
          costTracker.onToken(byokForBudget?.model || "shared");
        },
      }).finally(() => {
        // The stream settled (clean, partial, or thrown) — no flush after this.
        if (inFlightAssistantRef.current) inFlightAssistantRef.current.active = false;
      });

      // Batch 4: capture the response's source provenance so the rendered
      // assistant message can display its provider-source label.
      if (resultSource) assistantSource = resultSource;
      if (resultModel) assistantModelUsed = resultModel;
      if (resultProvider) assistantProvider = resultProvider;

      if (cloudError && !streamedContent) {
        // Free-AI router exhausted every route (no key, vault empty, on-device
        // model absent): swap the bare error toast for the recovery card so
        // the visitor is one tap from chatting (install on-device or paste a
        // free key) instead of reading dead-end copy.
        if (resultNeedsSetup) setZeroSetupNeeded(true);
        throw new Error(cloudError);
      }
      if (cloudError && streamedContent) {
        // Mid-stream failure with partial output: show what arrived, mark it
        // incomplete, and commit it WITH the interruption marker — it must
        // never be persisted as if the stream had completed cleanly. Opt-1:
        // this is also the turn's single vault commit (or the in-place
        // update of the safety-flushed partial row).
        pushAssistant(`${streamedContent}\n\n_[Response interrupted — ${cloudError}]_`);
        void commitAssistantMessage(assistantContent, conversationId, buildMessageMetadata({
          source: assistantSource,
          modelUsed: assistantModelUsed,
          provider: assistantProvider,
        })).catch((e) => console.warn("[chat] commitAssistantMessage(partial) failed", e));
        finalizeAssistant();
        toast({ title: "Response incomplete", description: cloudError, variant: "destructive" });
        return assistantContent || undefined;
      }
      if (streamedContent) {
        pushAssistant(streamedContent);
      }

      finalizeAssistant();

      // Batch R1 — capture research citations + structured shadowdata blocks
      // so the assistant message carries source provenance into state and
      // persistence (previously both were lost on reload).
      const researchBlocks = extractResearchDataBlocks(assistantContent).blocks;
      if (resultCitations?.length || researchBlocks.length) {
        setMessages((prev) => prev.map((m) =>
          m.id === aiMessageId
            ? {
                ...m,
                ...(resultCitations?.length ? { citations: resultCitations } : {}),
                ...(researchBlocks.length ? { researchData: researchBlocks } : {}),
              }
            : m,
        ));
      }

      // === Session monetization: record this model call + project cost ===
      // Intelligent-workspace Batch 1: use provider-MEASURED usage when the
      // provider reports it; otherwise the documented CJK-aware estimation —
      // always labeled honestly, never presented as measured. The hard-coded
      // "gpt-4o-mini" model string is gone: cost uses the model that actually
      // served the request.
      const requestModel = resultModel || byokForBudget?.model || "unknown";
      const outputText = streamedContent || assistantContent || "";
      const estimateRequestTokens = (msgs: CloudChatMessage[]) =>
        msgs.reduce((n, m) => {
          if (typeof m.content === "string") return n + estimateTokens(m.content);
          return n + m.content.reduce((k, p) => k + (p.type === "text" ? estimateTokens(p.text) : 0), 0);
        }, 0);
      const inputTokens = resultUsage?.inputTokens ?? estimateRequestTokens(cloudMessages);
      const outputTokens = resultUsage?.outputTokens ?? estimateTokens(outputText);
      costTracker.onRequestComplete(requestModel, inputTokens, outputTokens);

      const tokenTelemetry: TokenTelemetry = {
        provider: assistantProvider,
        model: requestModel,
        inputTokens,
        inputMeasured: resultUsage?.measured === true && resultUsage.inputTokens !== undefined,
        outputTokens,
        outputMeasured: resultUsage?.measured === true && resultUsage.outputTokens !== undefined,
        ...(resultUsage?.cachedInputTokens ? { cachedInputTokens: resultUsage.cachedInputTokens } : {}),
        estimationMethod: TOKEN_ESTIMATION_METHOD,
        compaction: {
          applied: compaction.telemetry.applied,
          compactedMessages: compaction.telemetry.compactedMessageCount,
          estimatedSavingsTokens: compaction.telemetry.estimatedSavingsTokens,
        },
      };
      setMessages((prev) => prev.map((m) =>
        m.id === aiMessageId ? { ...m, tokenTelemetry, ...(ragContext ? { ragContext } : {}), ...(crossChatMemory ? { crossChat: crossChatMemory } : {}) } : m,
      ));

      // Production pass: memory reflection now runs for REAL — local
      // extractive analysis (no provider calls, no cost) persisted to
      // user_memories (signed-in) or the guest store. Previously imported
      // but never invoked, so the feature was silently dead.
      void maybeReflectAndPersist(
        { user, isAnonymous },
        [
          ...messagesRef.current
            .filter((m) => m.id !== "welcome")
            .map((m) => ({ role: m.type === "user" ? ("user" as const) : ("assistant" as const), content: m.content })),
          ...(assistantContent && !messagesRef.current.some((m) => m.id === aiMessageId)
            ? [{ role: "assistant" as const, content: assistantContent }]
            : []),
        ],
      ).catch(() => {});

      session.recordModelCall();
      // Opt-1 — the single vault commit for the clean cloud path (the
      // safety-flush row, if any, updates in place). Fire-and-forget so the
      // UI never blocks on the DB write.
      if (assistantContent && user) {
        const commitT0 = perfNow();
        void commitAssistantMessage(assistantContent, conversationId, buildMessageMetadata({
          citations: resultCitations,
          researchData: researchBlocks.length ? researchBlocks : undefined,
          source: assistantSource,
          modelUsed: assistantModelUsed,
          provider: assistantProvider,
          tokenTelemetry,
          ...(ragContext ? { rag: ragContext } : {}),
          ...(crossChatMemory ? { crossChat: crossChatMemory } : {}),
        })).then(() => {
          logVaultCommitMs(perfNow() - commitT0, !!chatPrivate.active, "assistant");
        }).catch((e) =>
          console.warn("[chat] commitAssistantMessage(assistant) failed", e),
        );
      }

      // Cross-chat linking — index the committed turn so every future turn
      // (in ANY conversation, including the offline model's path) can recall
      // it. Fire-and-forget, non-fatal; skipped in private mode (E2EE content
      // must never reach the plaintext corpus) and the module itself refuses
      // wrapped text as defense in depth. Guests index under the guest owner
      // slot, so conversations link within the session too.
      if (!chatPrivate.active && (lastUser || assistantContent)) {
        void (async () => {
          const cc = await import("@/lib/memory/crossChatMemory");
          await cc.indexConversationTurn({
            ownerId: user?.id ?? GUEST_LOCAL_UID,
            conversationId,
            conversationTitle: conversationTitlesRef.current.get(conversationId) ?? "Chat",
            userText: lastUser,
            assistantText: assistantContent,
          });
        })().catch((e) => console.warn("[cross-chat memory] index failed (non-fatal)", e));
      }
      if (assistantContent.trim().length > 0) {
        recordSuccessfulChatSession();
        recordFunnelEvent("first_reply");
        markHasChatted();
      }
      return assistantContent || undefined;
    },
    [chatMode, personality, user, getChatDefaults, getMemoryContext, isGuestConversationId, isDemoMode],
  );

  // === Session monetization + cost tracking (roadmap batch integration) ===
  const costTracker = useTokenCostTracker();
  const session = useSessionActivation();

  // Wire global hotkeys — Cmd+Enter is already handled by ChatInput, but we
  // expose the others via custom events the host can listen for.
  useGlobalHotkeys({
    onSynthesizeConsensus: () => {
      window.dispatchEvent(new CustomEvent("shadowtalk:synthesize-consensus"));
    },
    onToggleSplitView: () => {
      window.dispatchEvent(new CustomEvent("shadowtalk:toggle-split-view"));
    },
  });

  // Tool detection — intercepts messages like "/image <prompt>" or
  // "generate an image of..." and routes them to the right executor
  // (image generation, web search, calculator, etc.) instead of sending
  // them to the text completion API.
  const { detectTool, executeCalculator } = useToolOrchestrator();

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
    toast({ title: "Stopped", description: "Generation cancelled." });
  };

  const handleEditMessage = async (index: number, newContent: string) => {
    const trimmed = newContent.trim();
    if (!trimmed) return;
    const target = messages[index];
    if (!target || target.type !== "user") return;

    setMessages((prev) =>
      prev.map((m, i) => (i === index ? { ...m, content: trimmed } : m)),
    );

    if (user && currentConversationId && !isGuestConversationId(currentConversationId)) {
      await backend
        .from("messages")
        .update({ content: trimmed })
        .eq("id", target.id)
        .eq("user_id", user.id);
    }
    toast({ title: "Message updated" });
  };

  const handleRegenerateMessage = async (index: number) => {
    const target = messages[index];
    if (!target || target.type !== "ai" || isLoading) return;

    const prior = messages.slice(0, index);
    const chatMessages = prior
      .filter((m) => m.id !== "welcome")
      .map((m) => ({
        role: m.type === "user" ? "user" : "assistant",
        content: m.content,
      }));

    if (chatMessages.length === 0) return;

    const conversationId = await resolveConversationId();
    if (!conversationId) {
      setIsLoading(false);
      return;
    }

    setMessages(prior);
    setIsLoading(true);

    try {
      // GA4 decoupling: regeneration re-runs a completion — it is NOT a new
      // user-submitted message (chat_message_sent lives in handleSendMessage)
      // and NOT a mission (mission_started/completed/failed fire strictly
      // around agentic tool missions below). Logging mission_failed here
      // inflated the mission failure rate on ordinary chat retries/errors.
      await runChatCompletion(chatMessages, conversationId);
      recordAgenticWorkflow(conversationId);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : "Regeneration failed.";
      toast({ title: "Regeneration failed", description: msg, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  // =================== Studio visuals — self-correction ===================
  // The JSON-to-engine renderer (src/components/visual) validates every
  // ```shadowvisual payload before rendering. When a payload still fails
  // (bad JSON, broken mermaid), this silent 1-step retry asks the model to
  // re-emit corrected JSON with the exact error message. The renderer calls
  // this ONCE per payload, so there is no correction loop.

  const handleVisualSelfCorrect = useCallback(
    async (rawPayload: string, error: string) => {
      try {
        const res = await streamCloudChat(
          [
            {
              role: "system",
              content:
                "You fix broken ShadowTalk visual payloads. Re-emit ONLY one fenced code block tagged shadowvisual containing pure corrected JSON (mode: chart | diagram | infographic). No prose, no markdown inside the fence.",
            },
            {
              role: "user",
              content: [
                "Your previous visual payload failed to render with this exact error:",
                error,
                "",
                "Failed payload:",
                rawPayload.slice(0, 4000),
                "",
                "Re-emit the corrected shadowvisual block now. Keep every data value; fix only what the error describes.",
              ].join("\n"),
            },
          ],
          { maxTokens: 2000 },
        );
        if (res.error || !res.content) return;
        const match = res.content.match(/```shadowvisual\s*\n([\s\S]*?)```/i);
        const corrected = match ? match[1].trim() : null;
        if (!corrected) return;
        // Replace the failing fence in the most recent assistant message that
        // carries this payload, so the corrected visual renders in place.
        setMessages((prev) => {
          for (let i = prev.length - 1; i >= 0; i--) {
            const m = prev[i];
            if (m.type !== "ai" || !m.content.includes(rawPayload.slice(0, 200))) continue;
            const idx = m.content.indexOf(rawPayload.slice(0, 200));
            const fenceStart = m.content.lastIndexOf("```shadowvisual", idx);
            if (fenceStart === -1) continue;
            const fenceEnd = m.content.indexOf("```", idx + rawPayload.slice(0, 200).length);
            const nextContent =
              fenceEnd === -1
                ? m.content.slice(0, fenceStart) + "```shadowvisual\n" + corrected + "\n```"
                : m.content.slice(0, fenceStart) + "```shadowvisual\n" + corrected + "\n```" + m.content.slice(fenceEnd + 3);
            const updated = { ...m, content: nextContent };
            return [...prev.slice(0, i), updated, ...prev.slice(i + 1)];
          }
          return prev;
        });
      } catch {
        // Silent by design — the graceful error card remains visible.
      }
    },
    [],
  );

  // Latest-handle ref: the silent anonymous sign-in re-entering the send flow
  // must call the CURRENT render's handler (the old closure has user=null).
  // The effect intentionally has NO deps array so it refreshes on EVERY
  // render — pinning the first render's closure would defeat the ref. It is
  // safe before handleSendMessage's declaration below: the callback runs
  // after render, when the const binding is already initialized (no TDZ).
  const sendLatestRef = useRef<((overrideText?: string) => Promise<void>) | null>(null);
  useEffect(() => {
    sendLatestRef.current = handleSendMessage;
  });

  const handleSendMessage = async (overrideText?: string) => {
    const msgContent = (overrideText ?? message).trim();
    if ((!msgContent && !selectedFile) || isLoading) return;

    if (authLoading) {
      toast({ title: "Restoring your session", description: "Wait a moment, then send your message again." });
      return;
    }
    if (!user && !isDemoMode) {
      // Zero-friction: instead of the old /auth redirect wall, silently
      // mint/attach an anonymous account and re-enter this handler with the
      // hydrated session. Explicit sign-outs, offline visitors and silent
      // failures fall through to the in-memory guest path below (guest-*
      // conversations) — nobody is redirected to /auth mid-flow.
      const result = await ensureInstantSession();
      if (result === "created" || result === "already-signed-in") {
        // AuthProvider hydrates via onAuthStateChanged; poll the ref briefly.
        for (let i = 0; i < 20 && !userRef.current; i++) {
          await new Promise((r) => setTimeout(r, 150));
        }
        if (userRef.current && !instantAuthRetriedRef.current) {
          instantAuthRetriedRef.current = true;
          return sendLatestRef.current?.(overrideText);
        }
      }
      if (hasExplicitSignOut()) {
        // Deliberate sign-out: stay in guest mode honestly, no silent re-login.
        toast({
          title: "Guest mode — chats stay on this device only",
          description: "You signed out earlier, so this thread isn't saved. Sign in anytime to keep it.",
        });
      }
    }
    // Demo guests skip the sign-in gate above and the account-bound access
    // mode below: the demo gateway serves them directly, no quota bookkeeping.

    if (user) {
      try {
        let accessMode = await loadAiAccessMode(user.id);
        // First-run mode selection: users who already have a BYOK key are 'byok';
        // keyless users start on the shared tier (server-enforced 100/day quota)
        // so chat and image generation work before they ever add a key. Writing
        // 'byok' for keyless users locked the shared chat/image Functions behind
        // a mode no UI could ever set.
        if (!accessMode) {
          const hasKey = !!getByokConfig()?.apiKey;
          const defaultMode = hasKey ? "byok" : "shared";
          try {
            await saveAiAccessMode(user.id, defaultMode);
            accessMode = defaultMode;
          } catch {
            // saveAiAccessMode is resilient (localStorage-first)
          }
        }
      } catch (error) {
        toast({
          title: "Could not load AI setup",
          description: error instanceof Error ? error.message : "Check your connection and try again.",
          variant: "destructive",
        });
        return;
      }
    }



    recordFunnelEvent("first_send_attempt");
    markHasChatted();

    // GA4 activation funnel: first message sent in this browser session
    // (once per session; content is never tracked). The flag is read BEFORE
    // it is set so the same boolean can tag this send as the session's first.
    let isFirstMessageThisSession = false;
    try {
      isFirstMessageThisSession = !sessionStorage.getItem("shadowtalk_ga4_first_prompt_sent");
      if (isFirstMessageThisSession) {
        sessionStorage.setItem("shadowtalk_ga4_first_prompt_sent", "1");
        trackEvent("first_prompt_sent");
      }
    } catch {
      /* storage unavailable — skip */
    }

    // GA4: ONE chat_message_sent per real user-submitted message. Safe
    // metadata only — mode is an engine enum and is_first_message a boolean;
    // message text, mission ids and user ids never ride along. This replaces
    // the old pair that fired only inside regeneration, which is why GA4 saw
    // 40 chat_message_sent events vs 157 first_prompt_sent.
    try {
      trackShadowTalkEvent("chat_message_sent", {
        mode: resolveChatModeForAnalytics(),
        is_first_message: isFirstMessageThisSession,
      });
    } catch {
      /* analytics must never break the send flow */
    }

    const userMessage: Message = {
      id: (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); })),
      type: "user",
      content: msgContent,
      timestamp: new Date(),
      attachment: selectedFile || undefined,
    };
    const cachedFile = selectedFile;
    
    // OPTIMISTIC UI: Update state synchronously before any network requests
    setMessages((prev) => [...prev, userMessage]);
    if (!overrideText) {
      setMessage("");
    }
    setSelectedFile(null);
    setIsLoading(true);

    // Yield briefly to allow the browser to paint the optimistic updates
    await new Promise(resolve => requestAnimationFrame(resolve));

    // Demo (no-account) mode is text-only: the shared demo gateway serves
    // plain chat. Rather than failing later in the vision/image paths, tell
    // the visitor immediately what an account unlocks — and keep them in the
    // thread instead of dead-ending.
    if (isDemoMode && !user && userMessage.attachment) {
      setMessages((prev) => [...prev, {
        id: (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ai-${Date.now()}`),
        type: "ai" as const,
        timestamp: new Date(),
        content: [
          "**File and image analysis aren't part of the open demo.**",
          "",
          "Create a free account (or connect your own API key) to unlock:",
          "- Document & PDF analysis, image understanding, image generation",
          "- Chat history saved across devices",
          "- Model choice — Claude, GPT-4o, Gemini, or fully on-device AI",
          "",
          "Plain-text chat works right here though — ask me anything.",
        ].join("\n"),
      }]);
      setIsLoading(false);
      return;
    }

    // === Tool interception ===
    // Check if the message triggers a tool (image generation, web search, etc.)
    // before sending it to the text completion API. Strip slash-command prefixes
    // like "/image " so the tool detector sees the actual prompt.
    const explicitImageCommand = /^\/(image|img|draw|picture)\s+/i.test(msgContent);
    const strippedForTools = msgContent.replace(/^\/(image|img|draw|picture)\s+/i, "").trim();
    const toolResult = chatMode === "image" || explicitImageCommand
      ? { tool: "image_generator" as const, autoExecute: true, params: { prompt: strippedForTools } }
      : detectTool(strippedForTools);

    if (toolResult.tool && toolResult.autoExecute) {
      // Proactive image gate — tell the user HOW to enable image generation
      // before running the tool, instead of letting a failed tool message be
      // their first feedback. Shared-mode users pass this check and use the
      // server-side fallback inside generateImageWithFallback.
      if (toolResult.tool === "image_generator" && !isImageGenerationReady()) {
        const guidanceId = (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ai-${Date.now()}`);
        setMessages((prev) => [...prev, {
          id: guidanceId,
          type: "ai" as const,
          timestamp: new Date(),
          content: [
            "⚠️ **Image generation needs a connection or a quick setup.**",
            "",
            "- **Free cloud (no key):** get back online — raster images then run on Hugging Face's free ZeroGPU pool. Connect your HF account in **Settings → Personalization → BYOK → Connect Hugging Face** for a personal daily quota and faster queue priority.",
            "- **Use your own key (best quality):** add an **OpenAI, OpenRouter or Google Gemini** key in **Settings → Personalization → BYOK** — all three support images, and Gemini keys are free to create in Google AI Studio.",
            "- **Shared AI:** sign in and pick shared mode in AI setup — images then run through ShadowTalk's shared image service (100 requests/day, shared with chat).",
            "",
            "Note: charts and diagrams only need a regular chat key — any provider works for those.",
          ].join("\n"),
        }]);
        setIsLoading(false);
        return;
      }
      const conversationId = await resolveConversationId();
      if (!conversationId) {
        setIsLoading(false);
        throw new Error("Could not open a conversation for this tool request.");
      }
      const toolMessageId = (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ai-${Date.now()}`);
      const missionStartTime = performance.now();
      // GA4: mission_started is DECOUPLED from chat_message_sent — it fires
      // only here, where a real agentic tool mission begins (image generation,
      // web search, deep research...), and is paired 1:1 with mission_completed
      // or mission_failed below so failure rate reflects real tool outcomes.
      try {
        trackShadowTalkEvent("mission_started", {
          mission_id: conversationId,
          tool_name: toolResult.tool,
          mode: resolveChatModeForAnalytics(),
        });
      } catch {
        /* analytics must never break the tool flow */
      }
      const toolAiMessage: Message = {
        id: toolMessageId,
        type: "ai",
        content: "",
        timestamp: new Date(),
        toolExecution: { tool: toolResult.tool, status: "running", params: toolResult.params },
      };
      setMessages((prev) => [...prev, toolAiMessage]);
      setIsLoading(true);

      try {
        let finalToolContent = "";
        // Batch R1 — citations returned by research tools, preserved on the
        // message for provenance-aware visualization downstream.
        let toolCitations: Citation[] | undefined;
        // Image generation — the user's own key first (OpenAI, OpenRouter or
        // Gemini, browser→provider), then the free ZeroGPU Space tier when
        // online, then the platform-funded generateImage Function for
        // signed-in shared-mode users (100/day quota, enforced server-side).
        // ZeroGPU queue progress streams into the tool card live; the asset
        // is persisted in the encrypted IndexedDB store (no temporary URLs).
        if (toolResult.tool === "image_generator") {
          const imgPrompt = toolResult.params?.prompt || strippedForTools;
          const { imageUrl, source } = await generateImageWithFallback(imgPrompt, {
            watermark: true,
            onStatus: (update) => {
              setMessages((prev) => prev.map((m) => m.id === toolMessageId
                ? { ...m, content: update.message }
                : m));
            },
          });
          finalToolContent = `Generated image for: *${imgPrompt}*${
            source === "shared"
              ? "\n\n_Generated with ShadowTalk's shared AI — counts toward the 100 requests/day shared quota._"
              : source === "zerogpu"
                ? "\n\n_Generated on a free Hugging Face ZeroGPU Space — stored encrypted on this device._"
                : ""
          }`;
          setMessages((prev) => prev.map((m) => m.id === toolMessageId ? {
            ...m,
            content: finalToolContent,
            imageUrl,
            toolExecution: { tool: toolResult.tool, status: "completed", params: toolResult.params },
          } : m));
          // The image provider does not return usage metadata here, so do not
          // attribute this request to a chat model or report fabricated cost.
          session.recordModelCall();
        } else {
          // Other auto-execute tools (calculator, web_search, deep_research, etc.)
          const result = toolResult.tool === "calculator"
            ? { kind: "inline" as const, tool: toolResult.tool, content: executeCalculator(strippedForTools) }
            : await executeShadowTool(
            toolResult.tool,
            toolResult.params,
            strippedForTools,
            { personality, mode: chatMode, attachment: selectedFile || undefined },
          );
          if (result.kind === "inline") {
            finalToolContent = result.content;
            toolCitations = result.citations;
            setMessages((prev) => prev.map((m) => m.id === toolMessageId ? {
              ...m,
              content: result.content,
              imageUrl: result.imageUrl,
              toolExecution: { tool: toolResult.tool, status: "completed", params: toolResult.params },
            } : m));
          } else if (result.kind === "ui" && result.path) {
            finalToolContent = result.message || `Opening ${result.path}...`;
            setMessages((prev) => prev.map((m) => m.id === toolMessageId ? {
              ...m,
              content: result.message || `Opening ${result.path}...`,
              toolExecution: { tool: toolResult.tool, status: "completed", params: toolResult.params },
            } : m));
            navigate(result.path);
          } else {
            // chat_flags or none — render a generic confirmation
            finalToolContent = `Tool ${toolResult.tool} completed.`;
            setMessages((prev) => prev.map((m) => m.id === toolMessageId ? {
              ...m,
              content: finalToolContent,
              toolExecution: { tool: toolResult.tool, status: "completed", params: toolResult.params },
            } : m));
          }
          session.recordModelCall();
        }

        // Batch R1 — capture structured shadowdata + citations from tool
        // output onto the message state and persistence.
        const toolResearchBlocks = extractResearchDataBlocks(finalToolContent).blocks;
        if (toolCitations?.length || toolResearchBlocks.length) {
          setMessages((prev) => prev.map((m) => m.id === toolMessageId ? {
            ...m,
            ...(toolCitations?.length ? { citations: toolCitations } : {}),
            ...(toolResearchBlocks.length ? { researchData: toolResearchBlocks } : {}),
          } : m));
        }

        // Save the tool execution as an assistant message
        if (user) void saveMessage(finalToolContent, "assistant", conversationId, buildMessageMetadata({
          citations: toolCitations,
          researchData: toolResearchBlocks.length ? toolResearchBlocks : undefined,
          tool: toolResult.tool,
        })).catch(() => {});
        try {
          trackShadowTalkEvent("mission_completed", {
            mission_id: conversationId,
            tool_name: toolResult.tool,
            mode: resolveChatModeForAnalytics(),
            duration_ms: Math.round(performance.now() - missionStartTime),
            success: true,
          });
        } catch {
          /* analytics must never break the tool flow */
        }
        recordSuccessfulChatSession();
        recordFunnelEvent("first_reply");
        markHasChatted();
        setIsLoading(false);
        return; // Don't proceed to streamCloudChat — tool handled it
      } catch (toolErr) {
        const errMsg = toolErr instanceof Error ? toolErr.message : "Tool execution failed.";
        try {
          trackShadowTalkEvent("mission_failed", {
            mission_id: conversationId,
            tool_name: toolResult.tool,
            mode: resolveChatModeForAnalytics(),
            duration_ms: Math.round(performance.now() - missionStartTime),
            error_type: errMsg.slice(0, 100),
            success: false,
          });
        } catch {
          /* analytics must never break the tool flow */
        }
        setMessages((prev) => prev.map((m) => m.id === toolMessageId ? {
          ...m,
          content: `⚠️ ${errMsg}`,
          toolExecution: { tool: toolResult.tool, status: "failed", params: toolResult.params },
        } : m));
        setIsLoading(false);
        return;
      }
    }
    // === End tool interception — if no tool matched, fall through to streamCloudChat ===

    const conversationId = await resolveConversationId();
    if (!conversationId) {
      // Revert optimistic update on critical failure
      setMessages((prev) => prev.filter(m => m.id !== userMessage.id));
      if (!overrideText) setMessage(msgContent);
      setSelectedFile(cachedFile);
      setIsLoading(false);
      recordFunnelEvent("send_blocked", "no_conversation_id");
      return;
    }

    // SPEED: persist user message in the background; don't block the AI call on a DB write.
    // Only save if we have a real (non-guest) conversation ID
    if (user && conversationId && !isGuestConversationId(conversationId)) {
      void saveMessage(msgContent, "user", conversationId).catch((e) =>
        console.error("[chat] saveMessage(user) failed:", e?.message || e),
      );
    }



    const chatMessages: Array<{
      role: string;
      content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
    }> = messages
      .filter((m) => m.id !== "welcome")
      .map((m) => ({
        role: m.type === "user" ? "user" : "assistant",
        content: m.content,
      }));
    chatMessages.push({ role: "user", content: msgContent });

    // === Document Intelligence — extract text from PDF/DOCX/TXT/etc. ===
    if (userMessage.attachment?.type === "file") {
      const { name, mimeType, data } = userMessage.attachment;
      // Lightweight format detection (inline — no import needed)
      const ext = name.split(".").pop()?.toLowerCase() || "";
      const isVideo = ["mp4", "webm", "ogg", "mov", "mkv"].includes(ext) || mimeType.startsWith("video/");
      const isDoc = ["pdf", "docx", "pptx", "xlsx", "odt", "txt", "md", "csv", "json", "js", "ts", "jsx", "tsx", "py", "rb", "go", "rs", "java", "c", "cpp", "h", "css", "html", "xml", "yml", "yaml", "sh", "sql"].includes(ext);

      // Check if it's a video file
      if (isVideo) {
        // Lazy-load the video intelligence module only when needed
        const { extractVideoFrames, formatFramesForChat } = await lazyVidIntel();
        // Video analysis — extract frames + send as image array
        // Wrapped in try/finally to guarantee setIsLoading(false) runs
        // even if an unexpected error occurs (prevents stuck loading state)
        try {
          // Convert data URL back to a File for the video extractor
          // NOTE: This creates a temporary copy of the video in memory.
          // The video extractor creates an object URL from this File,
          // then revokes it in its finally block. Memory is freed after
          // extraction completes.
          const base64 = data.split(",")[1] || "";
          const binaryString = atob(base64);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
          const videoFile = new File([bytes], name, { type: mimeType });

          toast({ title: "Processing video…", description: "Extracting frames for analysis. This may take a moment." });
          const result = await extractVideoFrames(videoFile, { maxFrames: 6 });
          if (result.error) {
            toast({ title: "Video analysis failed", description: result.error, variant: "destructive" });
            setIsLoading(false);
            return;
          }
          if (result.frames.length > 0) {
            chatMessages[chatMessages.length - 1].content = formatFramesForChat(
              result.frames,
              msgContent || "Describe what's happening in this video.",
              result.metadata,
            );
            if (result.notice) {
              toast({ title: "Video processed", description: result.notice });
            }
          }
        } catch (err) {
          toast({
            title: "Video analysis failed",
            description: err instanceof Error ? err.message : "Could not process the video.",
            variant: "destructive",
          });
          setIsLoading(false);
          return;
        }
      } else if (isDoc) {
        // Document analysis — extract text locally, then use retrieval for large docs
        // Lazy-load the document intelligence module
        const { extractDocument, formatDocumentForChat, chunkDocument, selectRelevantChunks, formatRetrievedChunksForChat, validateFileSize, estimateFileSize, renderScannedPdfPages } = await lazyDocIntel();
        try {
          const sizeCheck = validateFileSize({ size: estimateFileSize(data) }, 25 * 1024 * 1024);
          if (!sizeCheck.ok) {
            toast({ title: "File too large", description: sizeCheck.error, variant: "destructive" });
            setIsLoading(false);
            return;
          }
          toast({ title: "Processing document…", description: `Extracting text from ${name}.` });
          const doc = await extractDocument(data, name, mimeType);
          const scannedPages = doc.empty && doc.format === "pdf" ? await renderScannedPdfPages(data, 5) : [];
          if (doc.empty) {
            toast({
              title: scannedPages.length ? "Scanned PDF ready for visual analysis" : "No text extracted",
              description: scannedPages.length ? `Sending ${scannedPages.length} rendered pages to your vision model.` : doc.notice || "The document appears to be empty or scanned.",
              variant: "default",
            });
          }

          if (scannedPages.length) {
            chatMessages[chatMessages.length - 1].content = [
              { type: "text", text: `${msgContent || "Analyze this scanned PDF."}\n\nPages rendered locally for visual analysis: ${scannedPages.map((page) => page.page).join(", ")}.` },
              ...scannedPages.map((page) => ({ type: "image_url" as const, image_url: { url: page.dataUrl } })),
            ];
          } else {

          // Chunk the document, then select relevant chunks for the question
          const chunks = chunkDocument(doc.text, 30_000, doc.format);
          const retrieval = selectRelevantChunks(chunks, msgContent || "summarize");

          if (retrieval.fullDocument) {
            // Small document — send everything
            const docContext = formatDocumentForChat(doc);
            chatMessages[chatMessages.length - 1].content = `${docContext}\n\n--- User Question ---\n${msgContent || "Summarize this document."}`;
          } else {
            // Large document — send only retrieved chunks + disclosure
            const retrievedContext = formatRetrievedChunksForChat(retrieval, name, doc.format);
            chatMessages[chatMessages.length - 1].content = `${retrievedContext}\n\n--- User Question ---\n${msgContent || "Summarize the analyzed portions of this document."}`;
          }

          if (doc.notice) {
            toast({ title: "Document processed", description: doc.notice });
          }
          if (!retrieval.fullDocument) {
            toast({ title: "Partial analysis", description: retrieval.disclosure });
          }
          }
        } catch (err) {
          toast({
            title: "Document analysis failed",
            description: err instanceof Error ? err.message : "Could not process the document.",
            variant: "destructive",
          });
          setIsLoading(false);
          return;
        }
      } else {
        // Unsupported file type
        toast({
          title: "Unsupported file",
          description: `${name}: supported formats are PDF, DOCX, TXT, MD, CSV, JSON, code files, and common video formats (MP4, WebM, MOV, MKV).`,
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }
    } else if (userMessage.attachment?.type === "image") {
      const imageData = userMessage.attachment.data;
      const { detectChatImageIntent } = await import("@/lib/chatImageIntent");
      if (detectChatImageIntent(msgContent) === "edit") {
        try {
          const { imageUrl: editedImage } = await generateImageWithFallback(msgContent, { referenceImage: imageData, watermark: true });
          const reply = `Edited your image: ${msgContent}`;
          const editedMessage: Message = { id: crypto.randomUUID(), type: "ai", content: reply, imageUrl: editedImage, timestamp: new Date() };
          setMessages((prev) => [...prev, editedMessage]);
          if (user) {
            void saveMessage(msgContent, "user", conversationId).catch(() => {});
            void saveMessage(reply, "assistant", conversationId).catch(() => {});
          }
          setIsLoading(false);
          return;
        } catch (error) {
          toast({ title: "Image edit failed", description: error instanceof Error ? error.message : "Could not edit this image with the selected provider.", variant: "destructive" });
          setIsLoading(false);
          return;
        }
      }
      chatMessages[chatMessages.length - 1].content = [
        { type: "text", text: msgContent || "Analyze this image." },
        { type: "image_url", image_url: { url: imageData } },
      ];
    }


    void captureChatSend(msgContent, chatMode, personality, Boolean(userMessage.attachment));

    const imageAttachment =
      userMessage.attachment?.type === "image" ? userMessage.attachment : null;

    try {
      const assistantReply = await runChatCompletion(chatMessages, conversationId);
      learnFromTurn(msgContent, assistantReply ?? "", conversationId);
      recordAgenticWorkflow(conversationId);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const errMsg = formatChatFetchError(err);
        toast({ title: "Message failed", description: errMsg, variant: "destructive" });
        // A toast vanishes in seconds — an OFFLINE user must see the failure
        // in the thread itself (they are often not looking when it fires, and
        // the guidance "reconnect once to install" is useless if it is gone
        // when they look back). When the turn produced no assistant bubble
        // (routing threw before the first delta), append a durable error
        // bubble; when a partial bubble already exists, leave it alone.
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.type === "ai") {
            if (last.content.trim().length === 0) {
              return prev.map((m) => (m.id === last.id ? { ...m, content: `⚠️ ${errMsg}` } : m));
            }
            return prev;
          }
          return [...prev, {
            id: (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `ai-${Date.now()}`),
            type: "ai" as const,
            content: `⚠️ ${errMsg}`,
            timestamp: new Date(),
          }];
        });
      }
    } finally {
      setIsLoading(false);
    }
    return;
    // The following was ripped out:
    /*
            );
          }
          const assistantReply = await runChatCompletion(
            chatMessages,
            conversationId,
            flags,
          );
          learnFromTurn(msgContent, assistantReply, conversationId);
          if (user && !pushPermissionAskedRef.current && typeof Notification !== "undefined") {
            pushPermissionAskedRef.current = true;
            if (Notification.permission === "default") {
              void requestPermission().catch(() => {});
            }
          }


        } catch (err) {
          if (!(err instanceof DOMException && err.name === "AbortError")) {
            const msg = formatChatFetchError(err);
            toast({ title: "Message failed", description: msg, variant: "destructive" });
          }
              | "web"
              | "mobile",
            confidence: toolDetection.confidence,
          }
        : null);

    // Document generator — only opens on explicit slash command (/doc, /draft)
    // or explicit "open document studio" phrasing. Casual mentions of
    // "document" or "report" no longer trigger this (autoExecute is now false).
    if (
      toolDetection.tool === "document_generator" &&
      (/^\/(doc|draft|write|document)\b/i.test(msgContent) ||
       /\b(open|launch|show)\s+(the\s+)?(document\s+(studio|generator|creator)|doc\s+(studio|generator))\b/i.test(msgContent))
    ) {
      if (toolDetection.params?.topic) {
        setDocumentTopic(String(toolDetection.params.topic));
      }
      setShowDocumentGenerator(true);
      return;
    }

    if (appIntent && appIntent.confidence >= 50) {
      const platform = appIntent.platform;
      const statusId = (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }));
      const platformLabel = platform === "mobile" ? "mobile" : "web";
      setMessages((prev) => [
        ...prev,
        {
          id: statusId,
          type: "ai",
          content: `Building your **${platformLabel} app** in the Code IDE — generating HTML, CSS, and JavaScript…`,
          timestamp: new Date(),
          toolExecution: { tool: "app_builder", status: "running" },
        },
      ]);

      try {
        const { data: { session } } = await backend.auth.getSession();
        const project = await generateAppProject({
          prompt: msgContent,
          platform,
          accessToken: session?.access_token,
          personality,
          mode: "code",
          providerPayload: {},
        });

        openProjectInIde(
          {
            title: project.title,
            platform: project.platform,
            files: project.files,
          },
          { openPreview: true },
        );

        const summary =
          `**${project.title}** is ready in the Code IDE (${project.files.length} files).\n\n` +
          `${project.description || `A ${platformLabel} app based on your request.`}\n\n` +
          `Use **Preview** to run it live` +
          (platform === "mobile" ? " — switch to the **Mobile** viewport (375px) for the best view." : ".") +
          `\n\nAsk me to add features, new screens, or connect a backend anytime.`;

        setMessages((prev) =>
          prev.map((m) =>
            m.id === statusId
              ? {
                  ...m,
                  content: summary,
                  toolExecution: { tool: "app_builder", status: "complete", result: project.title },
                }
              : m,
          ),
        );
        if (user) void saveMessage(summary, "assistant", conversationId);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : "App generation failed.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === statusId
              ? {
                  ...m,
                  content: `Could not generate the app: ${errMsg}. Try again or open the IDE to start from a template.`,
                  toolExecution: { tool: "app_builder", status: "error" },
                }
              : m,
          ),
        );
        toast({ title: "App builder failed", description: errMsg, variant: "destructive" });
      } finally {
        setIsLoading(false);
      }
      return;
    }

    try {
      const startTime = performance.now();
      trackShadowTalkEvent("chat_message_sent", { mission_id: conversationId, user_id: user?.id, model: "turbo", tool_name: "core_chat" });
      trackShadowTalkEvent("mission_started", { mission_id: conversationId, user_id: user?.id, model: "turbo", tool_name: "core_chat" });
      
      const assistantReply = await runChatCompletion(chatMessages, conversationId);

      const endTime = performance.now();
      const totalDuration = endTime - startTime;
      // In a real streaming implementation, TTFV would be tracked on the first chunk.
      trackShadowTalkEvent("mission_completed", { 
        mission_id: conversationId, 
        user_id: user?.id, 
        duration_ms: totalDuration, 
        success: true 
      });
      recordAgenticWorkflow(conversationId);

      learnFromTurn(msgContent, assistantReply, conversationId);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      trackShadowTalkEvent("mission_failed", { mission_id: conversationId, user_id: user?.id, error_type: err instanceof Error ? err.message : "unknown", success: false });
      const msg = formatChatFetchError(err);

      recordFunnelEvent("send_error", msg.slice(0, 80));
      toast({ title: "Message failed", description: msg, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
    */
  };


  const handleSwarmComplete = async (finalAnswer: string) => {
    setShowSwarmMode(false);
    if (!finalAnswer) return;

    const userMessage = {
      id: (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); })),
      type: "user" as const,
      content: swarmPrompt,
      timestamp: new Date(),
    };
    
    const aiMessage = {
      id: (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); })),
      type: "ai" as const,
      content: finalAnswer,
      timestamp: new Date(),
    };
    
    setMessages((prev) => [...prev, userMessage, aiMessage]);
    
    const conversationId = await resolveConversationId();
    if (conversationId && user) {
      await saveMessage(swarmPrompt, "user", conversationId).catch(console.error);
      await saveMessage(finalAnswer, "assistant", conversationId).catch(console.error);
    }
  };

  const isEmptyChat = messages.filter((m) => m.id !== "welcome").length === 0;
  const hasActiveChat = messages.some((m) => m.id !== "welcome");
  const userDisplayName = chatPrivate.anonymousUi
    ? "Anonymous"
    : user?.user_metadata?.full_name?.split(" ")[0] || user?.email?.split("@")[0] || "there";
  const userInitials = chatPrivate.anonymousUi
    ? "?"
    : user?.email
      ? user.email.charAt(0).toUpperCase()
      : "G";

  const handleExport = async () => {
    try {
      const { exportChatToPdf } = await import("@/lib/exportToPdf");
      const pdfMessages = messages.map(m => ({
        role: m.type === "user" ? "user" : "assistant",
        content: m.content,
        timestamp: m.timestamp instanceof Date ? m.timestamp : new Date(m.timestamp)
      }));
      await exportChatToPdf(pdfMessages, currentConversationId ? `Conversation ${currentConversationId.slice(0, 6)}` : "ShadowTalk Chat");
      toast({
        title: "Export Successful",
        description: "Your chat log has been saved as a PDF.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Export Failed",
        description: error.message || "An error occurred while generating the PDF.",
      });
    }
  };

  const insertAssistantToChat = useCallback(
    (content: string) => {
      setMessages((prev) => [
        ...prev,
        { id: (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); })), type: "ai", content, timestamp: new Date() },
      ]);
      if (user && currentConversationId) {
        void saveMessage(content, "assistant", currentConversationId).catch(() => {});
      }
    },
    [user, currentConversationId],
  );

  useEffect(() => {
    const pending = consumePendingChatInsert();
    if (!pending) return;
    if (pending.startsWith("Execute this workspace")) {
      setMessage(pending);
      toast({ title: "Script loaded", description: "Review and send to run in chat." });
    } else {
      insertAssistantToChat(pending);
      toast({ title: "Inserted into chat", description: "Content added from Research or Browser." });
    }
  }, [insertAssistantToChat, toast]);

  const handleQuickPrompt = useCallback(
    (prompt: string) => {
      const text = completeQuickPrompt(prompt);
      recordFunnelEvent("quick_prompt", text.slice(0, 48));
      void handleSendMessage(text);
    },
    [handleSendMessage],
  );

  const [promptSuggestion, setPromptSuggestion] = useState("");

  const handleInputSend = useCallback(() => {
    void handleSendMessage();
  }, [handleSendMessage]);

  const handleInputKeyPress = useCallback((_e: React.KeyboardEvent) => {}, []);

  const handleOpenImageGen = useCallback(() => {
    setChatMode("image");
    setMessage((current) => current ? `${current} ` : "/image ");
  }, []);

  const handlePromptClear = useCallback(() => {
    setPromptSuggestion("");
  }, []);

  const chatInputProps = useMemo(() => ({
    message,
    onMessageChange: setMessage,
    onSend: handleInputSend,
    onKeyPress: handleInputKeyPress,
    onToggleVoice: () => toggleDictation(setMessage),
    onOpenImageGenerator: handleOpenImageGen,
    isLoading,
    isListening,
    onStopGeneration: handleStopGeneration,
    selectedFile,
    onFileSelect: setSelectedFile,
    chatMode,
    onModeChange: setChatMode,
    personality,
    layout: "composer" as const,
    // Proactive image gate — recomputed on each relevant render; cheap
    // (two localStorage reads) and lets the mode selector show "key needed".
    imageReady: isImageGenerationReady(),

    promptSuggestion,
    onPromptAccept: setMessage,
    onPromptClear: handlePromptClear,
    // Shadow-Core thinking toggle — visible while the on-device engine is
    // the active responder; OFF is the trained fastest mode.
    showThinkingToggle: scEngineActive,
    thinkingEnabled,
    onToggleThinking: () => setThinkingEnabled(!thinkingEnabled),
  }), [
    message,
    handleInputSend,
    handleInputKeyPress,
    toggleDictation,
    handleOpenImageGen,
    isLoading,
    isListening,
    handleStopGeneration,
    selectedFile,
    chatMode,
    personality,

    promptSuggestion,
    handlePromptClear,
    scEngineActive,
    thinkingEnabled,
    setThinkingEnabled,
  ]);




  return (
    <div className="shadowtalk-chat-shell chat-flat-shell settings-scroll-smooth flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground">
      <SEOHead meta={PAGE_SEO.chatbot} structuredData={[getChatbotFAQSchema(), getSpeakableSchema(["h1", "[data-speakable]"]), getWebSiteWithSearchSchema()]} />
      <motion.div
        className="shadowtalk-chat-main flex w-full min-h-0 flex-1 relative overflow-hidden"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SETTINGS_SPRING}
      >
        <ChatShadowSidebar
          userInitials={userInitials}
          userDisplayName={userDisplayName}
          onNewChat={handleNewChat}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          conversations={conversations}
          currentConversationId={currentConversationId}
          isArchived={conversationIsArchived}
          onSelect={(id) => {
            void loadConversation(id);
          }}
          onDelete={handleDeleteConversation}
          onArchive={handleArchiveConversation}
          onUnarchive={handleUnarchiveConversation}
          onOpenSettings={() => navigate("/settings")}
        />
        <ChatMobileNavDrawer
          open={showMobileNav}
          onClose={() => setShowMobileNav(false)}
          userInitials={userInitials}
          userDisplayName={userDisplayName}
          onNewChat={handleNewChat}
          conversations={conversations}
          currentConversationId={currentConversationId}
          isArchived={conversationIsArchived}
          onSelect={(id) => {
            void loadConversation(id);
          }}
          onDelete={handleDeleteConversation}
          onArchive={handleArchiveConversation}
          onUnarchive={handleUnarchiveConversation}
          onOpenSettings={() => navigate("/settings")}
        />
        <ChatMainPanel>
          <div className="sticky top-0 z-30 shrink-0">
            <ChatHeader
              variant="minimal"
              userPlan={userPlan}
              personality={personality}
              onPersonalityChange={setPersonality}
              onToggleSidebar={() => {
                if (isMobile) setShowMobileNav(!showMobileNav);
                else toggleSidebar();
              }}
              onSignOut={async () => { await signOut(); navigate("/auth", { replace: true }); }}
              onOpenCanvas={(type) => navigate("/ide")}

              maxChats="∞"
              dailyChats={messages.length}
              toolsMenuOpen={toolsMenuOpen}
              onToolsMenuOpenChange={setToolsMenuOpen}
              onOpenByok={() => setShowByok(true)}
              onOpenModelManager={() => setShowModelManager(true)}
            />
          </div>
          {hasActiveChat && (
            <motion.p
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, ...SETTINGS_SPRING }}
              className="shadowtalk-chat-top-label hidden md:block"
            >
              {BRAND.tagline}
            </motion.p>
          )}
          <EnterpriseWelcomeBanner email={user?.email} displayName={userDisplayName} />

          {hasActiveChat && (
            <ChatToolbar
              hasActiveChat={hasActiveChat}
              conversationCount={conversations.length}
              onNewChat={handleNewChat}
              onOpenHistory={() => {
                if (isMobile) setShowMobileNav(true);
                else if (sidebarCollapsed) toggleSidebar();
              }}
              onClearChat={handleClearCurrentChat}
              onDeleteAllChats={handleClearAllChats}
              encryptionActive={chatPrivate.active}
              encryptionBusy={chatPrivate.busy}
              onEnableEncryption={handleEnableChatEncryption}
              onDisableEncryption={chatPrivate.disablePrivateMode}
            />
          )}


          {/* Open-demo strip: keeps the landing-page visitor oriented and
              converts instead of bouncing — one tap to a saved-history account. */}
          {isDemoMode && !user && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-4 md:mx-6 mb-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-medium text-foreground/90"
            >
              <Sparkles className="h-3 w-3 shrink-0 text-cyan-400" />
              <span>Demo mode — replies stream from ShadowTalk's shared demo model. History isn't saved.</span>
              <button
                type="button"
                onClick={() => navigate("/auth")}
                className="font-semibold text-cyan-600 underline underline-offset-2 hover:text-cyan-500 dark:text-cyan-400 dark:hover:text-cyan-300"
              >
                Create a free account to keep this chat
              </button>
            </motion.div>
          )}
          {chatPrivate.active && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-4 md:mx-6 mb-2 flex items-center justify-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              End-to-end encrypted · Anonymous session
            </motion.div>
          )}
          {persistenceBlocked && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-4 md:mx-6 mb-2 flex items-center justify-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
            >
              <TriangleAlert className="h-3 w-3 shrink-0" />
              Chat history unavailable — the server denied access, so new messages won't survive a refresh.
            </motion.div>
          )}
          <div className={`flex-1 min-h-0 relative flex flex-col ${isEmptyChat ? "overflow-y-auto" : "overflow-hidden"}`}>
            <AnimatePresence mode="wait">
              {isEmptyChat ? (
                <motion.div
                  key="home"
                  initial={{ opacity: 0, scale: 0.98, filter: isMobile ? "blur(0px)" : "blur(6px)" }}
                  animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, scale: 0.99, filter: isMobile ? "blur(0px)" : "blur(4px)" }}
                  transition={SETTINGS_SPRING}
                  className="flex-1 flex flex-col justify-center min-h-0"
                >
                  
                  <ChatEmptyState
                    userDisplayName={userDisplayName}
                    onSelectPrompt={handleQuickPrompt}
                    apiConnectedLabel={null}
                    composerDockStyle={heroDockStyle}
                    onOpenAppIde={() => navigate("/ide")}
                    isDemo={isDemoMode}
                    onExecuteDemo={(promptStr: string) => {
                      setMessage(promptStr);
                      setTimeout(() => handleSendMessage(promptStr), 100);
                    }}
                  >
                    <ZeroSetupCard
                      visible={zeroSetupNeeded}
                      onDismiss={() => setZeroSetupNeeded(false)}
                      onReady={() => setZeroSetupNeeded(false)}
                    />
                    <ChatInput {...chatInputProps} isEmptyState />
                  </ChatEmptyState>
                </motion.div>
              ) : (
                <motion.div
                  key="thread"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={SETTINGS_SPRING}
                  className="h-full flex flex-col overflow-hidden"
                >
                  <ChatMessages
                    messages={messages}
                    isLoading={isLoading}
                    showSuggestions={false}
                    personality={personality}
                    userPlan={userPlan}
                    speakingMessageId={speakingMessageId}
                    isSpeaking={isSpeaking}
                    onSelectPrompt={handleQuickPrompt}
                    onEdit={handleEditMessage}
                    onRegenerate={handleRegenerateMessage}
                    onTextToSpeech={speakMessage}
                    onOpenCodeCanvas={(code, language) => {
                      saveIdePayload({ code, language: language || "javascript" });
                      navigate("/ide");
                    }}
                    onOpenIDE={(code, language) => {
                      saveIdePayload({ code, language });
                      navigate("/ide");
                    }}
                    onLaunchWebsite={(code) => {
                      saveIdePayload({ code, language: "html", openPreview: true });
                      navigate("/ide");
                    }}
                    onOpenInBrowser={(url) => {
                      if (url) window.open(url, "_blank", "noopener,noreferrer");
                      else setShowShadowBrowser(true);
                    }}
                    onVisualSelfCorrect={handleVisualSelfCorrect}
                    messagesEndRef={messagesEndRef}
                    layout="gemini"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>




          {!isEmptyChat && (
            <>
              <ZeroSetupCard
                visible={zeroSetupNeeded}
                onDismiss={() => setZeroSetupNeeded(false)}
                onReady={() => setZeroSetupNeeded(false)}
              />

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SETTINGS_SPRING}
                className="shadowtalk-chat-input-dock shrink-0"
              >
                {/* Retention loop: today's completed agentic workflows. */}
                {retention.agenticWorkflows > 0 && (
                  <div className="w-full flex justify-end pr-1 pb-1">
                    <AgenticBadge count={retention.agenticWorkflows} />
                  </div>
                )}
                <div className="shadowtalk-chat-input-shell w-full">
                  <ChatInput {...chatInputProps} />
                </div>
              </motion.div>

              {/* Retention loop: opt-in social proof (consent-gated, honest
                  aggregate — renders nothing without consent or data). */}
              <SocialProof sessionCount={retention.sessionCount} />
            </>
          )}
        </ChatMainPanel>

        <Dialog open={showByok} onOpenChange={setShowByok}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Your own API key (BYOK)</DialogTitle>
              <DialogDescription>
                Use your own AI provider key when ShadowTalk's built-in AI is down or out of credits.
              </DialogDescription>
            </DialogHeader>
            <SettingsByokCard />
          </DialogContent>
        </Dialog>

        {user && <AiAccessOnboarding userId={user.id} />}
        {user && <PrivateAiBanner userId={user.id} />}
        {/* Gemini-style corner upgrade: one-tap Google/email linking for the
            anonymous instant-access account (same uid, zero data loss). */}
        <GuestSyncPrompt isAnonymous={isAnonymous} />
        <ModelManagerDrawer open={showModelManager} onOpenChange={setShowModelManager} />

        {/* Retention loop: BYOK prestige prompt (daily cadence, free-tier copy). */}
        <ByokPrompt
          sessionCount={retention.sessionCount}
          agenticWorkflows={retention.agenticWorkflows}
          onOpenByok={() => setShowByok(true)}
        />

        {/* Consent-gated recovery for pre-account-scoping E2EE vaults. */}
        <LegacyVaultRecoveryDialog
          open={legacyVaultRecoveryOpen}
          onRestore={handleLegacyVaultRestore}
          onStartFresh={handleLegacyVaultStartFresh}
          onDismiss={() => setLegacyVaultRecoveryOpen(false)}
        />

      </motion.div>
      
    </div>
  );
};
export default ChatbotPage;

