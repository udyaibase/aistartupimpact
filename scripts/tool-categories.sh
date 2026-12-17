#!/usr/bin/env bash
# Move AI tools that are filed under the wrong category (the list is packages/database/tool-category-moves.json).
#   ./scripts/tool-categories.sh            -> READ ONLY: shows what "move" would do
#   ./scripts/tool-categories.sh move       -> creates the new categories and moves the tools (asks you to type MOVE)
#   ./scripts/tool-categories.sh undo       -> moves every tool back (asks you to type UNDO)
# Add "second" to use the second list (tool-category-moves-2.json): tools for the new subcategories.
# Add "dev" as the last word to use the dev database from apps/web/.env.local instead of production.
# The connection string lives only inside this script's process: never written to a file, never printed.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"

MODE="preview"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    preview|move|undo) MODE="$arg" ;;
    # The second list: tools that belong in the subcategories added with the standard structure.
    second) export PLAN_FILE="$ROOT/packages/database/tool-category-moves-2.json" ;;
    *) echo "Unknown word: $arg. Use: move, undo, second, dev."; exit 1 ;;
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

cd "$ROOT/packages/database"
WHERE="$([[ "$TARGET" == "dev" ]] && echo "the dev database" || echo "PRODUCTION")"
case "$MODE" in
  preview) node tool-category-moves.mjs preview ;;
  move)
    # Always show what will happen first, then ask.
    node tool-category-moves.mjs preview
    echo
    printf 'This CREATES the categories and MOVES the tools above on %s. Type MOVE to continue: ' "$WHERE"
    read -r CONFIRM
    [[ "$CONFIRM" == "MOVE" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node tool-category-moves.mjs apply ;;
  undo)
    printf 'This moves every tool back on %s. Type UNDO to continue: ' "$WHERE"
    read -r CONFIRM
    [[ "$CONFIRM" == "UNDO" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node tool-category-moves.mjs undo ;;
esac
