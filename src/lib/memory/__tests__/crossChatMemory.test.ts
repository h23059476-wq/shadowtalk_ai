/**
 * Cross-chat memory — the linking contract between ALL of a user's
 * conversations and the offline model's context.
 *
 * Runs over fake-indexeddb (real IndexedDB code path, real indexes, real
 * transactions — same harness as the Stealth RAG suite). The core contracts:
 *  - A passage committed in one conversation is recallable from ANOTHER one,
 *    cited with its source chat title and date.
 *  - The current conversation is excluded (its turns are already in the
 *    prompt window); linking serves the OTHER chats.
 *  - Owner isolation: two accounts on one browser never see each other.
 *  - E2EE content is never indexed: wrapped (`e2e:`) turn text, wrapped
 *    titles and wrapped message bodies are refused, never decrypted.
 *  - Deletion propagates (per conversation and clear-all).
 *  - Back-fill links PAST conversations once per owner and is idempotent.
 */
import { describe, it, expect, beforeEach } from "vitest";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";

import {
  indexConversationTurn,
  recallCrossChat,
  deleteConversationMemory,
  deleteAllChatMemory,
  backfillChatMemoryIndex,
  looksWrapped,
  closeChatMemoryDbForTests,
} from "../crossChatMemory";

const OWNER_A = "user-aaa";
const OWNER_B = "user-bbb";
const CONV_1 = "conv-1-recipes";
const CONV_2 = "conv-2-kubernetes";

async function indexTurn(input: Parameters<typeof indexConversationTurn>[0]) {
  return indexConversationTurn(input);
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  await closeChatMemoryDbForTests();
});

describe("crossChatMemory — linking conversations", () => {
  it("recalls a passage from ANOTHER conversation, cited with chat title and date", async () => {
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "Sourdough project",
      userText: "My sourdough starter is called Bubbles and I feed it every morning at eight.",
      assistantText: "A consistent feeding schedule keeps the starter acidic and active.",
      at: "2026-12-20T08:00:00.000Z",
    });

    const recalled = await recallCrossChat("What is the name of my sourdough starter again?", {
      ownerId: OWNER_A,
      excludeConversationId: CONV_2,
    });

    expect(recalled).not.toBeNull();
    expect(recalled!.chats).toBe(1);
    expect(recalled!.passages).toBe(1);
    expect(recalled!.block).toContain("[Cross-chat memory]");
    expect(recalled!.block).toContain('From your chat "Sourdough project"');
    expect(recalled!.block).toContain("Bubbles");
    expect(recalled!.block).toContain("Dec 20, 2026");
  });

  it("EXCLUDES the current conversation — linking serves the other chats", async () => {
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "Kubernetes chat",
      userText: "Our cluster runs PostgreSQL 15 with PgBouncer pool size 40.",
      assistantText: "Noted — the pool size of 40 is part of your storage architecture.",
    });

    const excluded = await recallCrossChat("What pool size does PgBouncer use?", {
      ownerId: OWNER_A,
      excludeConversationId: CONV_1,
    });
    expect(excluded).toBeNull();

    const included = await recallCrossChat("What pool size does PgBouncer use?", {
      ownerId: OWNER_A,
      excludeConversationId: CONV_2,
    });
    expect(included).not.toBeNull();
  });

  it("keeps owner isolation — one account never recalls another account's chats", async () => {
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "Private plans",
      userText: "The launch code for the project is stored in the vault.",
      assistantText: "Understood, the launch code lives in the vault.",
    });

    const otherOwner = await recallCrossChat("Where is the launch code stored?", {
      ownerId: OWNER_B,
    });
    expect(otherOwner).toBeNull();

    const sameOwner = await recallCrossChat("Where is the launch code stored?", {
      ownerId: OWNER_A,
    });
    expect(sameOwner).not.toBeNull();
  });

  it("represents SEVERAL linked chats at once, one passage each, within budget", async () => {
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "Deploy chat",
      userText: "We deploy the API on Kubernetes with three replicas behind a load balancer.",
      assistantText: "Three replicas with a load balancer is a solid availability baseline.",
    });
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_2,
      conversationTitle: "Infra chat",
      userText: "The Kubernetes migration job runs before each deploy gated by a schema checksum.",
      assistantText: "Checksum-gated migrations prevent accidental schema drift.",
    });

    const recalled = await recallCrossChat("kubernetes migration and replicas", {
      ownerId: OWNER_A,
    });
    expect(recalled).not.toBeNull();
    expect(recalled!.chats).toBe(2);
    expect(recalled!.passages).toBe(2);
    expect(recalled!.block).toContain('"Deploy chat"');
    expect(recalled!.block).toContain('"Infra chat"');
    expect(recalled!.block.length).toBeLessThanOrEqual(900 + 120); // budget + header/guidance lines
  });

  it("returns null for trivial or empty queries and when nothing matches", async () => {
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "Cooking",
      userText: "I make pancakes with two cups of flour and blueberries.",
      assistantText: "Classic combination.",
    });

    expect(await recallCrossChat("hi", { ownerId: OWNER_A })).toBeNull();
    expect(await recallCrossChat("quantum entanglement experiments", { ownerId: OWNER_A })).toBeNull();
    expect(await recallCrossChat("", { ownerId: OWNER_A })).toBeNull();
  });

  it("is idempotent — re-indexing the same turn does not duplicate passages", async () => {
    const turn = {
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "Repeated",
      userText: "The release window for version two is the first week of March.",
      assistantText: "Release window recorded: first week of March.",
    };
    const first = await indexTurn(turn);
    const second = await indexTurn(turn);
    expect(first).toBeGreaterThan(0);
    expect(second).toBe(first);

    const recalled = await recallCrossChat("When is the version two release window?", {
      ownerId: OWNER_A,
    });
    expect(recalled).not.toBeNull();
    expect(recalled!.passages).toBe(1);
    // One citation line — the re-committed turn overwrote its own chunk.
    expect(recalled!.block.match(/From your chat/g)?.length).toBe(1);
  });
});

