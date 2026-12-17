#!/usr/bin/env bash
# Fix listings whose tool is alive but whose saved details are wrong (old website address, misspelled name, stray space).
#   ./scripts/tool-fixes.sh           -> writes the list (fix-list.txt) and shows it. Changes nothing
#   ./scripts/tool-fixes.sh fix       -> makes the changes that are ON in that list (shows them first, asks for FIX)
#   ./scripts/tool-fixes.sh undo      -> puts back every value "fix" changed (asks for UNDO)
# Add "dev" as the last word to use the dev database from apps/web/.env.local instead of production.
#
# The list is ~/udyaibase-tool-sites/fix-list.txt, a plain text file made from the website check. A line starting
# with "#?" is a judgment call and is OFF. A listing a founder owns is never changed.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"
MODE="list"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    list|fix|undo) MODE="$arg" ;;
    *) echo "Unknown word: $arg. Use: fix, undo, dev."; exit 1 ;;
  esac
done
if [[ "$TARGET" == "dev" ]]; then export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-tool-sites-dev}"; else export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-tool-sites}"; fi
cd "$ROOT/packages/database"

if [[ "$MODE" == "list" ]]; then
  # Never overwrite a list someone has already edited.
  if [[ -f "$SITES_DIR/fix-list.txt" && "${FRESH:-0}" != "1" ]]; then
    echo "The list already exists and is kept as it is: $SITES_DIR/fix-list.txt"
    echo "ON (will be applied): $(grep -cvE '^\s*(#|$)' "$SITES_DIR/fix-list.txt")   OFF (judgment calls): $(grep -cE '^\s*#\?' "$SITES_DIR/fix-list.txt")"
    echo "To start again from scratch: FRESH=1 ./scripts/tool-fixes.sh"
    exit 0
  fi
  node tool-fixes.mjs list
  exit 0
fi

if [[ "$TARGET" == "dev" ]]; then
  set -a; . "$ROOT/apps/web/.env.local"; set +a
  [[ "$DATABASE_URL" != *"$PROD_HOST"* ]] || { echo "STOP: .env.local points at production."; exit 1; }
  echo "Using the dev database."; WHERE="the dev database"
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
  export DATABASE_URL="$POOLED" DIRECT_URL="$POOLED"; WHERE="PRODUCTION"
fi

if [[ "$MODE" == "fix" ]]; then
  node tool-fixes.mjs preview
  echo
  printf 'This CHANGES the values above on %s. Type FIX to continue: ' "$WHERE"
  read -r CONFIRM
  [[ "$CONFIRM" == "FIX" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
  node tool-fixes.mjs apply
else
  printf 'This puts back every value that "fix" changed on %s. Type UNDO to continue: ' "$WHERE"
  read -r CONFIRM
  [[ "$CONFIRM" == "UNDO" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
  node tool-fixes.mjs undo
fi
