#!/usr/bin/env bash
# =============================================================================
# Secureline GRC — local stack one-shot launcher
# Idempotent. Re-run anytime to recover.
# =============================================================================
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"
echo -ne "\033]0;GRC Local Launcher\007"; clear
g(){ printf '\033[32m✓\033[0m %s\n' "$*"; }
y(){ printf '\033[33m!\033[0m %s\n' "$*"; }
r(){ printf '\033[31m✗\033[0m %s\n' "$*"; }
hr(){ printf '\033[36m──── %s ────\033[0m\n' "$*"; }

cat <<'B'
╔══════════════════════════════════════════════════════════════╗
║  Secureline GRC — Local Stack Launcher                       ║
╚══════════════════════════════════════════════════════════════╝
B

# 1. Tooling -----------------------------------------------------------------
hr "Tooling"
for c in docker node npm; do
  command -v $c >/dev/null && g "$c → $($c --version 2>&1 | head -1)" || { r "$c missing"; exit 1; }
done
docker info >/dev/null 2>&1 && g "docker daemon up" || { r "Docker Desktop not running"; exit 1; }

# 2. .env --------------------------------------------------------------------
hr ".env"
if [ ! -f .env ]; then
  cp .env.example .env
  g "created .env from .env.example"
else
  # Patch only the keys we need; leave the rest alone.
  patch_kv() {
    local key="$1" val="$2" file=".env"
    if grep -qE "^${key}=" "$file"; then
      sed -i '' -E "s|^${key}=.*|${key}=${val}|" "$file"
    else
      printf '\n%s=%s\n' "$key" "$val" >> "$file"
    fi
  }
  # Ensure encryption key is real (not placeholder)
  if grep -qE '^APP_ENCRYPTION_KEY=(change-me|$)' .env; then
    NEW_KEY=$(openssl rand -base64 32 | head -c 44)
    patch_kv APP_ENCRYPTION_KEY "$NEW_KEY"
    g "rotated APP_ENCRYPTION_KEY (was placeholder)"
  else
    g "APP_ENCRYPTION_KEY already set"
  fi
  # Ensure MinIO endpoint points at :9002 (Jenkins owns :9000)
  patch_kv S3_ENDPOINT "http://localhost:9002"
  patch_kv S3_ACCESS_KEY "minioadmin"
  patch_kv S3_SECRET_KEY "minioadmin"
  patch_kv S3_FORCE_PATH_STYLE "true"
  patch_kv AWS_REGION "us-east-1"
  g ".env patched (S3 → 9002, AWS region)"
fi

# 3. Bring up stack ----------------------------------------------------------
hr "Docker stack"
docker compose -f docker-compose.local.yml up -d --build
g "stack up"

echo "    waiting for postgres "
for i in $(seq 1 30); do
  docker compose -f docker-compose.local.yml exec -T postgres pg_isready -U postgres >/dev/null 2>&1 && { echo; g "postgres ready"; break; }
  printf '.'; sleep 2
done

echo "    waiting for api on :3001 "
for i in $(seq 1 60); do
  if curl -sf --max-time 2 http://localhost:3001/api/v1/health >/dev/null 2>&1 \
     || curl -sf --max-time 2 http://localhost:3001/health      >/dev/null 2>&1; then
    echo; g "api responding"; break
  fi
  printf '.'; sleep 2
  [ $i -eq 60 ] && { echo; y "api slow to start; check: docker compose -f docker-compose.local.yml logs api --tail=80"; }
done

# 4. Prisma migrate + seed ---------------------------------------------------
hr "Prisma"
docker compose -f docker-compose.local.yml exec -T api npx prisma migrate deploy 2>&1 | tail -5 \
  && g "migrations applied" \
  || y "migrate failed; see: docker compose -f docker-compose.local.yml logs api --tail=80"

docker compose -f docker-compose.local.yml exec -T api npm run db:seed 2>&1 | tail -3 \
  && g "seed ran" \
  || y "seed skipped/failed (often safe — check logs)"

# 5. Smoke -------------------------------------------------------------------
hr "Smoke check"
curl -s --max-time 3 http://localhost:9002/minio/health/live  >/dev/null && g "MinIO :9002 live"   || y "MinIO not responding on 9002"
curl -s --max-time 3 http://localhost:3001/api/v1/health      || curl -s --max-time 3 http://localhost:3001/health
echo

cat <<EOS
╔════════════════════════════════════════════════════════════════════╗
║  Done — local zero-cost stack is live.                             ║
║                                                                    ║
║   Portal:       http://localhost:3000                              ║
║   API + Swagger http://localhost:3001/api/docs                     ║
║   MailHog       http://localhost:8025  (email capture)             ║
║   MinIO console http://localhost:9003  (minioadmin/minioadmin)     ║
║                                                                    ║
║   Super Admin:  imashihsmathur@gmail.com / Admin@32111             ║
║   Tenant Admin: admin@acme-corp.com / Demo123!                     ║
╚════════════════════════════════════════════════════════════════════╝

Optional — start LocalStack (fake AWS for testing the AWS integration, free):
  docker compose -f docker-compose.local.yml --profile aws-mock up -d

Stop the stack:
  docker compose -f docker-compose.local.yml down

For AWS production teardown (when you want to stop the bleed):
  see infrastructure/aws/TEARDOWN.md
EOS

sleep 4
osascript -e 'tell application "Terminal" to close (every window whose name contains "GRC Local Launcher")' &
exit 0
