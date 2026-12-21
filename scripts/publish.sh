#!/usr/bin/env bash
# Check the Ministry's site every REFRESH_SECONDS and push the result to the DATA_BRANCH of
# DATA_REPO, as a single commit that is replaced each time. Needs a deploy key at /key.
set -uo pipefail
export DATA_DIR=/data/out BULLETIN_DIR=/data/bulletins
mkdir -p "$DATA_DIR" "$BULLETIN_DIR"
install -m 600 /key /root/deploy_key || exit 1
export GIT_SSH_COMMAND="ssh -i /root/deploy_key -o IdentitiesOnly=yes -o UserKnownHostsFile=/app/github_known_hosts -o StrictHostKeyChecking=yes -o ConnectTimeout=20"
publish() (
  set -e
  python3 /app/scripts/update.py
  t=$(mktemp -d); trap 'rm -rf "$t"' EXIT; cd "$t"
  cp "$DATA_DIR"/data*.json "$DATA_DIR/status.json" .
  git init -q -b "$DATA_BRANCH"; git add .
  git -c user.name="data updater" -c user.email="updater@localhost" commit -q -m "Data checked $(date -u +%F)"
  timeout 120 git push -q --force "$DATA_REPO" "$DATA_BRANCH"
  touch /data/published; echo "published $(date -u +%FT%TZ)"
)
while true; do
  publish; if [ $? = 0 ]; then sleep "${REFRESH_SECONDS:-43200}" & else echo "failed, trying again in 15 minutes"; sleep 900 & fi
  wait $!
done
