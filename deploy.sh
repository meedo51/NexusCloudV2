#!/usr/bin/env bash
# Manual deploy of the latest origin/main (same safe steps as the auto-deploy timer:
# DB backup, fast-forward pull, build, health check, automatic rollback).
#   ./deploy.sh           deploy only if CI passed on origin/main
#   ./deploy.sh --force   deploy origin/main even if CI has not passed
# Automatic deploys: see deploy/README.md (systemd timer, no webhook / docker.sock).
set -euo pipefail
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/deploy/autodeploy.sh" "$@"
