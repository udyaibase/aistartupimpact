#!/usr/bin/env bash
# Remove listings that are not usable AI software tools: agencies and services, hardware, betting tips, closed products.
#   ./scripts/tool-not-tools.sh            -> writes the list (not-tools-list.txt) and shows it. Changes nothing
#   ./scripts/tool-not-tools.sh remove     -> hides the listings that are ON in that list (shows them first, asks for REMOVE)
#   ./scripts/tool-not-tools.sh undo       -> puts back every listing "remove" hid (asks for UNDO)
# Add "dev" as the last word to use the dev database from apps/web/.env.local instead of production.
#
# The list is ~/udyaibase-tool-sites/not-tools-list.txt, a plain text file. A line starting with "#?" is a judgment
# call and is OFF: delete the "#? " to switch it on. Delete a whole line to keep that listing.
# Hiding is what the Delete button in admin does. Nothing is erased. A listing a founder owns, or on a paid tier,
# is never hidden by this script.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"
MODE="list"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    list|remove|undo) MODE="$arg" ;;
    *) echo "Unknown word: $arg. Use: remove, undo, dev."; exit 1 ;;
  esac
done
if [[ "$TARGET" == "dev" ]]; then export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-tool-sites-dev}"; else export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-tool-sites}"; fi
export KIND="not-tools"
cd "$ROOT/packages/database"

if [[ "$MODE" == "list" ]]; then
  # Never overwrite a list someone has already edited.
  if [[ -f "$SITES_DIR/not-tools-list.txt" && "${FRESH:-0}" != "1" ]]; then
    echo "The list already exists and is kept as it is: $SITES_DIR/not-tools-list.txt"
    echo "ON (will be removed): $(grep -cvE '^\s*(#|$)' "$SITES_DIR/not-tools-list.txt")   OFF (judgment calls): $(grep -cE '^\s*#\?' "$SITES_DIR/not-tools-list.txt")"
    echo "To start again from scratch: FRESH=1 ./scripts/tool-not-tools.sh"
    exit 0
  fi
  node tool-dead-remove.mjs list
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

if [[ "$MODE" == "remove" ]]; then
  node tool-dead-remove.mjs preview
  echo
  printf 'This HIDES the listings above on %s. Type REMOVE to continue: ' "$WHERE"
  read -r CONFIRM
  [[ "$CONFIRM" == "REMOVE" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
  node tool-dead-remove.mjs apply
else
  printf 'This puts back every listing that "remove" hid on %s. Type UNDO to continue: ' "$WHERE"
  read -r CONFIRM
  [[ "$CONFIRM" == "UNDO" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
  node tool-dead-remove.mjs undo
fi
