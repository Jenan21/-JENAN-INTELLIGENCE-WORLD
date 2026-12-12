#!/usr/bin/env bash
# ==============================================================================
# JENAN PRO — Zero-Cost (0.00 SAR/month) Sovereign All-Worlds Bootstrap Script
# Target: Oracle Cloud Always Free (Ubuntu 24.04 ARM64/AMD64 — Jeddah/Dubai)
#         or ANY Linux VPS / private Mini PC.
#
# What this script automates in ONE command:
#   1. Installs Docker Engine, Compose plugin, Node.js 22, and Git (ARM64/AMD64 safe).
#   2. Verifies sibling repos (`jenanbiz1-git` & `jenan-map-world`) next to this repo.
#   3. Generates ALL unique cryptographic secrets, DB passwords, World Immunity
#      control-plane secrets/tokens/permissions, and AES-256-GCM 32-byte keyrings
#      outside git repos at `/etc/jenan/zero-cost-all-worlds.env` (root:root, 0600,
#      NEVER prints secret values to terminal).
#   4. Launches PostgreSQL+PostGIS (4 isolated DBs), Redis, Sovereign Intelligence Core
#      (127.0.0.1:4317, JENAN_REQUIRE_HTTPS=1, 24/7 Sentinel), Business/Software/Map
#      Worlds (127.0.0.1:3001..3003), and Cloudflare Tunnel (if credentials exist).
#   5. Verifies `/healthz` (:4317) and `/api/health/live` (:3001..3003) and fails non-zero
#      if any service did not come up healthy.
#
# Usage:
#   sudo bash scripts/zero-cost-oracle-setup.sh
# ==============================================================================
set -euo pipefail

INTEL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PARENT_DIR="$(cd "$INTEL_DIR/.." && pwd)"
ENV_DIR="${JENAN_SECRETS_DIR:-/etc/jenan}"
ENV_FILE="$ENV_DIR/zero-cost-all-worlds.env"

echo "=== [1/5] Ensuring Docker, Compose, Git & Node.js 22 (ARM64/AMD64) ==="
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl gnupg git openssl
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

echo "=== [2/5] Checking sibling JENAN World repositories ==="
for repo in jenanbiz1-git jenan-map-world; do
  if [ ! -d "$PARENT_DIR/$repo" ]; then
    echo "INFO: Cloning sibling repo Jenan21/$repo into $PARENT_DIR/$repo ..."
    git clone "https://github.com/Jenan21/${repo}.git" "$PARENT_DIR/$repo"
  fi
done

echo "=== [3/5] Generating isolated per-world secrets & World Immunity credentials (zero-print) ==="
install -d -m 0700 "$ENV_DIR"
if [ ! -f "$ENV_FILE" ]; then
  rand_hex() { openssl rand -hex 32; }
  rand_b64() { openssl rand -base64 32 | tr -d '\n'; }
  BIZ_WORLD_TOKEN="$(rand_hex)"
  SW_WORLD_TOKEN="$(rand_hex)"
  MAP_WORLD_TOKEN="$(rand_hex)"
  STORES_WORLD_TOKEN="$(rand_hex)"
  WORLD_PERMS='{"business":{"operations":["orders:create","orders:read","results:read","engines:catalog","engines:execute","engines:read"]},"software":{"operations":["orders:create","orders:read","results:read","engines:catalog","engines:execute","engines:read"]},"map":{"operations":["orders:create","orders:read","results:read","engines:catalog","engines:execute","engines:read"]},"stores":{"operations":["orders:create","orders:read","results:read","engines:catalog","engines:execute","engines:read"]}}'
  umask 077
  cat > "$ENV_FILE" <<EOF
# Auto-generated JENAN Zero-Cost Sovereign Secrets (root:root 0600 — outside Git repos!)
JENAN_PG_ROOT_PASSWORD=$(rand_hex)
JENAN_PG_IDENTITY_PASSWORD=$(rand_hex)
JENAN_PG_BUSINESS_PASSWORD=$(rand_hex)
JENAN_PG_SOFTWARE_PASSWORD=$(rand_hex)
JENAN_PG_MAP_PASSWORD=$(rand_hex)
JENAN_REDIS_PASSWORD=$(rand_hex)

