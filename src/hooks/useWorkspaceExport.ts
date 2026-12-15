import { useCallback, useState } from "react";
import { fbAuth } from "@/integrations/firebase/app";

/**
 * Workspace export / import — bundles the user's local workspace state
 * (chat history, prompt templates, RAG vector indexes, BYOK config minus
 * the actual key material) into a single .shadow JSON file.
 *
 * Format: ShadowTalk Workspace Archive v1
 *   {
 *     "schema": "shadowtalk.workspace.v1",
 *     "exportedAt": "2026-10-27T10:00:00.000Z",
 *     "version": 1,
 *     "chats": [...],         // chat history (currently always [] — chats live in Firestore, not IndexedDB)
 *     "templates": [...],     // custom prompt templates
 *     "ragIndexes": [...],    // local RAG vector indexes (restored on import)
 *     "byokConfig": {...},    // BYOK config (provider + model, NO apiKey)
 *     "stats": {...}          // cumulative spend etc.
 *   }
 *
 * The .shadow extension is just .json underneath — we use the custom
 * extension so OS file associations can be set up later.
 *
 * SECURITY: API keys are NEVER exported. The byokConfig object includes
 * only provider + model, not the apiKey. On import, the user must paste
 * their key again.
 */

const SCHEMA = "shadowtalk.workspace.v1";

export interface WorkspaceArchive {
  schema: string;
  exportedAt: string;
  version: 1;
  chats: unknown[];
  templates: unknown[];
  ragIndexes: unknown[];
  byokConfig: { provider: string; model: string } | null;
  stats: { totalSpendUsd: number; requestCount: number };
}

