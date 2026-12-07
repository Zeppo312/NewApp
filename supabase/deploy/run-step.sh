#!/usr/bin/env bash
# Gezieltes Einspielen einzelner Migrationen in Prod (kwniiyayhzgjfqjsjcfu)
# OHNE `supabase db push` (das würde 200+ fehlende Migrationen nachziehen).
#
# Aufruf aus dem Repo-Root:
#   supabase/deploy/run-step.sh <schritt>
#
# Schritte (Details und Reihenfolge: supabase/deploy/PLAN-1.0.28.md):
#   preflight                 nur lesend: Drift, Sperren, lange Transaktionen, Ist-Zustand
#   status                    nur lesend: welche Schritte sind live?
#   locks                     nur lesend: wartende/blockierende Sessions
#
#   consent-dryrun            Migration in Transaktion + Abbruch (hält 44 Tabellensperren kurz! nur nachts)
#   consent-apply             20270903000000 einspielen + im Register eintragen
#   consent-postcheck         nur lesend
#   consent-rollback          Rückweg (supabase/rollback/20270903000000_*.rollback.sql) + Registereintrag weg
#   consent-index             optional 20270903000001 (CREATE INDEX CONCURRENTLY, keine Transaktion)
#
#   family-stub-test          Migration + Test in Transaktion, endet immer mit Abbruch (keine Tabellensperren)
#   family-stub-apply         20270903100000 einspielen + Register
#   family-stub-postcheck     nur lesend
#   family-stub-rollback      NUR im Notfall (siehe Plan): DROP FUNCTION
#
#   display-name-test         Migration + Test in Transaktion, endet immer mit Abbruch (kurze Sperre auf profiles)
#   display-name-apply        20270903100001 einspielen + Register
#   display-name-postcheck    nur lesend
#   display-name-rollback     Spalte wieder entfernen
#
#   family-dryrun             5 Familien-Migrationen + Prüfungen in EINER Transaktion, endet immer mit Abbruch
#                             (sperrt account_links kurz! nur nachts; erwartet "DRYRUN_OK")
#   family-apply              5 Familien-Migrationen in EINER Transaktion + Register
#                             VORHER: family-subscription-access + reconcile-family-subscriptions deployen,
#                             SUBSCRIPTION_RECONCILE_SECRET + Vault-Secrets setzen (PLAN-familienabo.md)
#   family-postcheck          nur lesend
#   family-rollback           supabase/rollback/family_rollout.rollback.sql + Registereinträge weg
#                             VORHER: Cron entfernen, Webhook auf v16 zurück
#
# Jeder schreibende Schritt läuft in EINER Transaktion mit lock_timeout und
# statement_timeout. Bei "lock timeout" einfach erneut ausführen – es wird
# nichts halb angewendet. Danach immer `locks` prüfen.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
DEPLOY="supabase/deploy"
MIG="supabase/migrations"
RB="supabase/rollback"
EXPECTED_REF="kwniiyayhzgjfqjsjcfu"

ref="$(cat supabase/.temp/project-ref 2>/dev/null || true)"
if [[ "$ref" != "$EXPECTED_REF" ]]; then
  echo "Abbruch: verlinktes Projekt ist '$ref', erwartet $EXPECTED_REF" >&2
  exit 1
fi

TMP="$(mktemp -d "${TMPDIR:-/tmp}/lotti-deploy.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

run_file() { # $1 = Datei, Ausgabe roh
  echo ">>> supabase db query --linked -f $1" >&2
  supabase db query --linked -f "$1"
}

# Transaktionsrahmen. $1 Ausgabedatei, $2 lock_timeout, $3 statement_timeout, Rest = Teile
wrap() {
  local out="$1" lt="$2" st="$3"; shift 3
  {
    echo "BEGIN;"
    echo "SET LOCAL lock_timeout = '$lt';"
    echo "SET LOCAL statement_timeout = '$st';"
    echo "SET LOCAL idle_in_transaction_session_timeout = '30s';"
    for part in "$@"; do
      if [[ -f "$part" ]]; then echo "-- >>> $part"; cat "$part"; echo; else echo "$part"; fi
    done
  } > "$out"
}

