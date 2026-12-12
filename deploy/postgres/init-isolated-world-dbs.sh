#!/usr/bin/env bash
# ==============================================================================
# JENAN PRO — Isolated Per-World PostgreSQL + PostGIS Database Provisioner
# Runs automatically once on first PostgreSQL data volume boot.
# Creates 4 physically isolated databases with 4 distinct least-privilege users:
#   1) jenan_identity (Shared Central Identity & «بياناتي»)
#   2) jenan_business (Business Solutions World)
#   3) jenan_software (Software World — tools.jenanpro.sa)
#   4) jenan_map      (Map World — map.jenanpro.sa, PostGIS enabled)
# Zero hardcoded passwords: all credentials come strictly from runtime env vars.
# ==============================================================================
set -euo pipefail

create_isolated_world_db() {
  local db_name="$1"
  local db_user="$2"
  local db_pass="$3"
  local enable_postgis="${4:-0}"

  if [ -z "$db_pass" ]; then
    echo "ERROR: Missing password env var for database ${db_name}" >&2
    exit 1
  fi

  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "postgres" \
    --set="db_user=${db_user}" --set="db_pass=${db_pass}" --set="db_name=${db_name}" <<'EOSQL'
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'db_user', :'db_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'db_user')\gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'db_name', :'db_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db_name')\gexec

SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'db_name')\gexec
SELECT format('GRANT ALL PRIVILEGES ON DATABASE %I TO %I', :'db_name', :'db_user')\gexec
EOSQL

  if [ "$enable_postgis" = "1" ]; then
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db_name" <<'EOSQL'
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS jenan_map;
EOSQL
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db_name" \
      --set="db_user=${db_user}" <<'EOSQL'
SELECT format('ALTER SCHEMA jenan_map OWNER TO %I', :'db_user')\gexec
EOSQL
  fi
}

create_isolated_world_db "jenan_identity" "jenan_identity_usr" "${JENAN_PG_IDENTITY_PASSWORD:-}" "0"
create_isolated_world_db "jenan_business" "jenan_business_usr" "${JENAN_PG_BUSINESS_PASSWORD:-}" "0"
create_isolated_world_db "jenan_software" "jenan_software_usr" "${JENAN_PG_SOFTWARE_PASSWORD:-}" "0"
create_isolated_world_db "jenan_map"      "jenan_map_usr"      "${JENAN_PG_MAP_PASSWORD:-}"      "1"

echo "JENAN isolated databases provisioned cleanly (identity, business, software, map+PostGIS)."
