/**
 * Cross-chat memory — links ALL of a user's conversations into one
 * searchable, on-device corpus so the offline model can draw on context
 * from every other chat, not just the current thread.
 *
 * How it works:
 *  1. INDEX — every committed chat turn (user message + assistant reply) is
 *     chunked and written to a dedicated IndexedDB store, keyed by owner and
 *     conversation. Historical conversations are back-filled once per owner
 *     (plaintext rows only).
 *  2. RECALL — before each turn, the newest user message is scored against
 *     the whole corpus with the same interpretable term-coverage gate the
 *     Stealth RAG local path uses (works fully offline, zero network, zero
 *     embeddings). Top passages are injected as one `[Cross-chat memory]`
 *     system block, each citing its source chat and date.
 *
 * Privacy contract (mirrors the rest of the app):
 *  - Everything lives on-device (origin-scoped IndexedDB). Nothing is
 *    uploaded anywhere. Retrieval is pure lexical scoring.
 *  - E2EE ("Private mode") content is NEVER indexed: private conversations
 *    hold their promise by never landing in a plaintext side store. The
 *    indexing call sites skip private mode entirely, and this module
 *    additionally refuses any text that looks like `e2e:`-wrapped ciphertext
 *    — both at turn-index time and during back-fill.
 *  - Every record carries `owner_id`; reads filter by it. Two accounts on
 *    one browser profile never see each other's chats (proven by tests).
 *  - Deleting a conversation deletes its memory chunks; clearing all chats
 *    clears the whole per-owner corpus.
 */

import { chunkText } from "@/lib/rag/chunker";

export const CHAT_MEMORY_DB_NAME = "shadowtalk-chat-memory";
export const CHAT_MEMORY_DB_VERSION = 1;

/** Passages recalled into the prompt per turn. Kept small — the on-device
 * engine runs a 2k-token window and the block must never crowd out history
 * or document RAG. */
export const CROSS_CHAT_TOP_K = 3;
/** Character budget for the whole injected block (~225 tokens). */
export const CROSS_CHAT_MAX_CHARS = 900;
/** Minimum term coverage for a passage to qualify (same rationale as
 * retrieval.ts's LOCAL_HASH_THRESHOLD, slightly lower because chat passages
 * are short and recency adds a bounded boost). */
export const CROSS_CHAT_THRESHOLD = 0.34;
/** Passage character cap inside the block. */
const PASSAGE_MAX_CHARS = 320;
/** Back-fill bounds: latest 30 conversations, latest 100 messages each. */
export const BACKFILL_MAX_CONVERSATIONS = 30;
export const BACKFILL_MAX_MESSAGES = 100;
/** Recency boost window (days) — bounded so relevance still dominates. */
const RECENCY_WINDOW_DAYS = 30;
const RECENCY_BOOST = 0.15;

/** Same detection as useE2EE.isEncrypted — `e2e:`-prefixed ciphertext. */
const E2EE_PREFIX = "e2e:";

export function looksWrapped(text: string): boolean {
  return text.startsWith(E2EE_PREFIX);
}

export interface ChatMemoryChunkRecord {
  id: string;
  owner_id: string;
  conversation_id: string;
  conversation_title: string;
  chunk_index: number;
  text: string;
  createdAt: string;
  updatedAt: string;
}

interface ChatMemoryMetaRecord {
  key: string;
  value: string;
}

// ── IndexedDB (raw API — same pattern as rag/vectorStore) ────────────────

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CHAT_MEMORY_DB_NAME, CHAT_MEMORY_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("chunks")) {
        const chunks = db.createObjectStore("chunks", { keyPath: "id" });
        chunks.createIndex("owner_id", "owner_id");
        chunks.createIndex("owner_conversation", ["owner_id", "conversation_id"]);
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the chat memory database"));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

function getDb(): Promise<IDBDatabase> {
  if (!dbPromise) dbPromise = openDb();
  return dbPromise;
}

/** Test hook: close and forget the shared connection. */
export async function closeChatMemoryDbForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
}

// ── Deterministic ids (dedupe: re-committing a turn overwrites itself) ──

