#!/usr/bin/env bash
# Build the Docker image. Usage: [TARGET=publisher] ./build.sh [image-tag]
set -euo pipefail
IMAGE="${1:-${RAILWAY_CR_CHIK_IMAGE:-ghcr.io/outsharked/cr-chikungunya-map:latest}}"
docker build --target "${TARGET:-web}" -t "$IMAGE" "$(cd "$(dirname "$0")" && pwd)"
echo "Built: $IMAGE"
