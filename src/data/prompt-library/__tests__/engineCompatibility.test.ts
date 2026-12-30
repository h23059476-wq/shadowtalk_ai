import { describe, expect, it } from "vitest";
import { PROMPT_LIBRARY_PACKS } from "../index";
import {
  BYOK_PACK_SLUGS,
  SHADOW_CORE_PACK_SLUGS,
  SHADOW_CORE_STARTER_PROMPTS,
  countPacksByEngine,
  getPackEngineTier,
} from "../engineCompatibility";

describe("prompt library engine compatibility", () => {
  it("classifies every manifest pack into exactly one tier with no stale slugs", () => {
    const manifestSlugs = new Set(PROMPT_LIBRARY_PACKS.map((p) => p.slug));

    for (const slug of SHADOW_CORE_PACK_SLUGS) {
      expect(manifestSlugs.has(slug), `stale shadow-core slug: ${slug}`).toBe(true);
      expect(BYOK_PACK_SLUGS.has(slug), `duplicate slug in both tiers: ${slug}`).toBe(false);
    }
    for (const slug of BYOK_PACK_SLUGS) {
      expect(manifestSlugs.has(slug), `stale byok slug: ${slug}`).toBe(true);
    }
    for (const slug of manifestSlugs) {
      expect(
        SHADOW_CORE_PACK_SLUGS.has(slug) || BYOK_PACK_SLUGS.has(slug),
        `unclassified pack slug: ${slug}`,
      ).toBe(true);
    }
  });

  it("produces counts matching total packs and keeps heavy packs on BYOK", () => {
    const counts = countPacksByEngine(PROMPT_LIBRARY_PACKS);
    expect(counts.shadowCore + counts.byok).toBe(PROMPT_LIBRARY_PACKS.length);
    expect(counts.shadowCore).toBeGreaterThan(0);
    expect(counts.byok).toBeGreaterThan(0);

    // Sanity checks aligned with Shadow-Core-1.7B's actual training data.
    expect(getPackEngineTier("writing-blog-longform")).toBe("byok");
    expect(getPackEngineTier("writing-academic-writing")).toBe("byok");
    expect(getPackEngineTier("coding-debugging")).toBe("byok");
    expect(getPackEngineTier("ai-image-generation-prompts")).toBe("byok");
    expect(getPackEngineTier("writing-email-essentials")).toBe("shadow-core");
    expect(getPackEngineTier("ai-agents-tools")).toBe("shadow-core");
    expect(getPackEngineTier("ai-privacy-security")).toBe("shadow-core");
  });

  it("ships unique, concise starter prompts tailored to Shadow-Core", () => {
    const ids = new Set(SHADOW_CORE_STARTER_PROMPTS.map((p) => p.id));
    expect(ids.size).toBe(SHADOW_CORE_STARTER_PROMPTS.length);
    for (const prompt of SHADOW_CORE_STARTER_PROMPTS) {
      expect(prompt.title.length).toBeGreaterThan(3);
      expect(prompt.text.length).toBeGreaterThanOrEqual(30);
      expect(prompt.text.length).toBeLessThanOrEqual(220);
    }
  });
});
