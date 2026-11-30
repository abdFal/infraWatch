#!/usr/bin/env bash
# Builds and restarts InfraWatch on the server, then waits for the health check.
# Run as the app user (ubuntu). CI/CD calls it through SSM after checking out the
# commit; you can also run it by hand:  bash deploy/scripts/deploy.sh
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_NAME="devops-dashboard"
HEALTH_URL="http://127.0.0.1:3000/api/health"
cd "$APP_DIR"

if [[ "$(id -un)" == "root" ]]; then
  echo "Run this as the app user, not root (sudo -iu ubuntu ...)" >&2
  exit 1
fi
[[ -f .env ]] || { echo ".env is missing in $APP_DIR" >&2; exit 1; }

echo "==> Deploying $(git rev-parse --short HEAD) ($(git log -1 --format=%s))"

echo "==> Installing dependencies"
npm ci --no-audit --no-fund

echo "==> Applying database migrations"
npm run db:deploy

echo "==> Building (t3.micro needs the larger heap for the type check)"
NODE_OPTIONS=--max-old-space-size=2048 npm run build

echo "==> Restarting with PM2"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 restart "$APP_NAME" --update-env
else
  pm2 start ecosystem.config.cjs
fi
pm2 save >/dev/null

echo "==> Waiting for $HEALTH_URL"
for attempt in $(seq 1 30); do
  if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
    echo "==> Healthy after ${attempt} check(s)"
    exit 0
  fi
  sleep 2
done

echo "Health check failed. Recent logs:" >&2
pm2 logs "$APP_NAME" --lines 40 --nostream >&2 || true
exit 1
