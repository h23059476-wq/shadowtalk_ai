/**
 * BYOK (Bring Your Own Key) — the user's own AI provider key, stored only on
 * their device and used directly from the browser for the signed-in account.
 */
import type { CloudChatMessage, CloudChatOptions, CloudChatResult } from "@/lib/cloudChat";
import type { Citation } from "@/lib/research/types";
import { fbAuth } from "@/integrations/firebase/app";
import {
  parseAnthropicUsageEvent,
  parseOpenAiUsageChunk,
  mergeUsage,
  type ProviderUsage,
} from "@/lib/tokenOptimizer/usage";
import { estimateTokens } from "@/lib/tokenOptimizer/tokenEstimation";
import { STREAM_USAGE_PROVIDERS } from "@/lib/tokenOptimizer/modelRegistry";
import { createSseHardening, fetchWithNetworkRetry, StreamStalledError } from "@/lib/sseHardening";

/**
 * Batch 1 (Research-to-Visualization) — citation capture.
 *
 * Provider web-search citations used to be destroyed at the SSE layer (only
 * `delta.content` was read), which made source-preserving visualization
 * impossible. These collectors gather citations from every provider shape we
 * support, dedupe by URL, and cap the list. Parsing is defensive: an
 * unexpected annotation shape must never break a stream.
 */

const MAX_CITATIONS = 50;

class CitationCollector {
  private byUrl = new Map<string, Citation>();

  add(url: unknown, title?: unknown): void {
    if (typeof url !== "string") return;
    const trimmed = url.trim();
    if (!trimmed || this.byUrl.has(trimmed) || this.byUrl.size >= MAX_CITATIONS) return;
    this.byUrl.set(trimmed, { url: trimmed, ...(typeof title === "string" && title ? { title } : {}) });
  }

  /** OpenRouter web-search annotations: [{ type: "url_citation", url_citation: { url, title, … } }]. */
  addOpenRouterAnnotations(value: unknown): void {
    if (!Array.isArray(value)) return;
    for (const ann of value) {
      const urlCitation = (ann as { url_citation?: { url?: unknown; title?: unknown } } | null)?.url_citation;
      if (urlCitation?.url) this.add(urlCitation.url, urlCitation.title);
    }
  }

  /** Perplexity: top-level `citations` (string[] or objects) + `search_results` ([{ title, url }]). */
  addPerplexityCitations(value: unknown): void {
    if (!Array.isArray(value)) return;
    for (const entry of value) {
      if (typeof entry === "string") this.add(entry);
      else if (entry && typeof entry === "object") {
        const record = entry as { url?: unknown; title?: unknown };
        if (record.url) this.add(record.url, record.title);
      }
    }
  }

  addSearchResults(value: unknown): void {
    this.addPerplexityCitations(value);
  }

  toList(): Citation[] | undefined {
    return this.byUrl.size > 0 ? [...this.byUrl.values()] : undefined;
  }
}

export type ByokProvider =
  | "openai"
  | "groq"
  | "openrouter"
  | "gemini"
  | "anthropic"
  | "mistral"
  | "deepseek"
  | "together"
  | "fireworks"
  | "perplexity"
  | "cohere"
  | "xai"
  | "cerebras"
  | "hyperbolic"
  | "novita"
  | "deepinfra";
export type ByokMode = "fallback" | "always";

export interface ByokConfig {
  provider: ByokProvider;
  apiKey: string;
  model: string;
  mode: ByokMode;
}

