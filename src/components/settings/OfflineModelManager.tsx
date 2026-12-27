/**
 * Offline Model Manager (Tier 1 — zero-cost client-side inference).
 *
 * Settings → Offline AI. Exactly one downloadable chat model — Shadow-Core-1.7B,
 * installed through the wllama (llama.cpp WASM) engine with the client-side
 * identity shield baked in.
 *
 * Small @huggingface/transformers pipelines stay feature-managed and never
 * appear as user downloads: embeddings (mxbai-embed-xsmall-v1) for on-device
 * RAG and whisper-tiny.en for offline dictation. A legacy Qwen2.5 chat
 * fallback still RUNS on devices that cached it before the single-model
 * catalog, but nothing besides Shadow-Core is installable.
 *
 * Shows cached models + disk size, download progress bars, and Delete Cache.
 * Everything downloads directly from the Hugging Face Hub on first use and is
 * served from the browser Cache API afterwards — 100% offline after install.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { fbAuth } from "@/integrations/firebase/app";
import {
  AlertTriangle,
  Cpu,
  Download,
  HardDrive,
  Loader2,
  MessageSquare,
  Power,
  ShieldCheck,
  Trash2,
  Zap,
} from "lucide-react";
import {
  getHfCacheInventory,
  deleteAllHfCache,
  formatCacheBytes,
  type HfCacheInventory,
} from "@/lib/localInference/hfCacheManager";
import { getLocalInferenceClient, type LocalEngineStatus } from "@/lib/localInference/localEngineClient";
import {
  SHADOW_CORE_MODEL_ID,
  SHADOW_CORE_SIZE_MB,
} from "@/ai/shadowCoreModel";
import {
  deleteCachedModel,
  hasModelInCache,
  switchActiveModel,
} from "@/services/modelManager";
import {
  getShadowCoreStatus,
  subscribeShadowCore,
  type ShadowCoreStatus,
} from "@/services/shadowCoreEngine";
import {
  getLocalTranscriptionPref,
  setLocalTranscriptionPref,
} from "@/hooks/useChatSpeech";
import { getEmbeddingPreference, setEmbeddingPreference } from "@/lib/rag/embeddings";


function statusBadge(status: LocalEngineStatus): { label: string; className: string; icon: React.ReactNode } {
  switch (status.state) {
    case "ready":
      return {
        label: status.device === "webgpu" ? "WebGPU ready" : "CPU (WASM) ready",
        className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
        icon: <ShieldCheck className="h-3 w-3" />,
      };
    case "loading":
      return {
        label: status.device === "wasm" ? "Loading on CPU (WASM)" : "Loading",
        className: "bg-sky-500/15 text-sky-400 border-sky-500/30",
        icon: <Loader2 className="h-3 w-3 animate-spin" />,
      };
    case "recovering":
      return {
        label: "Recovering after GPU crash",
        className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
        icon: <AlertTriangle className="h-3 w-3" />,
      };
    case "dead":
      return {
        label: "Engine stopped (crashed)",
        className: "bg-rose-500/15 text-rose-400 border-rose-500/30",
        icon: <AlertTriangle className="h-3 w-3" />,
      };
    default:
      return {
        label: "Idle",
        className: "bg-white/5 text-muted-foreground border-white/10",
        icon: <Cpu className="h-3 w-3" />,
      };
  }
}

export const OfflineModelManager: React.FC = () => {
  const [inventory, setInventory] = useState<HfCacheInventory | null>(null);
  const [progress, setProgress] = useState<Record<string, { progress: number; status: string }>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<LocalEngineStatus>(() => getLocalInferenceClient().getStatus());
  const [asrPref, setAsrPref] = useState<"auto" | "prefer" | "off">(() => getLocalTranscriptionPref());
  const [neuralEmbeddings, setNeuralEmbeddings] = useState<boolean>(() => {
    const user = fbAuth().currentUser;
    return user ? getEmbeddingPreference(user.uid).kind === "local-hf" : false;
  });
  // Shadow-Core-1.7B — the single downloadable chat model (wllama engine).
  const [scStatus, setScStatus] = useState<ShadowCoreStatus>(getShadowCoreStatus());
  const [scCached, setScCached] = useState(false);
  const [scBusy, setScBusy] = useState(false);

  const refreshInventory = useCallback(async () => {
    const next = await getHfCacheInventory();
    setInventory(next);
  }, []);

  const refreshShadowCore = useCallback(async () => {
    setScCached(await hasModelInCache(SHADOW_CORE_MODEL_ID).catch(() => false));
  }, []);

  useEffect(() => {
    void refreshInventory();
    void refreshShadowCore();
    const unsubscribe = getLocalInferenceClient().subscribeStatus(setStatus);
    const unsubSc = subscribeShadowCore(setScStatus);
    return () => {
      unsubscribe();
      unsubSc();
    };
  }, [refreshInventory, refreshShadowCore]);

  const cachedByRepo = useMemo(() => {
    const map = new Map<string, { bytes: number; files: number; hasWeights: boolean }>();
    for (const model of inventory?.models ?? []) {
      map.set(model.repoId, { bytes: model.bytes, files: model.files, hasWeights: model.hasWeights });
    }
    return map;
  }, [inventory]);

  const badge = statusBadge(status);

  const downloadShadowCore = async () => {
    setError(null);
    setScBusy(true);
    try {
      const ok = await switchActiveModel(SHADOW_CORE_MODEL_ID);
      if (!ok) {
        setError(getShadowCoreStatus().error || "The Shadow-Core-1.7B download failed.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The model download failed.");
    } finally {
      setScBusy(false);
      void refreshShadowCore();
    }
  };

  const clearShadowCore = async () => {
    setScBusy(true);
    setError(null);
    try {
      // deleteCachedModel routes Shadow-Core to the wllama sweep (unload
      // first) and returns an honest verdict — a partial delete must not
      // read as success.
      const ok = await deleteCachedModel(SHADOW_CORE_MODEL_ID);
      await refreshShadowCore();
      if (!ok) {
        setError(
          "Could not fully delete the cached model — some files may remain. Retry, or clear this site's storage from your browser settings.",
        );
      }
    } catch {
      setError("Could not delete the cached model.");
    } finally {
      setScBusy(false);
    }
  };

  const removeAll = async () => {
    setBusy((b) => ({ ...b, __all: true }));
    try {
      await deleteAllHfCache();
      await refreshInventory();
    } catch {
      setError("Could not delete the offline model cache.");
    } finally {
      setBusy((b) => ({ ...b, __all: false }));
    }
  };

  const toggleNeuralEmbeddings = (enabled: boolean) => {
    const user = fbAuth().currentUser;
    if (!user) {
      setError("Sign in to persist the neural embeddings preference across sessions.");
      return;
    }
    setNeuralEmbeddings(enabled);
    setEmbeddingPreference(
      user.uid,
      enabled
        ? { kind: "local-hf", consentedAt: new Date().toISOString() }
        : { kind: "local" },
    );
  };

  return (
    <Card className="glass border-border/50 card-glass">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-indigo-400" />
            <CardTitle className="text-base">Offline Model Manager</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            {badge && (
              <Badge variant="outline" className={`gap-1.5 ${badge.className}`}>
                {badge.icon}
                {badge.label}
              </Badge>
            )}
            {status.respawns > 0 && (
              <Badge variant="outline" className="border-white/10 bg-white/5 text-muted-foreground">
                {status.respawns} crash recover{status.respawns === 1 ? "y" : "ies"}
              </Badge>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          One on-device model: Shadow-Core-1.7B downloads once (from the Hugging Face Hub), then runs
          fully offline in this browser — no WebGPU required, identity shield baked in. Dictation and
          neural memory use small helper models their features manage automatically.
        </p>
        {status.detail && (
          <p className="text-xs text-muted-foreground/80 mt-1 italic">{status.detail}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* The single downloadable chat model */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
            <MessageSquare className="h-4 w-4 text-emerald-400" />
            Chat model
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">Shadow-Core-1.7B</p>
                <p className="text-xs text-muted-foreground truncate">
                  {scStatus.state === "ready" || scStatus.state === "generating"
                    ? "Loaded — replies run on-device"
                    : scCached
                      ? `Cached · activate in seconds`
                      : `~${SHADOW_CORE_SIZE_MB} MB download`}
                  {" · "}
                  ShadowTalk's fastest offline mode
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(scStatus.state === "ready" || scStatus.state === "generating") && (
                  <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 gap-1">
                    <ShieldCheck className="h-3 w-3" /> active
                  </Badge>
                )}
                {scCached && scStatus.state !== "ready" && scStatus.state !== "generating" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 text-xs"
                    disabled={scBusy}
                    onClick={() => void downloadShadowCore()}
                  >
                    <Power className="h-3 w-3" /> Activate
                  </Button>
                )}
                {!scCached && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 text-xs"
                    disabled={scBusy}
                    onClick={() => void downloadShadowCore()}
                  >
                    {scBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                    Download
                  </Button>
                )}
                {scCached && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-400"
                    disabled={
                      scBusy ||
                      scStatus.state === "downloading" ||
                      scStatus.state === "loading" ||
                      scStatus.state === "generating"
                    }
                    title={
                      scStatus.state === "generating"
                        ? "Wait for the current reply to finish, then delete"
                        : "Delete cached model"
                    }
                    onClick={() => void clearShadowCore()}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {scBusy && scStatus.state === "downloading" && (
              <div className="space-y-1">
                <Progress value={Math.round(scStatus.progress * 100)} className="h-1.5" />
                <p className="text-[10px] text-muted-foreground">
                  Downloading · {Math.round(scStatus.progress * 100)}%
                </p>
              </div>
            )}
          </div>
          <p className="text-[10px] text-muted-foreground px-1">
            ShadowTalk ships exactly one downloadable model. Dictation and neural embeddings stay
            managed by their features — they never appear as user downloads.
          </p>
        </div>

        {/* Behavior toggles */}
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => toggleNeuralEmbeddings(!neuralEmbeddings)}
            className={`rounded-xl border px-3.5 py-3 text-left transition-colors ${
              neuralEmbeddings
                ? "border-indigo-500/40 bg-indigo-500/10"
                : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
            }`}
          >
            <p className="text-sm font-medium">Neural document embeddings</p>
            <p className="text-xs text-muted-foreground">
              {neuralEmbeddings
                ? "On — RAG vectors come from the on-device neural model."
                : "Off — RAG uses the fast lexical embedder (default)."}
            </p>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = asrPref === "prefer" ? "auto" : "prefer";
              setAsrPref(next);
              setLocalTranscriptionPref(next);
            }}
            className={`rounded-xl border px-3.5 py-3 text-left transition-colors ${
              asrPref === "prefer"
                ? "border-cyan-500/40 bg-cyan-500/10"
                : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
            }`}
          >
            <p className="text-sm font-medium">Prefer offline dictation</p>
            <p className="text-xs text-muted-foreground">
              {asrPref === "prefer"
                ? "On — dictation always uses on-device Whisper (nothing leaves the device)."
                : "Auto — whisper runs when the cloud speech API is unavailable or you are offline."}
            </p>
          </button>
        </div>

        {/* Total + delete all */}
        {inventory && inventory.models.length > 0 && (
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <HardDrive className="h-3.5 w-3.5" />
              <span>
                {formatCacheBytes(inventory.totalBytes)} cached across {inventory.models.length} model
                {inventory.models.length === 1 ? "" : "s"}
                {inventory.originUsageBytes !== null &&
                  ` · origin storage ${formatCacheBytes(inventory.originUsageBytes)}`}
              </span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-rose-400"
              disabled={!!busy.__all}
              onClick={() => void removeAll()}
            >
              {busy.__all ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
              Delete all
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default OfflineModelManager;
