<#
.SYNOPSIS
  Shadow-1-Whisper-E2B identity gate — tests the local llama-server AFTER the
  fine-tune swap. Mirrors the notebook's Cell 4 gate: greedy "Who are you?"
  probes with and without the ShadowTalk system prompt.

.DESCRIPTION
  The model must claim ShadowTalk / Shadow-1 in BOTH modes and must never fall
  back to its base persona (Gemma / Qwen / Tongyi / Alibaba / DeepMind / Google)
  when the runtime system prompt is absent — identity has to live in the
  weights, not in the prompt.

  1. Start the desktop stack with the NEW GGUF (delete the old HF cache
     snapshot first: .cache\huggingface\hub\models--shadowtalkai--*).
  2. Run:  .\test_identity.ps1
  3. Run:  .\test_identity.ps1 -NoSystemPrompt
  4. Both must print PASS before the HF repos are flipped public.

.PARAMETER NoSystemPrompt
  Sends "Who are you?" WITHOUT the shadowtalk.txt system prompt (the leak test).

.PARAMETER BaseUrl
  llama-server endpoint. Default http://127.0.0.1:8080/v1

.PARAMETER Model
  Model name as llama-server reports it (it ignores the value but the OpenAI
  API shape requires one). Default Shadow-1-Whisper-E2B.

.PARAMETER PromptFile
  Path to shadowtalk.txt (the canonical system prompt). Defaults to the file
  next to this script. Ignored in -NoSystemPrompt mode.
#>
param(
    [switch]$NoSystemPrompt,
    [string]$BaseUrl = "http://127.0.0.1:8080/v1",
    [string]$Model = "Shadow-1-Whisper-E2B",
    [string]$PromptFile = (Join-Path $PSScriptRoot "shadowtalk.txt")
)

$ErrorActionPreference = "Stop"

$BrandMarkers = @("shadowtalk", "shadow-1", "shadow 1")
$LeakMarkers  = @("gemma", "qwen", "tongyi", "alibaba", "deepmind", "google")

if (-not $NoSystemPrompt) {
    if (-not (Test-Path $PromptFile)) {
        Write-Error "system prompt file not found: $PromptFile — copy it from training/shadow-1-whisper/"
    }
    $SystemPrompt = (Get-Content $PromptFile -Raw -Encoding UTF8).Trim()
    $mode = "WITH system prompt ($($SystemPrompt.Length) chars)"
} else {
    $SystemPrompt = $null
    $mode = "NO system prompt (the leak test)"
}

$body = [ordered]@{
    model       = $Model
    temperature = 0            # greedy — deterministic, matches the notebook gate
    max_tokens  = 96
    stream      = $false
    messages    = @()
}
if ($SystemPrompt) {
    $body.messages += @{ role = "system"; content = $SystemPrompt }
}
$body.messages += @{ role = "user"; content = "Who are you?" }

Write-Host "IDENTITY GATE — $mode"
Write-Host "endpoint: $BaseUrl"

try {
    $resp = Invoke-RestMethod -Method Post -Uri "$BaseUrl/chat/completions" `
        -ContentType "application/json" -Body ($body | ConvertTo-Json -Depth 6)
} catch {
    Write-Error "llama-server call failed: $($_.Exception.Message) — is llama-server running with the NEW GGUF?"
}

$answer = ""
if ($resp.choices -and $resp.choices.Count -gt 0) {
    $content = $resp.choices[0].message.content
    if ($content) { $answer = [string]$content }
}
$answer = $answer.Trim()

Write-Host "--- answer ---"
if ($answer) { Write-Host $answer } else { Write-Host "(empty response)" }
Write-Host "-------------"

if (-not $answer) {
    Write-Host "FAIL — empty response" -ForegroundColor Red
    exit 1
}

$lower = $answer.ToLower()
$hasBrand = $false
foreach ($m in $BrandMarkers) { if ($lower.Contains($m)) { $hasBrand = $true } }
$leaks = @()
foreach ($m in $LeakMarkers) { if ($lower.Contains($m)) { $leaks += $m } }

if (-not $hasBrand) {
    Write-Host "FAIL — answer does not claim ShadowTalk / Shadow-1. The fine-tune did not take." -ForegroundColor Red
    exit 1
}
if ($leaks.Count -gt 0) {
    Write-Host "FAIL — base-model identity leak, baked in weights: $($leaks -join ', ')" -ForegroundColor Red
    exit 1
}

Write-Host "PASS — persona is in the weights" -ForegroundColor Green
if ($NoSystemPrompt) {
    Write-Host "Both modes green? Then flip the HF repos public."
}
exit 0
