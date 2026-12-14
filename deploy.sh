#!/usr/bin/env bash
# deploy.sh — Fail-closed manual GAS production deployment script
# Usage:
#   LAST_DEPLOYED_REF=<commit-or-tag> ./deploy.sh "vX.Y.Z - description"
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
#   LAST_DEPLOYED_REF — verifiable commit SHA or tag of last deployed GAS baseline
#   CLASP_DEPLOY_ID   — override default production deployment ID

set -euo pipefail

DESCRIPTION="${1:-undeployed version}"
DEPLOY_ID="${CLASP_DEPLOY_ID:-AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0}"

echo "=== 1/6 Checking clean git working tree ==="
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "❌ Not inside a Git repository — aborting deploy." >&2
  exit 1
fi

DIRTY_STATUS="$(git status --porcelain)"
if [ -n "$DIRTY_STATUS" ]; then
  echo "❌ Git working tree is not clean — commit or stash all changes before deploying." >&2
  echo "$DIRTY_STATUS" >&2
  exit 1
fi
echo "✅ Working tree is clean"

echo "=== 2/6 Verifying Last Deployed Baseline ==="
BASELINE_REF="${LAST_DEPLOYED_REF:-}"
if [ -z "$BASELINE_REF" ]; then
  BASELINE_REF="$(git describe --tags --match 'gas-deployed/*' --abbrev=0 2>/dev/null || true)"
fi

if [ -z "$BASELINE_REF" ]; then
  echo "❌ Missing verifiable Last Deployed Baseline." >&2
  echo "   Set LAST_DEPLOYED_REF=<commit-sha-or-tag> or tag the deployed commit with 'gas-deployed/<version>'." >&2
  exit 1
fi

BASELINE_UPPER="$(printf '%s' "$BASELINE_REF" | tr '[:lower:]' '[:upper:]')"
case "$BASELINE_UPPER" in
  HEAD|@|*~*|*^*)
    echo "❌ Ref '$BASELINE_REF' is not a verifiable Last Deployed Baseline (relative or HEAD/@ refs are forbidden)." >&2
    exit 1
    ;;
esac
case "$BASELINE_REF" in
  *@\{*\})
    echo "❌ Ref '$BASELINE_REF' is not a verifiable Last Deployed Baseline (reflog syntax is forbidden)." >&2
    exit 1
    ;;
esac

if ! BASELINE_COMMIT="$(git rev-parse --verify --quiet "${BASELINE_REF}^{commit}")"; then
  echo "❌ Unverifiable Last Deployed Baseline ref: '$BASELINE_REF'." >&2
  exit 1
fi

if ! git merge-base --is-ancestor "$BASELINE_COMMIT" HEAD; then
  echo "❌ Last Deployed Baseline '$BASELINE_REF' ($BASELINE_COMMIT) is not an ancestor of HEAD." >&2
  exit 1
fi
echo "✅ Verified baseline: $BASELINE_REF ($BASELINE_COMMIT)"

echo "=== 3/6 Checking deployable GAS runtime delta (excluding src/Tests.gs) ==="
CHANGED_FILES="$(git diff --name-only --no-renames "${BASELINE_COMMIT}..HEAD")"
RUNTIME_DELTA=()
while IFS= read -r file; do
  [ -z "$file" ] && continue
  if [ "$file" = "appsscript.json" ]; then
    RUNTIME_DELTA+=("$file")
  elif [[ "$file" == src/*.gs && "$file" != "src/Tests.gs" ]]; then
    RUNTIME_DELTA+=("$file")
  fi
done <<< "$CHANGED_FILES"

if [ "${#RUNTIME_DELTA[@]}" -eq 0 ]; then
  echo "❌ No deployable GAS runtime delta since baseline $BASELINE_REF ($BASELINE_COMMIT)." >&2
  echo "   Changes limited to src/Tests.gs, docs, governance, or frontend do not trigger a GAS production deploy." >&2
  exit 1
fi

echo "✅ Deployable GAS runtime delta (${#RUNTIME_DELTA[@]} file(s)):"
for f in "${RUNTIME_DELTA[@]}"; do
  echo "   - $f"
done

echo "=== 4/6 Running offline verification gate (npm run verify) ==="
if ! npm run verify; then
  echo "❌ Offline verification failed — aborting deploy immediately (no bypass allowed)." >&2
  exit 1
fi
echo "✅ Offline verification passed"

echo "=== 5/6 Explicit production deployment confirmation ==="
echo "  Baseline:    $BASELINE_REF ($BASELINE_COMMIT)"
echo "  Deploy ID:   $DEPLOY_ID"
echo "  Description: $DESCRIPTION"
printf "Type 'DEPLOY' to push and redeploy production GAS: "
CONFIRM=""
if ! IFS= read -r CONFIRM; then
  echo ""
  echo "❌ No confirmation received — aborting deploy." >&2
  exit 1
fi
if [ "$CONFIRM" != "DEPLOY" ]; then
  echo "❌ Deployment cancelled (expected exact 'DEPLOY')." >&2
  exit 1
fi

echo "=== 6/6 Pushing, versioning, and redeploying production GAS ==="
clasp push

VERSION_OUTPUT="$(clasp version "$DESCRIPTION")"
CLEAN_VERSION_OUTPUT="$(printf '%s\n' "$VERSION_OUTPUT" | sed -E 's/\x1B\[[0-9;]*[[:alpha:]]//g')"
VERSION_NUMBER="$(printf '%s\n' "$CLEAN_VERSION_OUTPUT" | sed -nE 's/.*[Cc]reated version[[:space:]]+([0-9]+).*/\1/p' | tail -n 1 || true)"
if [ -z "$VERSION_NUMBER" ]; then
  echo "❌ Failed to parse Apps Script version number from clasp output: $VERSION_OUTPUT" >&2
  exit 1
fi
echo "Created version $VERSION_NUMBER"

clasp redeploy "$DEPLOY_ID" -V "$VERSION_NUMBER" -d "$DESCRIPTION"
echo ""
echo "✅ Deploy complete: version $VERSION_NUMBER ($DESCRIPTION)"
