# Shadow-1-Whisper-E2B — Training Kit

Fine-tuning kit for **Shadow-1-Whisper-E2B**, ShadowTalk's on-device assistant,
built on the Apache-2.0 `google/gemma-4-E2B-it` (loaded by default
from the private `shadowtalkai/gemma-4-E2B-base` duplicate, with automatic fallback to the public
original). Everything here is zero-cost: Kaggle TPU VM v5e-8 (primary, 8 chips,
data-parallel) or Colab TPU v5e-1 for training, llama.cpp on the desktop for inference.

## Files

| File | Purpose |
|---|---|
| `generate_dataset.py` | Single source of truth — builds + validates `shadowtalk_sft.jsonl` (653 examples) and defines the canonical `SYSTEM_PROMPT` (5,625 chars) |
| `shadowtalk_sft.jsonl` | The SFT dataset this script generates. Every first system message is byte-identical to `SYSTEM_PROMPT` |
| `shadowtalk.txt` | The runtime system prompt for the desktop (llama-server receives it per-request) — byte-identical to the dataset's prompt |
| `train_and_export_colab_gemma4.ipynb` | The training notebook (Kaggle TPU v5e-8 primary · Colab TPU/GPU · CPU dry-run): LoRA fine-tune → identity gate → merged bf16 + GGUF q4_k_m (+ mmproj) → push (private) |
| `test_identity.ps1` | Windows desktop gate: probes the running llama-server with and without the system prompt |
| `grade_sft_outputs.py` | Post-training evaluator — grades responses against the four SFT buckets (identity / visual / agentic / RAG); `--selftest` included |
| `write_prompt_file.py` (repo scripts) | Regenerates `shadowtalk.txt` from the generator's `SYSTEM_PROMPT` via AST — never hand-copy |

## Dataset composition (653 examples)

| Pool | Count | Share |
|---|---|---|
| shadowvisual engine JSON (chart / diagram / infographic) | 279 | 42.7% |
| Agentic missions + tool continuations (ProofLoop) | 155 | 23.7% |
| Strict offline RAG (grounded + refusals, `[S1]`-cited) | 124 | 19.0% |
| Sovereign identity + greetings (EN / Roman Urdu / Urdu) | 95 | 14.5% |

- **494 records** open with the canonical system prompt; **124** of those add a
  second `[RETRIEVED DOCUMENT CONTEXT …]` system block (RAG rows).
- **159 records** (the 70/30 dropout) carry NO system message — identity and
  output contracts must land in the weights, which is exactly what the
  no-system-prompt gate tests.
- Rebranding: edit `SYSTEM_PROMPT` / `IDENTITY_*` answers in
  `generate_dataset.py`, re-run it, re-run `write_prompt_file.py`, re-upload the
  jsonl, and refresh the notebook's Cell 2.5 constant. Cell 3's byte-parity
  gate fails loudly on any drift.

## Regenerate the dataset

```bash
python generate_dataset.py          # exits non-zero on any contract violation
```

The validator re-parses every line and re-checks every visual payload against a
Python port of the TypeScript validators (chart / diagram / infographic limits,
mission enums, RAG block shape), enforces the exact composition
(653 = 494 canonical + 159 bare, 124 RAG blocks), verifies identity answers
claim the brand without naming any base model, and rejects duplicate records.

## Notebook flow (Kaggle TPU v5e-8 primary · Colab TPU/GPU · CPU dry-run)

1. **Cell 1 — Setup**: probes the runtime in fresh subprocesses and picks the backend
   that actually executes a tensor op — PyTorch/XLA on TPU (Colab's supported path),
   the TorchTPU plugin as a single-VM fallback, CUDA on GPUs, or a CPU dry-run mode;
   stops cleanly with the fix on a CPU-only runtime (`SHADOWTALK_ALLOW_CPU=1` skips it).
2. **Cell 2 — Auth & model load**: full `Gemma4ForConditionalGeneration`
   (text + image + audio towers), LoRA on the language stack only
   (q/k/v/o + gate/up/down), bf16 on the device (fp16 on pre-Ampere GPUs, fp32 on the
   CPU dry-run path), activation checkpointing.
3. **Cell 2.5 — The ShadowTalk System Prompt**: the canonical prompt embedded
   verbatim + a baseline probe showing the untrained base answering as Gemma.
4. **Cell 3 — Train**: composition gates (byte-parity vs the Cell 2.5 prompt,
   494/124/159), 3 epochs @ 2e-4 (`SHADOWTALK_EPOCHS=5` if the gate fails —
   Gemma's stock persona is sticky), effective batch 16 (2 × 8; 1 × 16 on the CPU
   dry-run), seq 2048 in 128-token tiles; `xm.mark_step()` per optimizer step on XLA.
5. **Cell 4 — Merge → identity gate → GGUF → push**: greedy "Who are you?"
   probes WITH and WITHOUT the prompt; a failed gate raises before anything
   ships. Merge runs on CPU regardless of backend. GGUF `q4_k_m` + best-effort
   mmproj (frozen base encoders = audio + image input on the desktop). Both repos
   created **private**.
6. **Cell 5 — ONNX**: intentionally absent — the Qwen-era transplant cell was
   verified against a Qwen-only reference graph; see its note for the plan.

## Desktop verification (Windows)

```powershell
# with the NEW GGUF loaded in llama-server (delete the old HF cache snapshot first):
.\test_identity.ps1                  # WITH the system prompt
.\test_identity.ps1 -NoSystemPrompt  # the leak test — must also PASS
```

Both must PASS before either HF repo is flipped public. Audio + image input:
`llama-server … --mmproj <mmproj-f16.gguf>`.

## Naming

`Shadow-1-Whisper-E2B` (merged bf16) · `Shadow-1-Whisper-E2B-GGUF` (q4_k_m +
mmproj). License: Apache-2.0 (Gemma 4 kept it).
