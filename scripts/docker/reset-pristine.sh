#!/usr/bin/env bash
# reset-pristine.sh — initialize local SupraHub deployment to pristine condition.
# Anyone deploying locally: run from repo root:  ./scripts/docker/reset-pristine.sh [--yes] [--skip-pull]
# Removes containers + volumes (all local data), pulls latest main,
# rebuilds, waits for health. Migrations: CDO Drizzle Kit path only,
# applied by the container entrypoint on the fresh database.
# No legacy adoption, no convergence, no custom migration logic.
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT="${SUPRAHUB_PORT:-8787}"
YES=0; SKIP_PULL=0
for a in "$@"; do case "$a" in --yes) YES=1;; --skip-pull) SKIP_PULL=1;; *) echo "unknown arg: $a" >&2; exit 2;; esac; done
[ -f docker-compose.yml ] || { echo 'docker-compose.yml not found; run from the cfagent repo.' >&2; exit 1; }
if [ "$YES" != 1 ]; then
  printf 'This deletes ALL local SupraHub data (containers + volumes). Type YES to continue: '
  read -r a; [ "$a" = YES ] || { echo Aborted.; exit 1; }
fi
echo '==> Stopping compose and removing containers + volumes'
docker compose down -v --remove-orphans
for c in suprahub-miniflare suprahub-ollama; do docker rm -f "$c" >/dev/null 2>&1 || true; done
docker compose down -v --remove-orphans
if [ "$SKIP_PULL" != 1 ]; then
  if [ -n "$(git status --porcelain)" ]; then echo 'Working tree dirty; skipping git pull.' >&2
  else echo '==> Pulling latest main (fast-forward only)'; git checkout main; git pull --ff-only; fi
fi
echo '==> Building and starting pristine deployment'
docker compose up -d --build
echo "==> Waiting for health on http://localhost:$PORT/api/v2/health"
deadline=$(( $(date +%s) + 600 ))
while [ "$(date +%s)" -lt "$deadline" ]; do
  if curl -fsS "http://localhost:$PORT/api/v2/health"; then
    echo; echo "Pristine deployment ready: http://localhost:$PORT/"; exit 0
  fi
  sleep 5
done
echo 'Health check timed out. Inspect: docker compose logs suprahub' >&2; exit 1
