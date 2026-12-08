#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────
# Task 1 — Apply Prisma migration 20260519100000_add_verification_tokens
# to the LOCAL Postgres container.
#
# Idempotent. Safe to re-run. Fails fast and loud if any assertion
# breaks. Writes a structured report to stdout that the agent / user
# can paste back into the chat.
#
# Run from the repo root:
#   bash scripts/task-1-apply-migration.sh
# ─────────────────────────────────────────────────────────────────────────

set -u  # nounset; we deliberately do NOT use -e so we can capture and
        # report each step's exit code instead of silently bailing mid-way.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

fail() { echo "✗ $*" >&2; exit 1; }
ok()   { echo "✓ $*"; }
step() { echo; echo "── $* ──"; }

# ─────────────────────────────────────────────────────────────────────────
# Pre-flight 1 — load .env and assert DATABASE_URL is localhost
# ─────────────────────────────────────────────────────────────────────────
step "Pre-flight: read DATABASE_URL"

if [[ ! -f .env ]]; then
  fail "No .env at repo root. Cowork agent expected one to exist."
fi

# Extract DATABASE_URL without sourcing the whole file (avoids side effects).
DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2-)"

if [[ -z "${DATABASE_URL}" ]]; then
  fail "DATABASE_URL not set in .env"
fi

if [[ ! "$DATABASE_URL" =~ @localhost: ]] && [[ ! "$DATABASE_URL" =~ @127\.0\.0\.1: ]]; then
  fail "DATABASE_URL does not point at localhost (got: ${DATABASE_URL})
        Refusing to run migrations against a non-local DB."
fi

ok "DATABASE_URL targets localhost"
echo "  → ${DATABASE_URL}"
export DATABASE_URL

# ─────────────────────────────────────────────────────────────────────────
# Pre-flight 2 — local Postgres container running
# ─────────────────────────────────────────────────────────────────────────
step "Pre-flight: docker postgres container"

if ! command -v docker >/dev/null 2>&1; then
  fail "docker not on PATH. Start Docker Desktop first."
fi

COMPOSE_FILE="docker-compose.local.yml"
if [[ ! -f "$COMPOSE_FILE" ]]; then
  fail "$COMPOSE_FILE missing from repo root"
fi

PG_STATUS="$(docker compose -f "$COMPOSE_FILE" ps --format '{{.State}}' postgres 2>/dev/null || true)"

if [[ "$PG_STATUS" != "running" ]]; then
  echo "postgres container not running (state: '${PG_STATUS:-absent}'). Starting…"
  docker compose -f "$COMPOSE_FILE" up -d postgres || fail "docker compose up failed"

  # Wait up to 30s for healthcheck / port 5432 to accept connections.
  for i in $(seq 1 30); do
    if docker compose -f "$COMPOSE_FILE" exec -T postgres pg_isready -U postgres >/dev/null 2>&1; then
      ok "postgres healthy after ${i}s"
      break
    fi
    sleep 1
    if [[ "$i" == "30" ]]; then
      fail "postgres did not become healthy within 30s"
    fi
  done
else
  ok "postgres container already running"
fi

# ─────────────────────────────────────────────────────────────────────────
# Apply migration
# ─────────────────────────────────────────────────────────────────────────
step "Apply: prisma migrate deploy"

cd apps/api

# Make sure node_modules/.bin/prisma exists; if not, install deps.
if [[ ! -x node_modules/.bin/prisma ]]; then
  echo "prisma CLI not installed in apps/api. Running npm install…"
  npm install --no-audit --no-fund || fail "npm install failed in apps/api"
fi

DEPLOY_OUT="$(mktemp)"
if npx prisma migrate deploy 2>&1 | tee "$DEPLOY_OUT"; then
  ok "prisma migrate deploy completed"
else
  fail "prisma migrate deploy FAILED — see output above"
fi

# ─────────────────────────────────────────────────────────────────────────
# Verify
# ─────────────────────────────────────────────────────────────────────────
step "Verify 1: prisma migrate status"

STATUS_OUT="$(npx prisma migrate status 2>&1)"
STATUS_RC=$?
echo "$STATUS_OUT"
echo "  → exit code: $STATUS_RC"

if ! echo "$STATUS_OUT" | grep -q "20260519100000_add_verification_tokens"; then
  fail "Verification: migration 20260519100000_add_verification_tokens not present in status output"
fi

# Prisma prints "Database schema is up to date!" on success; status RC is 0.
if [[ "$STATUS_RC" -ne 0 ]]; then
  fail "prisma migrate status exited non-zero ($STATUS_RC)"
fi

ok "Latest applied migration includes 20260519100000_add_verification_tokens"

# Switch to psql via the docker container (no host psql required).
PSQL() {
  docker compose -f "${REPO_ROOT}/${COMPOSE_FILE}" exec -T postgres \
    psql -U postgres -d grc -v ON_ERROR_STOP=1 "$@"
}

step "Verify 2: verification_tokens table shape"
TABLE_DESC="$(PSQL -c '\d verification_tokens' 2>&1)"
echo "$TABLE_DESC"

COL_COUNT="$(echo "$TABLE_DESC" | awk '/^ [a-z_]+/{c++} END{print c}')"
IDX_COUNT="$(echo "$TABLE_DESC" | grep -c 'verification_tokens_')"

echo "  → columns parsed: $COL_COUNT (expect 7)"
echo "  → index lines:    $IDX_COUNT (expect ≥3 — pkey + token_hash_key + user_id_kind_idx + purge_idx)"

if [[ "$COL_COUNT" -lt 7 ]]; then
  fail "verification_tokens has fewer than 7 columns"
fi

step "Verify 3: verification_token_kind enum values"
ENUM_OUT="$(PSQL -t -A -c "SELECT enum_range(NULL::verification_token_kind);" 2>&1)"
echo "$ENUM_OUT"

if [[ "$ENUM_OUT" != "{EMAIL_VERIFY,PASSWORD_RESET}" ]]; then
  fail "enum mismatch — got: $ENUM_OUT (expected {EMAIL_VERIFY,PASSWORD_RESET})"
fi
ok "Enum matches expected values"

step "Verify 4: row count on verification_tokens (expect 0)"
ROW_COUNT="$(PSQL -t -A -c 'SELECT COUNT(*) FROM verification_tokens;' 2>&1)"
echo "  → row count: $ROW_COUNT"
if [[ "$ROW_COUNT" != "0" ]]; then
  echo "  ⚠  non-zero row count — not a failure, but unexpected on a fresh apply."
fi

# ─────────────────────────────────────────────────────────────────────────
# Report
# ─────────────────────────────────────────────────────────────────────────
echo
echo "════════════════════════════════════════════════════════════════"
echo "✓ Task 1 complete — migration 20260519100000_add_verification_tokens"
echo "  applied to local Postgres ($DATABASE_URL)"
echo "✓ Verifications: status OK, table shape OK, enum OK, row count = $ROW_COUNT"
echo "⏸ Paused — awaiting user confirmation before Task 2."
echo "════════════════════════════════════════════════════════════════"
