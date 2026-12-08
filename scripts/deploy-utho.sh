#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# Secureline GRC — Utho Cloud Deployment Script
# Usage: ./scripts/deploy-utho.sh <server-ip> [ssh-user]
# ═══════════════════════════════════════════════════════════════

set -euo pipefail

# ── Configuration ─────────────────────────────────────────────
SERVER_IP="${1:?Usage: ./scripts/deploy-utho.sh <server-ip> [ssh-user]}"
SSH_USER="${2:-root}"
REMOTE_DIR="/opt/secureline-grc"
APP_NAME="secureline-grc"

echo "═══════════════════════════════════════════════════════════"
echo "  Secureline GRC — Deploying to Utho Cloud"
echo "  Server: ${SSH_USER}@${SERVER_IP}"
echo "  Remote: ${REMOTE_DIR}"
echo "═══════════════════════════════════════════════════════════"

# ── Step 1: Verify SSH connectivity ──────────────────────────
echo ""
echo "▸ [1/7] Verifying SSH connectivity..."
ssh -o ConnectTimeout=10 -o StrictHostKeyChecking=no "${SSH_USER}@${SERVER_IP}" "echo 'SSH OK'" || {
    echo "✗ Cannot connect to ${SERVER_IP}. Check SSH access."
    exit 1
}
echo "  ✓ Connected"

# ── Step 2: Setup server (first run) ─────────────────────────
echo ""
echo "▸ [2/7] Setting up server environment..."
ssh "${SSH_USER}@${SERVER_IP}" bash -s << 'REMOTE_SETUP'
set -euo pipefail

# Install Docker if not present
if ! command -v docker &>/dev/null; then
    echo "  Installing Docker..."
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
    echo "  ✓ Docker installed"
else
    echo "  ✓ Docker already installed ($(docker --version))"
fi

# Install Docker Compose plugin if not present
if ! docker compose version &>/dev/null; then
    echo "  Installing Docker Compose plugin..."
    apt-get update -qq && apt-get install -y -qq docker-compose-plugin
    echo "  ✓ Docker Compose installed"
else
    echo "  ✓ Docker Compose ready ($(docker compose version))"
fi

# Create project directory
mkdir -p /opt/secureline-grc
echo "  ✓ Project directory ready"

# Configure firewall (UFW)
if command -v ufw &>/dev/null; then
    ufw allow 22/tcp   # SSH
    ufw allow 80/tcp   # HTTP
    ufw allow 443/tcp  # HTTPS
    ufw --force enable 2>/dev/null || true
    echo "  ✓ Firewall configured (22, 80, 443)"
fi

# Set sysctl for OpenSearch
if ! grep -q "vm.max_map_count=262144" /etc/sysctl.conf 2>/dev/null; then
    echo "vm.max_map_count=262144" >> /etc/sysctl.conf
    sysctl -w vm.max_map_count=262144
    echo "  ✓ Kernel params set for OpenSearch"
fi
REMOTE_SETUP

# ── Step 3: Sync project files ───────────────────────────────
echo ""
echo "▸ [3/7] Syncing project files to server..."
rsync -avz --progress \
    --exclude='node_modules' \
    --exclude='.next' \
    --exclude='.git' \
    --exclude='.env' \
    --exclude='coverage' \
    --exclude='.turbo' \
    ./ "${SSH_USER}@${SERVER_IP}:${REMOTE_DIR}/"
echo "  ✓ Files synced"

# ── Step 4: Setup .env if not exists ─────────────────────────
echo ""
echo "▸ [4/7] Checking environment variables..."
ssh "${SSH_USER}@${SERVER_IP}" bash -s << 'REMOTE_ENV'
set -euo pipefail
cd /opt/secureline-grc