register_sql() { # $1 version, $2 name
  echo "INSERT INTO supabase_migrations.schema_migrations(version, name, statements, created_by)
VALUES ('$1', '$2', ARRAY['-- eingespielt per supabase/deploy/run-step.sh, Quelle: $MIG/$1_$2.sql'], 'run-step.sh')
ON CONFLICT (version) DO NOTHING;"
}
unregister_sql() { echo "DELETE FROM supabase_migrations.schema_migrations WHERE version = '$1';"; }

fp_before() { # $1 = exclude_funcs, $2 = exclude_cols (SQL-Arrays)
  echo "CREATE TEMP TABLE _fp_before ON COMMIT DROP AS SELECT pg_temp.schema_fingerprint($1, $2) AS fp;"
}

# Familien-Migrationen in Einspiel-Reihenfolge (20270907 vor dem Backfill).
FAMILY_MIGS=(20260912185037_family_subscription_security 20260924074150_family_rollout_guards
  20260929074500_family_negative_recheck 20270907000000_family_rollout_smooth_access
  20261127120000_family_backfill_existing_partners)
family_parts() { # füllt PARTS mit den Dateien ohne eigenes BEGIN;/COMMIT; (bash-3.2-tauglich)
  local m f
  PARTS=()
  for m in "${FAMILY_MIGS[@]}"; do
    f="$MIG/$m.sql"
    if [[ "$(grep -c '^BEGIN;$' "$f")" != 1 || "$(grep -c '^COMMIT;$' "$f")" != 1 ]]; then
      echo "Abbruch: $f hat nicht genau ein BEGIN;/COMMIT;" >&2; exit 1
    fi
    sed '/^BEGIN;$/d; /^COMMIT;$/d' "$f" > "$TMP/$m.sql"
    PARTS+=("$TMP/$m.sql")
  done
}
FAMILY_PRE="DO \$\$ BEGIN
  IF to_regprocedure('public.get_family_subscription_access()') IS NOT NULL THEN
    RAISE EXCEPTION 'Abbruch: get_family_subscription_access existiert schon (Stub live?) - 20260912185037 nutzt CREATE FUNCTION';
  END IF;
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version IN ('20260912185037','20270907000000')) THEN
    RAISE EXCEPTION 'Abbruch: Familien-Migrationen stehen schon im Register';
  END IF;
END \$\$;"

