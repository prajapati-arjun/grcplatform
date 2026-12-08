#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# Secureline GRC — Upstash Redis Provisioner
#
# Two modes:
#   1. API mode (automated):    requires UPSTASH_EMAIL + UPSTASH_API_KEY env
#      → creates a Redis DB via Upstash Management API, patches env files.
#   2. Interactive mode:        prompts user for values copied from the
#      Upstash Console dashboard, patches env files.
#
# Patches:
#   - apps/api/.env.production.local (REDIS_* + BULL_REDIS_*)
#
# Usage:
#   ./scripts/provision-upstash.sh                 # interactive
#   UPSTASH_EMAIL=you@x.com UPSTASH_API_KEY=xyz \
#     ./scripts/provision-upstash.sh --auto        # fully automated
#   ./scripts/provision-upstash.sh --interactive   # force interactive
# ═══════════════════════════════════════════════════════════════════════════

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API_ENV_FILE="${REPO_ROOT}/apps/api/.env.production.local"

AUTO=false
INTERACTIVE=false
DB_NAME="${DB_NAME:-secureline-grc-prod}"
# Upstash regional DBs: us-east-1, us-west-1, us-west-2, eu-west-1, eu-central-1,
# ap-south-1, ap-southeast-1, ap-northeast-1, sa-east-1.
# Supabase is in ap-southeast-2 (Sydney) — nearest Upstash region is ap-southeast-1 (Singapore).
DB_REGION="${DB_REGION:-ap-southeast-1}"

for arg in "$@"; do
  case "$arg" in
    --auto)        AUTO=true ;;
    --interactive) INTERACTIVE=true ;;
    -h|--help)
      sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) echo "✗ Unknown flag: $arg" >&2; exit 2 ;;
  esac
done

