#!/usr/bin/env bash
# ==============================================================================
# JENAN SOVEREIGN INTELLIGENCE WORLD — One-Command 24/7 VPS Bootstrap
#
# Installs Docker (if absent), installs dependencies, runs `npm run prepare:sovereign`
# (generating isolated AES-256-GCM keyrings & secrets into `.env.sovereign.local`
# with 0600 permissions without ever printing secret values), and launches the
# full 6-service Sovereign Live stack + 24/7 Robot Sentinel (`JENAN_SENTINEL_24X7_ENABLED=1`).
#
# Usage (from inside cloned repo on Ubuntu 24.04 VPS):
#   sudo bash scripts/vps-one-click-setup.sh
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

echo "=== [1/5] Checking Docker & Node.js 22 ==="
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl gnupg
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-compose-plugin
  systemctl enable --now docker
fi

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -qq nodejs
fi

echo "=== [2/5] Installing Node dependencies (npm ci) ==="
npm ci --no-audit --no-fund

echo "=== [3/5] Running Sovereign Preparation (0.00 SAR, Zero-Secret-Print) ==="
npm run prepare:sovereign
chmod 600 .env.sovereign.local 2>/dev/null || true

echo "=== [4/5] Launching Sovereign Core + 5 Engine Pools + 24/7 Sentinel ==="
COMPOSE_ARGS=(--env-file .env.sovereign.local -f deploy/docker-compose.sovereign-live.yml)
if [ -f "deploy/cloudflare/tunnel-credentials.json" ]; then
  echo "Cloudflare Tunnel credentials detected — starting with --profile tunnel"
  docker compose "${COMPOSE_ARGS[@]}" --profile tunnel up -d --build
else
  docker compose "${COMPOSE_ARGS[@]}" up -d --build
fi

echo "=== [5/5] Verifying Loopback Health (127.0.0.1:4317) ==="
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:4317/healthz >/dev/null 2>&1; then
    echo "READY: JENAN Intelligence World & 24/7 Sentinel are LIVE on 127.0.0.1:4317"
    exit 0
  fi
  sleep 1
done

echo "WARNING: Containers started; check logs with: docker compose -f deploy/docker-compose.sovereign-live.yml logs -f sovereign-core"
exit 1