step="${1:-}"
case "$step" in
  preflight)        run_file "$DEPLOY/sql/00_preflight.sql" ;;
  status)           run_file "$DEPLOY/sql/01_status.sql" ;;
  locks)            run_file "$DEPLOY/sql/02_locks.sql" ;;

  consent-dryrun)
    wrap "$TMP/x.sql" "500ms" "15s" "$MIG/20270903000000_fast_consent_row_check.sql" \
      "DO \$\$ BEGIN RAISE EXCEPTION 'DRYRUN_OK: % Policies umgestellt (wird verworfen)', (SELECT count(*) FROM pg_policies WHERE policyname='data_consent_health' AND qual LIKE '%fast_subjects%'); END \$\$;"
    run_file "$TMP/x.sql" ;;
  consent-apply)
    wrap "$TMP/x.sql" "3s" "30s" "$MIG/20270903000000_fast_consent_row_check.sql" \
      "$(register_sql 20270903000000 fast_consent_row_check)" "COMMIT;"
    run_file "$TMP/x.sql" ;;
  consent-postcheck) run_file "$DEPLOY/sql/consent.postcheck.sql" ;;
  consent-rollback)
    # Die Rollback-Datei hat eigenes BEGIN/COMMIT; Registereintrag danach separat.
    run_file "$RB/20270903000000_fast_consent_row_check.rollback.sql"
    echo "$(unregister_sql 20270903000000)" > "$TMP/x.sql"; run_file "$TMP/x.sql" ;;
  consent-index)
    run_file "$MIG/20270903000001_index_sleep_care_baby_start_concurrently.sql" ;;

  family-stub-test)
    wrap "$TMP/x.sql" "500ms" "5s" "$DEPLOY/sql/_fingerprint.sql" \
      "$(fp_before "array['public.get_family_subscription_access']" "'{}'")" \
      "$MIG/20270903100000_family_access_neutral_stub.sql" "$DEPLOY/sql/family_stub.test.sql"
    run_file "$TMP/x.sql" ;;
  family-stub-apply)
    wrap "$TMP/x.sql" "2s" "10s" "$MIG/20270903100000_family_access_neutral_stub.sql" \
      "$(register_sql 20270903100000 family_access_neutral_stub)" "COMMIT;"
    run_file "$TMP/x.sql" ;;
  family-stub-postcheck) run_file "$DEPLOY/sql/family_stub.postcheck.sql" ;;
  family-stub-rollback)
    wrap "$TMP/x.sql" "2s" "10s" "DROP FUNCTION IF EXISTS public.get_family_subscription_access();" \
      "$(unregister_sql 20270903100000)" "NOTIFY pgrst, 'reload schema';" "COMMIT;"
    run_file "$TMP/x.sql" ;;

  display-name-test)
    wrap "$TMP/x.sql" "300ms" "5s" "$DEPLOY/sql/_fingerprint.sql" \
      "$(fp_before "'{}'" "array['public.profiles.display_name']")" "$DEPLOY/sql/display_name.pre.sql" \
      "$MIG/20270903100001_profiles_display_name_compat.sql" "$DEPLOY/sql/display_name.test.sql"
    run_file "$TMP/x.sql" ;;
  display-name-apply)
    wrap "$TMP/x.sql" "2s" "10s" "$MIG/20270903100001_profiles_display_name_compat.sql" \
      "$(register_sql 20270903100001 profiles_display_name_compat)" "COMMIT;"
    run_file "$TMP/x.sql" ;;
  display-name-postcheck) run_file "$DEPLOY/sql/display_name.postcheck.sql" ;;
  display-name-rollback)
    wrap "$TMP/x.sql" "2s" "10s" "ALTER TABLE public.profiles DROP COLUMN IF EXISTS display_name;" \
      "$(unregister_sql 20270903100001)" "NOTIFY pgrst, 'reload schema';" "COMMIT;"
    run_file "$TMP/x.sql" ;;

  family-dryrun)
    family_parts
    wrap "$TMP/x.sql" "1s" "60s" "$FAMILY_PRE" "${PARTS[@]}" "$DEPLOY/sql/family.dryrun_checks.sql"
    run_file "$TMP/x.sql" ;;
  family-apply)
    family_parts
    wrap "$TMP/x.sql" "3s" "60s" "$FAMILY_PRE" "${PARTS[@]}" \
      "$(register_sql 20260912185037 family_subscription_security)" \
      "$(register_sql 20260924074150 family_rollout_guards)" \
      "$(register_sql 20260929074500 family_negative_recheck)" \
      "$(register_sql 20270907000000 family_rollout_smooth_access)" \
      "$(register_sql 20261127120000 family_backfill_existing_partners)" \
      "NOTIFY pgrst, 'reload schema';" "COMMIT;"
    run_file "$TMP/x.sql" ;;
  family-postcheck) run_file "$DEPLOY/sql/family.postcheck.sql" ;;
  family-rollback)
    # Die Rollback-Datei hat eigenes BEGIN/COMMIT; Registereinträge danach separat.
    run_file "$RB/family_rollout.rollback.sql"
    { for v in 20260912185037 20260924074150 20260929074500 20270907000000 20261127120000; do unregister_sql "$v"; done; } > "$TMP/x.sql"
    run_file "$TMP/x.sql" ;;

  *)
    sed -n '2,40p' "$0"; exit 1 ;;
esac