function fnv(text: string, seed: number): number {
  let hash = seed;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function chunkId(ownerId: string, conversationId: string, text: string): string {
  const h = fnv(text, 0x811c9dc5) ^ fnv(text, 0x01000193 ^ text.length);
  return `ccm_${fnv(ownerId + conversationId, 0x811c9dc5).toString(36)}_${h.toString(36)}`;
}

// ── Lexical scoring (mirrors rag/retrieval.ts's local path) ──────────────

const STOPWORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "be", "been", "am", "do", "does",
  "did", "of", "to", "in", "on", "at", "by", "for", "with", "about", "into",
  "and", "or", "but", "if", "then", "than", "so", "as", "it", "its", "this",
  "that", "these", "those", "there", "here", "what", "which", "who", "whom",
  "how", "when", "where", "why", "can", "could", "should", "would", "will",
  "shall", "may", "might", "must", "i", "me", "my", "we", "our", "you", "your",
  "he", "she", "they", "them", "his", "her", "their", "please", "tell", "give",
  "show", "help", "need", "want", "know", "let", "us", "get", "got", "also",
  "best", "way", "any", "some", "from", "up", "out", "over", "just", "very",
]);

function contentTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}_]+/u)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

// ── Indexing ─────────────────────────────────────────────────────────────

export interface IndexTurnInput {
  ownerId: string;
  conversationId: string;
  conversationTitle: string;
  /** Runtime-plaintext user message (never `e2e:`-wrapped storage form). */
  userText: string;
  /** Runtime-plaintext assistant reply. May be empty (failed turn). */
  assistantText?: string;
  at?: string;
}

/**
 * Index one committed turn. Idempotent: the same turn text maps to the same
 * chunk ids, so a re-commit overwrites itself instead of duplicating.
 * Refuses wrapped ciphertext and trims empty input. Returns the number of
 * chunks written.
 */
