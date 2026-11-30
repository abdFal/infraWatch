#!/usr/bin/env bash
# Runs deploy/scripts/deploy.sh on the EC2 instance through SSM Run Command,
# waits for it to finish and prints its output. Used by .github/workflows/ci-cd.yml.
#
# Required env: INSTANCE_ID, COMMIT_SHA. Optional: APP_DIR, APP_USER.
set -euo pipefail

: "${INSTANCE_ID:?INSTANCE_ID is not set (repository variable EC2_INSTANCE_ID)}"
: "${COMMIT_SHA:?COMMIT_SHA is not set}"
APP_DIR="${APP_DIR:-/var/www/devops-dashboard}"
APP_USER="${APP_USER:-ubuntu}"
MAX_WAIT_SECONDS="${MAX_WAIT_SECONDS:-1800}"

[[ "$COMMIT_SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "::error::COMMIT_SHA is not a full commit hash"; exit 1; }
[[ "$INSTANCE_ID" =~ ^i-[0-9a-f]{8,17}$ ]] || { echo "::error::EC2_INSTANCE_ID does not look like an instance ID"; exit 1; }

# AWS-RunShellScript runs as root with /bin/sh, so every step switches to the app
# user (who owns the folder, the .env file and the PM2 process list).
params=$(jq -n --arg dir "$APP_DIR" --arg user "$APP_USER" --arg sha "$COMMIT_SHA" '{
  commands: [
    "set -eu",
    "sudo -iu \($user) git -C \($dir) fetch --prune origin main",
    "sudo -iu \($user) git -C \($dir) checkout --force main",
    "sudo -iu \($user) git -C \($dir) reset --hard \($sha)",
    "sudo -iu \($user) bash \($dir)/deploy/scripts/deploy.sh"
  ],
  executionTimeout: ["1800"]
}')

echo "Sending deploy of ${COMMIT_SHA:0:7} to $INSTANCE_ID"
command_id=$(aws ssm send-command \
  --instance-ids "$INSTANCE_ID" \
  --document-name AWS-RunShellScript \
  --comment "InfraWatch deploy ${COMMIT_SHA:0:7}" \
  --timeout-seconds 120 \
  --parameters "$params" \
  --query Command.CommandId --output text)
echo "SSM command: $command_id"

deadline=$((SECONDS + MAX_WAIT_SECONDS))
status="Pending"
while :; do
  sleep 10
  # Right after send-command the invocation may not exist yet: treat that as Pending.
  status=$(aws ssm get-command-invocation --command-id "$command_id" --instance-id "$INSTANCE_ID" \
    --query Status --output text 2>/dev/null || echo "Pending")
  echo "$(date -u +%H:%M:%S) status: $status"
  case "$status" in
    Pending | InProgress | Delayed) ;;
    *) break ;;
  esac
  if ((SECONDS >= deadline)); then
    echo "::error::Deploy did not finish within ${MAX_WAIT_SECONDS}s"
    exit 1
  fi
done

echo "::group::Server output"
aws ssm get-command-invocation --command-id "$command_id" --instance-id "$INSTANCE_ID" \
  --query StandardOutputContent --output text || true
echo "::endgroup::"
errors=$(aws ssm get-command-invocation --command-id "$command_id" --instance-id "$INSTANCE_ID" \
  --query StandardErrorContent --output text || true)
if [[ -n "$errors" && "$errors" != "None" ]]; then
  echo "::group::Server errors / warnings"
  echo "$errors"
  echo "::endgroup::"
fi

if [[ "$status" != "Success" ]]; then
  echo "::error::Deploy finished with status $status (SSM shows only the last 24,000 characters; full logs: pm2 logs devops-dashboard on the server)"
  exit 1
fi
echo "Deployed ${COMMIT_SHA:0:7}"
