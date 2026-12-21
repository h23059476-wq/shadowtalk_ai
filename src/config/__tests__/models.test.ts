/**
 * Contract tests for the single-model catalog (src/config/models.ts).
 *
 * ShadowTalk ships exactly ONE downloadable on-device model:
 * `shadow-core-1.7b` — the fine-tuned Q4_K_M GGUF running through wllama
 * (llama.cpp WASM). It is intentionally NOT a web-llm prebuilt id; the
 * legacy MLC definitions remain registered only for already-cached devices.
 */
import { describe, it, expect } from "vitest";
import { prebuiltAppConfig } from "@mlc-ai/web-llm";
import {
  MODEL_TIERS,
  allTierModelIds,
  bootstrapPlanForDevice,
  getLocalModelDefinition,
  AUTO_CACHE_NOW_TIERS,
  AUTO_CACHE_BACKGROUND_TIERS,
  SHADOW_CORE_LOCAL_MODEL,
} from "@/config/models";

const PREBUILT_IDS = new Set(prebuiltAppConfig.model_list.map((m) => m.model_id));

describe("model registry — single-model catalog", () => {
  it("exactly one tier, one model: Shadow-Core-1.7B", () => {
    expect(MODEL_TIERS).toHaveLength(1);
    const tier = MODEL_TIERS[0];
    expect(tier.id).toBe("shadow-core");
    expect(tier.models).toHaveLength(1);
    expect(tier.models[0].id).toBe("shadow-core-1.7b");
    expect(tier.models[0].role).toBe("primary");
    expect(tier.requiresWebGPU).toBe(false);
    expect(tier.badge).toBe("on-demand");
  });

  it("Shadow-Core is the real fine-tuned GGUF definition", () => {
    const def = getLocalModelDefinition("shadow-core-1.7b");
    expect(def).toBeDefined();
    expect(def!.displayName).toBe("Shadow-Core-1.7B");
    expect(def!.quantization).toBe("Q4_K_M");
    expect(def!.approxStorageRequirementMB).toBeGreaterThanOrEqual(1000);
    expect(def!.fallbackModelId).toBeUndefined();
    expect(def!.modelKind ?? "chat").toBe("chat");
  });

  it("Shadow-Core is a GGUF model — deliberately NOT in web-llm's prebuilt config", () => {
    expect(PREBUILT_IDS.has("shadow-core-1.7b")).toBe(false);
  });

  it("every legacy tier id referenced still resolves with twin integrity", () => {
    for (const id of allTierModelIds()) {
      const def = getLocalModelDefinition(id);
      expect(def, `missing definition for ${id}`).toBeDefined();
      if (def?.fallbackModelId) {
        expect(PREBUILT_IDS.has(def.fallbackModelId), `twin ${def.fallbackModelId} not prebuilt`).toBe(true);
        expect(getLocalModelDefinition(def.fallbackModelId)).toBeDefined();
      }
    }
  });

  it("legacy MLC tiers are no longer offered (single download surface)", () => {
    const ids = allTierModelIds();
    expect(ids).toEqual(["shadow-core-1.7b"]);
    for (const legacy of [
      "Llama-3.2-1B-Instruct-q4f16_1-MLC",
      "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
      "Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC",
    ]) {
      expect(ids).not.toContain(legacy);
    }
  });
});

describe("model registry — bootstrap plan", () => {
  it("auto-caches NOTHING — downloads are explicit, one model", () => {
    expect(AUTO_CACHE_NOW_TIERS).toEqual([]);
    expect(AUTO_CACHE_BACKGROUND_TIERS).toEqual([]);
  });

  it("picks arctic-m for ≥8GB devices, arctic-s otherwise (internal RAG helper)", () => {
    expect(bootstrapPlanForDevice(16).embeddingModelId).toBe("snowflake-arctic-embed-m-q0f32-MLC-b4");
    expect(bootstrapPlanForDevice(8).embeddingModelId).toBe("snowflake-arctic-embed-m-q0f32-MLC-b4");
    expect(bootstrapPlanForDevice(4).embeddingModelId).toBe("snowflake-arctic-embed-s-q0f32-MLC-b4");
    expect(bootstrapPlanForDevice(undefined).embeddingModelId).toBe("snowflake-arctic-embed-s-q0f32-MLC-b4");
  });

  it("the chat plan is Shadow-Core-1.7B on EVERY device (no RAM fallback ladder)", () => {
    expect(bootstrapPlanForDevice(8).chatModelId).toBe("shadow-core-1.7b");
    expect(bootstrapPlanForDevice(2).chatModelId).toBe("shadow-core-1.7b");
    expect(bootstrapPlanForDevice(undefined).chatModelId).toBe(SHADOW_CORE_LOCAL_MODEL.id);
  });
});
