#!/usr/bin/env bash
# Docker-free verification of the HUMURA database layer.
#
# What it does
#   1. creates (or reuses) a throwaway PostgreSQL cluster
#   2. emulates the Supabase pieces our migrations rely on (scripts/db/local_bootstrap_*.sql)
#   3. applies supabase/migrations/*.sql in order, each in ONE transaction, as the
#      NON-superuser role `postgres` (exactly how Supabase runs them)
#   4. optionally loads supabase/seed.sql (--seed)
#   5. runs every pgTAP file in supabase/tests with pg_prove
#
# What it does NOT replace: `supabase test db` against the real local stack and the
# hosted Supabase advisors. Run those too before going live (see docs/SETUP_GUIDE.md).
#
# Requirements (Debian/Ubuntu): postgresql-16, postgresql-16-pgtap, libtap-parser-sourcehandler-pgtap-perl
#
# Usage: scripts/db/db-test.sh [--seed] [--keep] [--no-tests] [--file <test.sql>]...
set -euo pipefail

cd "$(dirname "$0")/../.."

PGVER="${HUMURA_PGVER:-16}"
CLUSTER="${HUMURA_PGCLUSTER:-humura}"
PGPORT="${HUMURA_PGPORT:-54329}"
PGHOST="${HUMURA_PGHOST:-/var/run/postgresql}"
DB="${HUMURA_PGDB:-humura_test}"
SUPER="${HUMURA_PGSUPER:-pgsuper}"

WITH_SEED=0
KEEP=0
RUN_TESTS=1
TEST_FILES=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --seed) WITH_SEED=1 ;;
    --keep) KEEP=1 ;;
    --no-tests) RUN_TESTS=0 ;;
    --file) shift; TEST_FILES+=("$1") ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

su_psql()  { psql -X -q -v ON_ERROR_STOP=1 -h "$PGHOST" -p "$PGPORT" -U "$SUPER" "$@"; }
pg_psql()  { psql -X -q -v ON_ERROR_STOP=1 -h "$PGHOST" -p "$PGPORT" -U postgres "$@"; }

echo "==> cluster ${PGVER}/${CLUSTER} on port ${PGPORT}"
if ! pg_lsclusters -h | awk '{print $1" "$2}' | grep -q "^${PGVER} ${CLUSTER}$"; then
  pg_createcluster "$PGVER" "$CLUSTER" -p "$PGPORT" -- \
    --auth-local=trust --auth-host=trust -U "$SUPER" >/dev/null
fi
if ! pg_lsclusters -h | awk -v v="$PGVER" -v c="$CLUSTER" '$1==v && $2==c {print $4}' | grep -q online; then
  pg_ctlcluster "$PGVER" "$CLUSTER" start
fi
for _ in $(seq 1 50); do
  pg_isready -q -h "$PGHOST" -p "$PGPORT" && break
  sleep 0.2
done
pg_isready -q -h "$PGHOST" -p "$PGPORT" || { echo "postgres did not come up" >&2; exit 1; }

echo "==> fresh database ${DB}"
su_psql -d postgres -f scripts/db/local_bootstrap_roles.sql
su_psql -d postgres -c "drop database if exists ${DB} with (force)"
su_psql -d postgres -c "create database ${DB} owner postgres"
su_psql -d "$DB" -f scripts/db/local_bootstrap_db.sql