if [ ! -f .env ]; then
    echo "  Creating .env from .env.example..."
    cp .env.example .env

    # Generate secure secrets
    JWT_SECRET=$(openssl rand -hex 64)
    JWT_REFRESH=$(openssl rand -hex 64)
    DB_PASS=$(openssl rand -base64 24 | tr -d '=/+')
    APP_KEY=$(openssl rand -hex 32)
    SESSION=$(openssl rand -hex 32)
    KC_PASS=$(openssl rand -base64 16 | tr -d '=/+')
    MINIO_PASS=$(openssl rand -base64 24 | tr -d '=/+')

    # Replace placeholders
    sed -i "s|CHANGE_ME_STRONG_PASSWORD|${DB_PASS}|g" .env
    sed -i "s|JWT_SECRET=CHANGE_ME|JWT_SECRET=${JWT_SECRET}|" .env
    sed -i "s|JWT_REFRESH_SECRET=CHANGE_ME|JWT_REFRESH_SECRET=${JWT_REFRESH}|" .env
    sed -i "s|APP_ENCRYPTION_KEY=.*|APP_ENCRYPTION_KEY=${APP_KEY}|" .env
    sed -i "s|KEYCLOAK_CLIENT_SECRET=.*|KEYCLOAK_CLIENT_SECRET=${SESSION}|" .env
    sed -i "s|KEYCLOAK_ADMIN_PASSWORD=.*|KEYCLOAK_ADMIN_PASSWORD=${KC_PASS}|" .env

    echo "  ✓ .env created with generated secrets"
    echo "  ⚠ IMPORTANT: Review /opt/secureline-grc/.env and update domain settings!"
else
    echo "  ✓ .env already exists"
fi
REMOTE_ENV

# ── Step 5: Build Docker images ──────────────────────────────
echo ""
echo "▸ [5/7] Building Docker images on server..."
ssh "${SSH_USER}@${SERVER_IP}" bash -s << 'REMOTE_BUILD'
set -euo pipefail
cd /opt/secureline-grc
docker compose -f docker-compose.prod.yml build --no-cache grc-web
echo "  ✓ Images built"
REMOTE_BUILD

# ── Step 6: Start services ───────────────────────────────────
echo ""
echo "▸ [6/7] Starting services..."
ssh "${SSH_USER}@${SERVER_IP}" bash -s << 'REMOTE_START'
set -euo pipefail
cd /opt/secureline-grc

# Pull external images
docker compose -f docker-compose.prod.yml pull postgres redis opensearch minio temporal temporal-ui keycloak opa

# Start all services
docker compose -f docker-compose.prod.yml up -d

# Wait for health checks
echo "  Waiting for services to be healthy..."
sleep 15

echo ""
echo "  Service Status:"
docker compose -f docker-compose.prod.yml ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
REMOTE_START

# ── Step 7: Verify deployment ────────────────────────────────
echo ""
echo "▸ [7/7] Verifying deployment..."
sleep 5
HTTP_CODE=$(ssh "${SSH_USER}@${SERVER_IP}" "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/" 2>/dev/null || echo "000")

echo ""
echo "═══════════════════════════════════════════════════════════"
if [ "${HTTP_CODE}" = "200" ]; then
    echo "  ✅ DEPLOYMENT SUCCESSFUL!"
    echo ""
    echo "  Frontend:    http://${SERVER_IP}:3000"
    echo "  Keycloak:    http://${SERVER_IP}:8080"
    echo "  Temporal UI: http://${SERVER_IP}:8233"
    echo ""
    echo "  Next steps:"
    echo "  1. Point DNS records to ${SERVER_IP}"
    echo "  2. Setup Nginx reverse proxy + SSL (Let's Encrypt)"
    echo "  3. Review .env: ssh ${SSH_USER}@${SERVER_IP} nano ${REMOTE_DIR}/.env"
else
    echo "  ⚠ App returned HTTP ${HTTP_CODE} — may still be starting."
    echo "  Check logs: ssh ${SSH_USER}@${SERVER_IP} 'cd ${REMOTE_DIR} && docker compose -f docker-compose.prod.yml logs -f grc-web'"
fi
echo "═══════════════════════════════════════════════════════════"