export const BYOK_PROVIDERS: Record<ByokProvider, { label: string; url: string; defaultModel: string; keyHint: string }> = {
  openai: { label: "OpenAI", url: "https://api.openai.com/v1/chat/completions", defaultModel: "gpt-4o-mini", keyHint: "sk-..." },
  groq: { label: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", defaultModel: "llama-3.3-70b-versatile", keyHint: "gsk_..." },
  openrouter: { label: "OpenRouter", url: "https://openrouter.ai/api/v1/chat/completions", defaultModel: "openai/gpt-4o-mini", keyHint: "sk-or-..." },
  gemini: { label: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", defaultModel: "gemini-2.0-flash", keyHint: "AIza..." },
  anthropic: { label: "Anthropic (Claude)", url: "https://api.anthropic.com/v1/messages", defaultModel: "claude-haiku-4-5-20251001", keyHint: "sk-ant-..." },
  mistral: { label: "Mistral AI", url: "https://api.mistral.ai/v1/chat/completions", defaultModel: "mistral-small-latest", keyHint: "..." },
  deepseek: { label: "DeepSeek", url: "https://api.deepseek.com/v1/chat/completions", defaultModel: "deepseek-chat", keyHint: "sk-..." },
  together: { label: "Together AI", url: "https://api.together.xyz/v1/chat/completions", defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo", keyHint: "..." },
  fireworks: { label: "Fireworks AI", url: "https://api.fireworks.ai/inference/v1/chat/completions", defaultModel: "accounts/fireworks/models/llama-v3p3-70b-instruct", keyHint: "fw_..." },
  perplexity: { label: "Perplexity", url: "https://api.perplexity.ai/chat/completions", defaultModel: "llama-3.1-sonar-small-128k-online", keyHint: "pplx-..." },
  cohere: { label: "Cohere", url: "https://api.cohere.com/v1/chat/completions", defaultModel: "command-r-plus", keyHint: "..." },
  xai: { label: "xAI (Grok)", url: "https://api.x.ai/v1/chat/completions", defaultModel: "grok-2-latest", keyHint: "xai-..." },
  cerebras: { label: "Cerebras", url: "https://api.cerebras.ai/v1/chat/completions", defaultModel: "llama-3.3-70b", keyHint: "csk-..." },
  hyperbolic: { label: "Hyperbolic", url: "https://api.hyperbolic.xyz/v1/chat/completions", defaultModel: "meta-llama/Meta-Llama-3.1-70B-Instruct", keyHint: "sk-..." },
  novita: { label: "Novita AI", url: "https://api.novita.ai/v3/openai/chat/completions", defaultModel: "deepseek/deepseek-v3-turbo", keyHint: "sk_..." },
  deepinfra: { label: "DeepInfra", url: "https://api.deepinfra.com/v1/openai/chat/completions", defaultModel: "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo", keyHint: "..." },
};

const STORAGE_KEY_PREFIX = "shadowtalk.byok.v2.";

function getStorageKey(): string | null {
  const uid = fbAuth().currentUser?.uid;
  return uid ? `${STORAGE_KEY_PREFIX}${uid}` : null;
}

export function getByokConfig(): ByokConfig | null {
  try {
    const key = getStorageKey();
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const cfg = JSON.parse(raw) as ByokConfig;
    if (!cfg?.apiKey || !BYOK_PROVIDERS[cfg.provider]) return null;
    return { ...cfg, model: (cfg.model || "").trim().replace(/^models\//i, "") || BYOK_PROVIDERS[cfg.provider].defaultModel, mode: cfg.mode === "always" ? "always" : "fallback" };
  } catch {
    return null;
  }
}

export function saveByokConfig(cfg: ByokConfig): void {
  const key = getStorageKey();
  if (!key) throw new Error("Sign in before saving a provider key.");
  localStorage.setItem(key, JSON.stringify({ ...cfg, apiKey: cfg.apiKey.trim() }));
}

export function clearByokConfig(): void {
  const key = getStorageKey();
  if (key) localStorage.removeItem(key);
}

function toPlainMessages(messages: CloudChatMessage[]) {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

type AnthropicContentBlock =
  | { type: "text"; text: string; cache_control?: { type: "ephemeral" } }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } | { type: "url"; url: string } };

function toAnthropicBlocks(message: CloudChatMessage): AnthropicContentBlock[] {
  if (typeof message.content === "string") {
    return [{ type: "text", text: message.content }];
  }
  return message.content.map((part): AnthropicContentBlock => {
    if (part.type === "text") return { type: "text", text: part.text };
    const url = part.image_url.url;
    const match = url.match(/^data:(image\/(?:jpeg|png|gif|webp));base64,([\s\S]+)$/i);
    if (match) {
      return {
        type: "image",
        source: { type: "base64", media_type: match[1].toLowerCase(), data: match[2] },
      };
    }
    return { type: "image", source: { type: "url", url } };
  });
}

function toAnthropicMessages(messages: CloudChatMessage[], applyCacheControl: boolean) {
  const merged: Array<{ role: "user" | "assistant"; content: AnthropicContentBlock[] }> = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    const role = message.role === "assistant" ? ("assistant" as const) : ("user" as const);
    const blocks = toAnthropicBlocks(message);
    const last = merged[merged.length - 1];
    if (last && last.role === role) {
      // The Anthropic Messages API requires strict user/assistant alternation —
      // consecutive same-role messages must be merged or it rejects with 400.
      last.content = [...last.content, ...blocks];
    } else {
      merged.push({ role, content: blocks });
    }
  }
  const usable = merged.filter((m) => m.content.length > 0);
  if (applyCacheControl && usable.length > 0) {
    // Second cache breakpoint on the LAST block of the LAST message — with
    // streaming chat the previous turns are the stable prefix that repeats.
    const finalMessage = usable[usable.length - 1];
    const finalBlock = finalMessage.content[finalMessage.content.length - 1];
    if (finalBlock.type === "text") {
      finalMessage.content = [
        ...finalMessage.content.slice(0, -1),
        { ...finalBlock, cache_control: { type: "ephemeral" as const } },
      ];
    }
  }
  return usable;
}

async function streamAnthropicChat(
  cfg: ByokConfig,
  messages: CloudChatMessage[],
  opts: CloudChatOptions,
): Promise<CloudChatResult> {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => typeof message.content === "string" ? message.content : "")
    .filter(Boolean)
    .join("\n\n");
  let response: Response;
  // Batch 1 (intelligent-workspace): Anthropic explicit prompt caching.
  // Documented mechanism: `cache_control: { type: "ephemeral" }` breakpoints
  // on content blocks (≤4 per request, 5-minute TTL). We place ONE breakpoint
  // on the system prompt and ONE on the final message block — the stable
  // prefix — so repeated turns hit the cache. Applied only when the cached
  // prefix can actually exceed Anthropic's 1024-token caching minimum.
  const estimatedPrefixTokens =
    estimateTokens(system) + estimateTokens(messages.map((m) => (typeof m.content === "string" ? m.content : "")).join("\n"));
  const applyCacheControl = estimatedPrefixTokens >= 1_024;
  const systemPayload = applyCacheControl && system
    ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }]
    : system || undefined;
  // Silence watchdog + abort race (see sseHardening): a hung Anthropic socket
  // previously spun the composer forever with no error, and a stream killed
  // mid-generation looked like a complete answer.
  const stallMs = opts.timeoutMs ?? 45_000;
  const hardening = createSseHardening({ stallMs, outer: opts.signal });
  try {
    response = await fetchWithNetworkRetry(
      () => fetch(BYOK_PROVIDERS.anthropic.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: opts.model || cfg.model || BYOK_PROVIDERS.anthropic.defaultModel,
          max_tokens: opts.maxTokens ?? 4096,
          messages: toAnthropicMessages(messages, applyCacheControl),
          ...(systemPayload ? { system: systemPayload } : {}),
          ...(typeof opts.temperature === "number" ? { temperature: opts.temperature } : {}),
          stream: true,
        }),
        signal: hardening.signal,
      }),
      { hardening, outer: opts.signal, label: "Anthropic", stallMs },
    );
  } catch (error) {
    hardening.dispose();
    if (error instanceof StreamStalledError) {
      return { content: "", error: error.message, source: "byok" };
    }
    if ((error as Error)?.name === "AbortError") throw error;
    return { content: "", error: "Could not reach Anthropic from this browser. Check the connection and try again.", source: "byok" };
  }

  if (!response.ok || !response.body) {
    let detail = "";
    try {
      const body = await response.json();
      detail = body?.error?.message || "";
    } catch { /* ignore non-JSON error bodies */ }
    const error = response.status === 401
      ? "Your Anthropic key was rejected. Check it in Settings → Your own API key."
      : response.status === 429
        ? "Anthropic rate limit or quota reached on your key."
        : `Anthropic error (${response.status})${detail ? `: ${detail}` : ""}`;
    hardening.dispose();
    return { content: "", error, source: "byok" };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  // Anthropic emits `event: error` SSE events mid-stream (overloaded,
  // invalid_request, runtime errors). Swallowing them made truncated or
  // failed streams look like successful empty answers.
  let streamError: string | null = null;
  const citations = new CitationCollector();
  // Batch 1: real usage from Anthropic's message_start / message_delta events.
  let anthropicUsage: ProviderUsage | null = null;
  // Termination tracking: `sawStop` distinguishes a complete stream from one
  // killed mid-generation, and `finishLength` flags a reply capped by
  // max_tokens (message_delta stop_reason).
  let sawStop = false;
  let finishLength = false;

  const handleDataLine = (payload: string): boolean => {
    if (!payload) return true;
    try {
      const event = JSON.parse(payload);
      if (event?.type === "content_block_delta" && typeof event.delta?.text === "string") {
        content += event.delta.text;
        opts.onDelta?.(content);
      } else if (event?.type === "content_block_delta" && event.delta?.type === "citations_delta") {
        // Batch 1: Anthropic web-search citation deltas.
        const citation = event.delta.citation as { url?: unknown; title?: unknown } | undefined;
        if (citation?.url) citations.add(citation.url, citation.title);
      } else if (event?.type === "message_delta" && event.delta?.stop_reason === "max_tokens") {
        finishLength = true;
      } else if (event?.type === "message_stop") {
        sawStop = true;
      } else if (event?.type === "error") {
        streamError = event.error?.message || "Anthropic reported a mid-stream error.";
      }
      const usageEvent = parseAnthropicUsageEvent(event);
      if (usageEvent) anthropicUsage = mergeUsage(anthropicUsage, usageEvent);
      return true;
    } catch {
      return false;
    }
  };

  while (true) {
    let readResult: { done: boolean; value?: Uint8Array };
    try {
      readResult = await hardening.race(reader.read() as Promise<{ done: boolean; value?: Uint8Array }>);
    } catch (error) {
      if ((error as Error)?.name === "AbortError") {
        if (opts.signal?.aborted) {
          hardening.dispose();
          void reader.cancel().catch(() => {}); // release the socket on caller cancel
          throw error; // caller-cancelled — propagate
        }
        // Silence watchdog fired: Anthropic stopped sending bytes mid-reply.
        hardening.dispose();
        void reader.cancel().catch(() => {});
        streamError = "Anthropic stopped responding mid-reply — the connection stalled. Please regenerate.";
        break;
      }
      hardening.dispose();
      void reader.cancel().catch(() => {});
      streamError = "Anthropic connection error mid-reply. Please regenerate.";
      break;
    }
    const { done, value } = readResult;
    if (done) break;
    hardening.arm();
    buffer += decoder.decode(value!, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith("data:")) continue;
      handleDataLine(line.slice(5).trim());
    }
  }
  buffer += decoder.decode(); // flush the decoder

  // Flush the final buffered line (streams may end without a trailing newline).
  const tail = buffer.trim();
  if (tail.startsWith("data:")) {
    const parsedOk = handleDataLine(tail.slice(5).trim());
    if (!parsedOk && !streamError) {
      streamError = "The AI response was cut off. Please regenerate.";
    }
  }

  if (!streamError) {
    if (hardening.timedOut()) {
      streamError = "Anthropic stopped responding mid-reply — the connection stalled. Please regenerate.";
    } else if (!sawStop) {
      // The stream closed without the terminating message_stop event: killed
      // mid-generation. Mark the answer incomplete instead of silently
      // showing a truncated reply.
      streamError = content
        ? "The reply was cut off mid-stream and may be incomplete."
        : "Anthropic closed the connection before sending a reply.";
    } else if (finishLength) {
      streamError = "The reply hit the model's maximum output length and was trimmed. Ask to continue for the rest.";
    }
  }
  hardening.dispose();

  if (streamError) {
    return { content, error: streamError, source: "byok", citations: citations.toList(), usage: anthropicUsage ?? undefined };
  }
  return { content, source: "byok", modelUsed: opts.model || cfg.model, citations: citations.toList(), usage: anthropicUsage ?? undefined };
}