echo "==> migrations"
shopt -s nullglob
for f in supabase/migrations/*.sql; do
  printf '    %s\n' "$(basename "$f")"
  pg_psql -1 -d "$DB" -f "$f"
done

echo "==> data audit: the migrations may create reference data only"
# Every row-holding table in public right after the migrations. Only lookup/config data is allowed:
# 6 meat species, 4 delivery zones, 13 app settings - plus the 11 audit_logs rows that the audit
# triggers wrote: 10 for inserting those species and zones, 1 for turning pork on.
# No users, batches, products, slots or orders.
AUDIT="$(pg_psql -d "$DB" -At -c "select coalesce(string_agg(format('%s=%s', relname, n), ', ' order by relname), '') from (
    select c.relname::text as relname,
           (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::int as n
      from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind = 'r') t where n > 0")"
AUTH_USERS="$(pg_psql -d "$DB" -At -c "select count(*) from auth.users")"
AUDIT_OTHER="$(pg_psql -d "$DB" -At -c "select count(*) from public.audit_logs where entity_type not in ('meat_types', 'delivery_zones')")"
echo "    rows in public after migrations: ${AUDIT}; auth.users=${AUTH_USERS}; audit rows about anything else=${AUDIT_OTHER}"
if [[ "$AUDIT" != "app_settings=13, audit_logs=11, delivery_zones=4, meat_types=6" || "$AUTH_USERS" != "0" || "$AUDIT_OTHER" != "0" ]]; then
  echo "FATAL: migrations contain data beyond production reference data" >&2
  echo "       expected: app_settings=13, audit_logs=11 (species + zones only), delivery_zones=4, meat_types=6, auth.users=0" >&2
  exit 1
fi

if [[ "$WITH_SEED" -eq 1 ]]; then
  echo "==> demo seed"
  # 1) fail-closed guard: with the migration default (environment = "production") the seed MUST refuse
  if pg_psql -d "$DB" -f supabase/seed.sql >/dev/null 2>&1; then
    echo "FATAL: supabase/seed.sql ran although app_settings.environment = production" >&2
    exit 1
  fi
  echo "    guard OK: the seed refuses to run while environment = production"
  # 2) this is a throwaway local database, so opt in explicitly, load, then restore the safe default
  pg_psql -d "$DB" -c "update public.app_settings set value = '\"development\"' where key = 'environment'"
  pg_psql -d "$DB" -f supabase/seed.sql
  COUNTS_SQL="select (select count(*) from auth.users) || ' users, ' || (select count(*) from public.slaughter_batches)
    || ' batches, ' || (select count(*) from public.products) || ' products, ' || (select count(*) from public.stock_movements)
    || ' ledger rows, ' || (select count(*) from public.delivery_slots) || ' slots'"
  FIRST="$(pg_psql -d "$DB" -At -c "$COUNTS_SQL")"
  # 3) idempotency: a second run must not add or change anything (no double stock intake)
  pg_psql -d "$DB" -f supabase/seed.sql
  SECOND="$(pg_psql -d "$DB" -At -c "$COUNTS_SQL")"
  echo "    first load : $FIRST"
  echo "    second load: $SECOND"
  [[ "$FIRST" == "$SECOND" ]] || { echo "FATAL: the seed is not idempotent" >&2; exit 1; }
  DRIFT="$(pg_psql -d "$DB" -At -c "select count(*) from public.products p
    where p.available_kg <> coalesce((select sum(delta_available_kg) from public.stock_movements m where m.product_id = p.id), 0)")"
  [[ "$DRIFT" == "0" ]] || { echo "FATAL: seeded stock drifts from the ledger ($DRIFT products)" >&2; exit 1; }
  pg_psql -d "$DB" -c "update public.app_settings set value = '\"production\"' where key = 'environment'"
fi

if [[ "$RUN_TESTS" -eq 1 ]]; then
  echo "==> pgTAP"
  if [[ ${#TEST_FILES[@]} -eq 0 ]]; then
    TEST_FILES=(supabase/tests/*.sql)
  else
    # the helpers define the `tests` schema every other file relies on, so they always load first
    TEST_FILES=(supabase/tests/00000_test_helpers.sql "${TEST_FILES[@]}")
  fi
  LOG="$(mktemp)"
  set +e
  pg_prove --verbose -h "$PGHOST" -p "$PGPORT" -U postgres -d "$DB" --ext .sql "${TEST_FILES[@]}" >"$LOG" 2>&1
  PROVE_STATUS=$?
  set -e
  # on any failure show the full TAP output (with diagnostics) before the summary
  if [[ "$PROVE_STATUS" -ne 0 ]]; then cat "$LOG"; fi
  echo
  bash scripts/db/tap-summary.sh <"$LOG" || PROVE_STATUS=1
  grep -E '^(All tests successful|Result:|Files=)' "$LOG" || true
  rm -f "$LOG"
  if [[ "$PROVE_STATUS" -ne 0 ]]; then
    # the database is left in place on failure so the failing file can be re-run with --file
    echo "==> TESTS FAILED (database ${DB} kept for debugging)" >&2
    exit "$PROVE_STATUS"
  fi
fi

if [[ "$KEEP" -eq 0 && "$RUN_TESTS" -eq 1 ]]; then
  su_psql -d postgres -c "drop database if exists ${DB} with (force)" || true
fi
echo "==> done"
