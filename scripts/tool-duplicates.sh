#!/usr/bin/env bash
# Find and remove AI tools that are the same product listed twice.
#   ./scripts/tool-duplicates.sh            -> READ ONLY: lists listings that look like duplicates
#   ./scripts/tool-duplicates.sh preview    -> READ ONLY: shows what "remove" would do to the approved pairs
#   ./scripts/tool-duplicates.sh remove     -> hides the approved duplicates (asks you to type REMOVE first)
#   ./scripts/tool-duplicates.sh undo       -> puts every listing "remove" hid back (asks you to type UNDO first)
# Add "dev" as the last word to use the dev database from apps/web/.env.local instead of production.
# The approved pairs are listed at the top of packages/database/tool-duplicates-remove.mjs.
# The connection string lives only inside this script's process: never written to a file, never printed.
# The list is saved to ~/udyaibase-tool-duplicates.csv (outside the project, so it cannot be committed).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"

MODE="report"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    report|preview|remove|undo) MODE="$arg" ;;
    *) echo "Unknown word: $arg. Use: preview, remove, undo, dev."; exit 1 ;;
  esac
done

if [[ "$TARGET" == "dev" ]]; then
  set -a; . "$ROOT/apps/web/.env.local"; set +a
  [[ "$DATABASE_URL" != *"$PROD_HOST"* ]] || { echo "STOP: .env.local points at production. Run without 'dev' to use production on purpose."; exit 1; }
  # A dev run must never overwrite the production list saved in the home folder.
  export DUPLICATES_OUT="${DUPLICATES_OUT:-$HOME/udyaibase-tool-duplicates-dev.csv}"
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

cd "$ROOT/packages/database"
case "$MODE" in
  report) node tool-duplicates.mjs ;;
  preview) node tool-duplicates-remove.mjs preview ;;
  remove)
    # Always show what will happen first, then ask.
    node tool-duplicates-remove.mjs preview
    echo
    printf 'This HIDES the listings above on %s and redirects their links. Type REMOVE to continue: ' "$([[ "$TARGET" == "dev" ]] && echo "the dev database" || echo "PRODUCTION")"
    read -r CONFIRM
    [[ "$CONFIRM" == "REMOVE" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node tool-duplicates-remove.mjs apply ;;
  undo)
    printf 'This puts back every listing that "remove" hid. Type UNDO to continue: '
    read -r CONFIRM
    [[ "$CONFIRM" == "UNDO" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node tool-duplicates-remove.mjs undo ;;
esac
