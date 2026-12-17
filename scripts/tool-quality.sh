#!/usr/bin/env bash
# Phases 3 and 4 of the tool review. It never touches the database.
#   ./scripts/tool-quality.sh            -> phase 3: reads each open website's home page, then scores it. Stop any time; run again to continue
#   ./scripts/tool-quality.sh score      -> prints the scores again and rewrites the CSV; visits nothing
#   ./scripts/tool-quality.sh ai         -> phase 4: asks an AI model what each website really is. COSTS MONEY (asks first)
#   ./scripts/tool-quality.sh ai 50      -> the same for only the next 50 tools, to see the cost first
#   ./scripts/tool-quality.sh verdict    -> one list from all phases: keep, check by hand, remove. Visits nothing
#
# It builds on the website check (./scripts/tool-websites.sh) and keeps its results in the same folder,
# ~/udyaibase-tool-sites/ (outside the project). The AI step reads OPENAI_API_KEY from apps/admin/.env.local,
# only for that step. Only public website text and the listing's name are sent. Nothing about visitors or accounts.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export SITES_DIR="${SITES_DIR:-$HOME/udyaibase-tool-sites}"
MODE="${1:-profile}"
cd "$ROOT/packages/database"

case "$MODE" in
  profile) node tool-quality.mjs profile ;;
  score|verdict) node tool-quality.mjs "$MODE" ;;
  ai)
    COUNT="${2:-}"
    [[ -z "$COUNT" || "$COUNT" =~ ^[0-9]+$ ]] || { echo "The number of tools must be a number, like: ./scripts/tool-quality.sh ai 50"; exit 1; }
    KEY="$(grep -E '^OPENAI_API_KEY=' "$ROOT/apps/admin/.env.local" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'"'"'\r' || true)"
    [[ -n "$KEY" ]] || { echo "STOP: no OPENAI_API_KEY in apps/admin/.env.local. Nothing was sent."; exit 1; }
    if [[ "${YES:-0}" != "1" ]]; then
      printf 'This sends the home page text of %s to OpenAI and is charged to your OpenAI account. Type ASK to continue: ' "${COUNT:+the next $COUNT tools}${COUNT:-every tool not asked about yet}"
      read -r CONFIRM
      [[ "$CONFIRM" == "ASK" ]] || { echo "Cancelled. Nothing was sent."; exit 1; }
    fi
    OPENAI_API_KEY="$KEY" LIMIT="${COUNT:-}" node tool-quality.mjs ai ;;
  *) echo "Unknown word: $MODE. Use: score, ai, verdict."; exit 1 ;;
esac