describe("crossChatMemory — privacy", () => {
  it("refuses E2EE-wrapped turn text (never decrypted into the corpus)", async () => {
    const written = await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "Private Chat",
      userText: "e2e:iv:data-that-looks-ciphertext",
      assistantText: "Plaintext reply",
    });
    expect(written).toBe(0);
    expect(looksWrapped("e2e:abc:def")).toBe(true);
    expect(looksWrapped("plain text")).toBe(false);

    const recalled = await recallCrossChat("ciphertext", { ownerId: OWNER_A });
    expect(recalled).toBeNull();
  });

  it("back-fill skips private conversations and wrapped message bodies", async () => {
    const result = await backfillChatMemoryIndex({
      ownerId: OWNER_A,
      conversations: [
        { id: "conv-plain", title: "Workspace planning", createdAt: "2026-11-01T10:00:00.000Z" },
        { id: "conv-private", title: "e2e:wrapped-title", createdAt: "2026-11-02T10:00:00.000Z" },
      ],
      fetchMessages: async (cid) => {
        if (cid === "conv-plain") {
          return [
            { id: "m1", role: "user", content: "The design review is scheduled for Tuesday at noon." },
            { id: "m2", role: "assistant", content: "Design review locked in for Tuesday noon." },
            { id: "m3", role: "user", content: "e2e:encrypted-body-must-not-be-indexed" },
          ];
        }
        return [
          { id: "m4", role: "user", content: "This private body must never be indexed." },
        ];
      },
    });

    // Only the plaintext conversation indexed; the wrapped row skipped.
    expect(result.conversationsIndexed).toBe(1);
    expect(result.chunks).toBeGreaterThan(0);

    const recalled = await recallCrossChat("When is the design review?", { ownerId: OWNER_A });
    expect(recalled).not.toBeNull();
    expect(recalled!.block).toContain("Tuesday");
    expect(recalled!.block).toContain('"Workspace planning"');
    expect(recalled!.block).not.toContain("never be indexed");

    const privateLeak = await recallCrossChat("private body indexed?", { ownerId: OWNER_A });
    expect(privateLeak).toBeNull();
  });

  it("back-fill respects private mode being active (no-op)", async () => {
    const result = await backfillChatMemoryIndex({
      ownerId: OWNER_A,
      conversations: [{ id: "conv-x", title: "Chat" }],
      fetchMessages: async () => [{ id: "m1", role: "user", content: "Secret planning content." }],
      isPrivateActive: () => true,
    });
    expect(result.conversationsIndexed).toBe(0);
    expect(await recallCrossChat("secret planning content", { ownerId: OWNER_A })).toBeNull();
  });

  it("back-fill runs ONCE per owner (meta flag) — second call is a no-op", async () => {
    const opts = {
      ownerId: OWNER_A,
      conversations: [{ id: "conv-1", title: "History chat" }],
      fetchMessages: async () => [
        { id: "m1", role: "user", content: "The API rate limit is 100 requests per minute." },
      ],
    };
    const first = await backfillChatMemoryIndex(opts);
    expect(first.conversationsIndexed).toBe(1);

    const second = await backfillChatMemoryIndex(opts);
    expect(second.conversationsIndexed).toBe(0);
    expect(second.chunks).toBe(0);

    // The corpus still recalls the back-filled content.
    const recalled = await recallCrossChat("What is the API rate limit?", { ownerId: OWNER_A });
    expect(recalled).not.toBeNull();
    expect(recalled!.block).toContain("100 requests per minute");
  });
});

