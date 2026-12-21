#!/usr/bin/env bash
# Loads the DEMO seed (supabase/seed.sql) into a LOCAL database only.
#
#   scripts/db/seed-local.sh [postgres-url]
#   default URL: $SUPABASE_LOCAL_DB_URL or the Supabase CLI local stack,
#                postgresql://postgres:postgres@127.0.0.1:54322/postgres
#
# Safety: refuses any host that is not loopback. The migrations default
# app_settings.environment to "production" (fail closed); this script is the ONLY thing that
# flips it to "development", and only after the host check. supabase/seed.sql re-checks the flag.
# Never point this at a hosted Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."

URL="${1:-${SUPABASE_LOCAL_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}}"

LOOPBACK_URL='^postgres(ql)?://([^@/]*@)?(\[::1\]|127\.0\.0\.1|localhost)(:[0-9]+)?(/|\?|$)'
# libpq lets ?host= / ?hostaddr= / ?service= override the host in the URL, so those are refused too
if [[ ! "$URL" =~ $LOOPBACK_URL || "$URL" == *host=* || "$URL" == *hostaddr=* || "$URL" == *service=* ]]; then
  echo "refused: $0 only loads demo data into a loopback database (127.0.0.1, localhost or ::1)." >&2
  echo "         Demo data must never reach a hosted or production project." >&2
  exit 2
fi

psql "$URL" -X -q -v ON_ERROR_STOP=1 \
  -c "update public.app_settings set value = '\"development\"' where key = 'environment'"
psql "$URL" -X -q -v ON_ERROR_STOP=1 -f supabase/seed.sql
echo "demo seed loaded into the local database (environment flag = development)"
