#!/usr/bin/env bash
# Build, push, and redeploy to Railway.
# Requires RAILWAY_TOKEN to be set in the environment.
set -euo pipefail

IMAGE="${RAILWAY_CR_CHIK_IMAGE:-}"
SERVICE_ID="${RAILWAY_CR_CHIK_SERVICE_ID:-}"
ENVIRONMENT_ID="${RAILWAY_CR_CHIK_ENVIRONMENT_ID:-}"

if [ -z "${RAILWAY_TOKEN:-}" ] || [ -z "$SERVICE_ID" ] || [ -z "$ENVIRONMENT_ID" ] || [ -z "$IMAGE" ]; then
  echo "ERROR: RAILWAY_TOKEN, RAILWAY_CR_CHIK_IMAGE, RAILWAY_CR_CHIK_SERVICE_ID, and RAILWAY_CR_CHIK_ENVIRONMENT_ID must be set"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== Building image ==="
"$SCRIPT_DIR/build.sh" "$IMAGE"

echo "=== Pushing image ==="
docker push "$IMAGE"

echo "=== Triggering Railway redeploy ==="
curl -fsSL -X POST https://backboard.railway.app/graphql/v2 \
  -H "Authorization: Bearer $RAILWAY_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\": \"mutation { serviceInstanceRedeploy(serviceId: \\\"$SERVICE_ID\\\", environmentId: \\\"$ENVIRONMENT_ID\\\") }\"}"

echo ""
echo "=== Done — redeploy triggered ==="
