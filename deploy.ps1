# deploy.ps1 — Fail-closed manual GAS production deployment script (Windows PowerShell)
# Usage:
#   $env:LAST_DEPLOYED_REF = "<commit-or-tag>"; .\deploy.ps1 "vX.Y.Z - description"
#   (or create a verifiable `gas-deployed/*` Git tag at the last deployed commit)
#
# Guardrails (ADR-0005 — fail-closed, zero bypass):
#   1. Clean git working tree required
#   2. Verifiable Last Deployed Baseline required (never falls back to HEAD~1)
#   3. Deployable GAS runtime delta required (`appsscript.json` or `src/*.gs` excluding `src/Tests.gs`)
#   4. Unified offline verification gate (`npm run verify`) must pass (no bypass prompt)
#   5. Explicit confirmation (`DEPLOY`) required before `clasp push` / `version` / `redeploy`
#
# Environment variables:
#   $env:LAST_DEPLOYED_REF — verifiable commit SHA or tag of last deployed GAS baseline
#   $env:CLASP_DEPLOY_ID   — override default production deployment ID

$ErrorActionPreference = "Stop"

# Run expected-failing native git probes safely under Windows PowerShell 5.1 & PowerShell 7+
function Invoke-GitProbe {
  param([string[]]$GitArgs)
  $prevErrPref = $ErrorActionPreference
  $hasNativePref = $null -ne (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue)
  if ($hasNativePref) { $prevNativePref = $PSNativeCommandUseErrorActionPreference }
  try {
    $ErrorActionPreference = "Continue"
    if ($hasNativePref) { $PSNativeCommandUseErrorActionPreference = $false }
    $output = & git @GitArgs 2>$null
    return [PSCustomObject]@{ ExitCode = $LASTEXITCODE; Output = ($output -join "`n").Trim() }
  } finally {
    $ErrorActionPreference = $prevErrPref
    if ($hasNativePref) { $PSNativeCommandUseErrorActionPreference = $prevNativePref }
  }
}

$description = if ($args.Count -gt 0 -and $args[0]) { $args[0] } else { "undeployed version" }
$deployId = if ($env:CLASP_DEPLOY_ID) { $env:CLASP_DEPLOY_ID } else { "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" }

Write-Host "=== 1/6 Checking clean git working tree ===" -ForegroundColor Cyan
$inRepo = Invoke-GitProbe @("rev-parse", "--is-inside-work-tree")
if ($inRepo.ExitCode -ne 0) {
  Write-Error "❌ Not inside a Git repository — aborting deploy."
  exit 1
}

$dirtyStatus = git status --porcelain
if ($LASTEXITCODE -ne 0) {
  Write-Error "❌ Failed to inspect git status — aborting deploy."
  exit 1
}
if ($dirtyStatus) {
  Write-Host "❌ Git working tree is not clean — commit or stash all changes before deploying." -ForegroundColor Red
  Write-Host $dirtyStatus
  exit 1
}
Write-Host "✅ Working tree is clean" -ForegroundColor Green

Write-Host "=== 2/6 Verifying Last Deployed Baseline ===" -ForegroundColor Cyan
$baselineRef = $env:LAST_DEPLOYED_REF
if (-not $baselineRef) {
  $tagProbe = Invoke-GitProbe @("describe", "--tags", "--match", "gas-deployed/*", "--abbrev=0")
  if ($tagProbe.ExitCode -eq 0) { $baselineRef = $tagProbe.Output }
}

if (-not $baselineRef) {
  Write-Host "❌ Missing verifiable Last Deployed Baseline." -ForegroundColor Red
  Write-Host "   Set `$env:LAST_DEPLOYED_REF = '<commit-sha-or-tag>' or tag the deployed commit with 'gas-deployed/<version>'."
  exit 1
}

if ($baselineRef -imatch '^(HEAD|@)$' -or $baselineRef -match '[~^]|@\{') {
  Write-Host "❌ Ref '$baselineRef' is not a verifiable Last Deployed Baseline (relative or HEAD/@ refs are forbidden)." -ForegroundColor Red
  exit 1
}

