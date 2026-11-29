#!/usr/bin/env bash
# NexusCloud pull-based auto-deploy.
#
# Run on the host by a systemd timer (deploy/nexuscloud-autodeploy.timer). Nothing
# listens on the network and no container gets the Docker socket: the host polls
# GitHub, and deploys a new commit on main only when its CI checks have passed.
#
#   deploy/autodeploy.sh            # deploy if origin/main is ahead and CI is green
#   deploy/autodeploy.sh --check    # report what would happen, change nothing
#   deploy/autodeploy.sh --force    # deploy origin/main even if CI is not green
#
# Steps: fetch -> CI gate -> DB backup -> fast-forward pull -> build -> recreate
# containers -> health check -> automatic rollback to the previous commit on failure.
set -Eeuo pipefail

REPO_DIR="${NEXUSCLOUD_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
REMOTE_URL="${NEXUSCLOUD_REMOTE_URL:-https://github.com/meedo51/NexusCloudV2.git}"
GITHUB_REPO="${NEXUSCLOUD_GITHUB_REPO:-meedo51/NexusCloudV2}"
BRANCH="${NEXUSCLOUD_BRANCH:-main}"
BACKUP_DIR="${NEXUSCLOUD_BACKUP_DIR:-$REPO_DIR/../../backups/autodeploy}"
LOG_FILE="${NEXUSCLOUD_DEPLOY_LOG:-/var/log/nexuscloud-autodeploy.log}"
HEALTH_URL="${NEXUSCLOUD_HEALTH_URL:-http://127.0.0.1:5000/api/health}"
KEEP_BACKUPS="${NEXUSCLOUD_KEEP_BACKUPS:-14}"
LOCK_FILE="/run/lock/nexuscloud-autodeploy.lock"
FAILED_MARKER="${NEXUSCLOUD_FAILED_MARKER:-/var/lib/nexuscloud-autodeploy.failed}"

MODE="deploy"
case "${1:-}" in
  --check) MODE="check" ;;
  --force) MODE="force" ;;
  "") ;;
  *) echo "usage: $0 [--check|--force]" >&2; exit 2 ;;
esac

log() { printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG_FILE" >&2; }

exec 9>"$LOCK_FILE"
if ! flock -n 9; then log "another deploy is running, skipping"; exit 0; fi

cd "$REPO_DIR"

# Refuse to deploy over local edits to tracked files (untracked/ignored files such as .env are fine).
if ! git diff --quiet || ! git diff --cached --quiet; then
  log "tracked files have local modifications; not deploying (commit or stash them first)"
  exit 1
fi

git fetch --quiet "$REMOTE_URL" "$BRANCH:refs/remotes/origin/$BRANCH"
LOCAL_SHA="$(git rev-parse HEAD)"
REMOTE_SHA="$(git rev-parse "origin/$BRANCH")"

if [ "$LOCAL_SHA" = "$REMOTE_SHA" ]; then
  [ "$MODE" = "check" ] && log "up to date at ${LOCAL_SHA:0:7}"
  exit 0
fi
if ! git merge-base --is-ancestor "$LOCAL_SHA" "$REMOTE_SHA"; then
  log "local ${LOCAL_SHA:0:7} is not an ancestor of origin/$BRANCH ${REMOTE_SHA:0:7} (diverged); manual action needed"
  exit 1
fi

if [ "$MODE" = "deploy" ] && [ -f "$FAILED_MARKER" ] && [ "$(cat "$FAILED_MARKER")" = "$REMOTE_SHA" ]; then
  exit 0  # this commit already failed to deploy; wait for a new one (or use --force)
fi

# ---- CI gate: every check run on the commit must have completed successfully ----
ci_state() {
  local json
  json="$(curl -fsS -H 'Accept: application/vnd.github+json' \
    "https://api.github.com/repos/$GITHUB_REPO/commits/$REMOTE_SHA/check-runs?per_page=100")" || { echo "unknown"; return; }
  python3 - "$json" <<'PY'
import json, sys
runs = json.loads(sys.argv[1]).get("check_runs", [])
if not runs: print("none")
elif any(r["status"] != "completed" for r in runs): print("pending")
elif all(r["conclusion"] in ("success", "skipped", "neutral") for r in runs): print("success")
else: print("failure")
PY
}
CI="$(ci_state)"
log "origin/$BRANCH ${REMOTE_SHA:0:7} is ahead of ${LOCAL_SHA:0:7}; CI: $CI"
if [ "$MODE" = "check" ]; then exit 0; fi
if [ "$CI" != "success" ] && [ "$MODE" != "force" ]; then
  [ "$CI" = "failure" ] && log "CI failed for ${REMOTE_SHA:0:7}; not deploying"
  exit 0
fi

# ---- Backup the database before changing anything ----
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/db_$(date +%Y%m%d_%H%M%S)_${LOCAL_SHA:0:7}.dump"
docker exec nexuscloud-postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d nexuscloud -Fc' > "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"
ls -1t "$BACKUP_DIR"/db_*.dump 2>/dev/null | tail -n +"$((KEEP_BACKUPS + 1))" | xargs -r rm -f
log "database backed up to $BACKUP_FILE"

wait_healthy() {
  for _ in $(seq 1 60); do
    if [ "$(docker inspect -f '{{.State.Health.Status}}' nexuscloud-backend 2>/dev/null)" = "healthy" ] \
       && curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then return 0; fi
    sleep 3
  done
  return 1
}

deploy_sha() {
  git merge --quiet --ff-only "$1"
  docker compose build backend frontend >>"$LOG_FILE" 2>&1
  docker compose up -d backend frontend >>"$LOG_FILE" 2>&1
}

log "deploying ${REMOTE_SHA:0:7}"
if deploy_sha "$REMOTE_SHA" && wait_healthy; then
  rm -f "$FAILED_MARKER"
  log "deployed ${REMOTE_SHA:0:7} successfully"
  exit 0
fi

log "deploy of ${REMOTE_SHA:0:7} failed health checks; rolling back to ${LOCAL_SHA:0:7}"
echo "$REMOTE_SHA" > "$FAILED_MARKER"
git reset --quiet --hard "$LOCAL_SHA"
docker compose build backend frontend >>"$LOG_FILE" 2>&1 || true
docker compose up -d backend frontend >>"$LOG_FILE" 2>&1 || true
if wait_healthy; then
  log "rollback to ${LOCAL_SHA:0:7} healthy (database backup: $BACKUP_FILE)"
else
  log "ROLLBACK UNHEALTHY: manual intervention needed (database backup: $BACKUP_FILE)"
fi
exit 1