describe("crossChatMemory — deletion", () => {
  it("deleting a conversation removes exactly that conversation's passages", async () => {
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "To delete",
      userText: "The warranty on the printer expires in April 2027.",
      assistantText: "Printer warranty noted: April 2027.",
    });
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_2,
      conversationTitle: "Keep",
      userText: "The office lease renewal deadline is March 2027.",
      assistantText: "Lease renewal deadline noted: March 2027.",
    });

    await deleteConversationMemory(OWNER_A, CONV_1);

    const gone = await recallCrossChat("When does the printer warranty expire?", { ownerId: OWNER_A });
    expect(gone).toBeNull();

    const kept = await recallCrossChat("When is the office lease renewal?", { ownerId: OWNER_A });
    expect(kept).not.toBeNull();
    expect(kept!.block).toContain("March 2027");
  });

  it("clear-all removes the whole per-owner corpus and the back-fill flag", async () => {
    await indexTurn({
      ownerId: OWNER_A,
      conversationId: CONV_1,
      conversationTitle: "One",
      userText: "The sprint retro cadence is every second Thursday.",
      assistantText: "Retro cadence noted.",
    });
    await backfillChatMemoryIndex({
      ownerId: OWNER_B,
      conversations: [{ id: "conv-b", title: "Other owner" }],
      fetchMessages: async () => [{ id: "m1", role: "user", content: "Backup schedule runs nightly at two." }],
    });

    await deleteAllChatMemory(OWNER_A);

    expect(await recallCrossChat("sprint retro cadence", { ownerId: OWNER_A })).toBeNull();
    // The OTHER owner's corpus is untouched.
    const otherOwner = await recallCrossChat("When does the backup schedule run?", { ownerId: OWNER_B });
    expect(otherOwner).not.toBeNull();

    // Back-fill flag cleared → the owner can be re-back-filled after a wipe.
    const refilled = await backfillChatMemoryIndex({
      ownerId: OWNER_A,
      conversations: [{ id: "conv-a2", title: "Fresh history" }],
      fetchMessages: async () => [{ id: "m2", role: "user", content: "The on-call rotation changes on Mondays." }],
    });
    expect(refilled.conversationsIndexed).toBe(1);
  });
});