/** Stream a chat completion directly from the user's own provider. */
export async function streamByokChat(
  cfg: ByokConfig,
  messages: CloudChatMessage[],
  opts: CloudChatOptions = {},
): Promise<CloudChatResult> {
  const provider = BYOK_PROVIDERS[cfg.provider];
  if ((opts.webSearch || opts.webFetch) && cfg.provider !== "openrouter" && cfg.provider !== "perplexity") {
    return {
      content: "",
      error: "Web tools need an OpenRouter key (or a Perplexity Sonar model for web research). Add one in AI settings to use this tool.",
      source: "byok",
    };
  }
  if (opts.webFetch && cfg.provider !== "openrouter") {
    return { content: "", error: "URL reading currently requires an OpenRouter key.", source: "byok" };
  }
  if (cfg.provider === "anthropic") return streamAnthropicChat(cfg, messages, opts);
  // Batch 1: request real usage only from providers documented to support
  // `stream_options.include_usage` — unknown params on other gateways can
  // hard-reject the request and break chat entirely.
  const requestUsage = STREAM_USAGE_PROVIDERS.has(cfg.provider);
  // Silence watchdog + abort race (see sseHardening): a hung provider socket
  // previously spun the composer forever with no error, and a stream closed
  // mid-generation looked like a complete answer.
  const stallMs = opts.timeoutMs ?? 45_000;
  const hardening = createSseHardening({ stallMs, outer: opts.signal });
  let resp: Response;
  try {
    resp = await fetchWithNetworkRetry(
      () => fetch(provider.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: opts.model || cfg.model || provider.defaultModel,
          messages: toPlainMessages(messages),
          stream: true,
          ...(requestUsage ? { stream_options: { include_usage: true } } : {}),
          ...(typeof opts.temperature === "number" ? { temperature: opts.temperature } : {}),
          ...(typeof opts.maxTokens === "number" ? { max_tokens: opts.maxTokens } : {}),
          ...(opts.structuredOutput ? { response_format: { type: "json_object" } } : {}),
          ...(cfg.provider === "openrouter" && (opts.webSearch || opts.webFetch)
            ? { tools: [
                ...(opts.webSearch ? [{ type: "openrouter:web_search" }] : []),
                ...(opts.webFetch ? [{ type: "openrouter:web_fetch" }] : []),
              ] }
            : {}),
        }),
        signal: hardening.signal,
      }),
      { hardening, outer: opts.signal, label: provider.label, stallMs },
    );
  } catch (err) {
    hardening.dispose();
    if (err instanceof StreamStalledError) {
      return { content: "", error: err.message, source: "byok" };
    }
    if ((err as Error)?.name === "AbortError") throw err;
    return { content: "", error: `Could not reach ${provider.label}.`, source: "byok" };
  }

  if (!resp.ok || !resp.body) {
    let detail = "";
    try {
      const body = await resp.json();
      detail = body?.error?.message || body?.error || "";
    } catch { /* ignore */ }
    const msg =
      resp.status === 401 ? `Your ${provider.label} key was rejected. Check it in Settings → Your own API key.`
      : resp.status === 429 ? `${provider.label} rate limit or quota reached on your key.`
      : `${provider.label} error (${resp.status})${detail ? `: ${detail}` : ""}`;
    hardening.dispose();
    return { content: "", error: msg, source: "byok" };
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  // OpenAI-compatible gateways emit `data: {"error": ...}` events mid-stream;
  // ignoring them made failed streams look like successful empty answers.
  let streamError: string | null = null;
  const citations = new CitationCollector();
  // Batch 1: real usage from the final chunk (include_usage providers).
  let openAiUsage: ProviderUsage | null = null;
  // Termination tracking: `sawDone` distinguishes a complete stream from one
  // killed mid-generation, and `finishLength` flags a reply capped by
  // max_tokens.
  let sawDone = false;
  let finishLength = false;

  const handleDataLine = (payload: string): boolean => {
    if (!payload) return true;
    if (payload === "[DONE]") {
      sawDone = true;
      return true;
    }
    try {
      const parsed = JSON.parse(payload);
      if (parsed?.error) {
        streamError =
          typeof parsed.error === "string"
            ? parsed.error
            : parsed.error?.message || `${provider.label} reported a mid-stream error.`;
        return true;
      }
      const choice = parsed?.choices?.[0];
      const delta = choice?.delta?.content;
      if (delta) {
        content += delta;
        opts.onDelta?.(content);
      }
      // Batch 1: preserve provider web-search citations instead of dropping them.
      if (choice?.delta?.annotations) citations.addOpenRouterAnnotations(choice.delta.annotations);
      if (Array.isArray(parsed?.citations)) citations.addPerplexityCitations(parsed.citations);
      if (Array.isArray(parsed?.search_results)) citations.addSearchResults(parsed.search_results);
      if (choice?.finish_reason === "length") finishLength = true;
      const usageChunk = parseOpenAiUsageChunk(parsed);
      if (usageChunk) openAiUsage = mergeUsage(openAiUsage, usageChunk);
      return true;
    } catch {
      return false;
    }
  };

  while (true) {
    let readResult: { done: boolean; value?: Uint8Array };
    try {
      readResult = await hardening.race(reader.read() as Promise<{ done: boolean; value?: Uint8Array }>);
    } catch (error) {
      if ((error as Error)?.name === "AbortError") {
        if (opts.signal?.aborted) {
          hardening.dispose();
          void reader.cancel().catch(() => {}); // release the socket on caller cancel
          throw error; // caller-cancelled — propagate
        }
        // Silence watchdog fired: the provider stopped sending bytes mid-reply.
        hardening.dispose();
        void reader.cancel().catch(() => {});
        streamError = `${provider.label} stopped responding mid-reply — the connection stalled. Please regenerate.`;
        break;
      }
      hardening.dispose();
      void reader.cancel().catch(() => {});
      streamError = `${provider.label} connection error mid-reply. Please regenerate.`;
      break;
    }
    const { done, value } = readResult;
    if (done) break;
    hardening.arm();
    buffer += decoder.decode(value!, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      handleDataLine(line.slice(5).trim());
    }
  }
  buffer += decoder.decode(); // flush the decoder

  // Flush the final buffered line (streams may end without a trailing newline).
  const tail = buffer.trim();
  if (tail.startsWith("data:")) {
    const parsedOk = handleDataLine(tail.slice(5).trim());
    if (!parsedOk && !streamError) {
      streamError = "The AI response was cut off. Please regenerate.";
    }
  }

  if (!streamError) {
    if (hardening.timedOut()) {
      streamError = `${provider.label} stopped responding mid-reply — the connection stalled. Please regenerate.`;
    } else if (!sawDone) {
      // The stream closed without the terminating [DONE] event: killed
      // mid-generation. Mark the answer incomplete instead of silently
      // showing a truncated reply.
      streamError = content
        ? "The reply was cut off mid-stream and may be incomplete."
        : `${provider.label} closed the connection before sending a reply.`;
    } else if (finishLength) {
      streamError = "The reply hit the model's maximum output length and was trimmed. Ask to continue for the rest.";
    }
  }
  hardening.dispose();

  if (streamError) {
    return { content, error: streamError, source: "byok", citations: citations.toList(), usage: openAiUsage ?? undefined };
  }
  return { content, source: "byok", modelUsed: opts.model || cfg.model, citations: citations.toList(), usage: openAiUsage ?? undefined };
}
