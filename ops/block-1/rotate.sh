#!/usr/bin/env bash
# ops/block-1/rotate.sh — rotate JWT_SECRET, JWT_REFRESH_SECRET, SESSION_SECRET, APP_ENCRYPTION_KEY
#
# Usage:
#   ./ops/block-1/rotate.sh --dry-run                      # preview only
#   ./ops/block-1/rotate.sh                                # execute
#   ./ops/block-1/rotate.sh --file <path-to-rotate-*.json> # use explicit file
#
# Exit codes:
#   0 = success
#   1 = user input / pre-flight error
#   2 = AWS API error
#   3 = post-rotation health check failed (consider rollback)

set -Eeuo pipefail

# -- config ------------------------------------------------------------------
REGION="ap-south-1"
SECRET_ID="grc/prod/app"
CLUSTER="grc-prod-cluster"
SERVICE="grc-api-svc"
HEALTH_URL="https://d38nhq615bf9ap.cloudfront.net/api/v1/health"
SECRETS_DIR="${HOME}/.secureline-grc-secrets"

# -- args --------------------------------------------------------------------
DRY_RUN=0
EXPLICIT_FILE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --file)    EXPLICIT_FILE="$2"; shift ;;
    *) echo "Unknown arg: $1" >&2; exit 1 ;;
  esac
  shift
done

log() { printf '\033[1;34m[%s]\033[0m %s\n' "$(date +%H:%M:%S)" "$*"; }
err() { printf '\033[1;31m[ERR]\033[0m %s\n' "$*" >&2; }
ok()  { printf '\033[1;32m[OK ]\033[0m %s\n' "$*"; }

trap 'err "Aborted at line $LINENO (exit $?)"' ERR

# -- pre-flight --------------------------------------------------------------
for cmd in aws jq curl; do
  command -v "$cmd" >/dev/null || { err "$cmd not installed"; exit 1; }
done

# Find newest rotate-*.json unless --file supplied
if [[ -n "$EXPLICIT_FILE" ]]; then
  ROTATE_FILE="$EXPLICIT_FILE"
else
  ROTATE_FILE=$(ls -t "$SECRETS_DIR"/rotate-*.json 2>/dev/null | head -1 || true)
fi

[[ -n "${ROTATE_FILE:-}" && -f "$ROTATE_FILE" ]] \
  || { err "No rotate file found in $SECRETS_DIR. Run the generator first."; exit 1; }

# Validate shape
for k in JWT_SECRET JWT_REFRESH_SECRET SESSION_SECRET APP_ENCRYPTION_KEY; do
  jq -e --arg k "$k" '.[$k] | select(type == "string" and length >= 40)' "$ROTATE_FILE" >/dev/null \
    || { err "$ROTATE_FILE missing or short $k"; exit 1; }
done

log "Using new values from: $ROTATE_FILE"
log "Region:  $REGION"
log "Secret:  $SECRET_ID"
log "Cluster: $CLUSTER / Service: $SERVICE"

# Confirm identity
IDENTITY=$(aws sts get-caller-identity --query 'Arn' --output text)
log "AWS identity: $IDENTITY"

# -- snapshot current --------------------------------------------------------
SNAPSHOT="/tmp/grc-secrets-snapshot-$(date +%Y%m%d-%H%M%S).json"
log "Snapshot current secret → $SNAPSHOT"
aws secretsmanager get-secret-value \
  --secret-id "$SECRET_ID" --region "$REGION" \
  --query 'SecretString' --output text > "$SNAPSHOT"
chmod 600 "$SNAPSHOT"
BEFORE_VERSION=$(aws secretsmanager describe-secret \
  --secret-id "$SECRET_ID" --region "$REGION" \
  --query 'VersionIdsToStages' --output json \
  | jq -r 'to_entries[] | select(.value[0]=="AWSCURRENT") | .key')
ok "Snapshot saved. Current version: $BEFORE_VERSION"

# -- merge ------------------------------------------------------------------
log "Merging rotated keys into existing payload"
CURRENT_JSON=$(cat "$SNAPSHOT")
NEW_JSON=$(cat "$ROTATE_FILE")
MERGED=$(jq -n \
  --argjson c "$CURRENT_JSON" \
  --argjson n "$NEW_JSON" \
  '$c + {
     JWT_SECRET:         $n.JWT_SECRET,
     JWT_REFRESH_SECRET: $n.JWT_REFRESH_SECRET,
     SESSION_SECRET:     $n.SESSION_SECRET,
     APP_ENCRYPTION_KEY: $n.APP_ENCRYPTION_KEY
   }')

