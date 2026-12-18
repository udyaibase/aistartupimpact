#!/usr/bin/env bash
# Startup data review, phase 2: is every startup's website alive, and is it still that startup's? READ ONLY.
#   ./scripts/startup-websites.sh            -> visits every website not visited yet (stop any time; run again to continue)
#   ./scripts/startup-websites.sh recheck    -> the second look: visits again only the ones that were not fine
#   ./scripts/startup-websites.sh report     -> prints the totals again and rewrites the CSV; visits nothing
#   ./scripts/startup-websites.sh match      -> is each open website really that startup's? Visits nothing
#   ./scripts/startup-websites.sh fresh      -> reads the startup list from the database again, then continues
# Add "dev" as the last word to read the list from the dev database instead of production.
#
# The database is only read, once, to get the list of startups. The connection string is asked for only then,
# lives only inside that step, and is gone before any website is visited. Nothing is written to the database.
# Results are kept in ~/udyaibase-startup-data/sites/ (outside the project, so they cannot be committed).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROD_HOST="ep-restless-shadow"
MODE="check"; TARGET="prod"
for arg in "$@"; do
  case "$arg" in
    dev) TARGET="dev" ;;
    check|recheck|report|fresh|match) MODE="$arg" ;;
    *) echo "Unknown word: $arg. Use: recheck, report, match, fresh, dev."; exit 1 ;;
  esac
done

if [[ "$TARGET" == "dev" ]]; then export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-startup-data/sites-dev}"; else export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-startup-data/sites}"; fi
export KIND=startups
cd "$ROOT/packages/database"

if [[ "$MODE" == "fresh" || ( "$MODE" != "report" && "$MODE" != "match" && ! -f "$SITES_DIR/tools.json" ) ]]; then
  if [[ "$TARGET" == "dev" ]]; then
    ( set -a; . "$ROOT/apps/web/.env.local"; set +a
      [[ "$DATABASE_URL" != *"$PROD_HOST"* ]] || { echo "STOP: .env.local points at production."; exit 1; }
      echo "Reading the startup list from the dev database."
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