$commitProbe = Invoke-GitProbe @("rev-parse", "--verify", "--quiet", "${baselineRef}^{commit}")
$baselineCommit = $commitProbe.Output
if ($commitProbe.ExitCode -ne 0 -or -not $baselineCommit) {
  Write-Host "❌ Unverifiable Last Deployed Baseline ref: '$baselineRef'." -ForegroundColor Red
  exit 1
}

$ancestorProbe = Invoke-GitProbe @("merge-base", "--is-ancestor", $baselineCommit, "HEAD")
if ($ancestorProbe.ExitCode -ne 0) {
  Write-Host "❌ Last Deployed Baseline '$baselineRef' ($baselineCommit) is not an ancestor of HEAD." -ForegroundColor Red
  exit 1
}
Write-Host "✅ Verified baseline: $baselineRef ($baselineCommit)" -ForegroundColor Green

Write-Host "=== 3/6 Checking deployable GAS runtime delta (excluding src/Tests.gs) ===" -ForegroundColor Cyan
$changedFiles = git diff --name-only --no-renames "$baselineCommit..HEAD"
if ($LASTEXITCODE -ne 0) {
  Write-Host "❌ Failed to compute git diff against baseline." -ForegroundColor Red
  exit 1
}

$runtimeDelta = @()
foreach ($file in $changedFiles) {
  if (-not $file) { continue }
  if ($file -eq "appsscript.json") {
    $runtimeDelta += $file
  } elseif ($file -like "src/*.gs" -and $file -ne "src/Tests.gs") {
    $runtimeDelta += $file
  }
}

if ($runtimeDelta.Count -eq 0) {
  Write-Host "❌ No deployable GAS runtime delta since baseline $baselineRef ($baselineCommit)." -ForegroundColor Red
  Write-Host "   Changes limited to src/Tests.gs, docs, governance, or frontend do not trigger a GAS production deploy."
  exit 1
}

Write-Host "✅ Deployable GAS runtime delta ($($runtimeDelta.Count) file(s)):" -ForegroundColor Green
foreach ($f in $runtimeDelta) {
  Write-Host "   - $f"
}

Write-Host "=== 4/6 Running offline verification gate (npm run verify) ===" -ForegroundColor Cyan
npm run verify
if ($LASTEXITCODE -ne 0) {
  Write-Host "❌ Offline verification failed — aborting deploy immediately (no bypass allowed)." -ForegroundColor Red
  exit 1
}
Write-Host "✅ Offline verification passed" -ForegroundColor Green

Write-Host "=== 5/6 Explicit production deployment confirmation ===" -ForegroundColor Cyan
Write-Host "  Baseline:    $baselineRef ($baselineCommit)"
Write-Host "  Deploy ID:   $deployId"
Write-Host "  Description: $description"
$confirm = Read-Host "Type 'DEPLOY' to push and redeploy production GAS"
if ($confirm -cne "DEPLOY") {
  Write-Host "❌ Deployment cancelled (expected exact 'DEPLOY')." -ForegroundColor Red
  exit 1
}

Write-Host "=== 6/6 Pushing, versioning, and redeploying production GAS ===" -ForegroundColor Cyan
clasp push
if ($LASTEXITCODE -ne 0) { Write-Host "❌ Push failed" -ForegroundColor Red; exit 1 }

$versionOutput = clasp version $description
if ($LASTEXITCODE -ne 0) { Write-Host "❌ Version creation failed" -ForegroundColor Red; exit 1 }
$cleanVersionOutput = (($versionOutput -join "`n") -replace '\x1B\[[0-9;]*[A-Za-z]', '')
$versionMatches = [regex]::Matches($cleanVersionOutput, '(?i)created version\s+(\d+)')
if ($versionMatches.Count -eq 0) {
  Write-Host "❌ Failed to parse Apps Script version number from clasp output: $cleanVersionOutput" -ForegroundColor Red
  exit 1
}
$versionNumber = $versionMatches[$versionMatches.Count - 1].Groups[1].Value
Write-Host "Created version $versionNumber"

clasp redeploy $deployId -V $versionNumber -d $description
if ($LASTEXITCODE -ne 0) { Write-Host "❌ Redeploy failed" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "✅ Deploy complete: version $versionNumber ($description)" -ForegroundColor Green
