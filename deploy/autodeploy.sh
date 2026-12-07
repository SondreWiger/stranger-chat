#!/usr/bin/env bash
# Pull-based deploy: run from cron on the server every minute. If main has new commits,
# update the checkout and rebuild the bot. No GitHub Actions needed.
#   * * * * * flock -n /tmp/stranger-chat-deploy.lock ~/stranger-chat/deploy/autodeploy.sh >> ~/autodeploy.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

git fetch --quiet origin main
if [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then
  exit 0
fi

echo "$(date -Is) deploying $(git rev-parse --short origin/main)"
git reset --hard --quiet origin/main
docker compose -f deploy/docker-compose.yml up -d --build
docker image prune -f >/dev/null
echo "$(date -Is) deployed"