export async function indexConversationTurn(input: IndexTurnInput): Promise<number> {
  const { ownerId, conversationId, conversationTitle, at = new Date().toISOString() } = input;
  const userText = (input.userText ?? "").trim();
  const assistantText = (input.assistantText ?? "").trim();
  if (!ownerId || !conversationId) return 0;
  if (!userText && !assistantText) return 0;
  // Defense in depth: private-mode content must never reach this store.
  if (looksWrapped(userText) || looksWrapped(assistantText)) return 0;

  const turnText = [
    userText ? `User: ${userText}` : "",
    assistantText ? `Assistant: ${assistantText}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const chunks = chunkText(turnText, { targetChars: 600, overlapChars: 0 });
  if (chunks.length === 0) return 0;

  const db = await getDb();
  const tx = db.transaction("chunks", "readwrite");
  const store = tx.objectStore("chunks");
  for (const chunk of chunks) {
    const record: ChatMemoryChunkRecord = {
      id: chunkId(ownerId, conversationId, chunk.text),
      owner_id: ownerId,
      conversation_id: conversationId,
      conversation_title: conversationTitle || "Chat",
      chunk_index: chunk.index,
      text: chunk.text,
      createdAt: at,
      updatedAt: at,
    };
    store.put(record);
  }
  await done(tx);
  return chunks.length;
}

// ── Recall ───────────────────────────────────────────────────────────────

export interface RecallOptions {
  ownerId: string;
  /** The CURRENT conversation — its recent turns are already in the prompt
   * window, so linking serves the OTHER chats. */
  excludeConversationId?: string | null;
  topK?: number;
  maxChars?: number;
  threshold?: number;
}

export interface RecallResult {
  block: string;
  chats: number;
  passages: number;
}

interface ScoredPassage {
  record: ChatMemoryChunkRecord;
  score: number;
}

export async function recallCrossChat(
  query: string,
  opts: RecallOptions,
): Promise<RecallResult | null> {
  const {
    ownerId,
    excludeConversationId,
    topK = CROSS_CHAT_TOP_K,
    maxChars = CROSS_CHAT_MAX_CHARS,
    threshold = CROSS_CHAT_THRESHOLD,
  } = opts;

  const trimmed = (query ?? "").trim();
  if (!ownerId || trimmed.length < 3) return null;

  const queryTerms = [...new Set(contentTokens(trimmed))];
  if (queryTerms.length === 0) return null;

  const db = await getDb();
  const all = (await req(
    db.transaction("chunks").objectStore("chunks").index("owner_id").getAll(ownerId),
  )) as ChatMemoryChunkRecord[];
  const candidates = excludeConversationId
    ? all.filter((c) => c.conversation_id !== excludeConversationId)
    : all;
  if (candidates.length === 0) return null;

  const now = Date.now();
  const scored: ScoredPassage[] = [];
  for (const record of candidates) {
    const chunkTerms = new Set(contentTokens(record.text));
    const matched = queryTerms.filter((t) => chunkTerms.has(t)).length;
    const coverage = matched / queryTerms.length;
    // Coverage gates; recency only nudges equally relevant passages.
    if (coverage < threshold) continue;
    const ageDays = Math.max(
      0,
      (now - new Date(record.updatedAt || record.createdAt).getTime()) / 86_400_000,
    );
    const recency = Number.isFinite(ageDays) ? Math.max(0, 1 - ageDays / RECENCY_WINDOW_DAYS) * RECENCY_BOOST : 0;
    scored.push({ record, score: coverage + recency });
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score);

  // Top-K within the char budget, at most one passage per conversation so
  // several linked chats contribute instead of one dominating.
  const selected: ScoredPassage[] = [];
  const seenConversations = new Set<string>();
  let usedChars = 0;
  for (const passage of scored) {
    if (selected.length >= topK) break;
    if (seenConversations.has(passage.record.conversation_id)) continue;
    const excerpt = passage.record.text.length > PASSAGE_MAX_CHARS
      ? `${passage.record.text.slice(0, PASSAGE_MAX_CHARS).trimEnd()}…`
      : passage.record.text;
    const line = formatPassageLine(passage.record, excerpt);
    if (usedChars + line.length > maxChars) continue;
    selected.push(passage);
    seenConversations.add(passage.record.conversation_id);
    usedChars += line.length;
  }
  if (selected.length === 0) return null;

  const lines = selected.map((p) =>
    formatPassageLine(p.record, p.record.text.length > PASSAGE_MAX_CHARS
      ? `${p.record.text.slice(0, PASSAGE_MAX_CHARS).trimEnd()}…`
      : p.record.text),
  );
  const block = [
    "[Cross-chat memory] Relevant context from the user's OTHER conversations:",
    ...lines,
    "Use this only when it helps answer the current message; it is past history, not the current conversation.",
  ].join("\n");

  return { block, chats: seenConversations.size, passages: selected.length };
}

function formatPassageLine(record: ChatMemoryChunkRecord, excerpt: string): string {
  const date = formatChatDate(record.createdAt || record.updatedAt);
  const title = record.conversation_title || "Chat";
  return `- From your chat "${title}" (${date}): ${excerpt}`;
}

function formatChatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown date";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// ── Deletion ─────────────────────────────────────────────────────────────

/** Delete every memory chunk of ONE conversation (owner-scoped). */
export async function deleteConversationMemory(ownerId: string, conversationId: string): Promise<void> {
  if (!ownerId || !conversationId) return;
  const db = await getDb();
  const tx = db.transaction("chunks", "readwrite");
  const index = tx.objectStore("chunks").index("owner_conversation");
  await new Promise<void>((resolve, reject) => {
    const request = index.openCursor(IDBKeyRange.only([ownerId, conversationId]));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        resolve();
      }
    };
    request.onerror = () => reject(request.error ?? new Error("Cursor failed"));
  });
  await done(tx);
}

/** Delete a user's ENTIRE cross-chat corpus (clear-all / account cleanup). */
export async function deleteAllChatMemory(ownerId: string): Promise<void> {
  if (!ownerId) return;
  const db = await getDb();
  const tx = db.transaction(["chunks", "meta"], "readwrite");
  await new Promise<void>((resolve, reject) => {
    const request = tx.objectStore("chunks").index("owner_id").openCursor(ownerId);
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        resolve();
      }
    };
    request.onerror = () => reject(request.error ?? new Error("Cursor failed"));
  });
  tx.objectStore("meta").delete(`backfill:${ownerId}`);
  await done(tx);
}

// ── Historical back-fill ─────────────────────────────────────────────────

export interface BackfillConversationInput {
  id: string;
  /** Runtime-resolved title (plaintext). Wrapped titles are refused inside. */
  title: string;
  createdAt?: string;
}

export interface BackfillMessageRow {
  id: string;
  role?: string;
  /** RAW storage form — wrapped (`e2e:`) rows are SKIPPED, never decrypted. */
  content: string;
  createdAt?: string;
}

export interface BackfillOptions {
  ownerId: string;
  conversations: BackfillConversationInput[];
  fetchMessages: (conversationId: string) => Promise<BackfillMessageRow[]>;
  /** True while E2EE private mode is active — indexing is skipped entirely. */
  isPrivateActive?: () => boolean;
}

/**
 * One-shot back-fill of PAST conversations into the cross-chat corpus, so
 * existing chats are linked too (not only turns committed from now on).
 *
 * Runs once per owner per browser (meta flag) and is fully idempotent —
 * chunk ids are deterministic, so a retried run overwrites the same rows.
 * Privacy: wrapped (`e2e:`) titles mark a private conversation → skipped
 * whole; wrapped message bodies are never decrypted and never indexed;
 * private mode active → no-op. Best-effort by design: any per-conversation
 * failure is logged and the rest proceeds.
 */
export async function backfillChatMemoryIndex(opts: BackfillOptions): Promise<{ conversationsIndexed: number; chunks: number }> {
  const { ownerId, conversations, fetchMessages, isPrivateActive } = opts;
  if (!ownerId || conversations.length === 0) return { conversationsIndexed: 0, chunks: 0 };
  if (isPrivateActive?.()) return { conversationsIndexed: 0, chunks: 0 };

  const db = await getDb();
  const flagKey = `backfill:${ownerId}`;
  const existing = (await req(
    db.transaction("meta").objectStore("meta").get(flagKey),
  )) as ChatMemoryMetaRecord | undefined;
  if (existing) return { conversationsIndexed: 0, chunks: 0 };

  // Newest first (callers pass conversations already ordered newest-first),
  // bounded, plaintext-titled only.
  const selected = conversations
    .slice(0, BACKFILL_MAX_CONVERSATIONS)
    .filter((c) => !looksWrapped(c.title ?? "") && (c.title ?? "").trim().length > 0);

  let conversationsIndexed = 0;
  let chunks = 0;
  for (const conversation of selected) {
    try {
      const rows = (await fetchMessages(conversation.id)).slice(-BACKFILL_MAX_MESSAGES);
      const body = rows
        .filter((row) => !looksWrapped(row.content ?? "") && (row.content ?? "").trim().length > 0)
        .map((row) => `${row.role === "assistant" ? "Assistant" : "User"}: ${(row.content ?? "").trim()}`)
        .join("\n\n");
      if (!body.trim()) continue;

      const parts = chunkText(body, { targetChars: 600, overlapChars: 0 });
      if (parts.length === 0) continue;

      const tx = db.transaction("chunks", "readwrite");
      const store = tx.objectStore("chunks");
      const at = conversation.createdAt || new Date().toISOString();
      for (const part of parts) {
        store.put({
          id: chunkId(ownerId, conversation.id, part.text),
          owner_id: ownerId,
          conversation_id: conversation.id,
          conversation_title: conversation.title || "Chat",
          chunk_index: part.index,
          text: part.text,
          createdAt: at,
          updatedAt: at,
        } satisfies ChatMemoryChunkRecord);
      }
      await done(tx);
      conversationsIndexed += 1;
      chunks += parts.length;
    } catch (error) {
      console.warn("[cross-chat memory] back-fill skipped one conversation:", error);
    }
  }

  const metaTx = db.transaction("meta", "readwrite");
  metaTx.objectStore("meta").put({ key: flagKey, value: new Date().toISOString() });
  await done(metaTx);

  return { conversationsIndexed, chunks };
}
