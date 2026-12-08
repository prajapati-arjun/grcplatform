#!/usr/bin/env bash
set -euo pipefail

# Docker + CI/CD preflight:
# - validates compose syntax for dev/prod files
# - brings up core dev dependencies
# - performs health probes used by API/e2e flows

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

echo "[preflight] Validating compose files..."
docker compose -f docker-compose.dev.yml config >/dev/null
docker compose -f docker-compose.prod.yml config >/dev/null
docker compose -f infrastructure/docker/docker-compose.yml config >/dev/null

echo "[preflight] Starting core dev services (postgres, redis, minio, mailhog)..."
docker compose -f docker-compose.dev.yml up -d postgres redis minio mailhog

echo "[preflight] Waiting for service health..."
for i in $(seq 1 45); do
  POSTGRES_OK="$(docker inspect --format='{{.State.Health.Status}}' grc-postgres 2>/dev/null || true)"
  REDIS_OK="$(docker inspect --format='{{.State.Health.Status}}' grc-redis 2>/dev/null || true)"
  MINIO_OK="$(docker inspect --format='{{.State.Health.Status}}' grc-minio 2>/dev/null || true)"
  if [[ "$POSTGRES_OK" == "healthy" && "$REDIS_OK" == "healthy" && "$MINIO_OK" == "healthy" ]]; then
    echo "[preflight] Core services are healthy."
    exit 0
  fi
  sleep 2
done

echo "[preflight] Timed out waiting for services to become healthy."
docker compose -f docker-compose.dev.yml ps
exit 1
