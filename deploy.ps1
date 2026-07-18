# deploy.ps1 — Windows PowerShell version
# Usage: .\deploy.ps1 "vX.Y.Z - description"
#
# Requirements:
#   - clasp CLI installed (npm install -g @google/clasp)
#   - clasp logged in (clasp login)
#   - Optional: API executable deployment for `clasp run` (else fallback to manual)
#
# Environment variables (optional):
#   $env:CLASP_DEPLOY_ID — override default production deployment ID

$ErrorActionPreference = "Stop"

$description = if ($args[0]) { $args[0] } else { "undeployed version" }
$deployId = if ($env:CLASP_DEPLOY_ID) { $env:CLASP_DEPLOY_ID } else { "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" }

Write-Host "=== 1/4 Running unit tests ===" -ForegroundColor Cyan
$testsPassed = $true
try {
  clasp run runAllTests 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Tests passed" -ForegroundColor Green
  } else {
    $testsPassed = $false
  }
} catch {
  $testsPassed = $false
}

if (-not $testsPassed) {
  Write-Host "⚠️  clasp run unavailable or tests failed — manual verification needed" -ForegroundColor Yellow
  Write-Host "    Open Apps Script Editor → Run > runAllTests"
  Write-Host "    Re-run this script after verifying tests pass"
  $continue = Read-Host "Continue anyway? (y/N)"
  if ($continue -notmatch '^[Yy]$') { exit 1 }
}

Write-Host "=== 2/4 Pushing code ===" -ForegroundColor Cyan
clasp push
if ($LASTEXITCODE -ne 0) { Write-Host "❌ Push failed" -ForegroundColor Red; exit 1 }

Write-Host "=== 3/4 Creating new version ===" -ForegroundColor Cyan
$versionOutput = clasp version $description
if ($LASTEXITCODE -ne 0) { Write-Host "❌ Version creation failed" -ForegroundColor Red; exit 1 }
$versionNumber = ($versionOutput | Select-String -Pattern '\d+$').Matches[0].Value
Write-Host "Created version $versionNumber"

Write-Host "=== 4/4 Redeploying production ===" -ForegroundColor Cyan
clasp redeploy $deployId -V $versionNumber -d $description
if ($LASTEXITCODE -ne 0) { Write-Host "❌ Redeploy failed" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "✅ Deploy complete: version $versionNumber ($description)" -ForegroundColor Green