# Sanity: key set unchanged
OLD_KEYS=$(echo "$CURRENT_JSON" | jq 'keys | sort')
NEW_KEYS=$(echo "$MERGED"       | jq 'keys | sort')
if [[ "$OLD_KEYS" != "$NEW_KEYS" ]]; then
  err "Key set changed unexpectedly. Aborting."
  diff <(echo "$OLD_KEYS") <(echo "$NEW_KEYS") || true
  exit 2
fi

if [[ $DRY_RUN -eq 1 ]]; then
  log "--dry-run: not applying. Length comparison (all 4 rotated keys should show old_len -> new_len):"
  jq -n \
    --argjson c "$CURRENT_JSON" \
    --argjson m "$MERGED" \
    '["JWT_SECRET","JWT_REFRESH_SECRET","SESSION_SECRET","APP_ENCRYPTION_KEY"]
     | map({key:., old_len:($c[.]|length), new_len:($m[.]|length), changed:($c[.]!=$m[.])})'
  ok "Dry run complete — no changes applied"
  exit 0
fi

# -- put new version ---------------------------------------------------------
log "Writing new secret version"
AFTER_VERSION=$(aws secretsmanager put-secret-value \
  --secret-id "$SECRET_ID" --region "$REGION" \
  --secret-string "$MERGED" \
  --query 'VersionId' --output text)
ok "New AWSCURRENT version: $AFTER_VERSION"
ok "Old version is now AWSPREVIOUS: $BEFORE_VERSION"

# -- force ECS redeploy ------------------------------------------------------
log "Forcing ECS rolling deploy"
aws ecs update-service \
  --cluster "$CLUSTER" --service "$SERVICE" \
  --force-new-deployment --region "$REGION" \
  --query 'service.deployments[].{st:status,state:rolloutState,td:taskDefinition}' \
  --output table

log "Waiting for rollout to COMPLETE (max 10 min)"
DEADLINE=$(( $(date +%s) + 600 ))
while [[ $(date +%s) -lt $DEADLINE ]]; do
  STATE=$(aws ecs describe-services \
    --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION" \
    --query 'services[0].deployments[?status==`PRIMARY`].rolloutState | [0]' \
    --output text)
  RUNNING=$(aws ecs describe-services \
    --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION" \
    --query 'services[0].deployments[?status==`PRIMARY`].runningCount | [0]' \
    --output text)
  DESIRED=$(aws ecs describe-services \
    --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION" \
    --query 'services[0].deployments[?status==`PRIMARY`].desiredCount | [0]' \
    --output text)
  log "state=$STATE running=$RUNNING/$DESIRED"
  if [[ "$STATE" == "COMPLETED" && "$RUNNING" == "$DESIRED" ]]; then
    ok "ECS rollout complete"
    break
  fi
  sleep 15
done

# -- health check ------------------------------------------------------------
log "Hitting health endpoint: $HEALTH_URL"
sleep 5
STATUS=$(curl -sS -o /tmp/health.json -w "%{http_code}" "$HEALTH_URL" || echo "000")
if [[ "$STATUS" != "200" ]]; then
  err "Health check HTTP $STATUS — consider rollback"
  cat /tmp/health.json >&2 || true
  exit 3
fi
ok "API health: $(jq -c . /tmp/health.json)"

# -- reminder for Vercel -----------------------------------------------------
cat <<EOF

────────────────────────────────────────────────────────────────────────────
Next: update Vercel edge JWT_SECRET to match.
Run in this repo root:

  cd apps/web
  npx vercel env rm JWT_SECRET production -y || true
  JWT_NEW=\$(jq -r .JWT_SECRET "$ROTATE_FILE")
  echo -n "\$JWT_NEW" | npx vercel env add JWT_SECRET production
  npx vercel --prod

Then confirm login still works at https://grc.secureline.in/login
(incognito → admin@acme-corp.com → dashboard loads)

If anything looks wrong, roll back:
  aws secretsmanager update-secret-version-stage \\
    --secret-id $SECRET_ID --region $REGION \\
    --version-stage AWSCURRENT --move-to-version-id $BEFORE_VERSION
  aws ecs update-service --cluster $CLUSTER --service $SERVICE \\
    --force-new-deployment --region $REGION
────────────────────────────────────────────────────────────────────────────
EOF

ok "Rotation complete. Snapshot retained at $SNAPSHOT (delete once Vercel side is done)"
