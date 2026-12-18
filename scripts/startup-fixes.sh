#!/usr/bin/env bash
# Startup data review: apply the corrections (packages/database/startup-fixes.json plus the mechanical fixes).
#   ./scripts/startup-fixes.sh            -> READ ONLY: shows what "apply" would do
#   ./scripts/startup-fixes.sh apply      -> makes the corrections (asks you to type APPLY)
#   ./scripts/startup-fixes.sh undo       -> puts back everything the last apply changed (asks you to type UNDO)
# Add "second" to use the second list (startup-fixes-2.json): website addresses and names.
# Add "third" to use the third list (startup-fixes-3.json): rounds with no source, to be removed.
# Add "dev" as the last word to use the dev database from apps/web/.env.local instead of production.
# The connection string lives only inside this script's process: never written to a file, never printed.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"

MODE="preview"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    preview|apply|undo) MODE="$arg" ;;
    # The second list: website addresses and names from the website check.
    second) export PLAN_FILE="$ROOT/packages/database/startup-fixes-2.json" ;;
    # The third list: funding rounds with no source found, to be removed.
    third) export PLAN_FILE="$ROOT/packages/database/startup-fixes-3.json" ;;
    *) echo "Unknown word: $arg. Use: apply, undo, second, third, dev."; exit 1 ;;
  esac
done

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

export TARGET
cd "$ROOT/packages/database"
WHERE="$([[ "$TARGET" == "dev" ]] && echo "the dev database" || echo "PRODUCTION")"
case "$MODE" in
  preview) node startup-fixes.mjs preview ;;
  apply)
    # Always show what will happen first, then ask.
    node startup-fixes.mjs preview
    echo
    printf 'This MAKES the corrections shown above on %s. Type APPLY to continue: ' "$WHERE"
    read -r CONFIRM
    [[ "$CONFIRM" == "APPLY" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node startup-fixes.mjs apply ;;
  undo)
    printf 'This puts back everything the last apply changed on %s. Type UNDO to continue: ' "$WHERE"
    read -r CONFIRM
    [[ "$CONFIRM" == "UNDO" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node startup-fixes.mjs undo ;;
esac
