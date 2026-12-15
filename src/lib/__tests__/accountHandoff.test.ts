/**
 * accountHandoff tests — guest → account data carry across a uid switch
 * (the auth/credential-already-in-use path).
 *
 * Covers the three guarantees the auth adapter relies on:
 *  1. uid-scoped localStorage (BYOK key, onboarding flags) carries over
 *     copy-if-missing — a returning account's own data always wins.
 *  2. RAG index records (documents/chunks/meta) are re-stamped to the new uid.
 *  3. Same-uid calls are a no-op.
 */
import { describe, it, expect, beforeEach } from "vitest";
import "fake-indexeddb/auto";
import { carryGuestDataToAccount } from "../accountHandoff";

const GUEST_UID = "guest-abc123";
const ACCOUNT_UID = "acct-xyz789";

function seedRagDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("shadowtalk-rag", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("documents")) {
        const documents = db.createObjectStore("documents", { keyPath: "id" });
        documents.createIndex("user_id", "user_id");
      }
      if (!db.objectStoreNames.contains("chunks")) {
        const chunks = db.createObjectStore("chunks", { keyPath: "id" });
        chunks.createIndex("user_id", "user_id");
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("open failed"));
  });
}

async function putRecords(db: IDBDatabase, records: Array<{ store: string; value: any }>) {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["documents", "chunks", "meta"], "readwrite");
    for (const { store, value } of records) tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("tx aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("tx failed"));
  });
}

async function readAll(db: IDBDatabase, store: string): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
    request.onerror = () => reject(request.error ?? new Error("read failed"));
  });
}

describe("carryGuestDataToAccount", () => {
  beforeEach(() => {
    localStorage.clear();
    // Fresh fake-indexeddb instance per test — replacing the global is the
    // documented reset pattern for the happy-dom test environment.
    // eslint-disable-next-line no-global-assign
    indexedDB = new IDBFactory();
  });

  it("carries uid-scoped localStorage keys to the account uid (copy-if-missing)", async () => {
    localStorage.setItem(`shadowtalk.byok.v2.${GUEST_UID}`, JSON.stringify({ provider: "openai", apiKey: "sk-test", model: "gpt-4o-mini", mode: "always" }));
    localStorage.setItem(`shadowtalk_ai_v2.${GUEST_UID}.cohort`, "tech");
    localStorage.setItem(`shadowtalk_ai_v2.${GUEST_UID}.onboarded`, "1");

    const report = await carryGuestDataToAccount(GUEST_UID, ACCOUNT_UID);

    expect(report.keysCarried).toBe(3);
    expect(localStorage.getItem(`shadowtalk.byok.v2.${ACCOUNT_UID}`)).toContain("sk-test");
    expect(localStorage.getItem(`shadowtalk_ai_v2.${ACCOUNT_UID}.cohort`)).toBe("tech");
    expect(localStorage.getItem(`shadowtalk_ai_v2.${ACCOUNT_UID}.onboarded`)).toBe("1");
    // Source data is preserved (not moved) — sign-out rollback stays possible.
    expect(localStorage.getItem(`shadowtalk.byok.v2.${GUEST_UID}`)).not.toBeNull();
  });

  it("never overwrites existing account-side data (returning user wins)", async () => {
    localStorage.setItem(`shadowtalk.byok.v2.${GUEST_UID}`, JSON.stringify({ provider: "openai", apiKey: "sk-guest", model: "m", mode: "always" }));
    localStorage.setItem(`shadowtalk.byok.v2.${ACCOUNT_UID}`, JSON.stringify({ provider: "anthropic", apiKey: "sk-existing", model: "m2", mode: "always" }));

    const report = await carryGuestDataToAccount(GUEST_UID, ACCOUNT_UID);

    expect(report.keysCarried).toBe(0);
    expect(localStorage.getItem(`shadowtalk.byok.v2.${ACCOUNT_UID}`)).toContain("sk-existing");
  });

  it("re-stamps RAG index records from the guest uid to the account uid", async () => {
    const db = await seedRagDb();
    await putRecords(db, [
      { store: "documents", value: { id: "doc-1", user_id: GUEST_UID, name: "x", chunk_count: 2 } },
      { store: "documents", value: { id: "doc-2", user_id: "someone-else", name: "y", chunk_count: 1 } },
      { store: "chunks", value: { id: "c1", user_id: GUEST_UID, document_id: "doc-1", text: "a" } },
      { store: "chunks", value: { id: "c2", user_id: GUEST_UID, document_id: "doc-1", text: "b" } },
      { store: "meta", value: { key: "k1", user_id: GUEST_UID } },
    ]);
    db.close();

    const report = await carryGuestDataToAccount(GUEST_UID, ACCOUNT_UID);
    expect(report.ragDocsReassigned).toBe(4);

    const reopened = await seedRagDb();
    const docs = await readAll(reopened, "documents");
    const chunks = await readAll(reopened, "chunks");
    const meta = await readAll(reopened, "meta");
    expect(docs.find((d) => d.id === "doc-1")?.user_id).toBe(ACCOUNT_UID);
    expect(docs.find((d) => d.id === "doc-2")?.user_id).toBe("someone-else");
    expect(chunks.every((c) => c.user_id === ACCOUNT_UID)).toBe(true);
    expect(meta.find((m) => m.key === "k1")?.user_id).toBe(ACCOUNT_UID);
    reopened.close();
  });

  it("is a no-op for same-uid calls", async () => {
    localStorage.setItem(`shadowtalk.byok.v2.${GUEST_UID}`, "x");
    const report = await carryGuestDataToAccount(GUEST_UID, GUEST_UID);
    expect(report.keysCarried).toBe(0);
    expect(report.ragDocsReassigned).toBe(0);
  });
});
