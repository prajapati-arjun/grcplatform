#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# Secureline GRC — Railway Deployment (NestJS API)
#
# Deploys apps/api to Railway using the Dockerfile at
# infrastructure/docker/Dockerfile.api. Pulls env vars from
# apps/api/.env.production.local and pushes them to Railway.
#
# Prerequisites before running:
#   • You have a Railway account and `railway login` works
#   • You've filled the CHANGEME placeholders in apps/api/.env.production.local:
#       - [DB_PASSWORD] inside DATABASE_URL / DIRECT_URL
#       - REDIS_* values (run ./scripts/provision-upstash.sh first)
#       - AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY (from Supabase S3 keys)
#
# Usage:
#   ./scripts/deploy-railway.sh               # full deploy
#   ./scripts/deploy-railway.sh --env-only    # push env vars, no build
#   ./scripts/deploy-railway.sh --check       # validate env file only
# ═══════════════════════════════════════════════════════════════════════════

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API_DIR="${REPO_ROOT}/apps/api"
API_ENV_FILE="${API_DIR}/.env.production.local"
RAILWAY_BIN="${RAILWAY_BIN:-railway}"

ENV_ONLY=false
CHECK_ONLY=false
for arg in "$@"; do
  case "$arg" in
    --env-only)  ENV_ONLY=true ;;
    --check)     CHECK_ONLY=true ;;
    -h|--help)
      sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) echo "✗ Unknown flag: $arg (use --help)" >&2; exit 2 ;;
  esac
done

banner() { printf '\n\033[1;34m▸ %s\033[0m\n' "$1"; }
ok()     { printf '  \033[32m✓\033[0m %s\n' "$1"; }
warn()   { printf '  \033[33m⚠\033[0m %s\n' "$1"; }
die()    { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# ── Preflight ──────────────────────────────────────────────────────────────
banner "[1/6] Preflight checks"

[[ -f "$API_ENV_FILE" ]] || die "Missing $API_ENV_FILE"
[[ -f "$REPO_ROOT/infrastructure/docker/Dockerfile.api" ]] \
  || warn "Dockerfile.api not found at infrastructure/docker/Dockerfile.api — Railway may fall back to nixpacks"

ok "Env file: $API_ENV_FILE"

# ── CHANGEME scan ──────────────────────────────────────────────────────────
banner "[2/6] Scanning for unresolved placeholders"

CHANGEME_COUNT=$(grep -cE '(CHANGEME|\[DB_PASSWORD\])' "$API_ENV_FILE" || true)
if [[ "$CHANGEME_COUNT" -gt 0 ]]; then
  warn "Found $CHANGEME_COUNT unresolved placeholder(s) in $API_ENV_FILE:"
  grep -nE '(CHANGEME|\[DB_PASSWORD\])' "$API_ENV_FILE" | sed 's/^/      /'
  echo ""
  echo "    Fill these in before deploying:"
  echo "      • [DB_PASSWORD]            → Supabase Dashboard → Settings → Database"
  echo "      • REDIS_*                  → Run ./scripts/provision-upstash.sh"
  echo "      • AWS_ACCESS_KEY_ID/SECRET → Supabase Dashboard → Settings → Storage → S3 Access Keys"
  echo ""
  die "Resolve placeholders and re-run."
fi
ok "No CHANGEME / [DB_PASSWORD] placeholders remain"

if $CHECK_ONLY; then
  banner "Check-only mode — exiting"
  exit 0
fi

# ── CLI check ──────────────────────────────────────────────────────────────
banner "[3/6] Railway CLI"

if ! command -v "$RAILWAY_BIN" >/dev/null 2>&1; then
  warn "Railway CLI not installed."
  echo "    Install:   npm install -g @railway/cli"
  echo "    Or:        curl -fsSL https://railway.app/install.sh | sh"
  exit 1
fi

if ! $RAILWAY_BIN whoami >/dev/null 2>&1; then
  warn "Not logged in."
  echo "    Run:  $RAILWAY_BIN login"
  exit 1
fi
ok "Logged in as: $($RAILWAY_BIN whoami 2>/dev/null || echo unknown)"

# ── Link / init ────────────────────────────────────────────────────────────
banner "[4/6] Link Railway project"

cd "$API_DIR"

if [[ ! -f ".railway/config.json" ]] && [[ ! -f "railway.json" ]]; then
  warn "No Railway project linked yet."
  echo "    If this is first time, create a new project:"
  echo "        cd apps/api && $RAILWAY_BIN init"
  echo "    Or link to an existing one:"
  echo "        cd apps/api && $RAILWAY_BIN link"
  echo ""
  read -r -p "  Create a new Railway project now? [y/N] " ans
  ans_lc=$(printf '%s' "$ans" | tr '[:upper:]' '[:lower:]')
  if [[ "$ans_lc" == "y" || "$ans_lc" == "yes" ]]; then
    $RAILWAY_BIN init
  else
    die "Link/init required before deploy."
  fi
fi
ok "Railway project linked"

# ── Env push ───────────────────────────────────────────────────────────────
banner "[5/6] Push env vars to Railway"

# Build key=value list from .env.production.local
TMP_ENV="$(mktemp)"
trap 'rm -f "$TMP_ENV"' EXIT
grep -vE '^\s*(#|$)' "$API_ENV_FILE" > "$TMP_ENV"

BATCH_ARGS=()
while IFS='=' read -r key value; do
  [[ -z "$key" ]] && continue
  value="${value%\"}"; value="${value#\"}"
  value="${value%\'}"; value="${value#\'}"
  BATCH_ARGS+=( "--set" "${key}=${value}" )
done < "$TMP_ENV"

# Railway CLI supports batch set via `railway variables --set KEY=VAL`
if [[ ${#BATCH_ARGS[@]} -gt 0 ]]; then
  $RAILWAY_BIN variables "${BATCH_ARGS[@]}" >/dev/null
  ok "Pushed ${#BATCH_ARGS[@]} variables ($((${#BATCH_ARGS[@]} / 2)) key=value pairs)"
else
  warn "No env vars found to push"
fi

if $ENV_ONLY; then
  banner "[6/6] Skipping deploy (--env-only)"
  exit 0
fi

# ── Deploy ─────────────────────────────────────────────────────────────────
banner "[6/6] Deploy"

set -x
$RAILWAY_BIN up --detach
set +x

# ── Post-deploy ────────────────────────────────────────────────────────────
banner "Post-deploy checklist"
cat <<'EOF'

  Next actions (manual):
  1. Wait for Railway build to finish (check logs: railway logs)
  2. Grab the service URL:   railway domain
  3. Health check:
        curl https://<your-url>.up.railway.app/api/v1/health
     Expect: {"status":"ok","database":"ok",...}
  4. Update Vercel env:
        NEXT_PUBLIC_API_URL=https://<your-url>.up.railway.app/api/v1
     …and update CORS_ORIGINS here on Railway to match the Vercel domain.
  5. Tail logs for 60s to confirm no boot errors:
        railway logs

EOF
