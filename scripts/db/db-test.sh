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

if [[ "$WITH_SEED" -eq 1 ]]; then
  echo "==> demo seed"
  pg_psql -d "$DB" -f supabase/seed.sql
fi

if [[ "$RUN_TESTS" -eq 1 ]]; then
  echo "==> pgTAP"
  if [[ ${#TEST_FILES[@]} -eq 0 ]]; then
    TEST_FILES=(supabase/tests/*.sql)
  else
    # the helpers define the `tests` schema every other file relies on, so they always load first
    TEST_FILES=(supabase/tests/00000_test_helpers.sql "${TEST_FILES[@]}")
  fi
  pg_prove -h "$PGHOST" -p "$PGPORT" -U postgres -d "$DB" --ext .sql "${TEST_FILES[@]}"
fi

if [[ "$KEEP" -eq 0 && "$RUN_TESTS" -eq 1 ]]; then
  su_psql -d postgres -c "drop database if exists ${DB} with (force)" || true
fi
echo "==> done"