# Sovereign Intelligence Core & World Immunity Control Plane (all >= 64 hex chars & distinct)
JENAN_OWNER_SECRET=$(rand_hex)
JENAN_REVIEWER_SECRET=$(rand_hex)
JENAN_PORTAL_BRIDGE_SECRET=$(rand_hex)
JENAN_INTELLIGENCE_OWNER_USER_ID=owner-jenan-1
JENAN_IMMUNITY_MONITOR_ID=monitor-jenan-1
JENAN_IMMUNITY_REVIEWER_ID=reviewer-jenan-1
JENAN_IMMUNITY_OWNER_CONTROL_SECRET=$(rand_hex)
JENAN_IMMUNITY_MONITOR_CONTROL_SECRET=$(rand_hex)
JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET=$(rand_hex)
JENAN_WORLD_TOKENS_JSON={"business":"${BIZ_WORLD_TOKEN}","software":"${SW_WORLD_TOKEN}","map":"${MAP_WORLD_TOKEN}","stores":"${STORES_WORLD_TOKEN}"}
JENAN_WORLD_PERMISSIONS_JSON=${WORLD_PERMS}

# Independent AES-256-GCM KeyRings & AUTH_SECRETs per World
JENAN_ENCRYPTION_KEYS={"k1":"$(rand_b64)"}
JENAN_ENCRYPTION_ACTIVE_KEY=k1

JENAN_BUSINESS_AUTH_SECRET=$(rand_hex)
JENAN_BUSINESS_ENCRYPTION_KEYS={"v1":"$(rand_b64)"}

JENAN_SOFTWARE_AUTH_SECRET=$(rand_hex)
JENAN_SOFTWARE_ENCRYPTION_KEYS={"v1":"$(rand_b64)"}

JENAN_MAP_AUTH_SECRET=$(rand_hex)
JENAN_MAP_ENCRYPTION_KEYS={"v1":"$(rand_b64)"}

JENAN_PRELAUNCH_LOCK=0
JENAN_PILOT_TRIO_ENABLED=1
JENAN_SENTINEL_24X7_ENABLED=1
JENAN_SENTINEL_INTERVAL_MINUTES=60
PLATFORM_ACCESS=open
PUBLIC_LAUNCH=approved
EOF
  chmod 600 "$ENV_FILE"
  chown root:root "$ENV_FILE" 2>/dev/null || true
  echo "Created isolated environment file at $ENV_FILE (0600)."
else
  chmod 600 "$ENV_FILE"
  echo "Existing $ENV_FILE preserved (idempotent)."
fi

chmod +x "$INTEL_DIR/deploy/postgres/init-isolated-world-dbs.sh"

echo "=== [4/5] Building & starting all JENAN Worlds + 24/7 Intelligence Sentinel ==="
cd "$INTEL_DIR"
COMPOSE_ARGS=(--env-file "$ENV_FILE" -f deploy/docker-compose.zero-cost-all-worlds.yml)
if [ -f "deploy/cloudflare/cloudflared-all-worlds.yml" ] && [ -f "deploy/cloudflare/tunnel-credentials.json" ]; then
  chmod 600 deploy/cloudflare/tunnel-credentials.json 2>/dev/null || true
  echo "Cloudflare Tunnel config detected — starting with --profile tunnel"
  docker compose "${COMPOSE_ARGS[@]}" --profile tunnel up -d --build
else
  echo "Starting loopback stack (add deploy/cloudflare/cloudflared-all-worlds.yml + tunnel-credentials.json then re-run to attach Cloudflare Tunnel)"
  docker compose "${COMPOSE_ARGS[@]}" up -d --build
fi

echo "=== [5/5] Verifying loopback health endpoints ==="
FAILED=0
check_service() {
  local label="$1"
  local url="$2"
  echo -n "Checking ${label} (${url}) ... "
  for i in $(seq 1 30); do
    if curl -fsS "$url" >/dev/null 2>&1; then
      echo "LIVE"
      return 0
    fi
    sleep 1
  done
  echo "FAILED"
  FAILED=1
  return 1
}

check_service "sovereign-core" "http://127.0.0.1:4317/healthz" || true
check_service "business-world" "http://127.0.0.1:3001/api/health/live" || true
check_service "software-world" "http://127.0.0.1:3002/api/health/live" || true
check_service "map-world"      "http://127.0.0.1:3003/api/health/live" || true

if [ "$FAILED" -ne 0 ]; then
  echo "ERROR: One or more JENAN services failed health verification. Inspect with: docker compose -f deploy/docker-compose.zero-cost-all-worlds.yml ps" >&2
  exit 1
fi

echo "DONE: JENAN PRO All-Worlds Zero-Cost Sovereign Stack is LIVE (0.00 SAR/month)."