async function collectChats(): Promise<unknown[]> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open("shadowtalk-db");
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("chats")) {
          resolve([]);
          return;
        }
        const tx = db.transaction("chats", "readonly");
        const store = tx.objectStore("chats");
        const allReq = store.getAll();
        allReq.onsuccess = () => resolve(allReq.result || []);
        allReq.onerror = () => resolve([]);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function collectRagIndexes(): Promise<unknown[]> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open("shadowtalk-rag");
      req.onsuccess = () => {
        const db = req.result;
        const out: unknown[] = [];
        for (const storeName of db.objectStoreNames) {
          try {
            const tx = db.transaction(storeName, "readonly");
            const store = tx.objectStore(storeName);
            const allReq = store.getAll();
            allReq.onsuccess = () => {
              if (allReq.result) {
                out.push({ store: storeName, vectors: allReq.result });
              }
            };
          } catch {
            /* skip this store */
          }
        }
        // Give all tx a moment to resolve
        setTimeout(() => resolve(out), 200);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function collectTemplates(): unknown[] {
  try {
    const raw = localStorage.getItem("shadowtalk_prompt_templates");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function collectByokConfig(): { provider: string; model: string } | null {
  try {
    // Read all byok keys (per-uid) and return the first non-empty config
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("shadowtalk.byok.v2.")) {
        const raw = localStorage.getItem(k);
        if (raw) {
          const cfg = JSON.parse(raw);
          if (cfg?.provider && cfg?.model) {
            return { provider: cfg.provider, model: cfg.model };
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function collectStats(): { totalSpendUsd: number; requestCount: number } {
  try {
    const raw = localStorage.getItem("shadowtalk_byok_spend_v1");
    if (raw) {
      const s = JSON.parse(raw);
      return {
        totalSpendUsd: s.totalUsd ?? 0,
        requestCount: s.requestCount ?? 0,
      };
    }
  } catch {
    /* ignore */
  }
  return { totalSpendUsd: 0, requestCount: 0 };
}

/**
 * Restore exported RAG knowledge (documents + chunks) into the
 * `shadowtalk-rag` database, re-stamping every record's user_id to the
 * importing user (records are uid-scoped by design — knowledge must answer
 * for THEM, not for the exporting device's uid). The `meta` store is runtime
 * state, not knowledge — it is deliberately not restored.
 *
 * Best-effort: storage unavailability or schema surprises degrade to 0,
 * never throw (import must not fail half-way).
 */
async function restoreRagIndexes(dumps: unknown[], currentUid: string | null): Promise<number> {
  if (typeof indexedDB === "undefined" || !Array.isArray(dumps)) return 0;
  const records: Array<{ store: "documents" | "chunks"; record: Record<string, unknown> }> = [];
  for (const dump of dumps) {
    if (!dump || typeof dump !== "object") continue;
    const vectors = (dump as { vectors?: unknown }).vectors;
    if (!Array.isArray(vectors)) continue;
    for (const rec of vectors) {
      if (!rec || typeof rec !== "object") continue;
      const record = { ...(rec as Record<string, unknown>) };
      if (typeof record.user_id === "string" && currentUid) record.user_id = currentUid;
      if (record.id && "document_id" in record && Array.isArray(record.embedding)) {
        records.push({ store: "chunks", record });
      } else if (record.id && typeof record.contentHash === "string") {
        records.push({ store: "documents", record });
      }
    }
  }
  if (records.length === 0) return 0;

  return new Promise((resolve) => {
    let opened = false;
    try {
      const req = indexedDB.open("shadowtalk-rag");
      req.onupgradeneeded = () => {
        // Mirror vectorStore.ts's schema exactly so a fresh device gets the
        // same stores/indexes (same DB_VERSION policy — open without a
        // version never upgrades an existing DB).
        const db = req.result;
        if (!db.objectStoreNames.contains("documents")) {
          const d = db.createObjectStore("documents", { keyPath: "id" });
          d.createIndex("user_id", "user_id");
          d.createIndex("user_project", ["user_id", "project_id"]);
        }
        if (!db.objectStoreNames.contains("chunks")) {
          const c = db.createObjectStore("chunks", { keyPath: "id" });
          c.createIndex("user_id", "user_id");
          c.createIndex("document_id", "document_id");
          c.createIndex("user_project", ["user_id", "project_id"]);
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      };
      req.onsuccess = () => {
        opened = true;
        const db = req.result;
        let restored = 0;
        try {
          const tx = db.transaction(["documents", "chunks"], "readwrite");
          const stores = {
            documents: tx.objectStore("documents"),
            chunks: tx.objectStore("chunks"),
          };
          for (const entry of records) {
            try {
              stores[entry.store].put(entry.record);
              restored += 1;
            } catch {
              /* skip this record */
            }
          }
          const finish = () => {
            db.close();
            resolve(restored);
          };
          tx.oncomplete = finish;
          tx.onabort = finish;
          tx.onerror = finish;
        } catch {
          db.close();
          resolve(0);
        }
      };
      req.onerror = () => resolve(0);
      req.onblocked = () => resolve(0);
    } catch {
      if (!opened) resolve(0);
    }
  });
}

export interface UseWorkspaceExportState {
  exporting: boolean;
  importing: boolean;
  lastError: string | null;
  exportWorkspace: () => Promise<void>;
  importWorkspace: (file: File) => Promise<void>;
}

export function useWorkspaceExport(): UseWorkspaceExportState {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const exportWorkspace = useCallback(async () => {
    setExporting(true);
    setLastError(null);
    try {
      const [chats, ragIndexes] = await Promise.all([
        collectChats(),
        collectRagIndexes(),
      ]);
      const archive: WorkspaceArchive = {
        schema: SCHEMA,
        exportedAt: new Date().toISOString(),
        version: 1,
        chats,
        templates: collectTemplates(),
        ragIndexes,
        byokConfig: collectByokConfig(),
        stats: collectStats(),
      };

      const blob = new Blob([JSON.stringify(archive, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const stamp = new Date().toISOString().slice(0, 10);
      a.download = `shadowtalk-workspace-${stamp}.shadow`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      setLastError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }, []);

  const importWorkspace = useCallback(async (file: File) => {
    setImporting(true);
    setLastError(null);
    try {
      const text = await file.text();
      const archive = JSON.parse(text) as WorkspaceArchive;
      if (archive.schema !== SCHEMA) {
        throw new Error(
          `Unrecognized archive schema: ${archive.schema}. Expected ${SCHEMA}.`,
        );
      }

      // Restore templates
      if (Array.isArray(archive.templates)) {
        localStorage.setItem(
          "shadowtalk_prompt_templates",
          JSON.stringify(archive.templates),
        );
      }

      // Restore stats (merge — don't overwrite existing spend)
      if (archive.stats) {
        try {
          const existing = localStorage.getItem("shadowtalk_byok_spend_v1");
          const existingStats = existing
            ? JSON.parse(existing)
            : { totalUsd: 0, requestCount: 0 };
          localStorage.setItem(
            "shadowtalk_byok_spend_v1",
            JSON.stringify({
              ...existingStats,
              totalUsd:
                (existingStats.totalUsd ?? 0) + (archive.stats.totalSpendUsd ?? 0),
              requestCount:
                (existingStats.requestCount ?? 0) +
                (archive.stats.requestCount ?? 0),
            }),
          );
        } catch {
          /* ignore */
        }
      }

      // Restore the local RAG knowledge base. Previously the import ONLY
      // dispatched a `shadowtalk:workspace-imported` event — and nothing in
      // the app listened to it, so every exported RAG index was silently
      // dropped and the export/import round-trip lost its main payload.
      if (Array.isArray(archive.ragIndexes)) {
        const restored = await restoreRagIndexes(
          archive.ragIndexes,
          fbAuth().currentUser?.uid ?? null,
        );
        if (restored > 0) {
          // Notify in-app listeners (e.g. the knowledge panel) that the
          // local index changed underneath them.
          window.dispatchEvent(
            new CustomEvent("shadowtalk:workspace-imported", {
              detail: { archive, restoredRagRecords: restored },
            }),
          );
        }
      }

      // Note: chats live in Firestore (owner-only security rules) — they are
      // neither exported nor imported client-side; the archive keeps the
      // `chats` field for schema stability and it is always [].
    } catch (e) {
      setLastError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
    }
  }, []);

  return { exporting, importing, lastError, exportWorkspace, importWorkspace };
}

export default useWorkspaceExport;
