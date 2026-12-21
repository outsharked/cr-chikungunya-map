#!/usr/bin/env bash
set -euo pipefail

export DATA_DIR="${DATA_DIR:-/data}" PORT="${PORT:-8080}"
export BULLETIN_DIR="$DATA_DIR/bulletins"
mkdir -p "$BULLETIN_DIR"

# Start from the data baked into the image unless the volume already has newer.
week() { python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d["weeks"][-1]["end"].replace("-","") if "years" in d else 0)' "$1" 2>/dev/null || echo 0; }
if [ "$(week /app/site/data.json)" -gt "$(week "$DATA_DIR/data.json")" ]; then
  cp /app/site/data*.json /app/site/status.json "$DATA_DIR/"
fi

envsubst '${PORT} ${DATA_DIR}' < /etc/nginx/nginx.conf.template > /etc/nginx/conf.d/default.conf

# Check for a new weekly bulletin at start and every 12 hours. If the check
# or its validation fails, the previous data.json stays in place.
# With DATA_URL set, copy already published data from there instead.
(
  while [ -n "${DATA_URL:-}" ]; do
    python3 /app/scripts/fetch.py || echo "Copy failed; keeping the current data."
    sleep "${REFRESH_SECONDS:-1800}"
  done
  while true; do
    python3 /app/scripts/update.py || echo "Bulletin check failed; keeping the current data."
    sleep "${REFRESH_SECONDS:-43200}"
  done
) &

# Shared destination profiles API, restarted if it ever exits
( while true; do python3 /app/scripts/profiles.py || true; sleep 1; done ) &

exec nginx -g 'daemon off;'
