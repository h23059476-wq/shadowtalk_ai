/**
 * GA4 privacy guard + sanitizer + Founder commerce payload tests.
 *
 * The guard must block GA4 collection everywhere except the production
 * allowlist (dev servers, preview deployments, staging hosts, E2E browsers,
 * and anything carrying ?shadowtalk_internal=1). The sanitizer must strip
 * PII (user ids, emails, prompt/message content, API keys) from every
 * outgoing payload — enforced at the transport, not trusted to call sites.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

// GA4 transport is mocked so commerce payload assertions are direct.
vi.mock("@/lib/ga4", () => ({ trackEvent: vi.fn() }));

import { isGa4CollectionBlocked, sanitizeGa4Params, type Ga4Probe } from "@/lib/ga4Privacy";
import { trackFounderBeginCheckout, trackFounderPurchase } from "@/lib/ga4Commerce";
import { trackEvent } from "@/lib/ga4";

/**
 * Probe factory backed by the REAL happy-dom storage so the
 * ?shadowtalk_internal=1 persistence behavior is exercised end-to-end.
 */
function makeProbe(
  hostname: string,
  search = "",
  extra: Partial<Ga4Probe> = {},
): Ga4Probe {
  return {
    hostname,
    search,
    webdriver: false,
    localGet: (k) => localStorage.getItem(k),
    localSet: (k, v) => localStorage.setItem(k, v),
    sessionGet: (k) => sessionStorage.getItem(k),
    ...extra,
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.mocked(trackEvent).mockClear();
});

describe("isGa4CollectionBlocked", () => {
  it("blocks localhost and 127.0.0.1 dev servers", () => {
    expect(isGa4CollectionBlocked(makeProbe("localhost"))).toBe(true);
    expect(isGa4CollectionBlocked(makeProbe("127.0.0.1"))).toBe(true);
    expect(isGa4CollectionBlocked(makeProbe("[::1]"))).toBe(true);
    expect(isGa4CollectionBlocked(makeProbe("devbox.local"))).toBe(true);
  });

  it("blocks preview deployments, staging hosts and dev tunnels (allowlist is exact-match)", () => {
    for (const host of [
      "abc123.shadowtalk-ai.pages.dev", // Cloudflare Pages preview
      "staging.shadowtalk-ai.com",
      "dev-tunnel.example.org",
      "shadowtalk-ai.pages.dev.evil.example", // never prefix-loose
    ]) {
      expect(isGa4CollectionBlocked(makeProbe(host)), host).toBe(true);
    }
  });

  it("allows the exact production hostnames", () => {
    for (const host of ["shadowtalk-ai.pages.dev", "www.shadowtalk-ai.com", "shadowtalk-ai.com"]) {
      expect(isGa4CollectionBlocked(makeProbe(host)), host).toBe(false);
    }
  });

  it("blocks automated E2E browsers (navigator.webdriver)", () => {
    expect(isGa4CollectionBlocked(makeProbe("shadowtalk-ai.pages.dev", "", { webdriver: true }))).toBe(true);
  });

  it("blocks the whole session once ?shadowtalk_internal=1 is visited (persisted)", () => {
    expect(isGa4CollectionBlocked(makeProbe("shadowtalk-ai.pages.dev", "?shadowtalk_internal=1"))).toBe(true);
    expect(localStorage.getItem("shadowtalk_internal")).toBe("1");
    // Flag survives navigation to a clean URL — the QA session stays dark.
    expect(isGa4CollectionBlocked(makeProbe("shadowtalk-ai.pages.dev"))).toBe(true);
  });

  it("blocks immediately when the stored internal flag is set", () => {
    localStorage.setItem("shadowtalk_internal", "1");
    expect(isGa4CollectionBlocked(makeProbe("shadowtalk-ai.pages.dev"))).toBe(true);
  });
});

describe("sanitizeGa4Params", () => {
  it("strips PII: user ids, emails, prompt/message content and API keys", () => {
    const out = sanitizeGa4Params({
      user_id: "uid-123",
      uid: "uid-123",
      email: "person@example.test",
      prompt: "summarize my confidential strategy memo",
      message: "the whole user message text",
      content: "more free-form content",
      api_key: "sk-live-abcdef",
      token: "tok_123",
      full_name: "Real Person",
      ip: "203.0.113.7",
    });
    expect(out).toBeUndefined();
  });

  it("keeps enum-safe scalars (mode, booleans, currency, value)", () => {
    const out = sanitizeGa4Params({
      mode: "byok",
      is_first_message: true,
      currency: "USD",
      value: 49,
      method: "google",
      count: 3,
    });
    expect(out).toEqual({ mode: "byok", is_first_message: true, currency: "USD", value: 49, method: "google", count: 3 });
  });

  it("caps long strings so content cannot ride along inside an enum param", () => {
    const long = "x".repeat(500);
    const out = sanitizeGa4Params({ provider: long });
    expect((out as Record<string, string>).provider).toHaveLength(100);
  });

  it("projects the items array onto whitelisted commerce fields only", () => {
    const out = sanitizeGa4Params({
      currency: "USD",
      items: [
        { item_id: "founder_lifetime", item_name: "Founder Lifetime", price: 49, quantity: 1, email: "nope@example.test", prompt: "leak" },
      ],
    }) as { items: Array<Record<string, unknown>> };
    expect(out.items).toEqual([{ item_id: "founder_lifetime", item_name: "Founder Lifetime", price: 49, quantity: 1 }]);
  });

  it("drops functions, nested objects and non-finite numbers", () => {
    const out = sanitizeGa4Params({
      cb: () => null,
      nested: { a: 1 },
      bad: Number.NaN,
      ok: true,
    });
    expect(out).toEqual({ ok: true });
  });
});

describe("Founder Lifetime commerce payloads", () => {
  it("begin_checkout matches the approved spec exactly", () => {
    trackFounderBeginCheckout("free_tier_strip");
    expect(trackEvent).toHaveBeenCalledWith("begin_checkout", {
      currency: "USD",
      value: 49,
      source: "free_tier_strip",
      items: [{ item_id: "founder_lifetime", item_name: "Founder Lifetime", price: 49, quantity: 1 }],
    });
  });

  it("purchase carries the processor transaction id", () => {
    trackFounderPurchase("pi_3ABCdef");
    expect(trackEvent).toHaveBeenCalledWith("purchase", {
      transaction_id: "pi_3ABCdef",
      currency: "USD",
      value: 49,
      items: [{ item_id: "founder_lifetime", item_name: "Founder Lifetime", price: 49, quantity: 1 }],
    });
  });

  it("never fires purchase without a transaction id", () => {
    trackFounderPurchase("");
    expect(trackEvent).not.toHaveBeenCalled();
  });
});
