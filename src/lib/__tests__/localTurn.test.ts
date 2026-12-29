/**
 * Opt-4 (PWA perf) — local turn assembly for the on-device path.
 *
 * `prepareLocalMessages` builds the KV-cache-friendly payload the on-device
 * engines run on:
 *   - exactly ONE system message (the caller's turn-invariant prompt);
 *   - every other system message (memory, RAG, doc/twin directives,
 *     compaction summaries) moves into the NEWEST user turn as context;
 *   - a hard sliding window of the newest 16 messages (8 turns);
 *   - the newest user turn is never dropped or reordered.
 *
 * `buildChatSystemPromptParts` splits the chat system prompt into
 * turn-invariant vs turn-scoped segments; `buildChatSystemPrompt` reassembles
 * byte-identical output for the (unchanged) cloud path.
 */
import { describe, it, expect } from "vitest";
import {
  prepareLocalMessages,
  LOCAL_MAX_MESSAGES,
  LOCAL_MAX_TURNS,
  type CloudChatMessage,
} from "@/lib/cloudChat";
import { buildChatSystemPrompt, buildChatSystemPromptParts } from "@/lib/shadowTalkPersona";

const chat = (content: string): CloudChatMessage => ({ role: "user", content });
const reply = (content: string): CloudChatMessage => ({ role: "assistant", content });

describe("prepareLocalMessages — KV-cache-friendly local payload", () => {
  it("leaves exactly one system message: the caller's static prompt", () => {
    const fitted = prepareLocalMessages(
      [
        { role: "system", content: "memory context" },
        { role: "system", content: "rag context" },
        chat("hello"),
        reply("hi there"),
        chat("next question"),
      ],
      { staticSystem: "STATIC PERSONA PROMPT" },
    );
    const systems = fitted.filter((m) => m.role === "system");
    expect(systems).toHaveLength(1);
    expect(systems[0].content).toBe("STATIC PERSONA PROMPT");
    expect(fitted[0].role).toBe("system");
  });

  it("moves every dropped system message into the newest user turn (with dynamic context first)", () => {
    const fitted = prepareLocalMessages(
      [
        { role: "system", content: "MEMORY BLOCK" },
        chat("older question"),
        reply("older answer"),
        chat("the live question"),
      ],
      { staticSystem: "sys", dynamicContext: "Current date: 2026-12-29." },
    );
    const last = fitted[fitted.length - 1];
    expect(last.role).toBe("user");
    expect(String(last.content)).toContain("Current date: 2026-12-29.");
    expect(String(last.content)).toContain("MEMORY BLOCK");
    // The live question itself stays verbatim, at the end.
    expect(String(last.content).endsWith("the live question")).toBe(true);
    // Older conversation turns are untouched.
    expect(fitted.some((m) => m.role === "user" && m.content === "older question")).toBe(true);
    // No system message survived besides the static one.
    expect(fitted.filter((m) => m.role === "system")).toHaveLength(1);
  });

  it("applies the 8-turn sliding window (newest kept, oldest dropped)", () => {
    // Realistic turn shape: each turn = user question + assistant reply, and
    // the payload always ends with the NEW user message.
    const turns = Array.from({ length: 14 }, (_, i) => [chat(`q${i}`), reply(`a${i}`)]).flat();
    const fitted = prepareLocalMessages([...turns, chat("q14")], { staticSystem: "sys" });
    const convo = fitted.filter((m) => m.role !== "system");
    expect(convo.length).toBeLessThanOrEqual(LOCAL_MAX_MESSAGES);
    expect(LOCAL_MAX_MESSAGES).toBe(LOCAL_MAX_TURNS * 2);
    // Newest user turn survives verbatim, last.
    expect(convo[convo.length - 1].content).toBe("q14");
    // Oldest turns are gone (window keeps the newest 16 of the 29).
    expect(convo.some((m) => m.content === "q0")).toBe(false);
    expect(convo.some((m) => m.content === "q6")).toBe(false);
    expect(convo.some((m) => m.content === "q7")).toBe(true);
  });

  it("keeps a conversation-only payload untouched apart from the static system", () => {
    const fitted = prepareLocalMessages([chat("hello"), reply("hi")], { staticSystem: "sys" });
    expect(fitted.map((m) => m.role)).toEqual(["system", "user", "assistant"]);
    expect(fitted[1].content).toBe("hello");
  });

  it("appends the dynamic context as its own user turn when the payload has no user message", () => {
    const fitted = prepareLocalMessages([reply("previous answer")], {
      staticSystem: "sys",
      dynamicContext: "Current date: 2026-12-29.",
    });
    const last = fitted[fitted.length - 1];
    expect(last.role).toBe("user");
    expect(String(last.content)).toContain("Current date: 2026-12-29.");
    expect(fitted[fitted.length - 2].content).toBe("previous answer");
  });

  it("prepends the context as its own text part on rich (vision) user turns", () => {
    const rich: CloudChatMessage = {
      role: "user",
      content: [
        { type: "text", text: "what is in this picture?" },
        { type: "image_url", image_url: { url: "data:image/png;base64,x" } },
      ],
    };
    const fitted = prepareLocalMessages([rich], {
      staticSystem: "sys",
      dynamicContext: "CTX",
    });
    const last = fitted[fitted.length - 1];
    expect(last.role).toBe("user");
    expect(Array.isArray(last.content)).toBe(true);
    const parts = last.content as Array<{ type: string; text?: string }>;
    expect(parts[0].type).toBe("text");
    expect(parts[0].text).toBe("CTX");
    // The original text part follows, then the image part.
    expect(parts[1].type).toBe("text");
    expect(parts[1].text).toBe("what is in this picture?");
    expect(parts[2].type).toBe("image_url");
  });
});

describe("buildChatSystemPromptParts — static/dynamic split", () => {
  const opts = { personality: "friendly", businessMemory: "User likes concise answers." };

  it("keeps the date and memory OUT of the turn-invariant block", () => {
    const parts = buildChatSystemPromptParts({ ...opts, currentDate: "2026-12-29" });
    expect(parts.head).not.toContain("Current date");
    expect(parts.tail).not.toContain("Current date");
    expect(parts.tail).not.toContain("User context");
    expect(parts.dateLine).toBe("Current date: 2026-12-29.");
    expect(parts.memoryBlock).toContain("## User context");
    expect(parts.memoryBlock).toContain("User likes concise answers.");
  });

  it("reassembles the combined prompt byte-identically (persona → date → rules → memory)", () => {
    const parts = buildChatSystemPromptParts({ ...opts, currentDate: "2026-12-29" });
    const combined = buildChatSystemPrompt({ ...opts, currentDate: "2026-12-29" });
    expect(combined).toBe([parts.head, parts.dateLine, parts.tail, parts.memoryBlock].join("\n"));
    // The date line sits between the Personality block and the format rules,
    // exactly where it lived before the split.
    const personalityIdx = combined.indexOf("## Personality");
    const dateIdx = combined.indexOf("Current date: 2026-12-29.");
    const rulesIdx = combined.indexOf("## Response format rules");
    expect(personalityIdx).toBeLessThan(dateIdx);
    expect(dateIdx).toBeLessThan(rulesIdx);
    expect(combined.trimEnd().endsWith("User likes concise answers.")).toBe(true);
  });

  it("omits the memory section entirely when there is none", () => {
    const combined = buildChatSystemPrompt({ currentDate: "2026-12-29" });
    expect(combined).not.toContain("## User context");
    expect(combined).toContain("Current date: 2026-12-29.");
    expect(combined.endsWith("Current date: 2026-12-29.\n")).toBe(false);
  });
});
