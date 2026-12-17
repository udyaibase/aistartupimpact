#!/usr/bin/env bash
# Phase 1 of the tool review: check that every tool's website is alive and still its own. READ ONLY.
#   ./scripts/tool-websites.sh            -> visits every website not visited yet (stop any time; run again to continue)
#   ./scripts/tool-websites.sh recheck    -> the second look: visits again only the ones that were not fine
#   ./scripts/tool-websites.sh report     -> prints the totals again and rewrites the CSV; visits nothing
#   ./scripts/tool-websites.sh match      -> phase 2: is each open website really that tool's? Visits nothing
#   ./scripts/tool-websites.sh dead       -> writes the list of tools with a dead website (remove-list.txt). Changes nothing
#   ./scripts/tool-websites.sh remove     -> hides the tools on that list (shows them first, asks you to type REMOVE)
#   ./scripts/tool-websites.sh undo       -> puts back every tool "remove" hid (asks you to type UNDO)
#   ./scripts/tool-websites.sh fresh      -> reads the tool list from the database again, then continues
# Add "dev" as the last word to read the list from the dev database instead of production.
#
# The database is only read, once, to get the list of tools. The connection string is asked for only then, lives
# only inside that step, and is gone before any website is visited. Nothing is written to the database.
# Results are kept in ~/udyaibase-tool-sites/ (outside the project, so they cannot be committed).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"
MODE="check"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    check|recheck|report|fresh|match|dead|remove|undo) MODE="$arg" ;;
    *) echo "Unknown word: $arg. Use: recheck, report, match, dead, remove, undo, fresh, dev."; exit 1 ;;
  esac
done

if [[ "$TARGET" == "dev" ]]; then export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-tool-sites-dev}"; else export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-tool-sites}"; fi
cd "$ROOT/packages/database"

# "remove" and "undo" are the only steps that change the database. They ask for the connection string themselves.
ask_production() {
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
}
if [[ "$MODE" == "dead" ]]; then node tool-dead-remove.mjs list; exit 0; fi
if [[ "$MODE" == "remove" || "$MODE" == "undo" ]]; then
  if [[ "$TARGET" == "dev" ]]; then
    set -a; . "$ROOT/apps/web/.env.local"; set +a
    [[ "$DATABASE_URL" != *"$PROD_HOST"* ]] || { echo "STOP: .env.local points at production."; exit 1; }
    echo "Using the dev database."; WHERE="the dev database"
  else ask_production; WHERE="PRODUCTION"; fi
  if [[ "$MODE" == "remove" ]]; then
    node tool-dead-remove.mjs preview
    echo
    printf 'This HIDES the tools above on %s. Type REMOVE to continue: ' "$WHERE"
    read -r CONFIRM
    [[ "$CONFIRM" == "REMOVE" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node tool-dead-remove.mjs apply
  else
    printf 'This puts back every tool that "remove" hid on %s. Type UNDO to continue: ' "$WHERE"
    read -r CONFIRM
    [[ "$CONFIRM" == "UNDO" ]] || { echo "Cancelled. Nothing changed."; exit 1; }
    node tool-dead-remove.mjs undo
  fi
  exit 0
fi

if [[ "$MODE" == "fresh" || ( "$MODE" != "report" && "$MODE" != "match" && ! -f "$SITES_DIR/tools.json" ) ]]; then
  if [[ "$TARGET" == "dev" ]]; then
    ( set -a; . "$ROOT/apps/web/.env.local"; set +a
      [[ "$DATABASE_URL" != *"$PROD_HOST"* ]] || { echo "STOP: .env.local points at production."; exit 1; }
      echo "Reading the tool list from the dev database."
      node tool-websites.mjs export )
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
    # Only this one step sees the connection string.
    DATABASE_URL="$POOLED" DIRECT_URL="$POOLED" node tool-websites.mjs export
    unset POOLED
  fi
fi

case "$MODE" in
  report) node tool-websites.mjs report ;;
  match) node tool-websites.mjs match ;;
  recheck) node tool-websites.mjs recheck ;;
  *) node tool-websites.mjs check ;;
esac