banner() { printf '\n\033[1;34m▸ %s\033[0m\n' "$1"; }
ok()     { printf '  \033[32m✓\033[0m %s\n' "$1"; }
warn()   { printf '  \033[33m⚠\033[0m %s\n' "$1"; }
die()    { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

[[ -f "$API_ENV_FILE" ]] || die "Missing $API_ENV_FILE"

# Auto mode requires credentials
if $AUTO; then
  [[ -n "${UPSTASH_EMAIL:-}" && -n "${UPSTASH_API_KEY:-}" ]] \
    || die "--auto requires UPSTASH_EMAIL and UPSTASH_API_KEY env vars"
fi

# Default to interactive if neither flag is set and no credentials exist
if ! $AUTO && ! $INTERACTIVE; then
  if [[ -n "${UPSTASH_EMAIL:-}" && -n "${UPSTASH_API_KEY:-}" ]]; then
    AUTO=true
  else
    INTERACTIVE=true
  fi
fi

REDIS_HOST=""
REDIS_PORT=""
REDIS_PASSWORD=""

# ═══════════════════════════════════════════════════════════════════════════
# Mode 1: Upstash Management API
# ═══════════════════════════════════════════════════════════════════════════
if $AUTO; then
  banner "[1/3] Creating Upstash Redis database via API"
  echo "  Name:   $DB_NAME"
  echo "  Region: $DB_REGION"

  # Upstash Management API: https://upstash.com/docs/devops/developer-api
  # Endpoint: POST /v2/redis/database
  # Regional Redis (cheaper + lower latency than global for single-region
  # deploys). See https://upstash.com/docs/devops/developer-api/redis-database
  RESPONSE=$(curl -sS -u "${UPSTASH_EMAIL}:${UPSTASH_API_KEY}" \
    -H "Content-Type: application/json" \
    -X POST "https://api.upstash.com/v2/redis/database" \
    -d "$(cat <<EOF
{
  "name": "${DB_NAME}",
  "region": "${DB_REGION}",
  "tls": true
}
EOF
)") || die "API call failed"

  # Expected fields in response: endpoint, port, password, database_id
  REDIS_HOST=$(printf '%s' "$RESPONSE" | grep -o '"endpoint":"[^"]*"' | cut -d'"' -f4 || true)
  REDIS_PORT=$(printf '%s' "$RESPONSE" | grep -o '"port":[0-9]*' | cut -d':' -f2 || true)
  REDIS_PASSWORD=$(printf '%s' "$RESPONSE" | grep -o '"password":"[^"]*"' | cut -d'"' -f4 || true)

  if [[ -z "$REDIS_HOST" || -z "$REDIS_PASSWORD" ]]; then
    echo "  Response from Upstash:" >&2
    echo "$RESPONSE" | head -c 500 >&2
    echo "" >&2
    die "Could not parse endpoint/password from Upstash response."
  fi

  ok "Created Upstash Redis DB"
  echo "    host:     $REDIS_HOST"
  echo "    port:     $REDIS_PORT"
  echo "    password: ${REDIS_PASSWORD:0:6}**********"
fi

# ═══════════════════════════════════════════════════════════════════════════
# Mode 2: Interactive
# ═══════════════════════════════════════════════════════════════════════════
if $INTERACTIVE; then
  banner "[1/3] Upstash Console — manual provisioning"
  cat <<EOF

  1. Go to:   https://console.upstash.com/redis
  2. Click:   Create Database
               • Name:    $DB_NAME
               • Type:    Regional  (global if multi-region needed)
               • Region:  ${DB_REGION} (match Supabase for lowest latency)
               • Eviction: volatile-lru
               • TLS:     enabled (required)
  3. Once created, click Details → REST API tab is fine, but scroll
     down to "Redis Configuration" / "Connect to your database" for
     the Redis-protocol credentials:
         • Endpoint       → paste below as REDIS_HOST
         • Port           → 6379
         • Password       → paste below

EOF
  read -r -p "  REDIS_HOST (endpoint, e.g. eu1-xxx.upstash.io): " REDIS_HOST
  read -r -p "  REDIS_PORT [6379]: " REDIS_PORT
  REDIS_PORT="${REDIS_PORT:-6379}"
  read -r -s -p "  REDIS_PASSWORD (input hidden): " REDIS_PASSWORD
  echo ""

  [[ -n "$REDIS_HOST"     ]] || die "REDIS_HOST cannot be empty"
  [[ -n "$REDIS_PASSWORD" ]] || die "REDIS_PASSWORD cannot be empty"
fi

# ═══════════════════════════════════════════════════════════════════════════
# Patch env file
# ═══════════════════════════════════════════════════════════════════════════
banner "[2/3] Patch ${API_ENV_FILE}"

cp "$API_ENV_FILE" "$API_ENV_FILE.bak.$(date +%s)"
ok "Backup saved with .bak suffix"

patch_kv() {
  local key="$1"
  local val="$2"
  # Escape | in val so sed delimiter is safe (val may contain / but not |)
  local safe_val
  safe_val=$(printf '%s' "$val" | sed 's/|/\\|/g')
  if grep -qE "^${key}=" "$API_ENV_FILE"; then
    # Use | as sed delimiter since values may contain /
    sed -i.tmp "s|^${key}=.*|${key}=${safe_val}|" "$API_ENV_FILE"
    rm -f "${API_ENV_FILE}.tmp"
  else
    printf '%s=%s\n' "$key" "$val" >> "$API_ENV_FILE"
  fi
}

patch_kv "REDIS_HOST"       "$REDIS_HOST"
patch_kv "REDIS_PORT"       "$REDIS_PORT"
patch_kv "REDIS_PASSWORD"   "$REDIS_PASSWORD"
patch_kv "REDIS_TLS"        "true"
patch_kv "BULL_REDIS_HOST"  "$REDIS_HOST"
patch_kv "BULL_REDIS_PORT"  "$REDIS_PORT"
patch_kv "BULL_REDIS_PASSWORD" "$REDIS_PASSWORD"

ok "Patched REDIS_* and BULL_REDIS_* (7 keys)"

# ═══════════════════════════════════════════════════════════════════════════
# Smoke test (optional — only if redis-cli is available)
# ═══════════════════════════════════════════════════════════════════════════
banner "[3/3] Smoke test"

if command -v redis-cli >/dev/null 2>&1; then
  if redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" -a "$REDIS_PASSWORD" --tls --no-auth-warning ping 2>/dev/null | grep -q "PONG"; then
    ok "Redis PING → PONG"
  else
    warn "PING failed — check credentials. TLS required for Upstash."
  fi
else
  warn "redis-cli not installed — skipping ping test."
  echo "    Install with: brew install redis"
fi

cat <<EOF

✓ Upstash provisioning complete.
  Next:  ./scripts/deploy-railway.sh

EOF
