#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# Secureline GRC — Vercel Deployment (Frontend)
#
# Reconfigures the existing Vercel project `secureline-19`
# (prj_TBMjxLmvJ4EtRr6nhUOJY7KhP188 on team_xcxdth0EiVoJUev82qfTQSt1) as a
# Next.js monorepo deploy — project root = repo root, app lives in apps/web.
#
# Usage:
#   ./scripts/deploy-vercel.sh             # full deploy (env push + prod deploy)
#   ./scripts/deploy-vercel.sh --env-only  # push env vars only, no deploy
#   ./scripts/deploy-vercel.sh --preview   # preview deploy instead of prod
# ═══════════════════════════════════════════════════════════════════════════

set -euo pipefail

# ── Paths ──────────────────────────────────────────────────────────────────
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WEB_ENV_FILE="${REPO_ROOT}/apps/web/.env.production.local"
VERCEL_LINK="${REPO_ROOT}/.vercel/project.json"
VERCEL_BIN="${VERCEL_BIN:-npx vercel@latest}"

# ── Parse flags ────────────────────────────────────────────────────────────
ENV_ONLY=false
PREVIEW=false
for arg in "$@"; do
  case "$arg" in
    --env-only) ENV_ONLY=true ;;
    --preview)  PREVIEW=true ;;
    -h|--help)
      sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "✗ Unknown flag: $arg (use --help)" >&2
      exit 2
      ;;
  esac
done

banner() { printf '\n\033[1;34m▸ %s\033[0m\n' "$1"; }
ok()     { printf '  \033[32m✓\033[0m %s\n' "$1"; }
warn()   { printf '  \033[33m⚠\033[0m %s\n' "$1"; }
die()    { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# ── Preflight ──────────────────────────────────────────────────────────────
banner "[1/5] Preflight checks"

cd "$REPO_ROOT"

[[ -f "$WEB_ENV_FILE" ]] || die "Missing $WEB_ENV_FILE — create it from apps/web/.env.production.example first."

# .vercel/ is gitignored (per-developer link). Auto-create it with the known
# project + team IDs if missing, so this script works on a fresh clone.
if [[ ! -f "$VERCEL_LINK" ]]; then
  warn "$VERCEL_LINK not found — creating link to secureline-19 / team_xcxdth0EiVoJUev82qfTQSt1"
  mkdir -p "$(dirname "$VERCEL_LINK")"
  cat > "$VERCEL_LINK" <<'JSON'
{"projectId":"prj_TBMjxLmvJ4EtRr6nhUOJY7KhP188","orgId":"team_xcxdth0EiVoJUev82qfTQSt1","projectName":"secureline-19"}
JSON
fi

# Lightweight sanity on the link file — must point to secureline-19
if ! grep -q '"projectName":"secureline-19"' "$VERCEL_LINK"; then
  warn "$VERCEL_LINK doesn't look like secureline-19 — continuing anyway."
fi

ok "Repo root: $REPO_ROOT"
ok "Env file:  $WEB_ENV_FILE"
ok "Link:      $(cat "$VERCEL_LINK" | tr -d '\n ')"

# ── Auth check ─────────────────────────────────────────────────────────────
banner "[2/5] Vercel CLI authentication"

if ! $VERCEL_BIN whoami >/dev/null 2>&1; then
  warn "Not logged in to Vercel CLI."
  echo "    Run:  $VERCEL_BIN login"
  echo "    Then re-run this script."
  exit 1
fi
WHOAMI=$($VERCEL_BIN whoami 2>/dev/null || echo "unknown")
ok "Logged in as: $WHOAMI"

# ── Env push ───────────────────────────────────────────────────────────────
banner "[3/5] Sync env vars to Vercel Production"

# Everything in apps/web/.env.production.local is safe to push (pre-screened,
# no raw DB passwords). We still filter comments and blanks.
TMP_ENV="$(mktemp)"
trap 'rm -f "$TMP_ENV"' EXIT
grep -vE '^\s*(#|$)' "$WEB_ENV_FILE" > "$TMP_ENV"

while IFS='=' read -r key value; do
  [[ -z "$key" ]] && continue
  # Strip surrounding quotes if present
  value="${value%\"}"; value="${value#\"}"
  value="${value%\'}"; value="${value#\'}"

  # Remove existing var (idempotent) — errors ignored if not set
  $VERCEL_BIN env rm "$key" production --yes >/dev/null 2>&1 || true

  # Add new value
  printf '%s' "$value" | $VERCEL_BIN env add "$key" production >/dev/null 2>&1 \
    && ok "Set $key" \
    || warn "Failed to set $key (continuing)"
done < "$TMP_ENV"

# ── Deploy ─────────────────────────────────────────────────────────────────
if $ENV_ONLY; then
  banner "[4/5] Skipping deploy (--env-only)"
  banner "[5/5] Done"
  exit 0
fi

banner "[4/5] Building & deploying"

DEPLOY_FLAG="--prod"
$PREVIEW && DEPLOY_FLAG=""

# Build artifacts are produced by the Vercel build container — no local build.
set -x
$VERCEL_BIN deploy $DEPLOY_FLAG --yes
set +x

# ── Post-deploy notes ──────────────────────────────────────────────────────
banner "[5/5] Post-deploy checklist"
cat <<'EOF'

  Next actions (manual):
  1. Wait for the deploy URL printed above to finish building.
  2. Visit the URL and confirm the login page loads.
  3. Update CORS_ORIGINS on the API (Railway) to include the new domain,
     e.g. https://secureline-19.vercel.app.
  4. If using a custom domain, run:
        npx vercel@latest domains add grc.secureline.in
     then re-verify CORS on Railway.
  5. Smoke-test login with seeded demo user:
        admin@acme-corp.com / Acme@Demo2026!

EOF
