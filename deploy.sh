#!/bin/bash
# deploy.sh — run tests before push + create new version + redeploy production
# Usage: ./deploy.sh "vX.Y.Z - description"
#
# Requirements:
#   - clasp CLI installed (npm install -g @google/clasp)
#   - clasp logged in (clasp login)
#   - Optional: API executable deployment for `clasp run` (else fallback to manual)
#
# Environment variables (optional):
#   CLASP_DEPLOY_ID — override default production deployment ID

set -e

DESCRIPTION="${1:-undeployed version}"
DEPLOY_ID="${CLASP_DEPLOY_ID:-AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0}"

echo "=== 1/4 Running unit tests ==="
if clasp run runAllTests 2>/dev/null; then
  echo "✅ Tests passed"
else
  echo "⚠️  clasp run unavailable or tests failed — manual verification needed"
  echo "    Open Apps Script Editor → Run > runAllTests"
  echo "    Re-run this script after verifying tests pass"
  read -p "Continue anyway? (y/N) " -n 1 -r
  echo
  [[ $REPLY =~ ^[Yy]$ ]] || exit 1
fi

echo "=== 2/4 Pushing code ==="
clasp push

echo "=== 3/4 Creating new version ==="
VERSION_OUTPUT=$(clasp version "$DESCRIPTION")
VERSION_NUMBER=$(echo "$VERSION_OUTPUT" | grep -oE '[0-9]+$')
echo "Created version $VERSION_NUMBER"

echo "=== 4/4 Redeploying production ==="
clasp redeploy "$DEPLOY_ID" -V "$VERSION_NUMBER" -d "$DESCRIPTION"
echo ""
echo "✅ Deploy complete: version $VERSION_NUMBER ($DESCRIPTION)"
