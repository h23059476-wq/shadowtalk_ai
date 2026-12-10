/**
 * Guest → account hand-off (the auth/credential-already-in-use path).
 *
 * When an anonymous (instant-access) visitor links a Google identity that
 * ALREADY owns a ShadowTalk account, the auth adapter signs in to that
 * existing account — the uid changes. Everything uid-scoped on this device
 * would go dark for the freshly-signed-in user, so this module carries the
 * guest's local data across the switch:
 *
 *   - BYOK key + AI onboarding flags (localStorage, uid-scoped) — copied to
 *     the target uid ONLY when the target has none (a returning user's own
 *     keys always win).
 *   - The on-device RAG index (`shadowtalk-rag`) — user_id re-stamped to the
 *     new uid, so the knowledge the guest built keeps answering.
 *
 * Firestore chat documents belong to the old uid and CANNOT be migrated
 * client-side (owner-only security rules) — the UI copy stays honest about
 * that ("guest chats stay on this device").
 *
 * Every step is best-effort and non-fatal: a hand-off failure never blocks
 * or breaks the sign-in flow.
 */
import { RAG_DB_NAME, DB_VERSION } from "@/lib/rag/vectorStore";

/** localStorage key prefixes that embed the uid — carried over, never merged. */
const UID_SCOPED_COPY_PREFIXES = ["shadowtalk.byok.v2.", "shadowtalk_ai_v2."];

/**
 * Known uid-scoped key shapes (aiKeyStorage.ts). Probed directly as a
 * fallback: happy-dom's Storage (test env) can't enumerate — `length` is
 * undefined and stored items are not own properties — while real browsers
 * enumerate fine via Storage.length/key().
 */
const KNOWN_AI_V2_FIELDS = ["cohort", "api_key", "onboarded", "daily_usage"] as const;

export interface HandoffReport {
  keysCarried: number;
  ragDocsReassigned: number;
}

/** Copy uid-scoped localStorage entries to the target uid (copy-if-missing). */
function carryLocalStorage(fromUid: string, toUid: string): number {
  if (typeof localStorage === "undefined") return 0;
  let carried = 0;
  const candidates = new Set<string>();
  // 1. Spec-compliant enumeration (real browsers).
  try {
    const count = (localStorage as Storage).length;
    if (typeof count === "number") {
      for (let i = 0; i < count; i++) {
        const key = localStorage.key(i);
        if (key) candidates.add(key);
      }
    }
  } catch {
    /* enumeration unavailable — known shapes below still cover the data */
  }
  // 2. Known-shape probes (enumeration-proof environments).
  candidates.add(`shadowtalk.byok.v2.${fromUid}`);
  for (const field of KNOWN_AI_V2_FIELDS) {
    candidates.add(`shadowtalk_ai_v2.${fromUid}.${field}`);
  }
  for (const key of candidates) {
    if (
      !UID_SCOPED_COPY_PREFIXES.some((p) => key.startsWith(p)) ||
      !key.includes(fromUid) ||
      key.includes(toUid)
    ) {
      continue;
    }
    const value = localStorage.getItem(key);
    if (value === null) continue; // shape doesn't exist — nothing to carry
    const targetKey = key.split(fromUid).join(toUid);
    if (targetKey === key) continue;
    if (localStorage.getItem(targetKey) !== null) continue; // target wins
    try {
      localStorage.setItem(targetKey, value);
      carried++;
    } catch {
      /* quota exceeded — skip this key */
    }
  }
  return carried;
}

/**
 * Re-stamp user_id on every RAG record (documents/chunks/meta) from the
 * guest uid to the account uid. Opens the DB with the SAME version + schema
 * as rag/vectorStore.ts so there is never a version skew (an empty DB gets
 * the full store set created, exactly like vectorStore's own upgrade).
 */
async function carryRagIndex(fromUid: string, toUid: string): Promise<number> {
  if (typeof indexedDB === "undefined") return 0;
  return new Promise((resolve) => {
    let reassigned = 0;
    let settled = false;
    const finish = (count: number) => {
      if (settled) return;
      settled = true;
      resolve(count);
    };
    try {
      const request = indexedDB.open(RAG_DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("documents")) {
          const documents = db.createObjectStore("documents", { keyPath: "id" });
          documents.createIndex("user_id", "user_id");
          documents.createIndex("user_project", ["user_id", "project_id"]);
        }
        if (!db.objectStoreNames.contains("chunks")) {
          const chunks = db.createObjectStore("chunks", { keyPath: "id" });
          chunks.createIndex("user_id", "user_id");
          chunks.createIndex("document_id", "document_id");
          chunks.createIndex("user_project", ["user_id", "project_id"]);
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        try {
          // Snapshot the store list — a live DOMStringList is accepted by
          // real browsers but not by fake-indexeddb's transaction() validation.
          const storeNames = Array.from(db.objectStoreNames as unknown as ArrayLike<string>);
          const tx = db.transaction(storeNames, "readwrite");
          let pending = 0;
          let done = 0;
          if (storeNames.length === 0) {
            db.close();
            finish(0);
            return;
          }
          const maybeFinish = () => {
            done++;
            if (done >= pending) {
              db.close();
              finish(reassigned);
            }
          };
          for (const storeName of storeNames) {
            pending++;
            const store = tx.objectStore(storeName);
            const cursorRequest = store.openCursor();
            cursorRequest.onsuccess = () => {
              const cursor = cursorRequest.result;
              if (!cursor) {
                maybeFinish();
                return;
              }
              const record = cursor.value as Record<string, unknown>;
              if (record && record.user_id === fromUid) {
                record.user_id = toUid;
                cursor.update(record);
                reassigned++;
              }
              cursor.continue();
            };
            cursorRequest.onerror = () => maybeFinish();
          }
        } catch {
          db.close();
          finish(reassigned);
        }
      };
      request.onerror = () => finish(0);
      // Never hang the sign-in flow on a wedged IDB open.
      setTimeout(() => finish(reassigned), 4000);
    } catch {
      finish(0);
    }
  });
}

/**
 * Carry the guest's device-local data to the freshly-linked account.
 * Fire-and-forget safe; resolves with a small report for logging/tests.
 */
export async function carryGuestDataToAccount(
  fromUid: string,
  toUid: string,
): Promise<HandoffReport> {
  const report: HandoffReport = { keysCarried: 0, ragDocsReassigned: 0 };
  if (!fromUid || !toUid || fromUid === toUid) return report;
  try {
    report.keysCarried = carryLocalStorage(fromUid, toUid);
  } catch {
    /* non-fatal */
  }
  try {
    report.ragDocsReassigned = await carryRagIndex(fromUid, toUid);
  } catch {
    /* non-fatal */
  }
  return report;
}

export default carryGuestDataToAccount;
