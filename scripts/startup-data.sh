#!/usr/bin/env bash
# Startup data review, phase 1: export every startup and funding round and check the numbers against each other.
# READ ONLY: nothing in the database is changed.
#   ./scripts/startup-data.sh             -> export + checks on PRODUCTION (asks for the connection string)
#   ./scripts/startup-data.sh dev         -> the same on the dev database from apps/web/.env.local
#   ./scripts/startup-data.sh profiles    -> READ ONLY: saves each startup's own description, for filing it under a sector
#   ./scripts/startup-data.sh selftest    -> checks the checks, no database needed
# The connection string lives only inside this script's process: never written to a file, never printed.
# Results go to ~/udyaibase-startup-data/ (outside the project, so they cannot be committed).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"

MODE="check"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    check|selftest|profiles) MODE="$arg" ;;
    *) echo "Unknown word: $arg. Use: profiles, dev, selftest."; exit 1 ;;
  esac
done

cd "$ROOT/packages/database"
if [[ "$MODE" == "selftest" ]]; then node startup-data.mjs selftest; exit $?; fi

if [[ "$TARGET" == "dev" ]]; then
  set -a; . "$ROOT/apps/web/.env.local"; set +a
  [[ "$DATABASE_URL" != *"$PROD_HOST"* ]] || { echo "STOP: .env.local points at production. Run without 'dev' to use production on purpose."; exit 1; }
  echo "Using the dev database."
else
  printf 'Paste the PRODUCTION POOLED connection string (hidden), then Enter: '
  IFS= read -rs POOLED; echo
  POOLED="$(printf '%s' "$POOLED" | tr -d '\r\n' | sed -E "s/^[[:space:]]*(export[[:space:]]+)?[A-Z_]+[[:space:]]*=[[:space:]]*//; s/^psql[[:space:]]+//; s/^[\"']//; s/[\"'][[:space:]]*$//; s/[[:space:]]+$//")"
  HOST="$(printf '%s' "$POOLED" | sed -E 's#.*@([^/:?]+).*#\1#')"
  DB="$(printf '%s' "$POOLED" | sed -E 's#^[^@]*@[^/]*/([^?]*).*#\1#')"
  echo "Host: $HOST   database: $DB"
  [[ "$POOLED" == postgres* ]] || { echo "STOP: that doesn't start with postgresql://. Copy the plain connection string."; exit 1; }
  [[ "$DB" == "neondb" ]] || { echo "STOP: expected database neondb (your app's database). Choose it in Neon's Connect dialog and copy again."; exit 1; }
  [[ "$HOST" == *"$PROD_HOST"* ]] || { echo "STOP: this is not the production ($PROD_HOST) string."; exit 1; }
  export DATABASE_URL="$POOLED" DIRECT_URL="$POOLED"
fi
node startup-data.mjs "$MODE"
