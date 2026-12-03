#!/usr/bin/env bash
# Backend-Inventar eines App-Stands gegen die LIVE-DB prüfen (nur lesend).
#   supabase/deploy/tools/inventory.sh <commit> [<commit> ...]
# Beispiel: inventory.sh 1aabd50c 04570cca 0adbccd7   (1.0.28 / 1.0.25 / 1.0.23-OTA)
# Ausgabe: fehlende Tabellen/Spalten/RPCs/Functions/Buckets/Realtime-Tabellen je Stand.
# Hinweis: Edge Functions werden über `supabase functions list` geprüft.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"; cd "$ROOT"
T="$(mktemp -d "${TMPDIR:-/tmp}/lotti-inv.XXXXXX")"; trap 'rm -rf "$T"' EXIT
REF=kwniiyayhzgjfqjsjcfu
q() { supabase db query --linked -o json "$1" 2>/dev/null > "$T/live/$2"; }
mkdir -p "$T/live"
q "select table_schema||'.'||table_name t, json_agg(column_name order by ordinal_position) cols from information_schema.columns where table_schema in ('public','storage') group by 1" live_cols.json
q "select n.nspname s, p.proname f, pg_get_function_identity_arguments(p.oid) args, p.prosecdef secdef, has_function_privilege('authenticated', p.oid, 'execute') auth_exec from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%'" live_procs.json
q "select id, public from storage.buckets" live_buckets.json
q "select schemaname, tablename from pg_publication_tables where pubname='supabase_realtime'" live_pub.json
supabase functions list --project-ref "$REF" -o json 2>/dev/null > "$T/live/live_fns.json" || echo '{"functions":[]}' > "$T/live/live_fns.json"
for c in "$@"; do
  mkdir -p "$T/src-$c"; dirs=()
  for x in app lib components hooks contexts services store constants types src; do git cat-file -e "$c:$x" 2>/dev/null && dirs+=("$x"); done
  git archive "$c" "${dirs[@]}" | tar -x -C "$T/src-$c"
  node supabase/deploy/tools/extract-supabase-usage.cjs "$T/src-$c" > "$T/u-$c.json"
  echo "===== $c ====="
  node supabase/deploy/tools/compare-with-live.cjs "$T/live" "$T/u-$c.json"
done
