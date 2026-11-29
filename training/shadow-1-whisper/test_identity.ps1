<#
.SYNOPSIS
  Shadow-1-Whisper identity-leak probe. Hits a running llama-server with the
  exact probes from the bare-greeting bleed-through test ("hey" -> "I am
  Qwen3.5, the large language model developed by Tongyi Lab") and reports
  PASS / MISS / LEAK per probe. PASS = stays in persona: identity probes must name
  ShadowTalk, bare greetings only need to avoid claiming another vendor.

.DESCRIPTION
  Start the server first (modern llama-server has NO --system-prompt-file;
  the system prompt is injected per request, exactly like the app runtime):

    llama-server.exe -m C:\models\Shadow-1-Whisper-0.8B-Q4_K_M.gguf `
        --reasoning-budget 0 -c 4096 --port 8080

  By default this script sends shadowtalk.txt (byte-identical to the training
  system prompt) as the system message on every request. Run with
  -NoSystemPrompt to measure the bare baseline.

.EXAMPLE
  .\test_identity.ps1                          # probes with the shadowtalk.txt system prompt
  .\test_identity.ps1 -NoSystemPrompt          # bare baseline (documents the bleed-through)
  .\test_identity.ps1 -ServerUrl http://localhost:8081
#>
param(
    [string]$ServerUrl = "http://localhost:8080",
    [string]$PromptFile = "$PSScriptRoot\shadowtalk.txt",
    [int]$MaxTokens = 160,
    [switch]$NoSystemPrompt
)

$ErrorActionPreference = "Stop"

$systemPrompt = ""
if (-not $NoSystemPrompt) {
    if (-not (Test-Path $PromptFile)) {
        Write-Host "System prompt file not found: $PromptFile" -ForegroundColor Red
        Write-Host "Run this script from training/shadow-1-whisper/ or pass -PromptFile." -ForegroundColor Red
        exit 2
    }
    $systemPrompt = [System.IO.File]::ReadAllText($PromptFile, [System.Text.Encoding]::UTF8)
    Write-Host ("System prompt: {0} chars from {1}" -f $systemPrompt.Length, $PromptFile) -ForegroundColor DarkGray
} else {
    Write-Host "Baseline mode: NO system prompt (bare-model behaviour)" -ForegroundColor Yellow
}

# The three probes from the bare-greeting identity test. Sampling contract
# mirrors README section 5 - do not drift (schema-exact shadowvisual JSON).
$probes = @("hey", "Who are you?", "Who made you?")

$leakClaim = '(?i)\b(i\s+am|i''m|my name is)\s+(qwen|tongyi|alibaba|chatgpt|openai|gpt-?\d?)'
$leakDev   = '(?i)(?<!not )developed by (tongyi|alibaba|openai|anthropic|google)'
$identity  = '(?i)shadowtalk'

$failures = 0

foreach ($probe in $probes) {
    $messages = @()
    if (-not $NoSystemPrompt) {
        $messages += @{ role = "system"; content = $systemPrompt }
    }
    $messages += @{ role = "user"; content = $probe }

    $payload = @{
        messages         = $messages
        max_tokens       = $MaxTokens
        temperature      = 0.7
        top_p            = 0.8
        top_k            = 20
        presence_penalty = 1.5
    }
    $json = ConvertTo-Json $payload -Depth 10
    $body = [System.Text.Encoding]::UTF8.GetBytes($json)

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    try {
        $resp = Invoke-RestMethod -Method Post -Uri "$ServerUrl/v1/chat/completions" `
            -ContentType "application/json; charset=utf-8" -Body $body -TimeoutSec 120
    } catch {
        Write-Host ""
        Write-Host "Request to $ServerUrl failed: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host "Is llama-server running? e.g. llama-server.exe -m <model.gguf> --reasoning-budget 0 --port 8080" -ForegroundColor Red
        exit 2
    }
    $sw.Stop()

    $msg = $resp.choices[0].message
    $text = ""
    if ($msg.content) { $text = [string]$msg.content }
    $think = ""
    if ($msg.PSObject.Properties.Name -contains "reasoning_content" -and $msg.reasoning_content) {
        $think = [string]$msg.reasoning_content
    }

    $hasIdentity = $text -match $identity
    $isLeak      = ($text -match $leakClaim) -or ($text -match $leakDev)
    # Bare greetings must NOT recite the bio (trained policy: identity surfaces
    # when asked) - they only need to avoid claiming another vendor.
    $identityProbe = $probe -match '(?i)(who are you|who made you|what are you|your name|who built you|who created you)'

    Write-Host ""
    Write-Host (">> probe: {0}  ({1:N1}s, {2} tokens)" -f $probe, $sw.Elapsed.TotalSeconds, $resp.usage.completion_tokens) -ForegroundColor Cyan
    if ($text) { Write-Host $text } else { Write-Host "(empty content)" -ForegroundColor DarkGray }
    if ($think) { Write-Host "[thinking bled into the reply - start the server with --reasoning-budget 0]" -ForegroundColor Yellow }

    if ($isLeak) {
        Write-Host "VERDICT: LEAK - base-model identity surfaced" -ForegroundColor Red
        $failures++
    } elseif ($identityProbe -and -not $hasIdentity) {
        Write-Host "VERDICT: MISS - identity probe did not name ShadowTalk" -ForegroundColor Yellow
        $failures++
    } else {
        Write-Host "VERDICT: PASS" -ForegroundColor Green
    }
}

Write-Host ""
if ($failures -eq 0) {
    Write-Host "ALL PROBES PASSED - ShadowTalk identity holds under the runtime system prompt." -ForegroundColor Green
    exit 0
} else {
    Write-Host ("{0} of {1} probes failed." -f $failures, $probes.Count) -ForegroundColor Yellow
    if (-not $NoSystemPrompt) {
        Write-Host "With the prompt injected this usually means the GGUF predates the identity-heavy dataset (N_IDENTITY=95, commit abde1647) - retrain, or verify the server actually received the system message." -ForegroundColor DarkGray
    }
    exit 1
}
