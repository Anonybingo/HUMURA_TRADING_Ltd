#!/usr/bin/env bash
# Reads `pg_prove --verbose` output on stdin and prints one line per test file:
# planned / passed / failed. Exits 1 when any test failed or a plan was not met.
#   pg_prove --verbose ... | scripts/db/tap-summary.sh
set -euo pipefail

awk '
  function flush() {
    if (file == "") return
    status = (bad == 0 && plan == ok) ? "" : "   <-- CHECK"
    if (status != "") failed_files++
    printf "%-44s %8d %7d %7d%s\n", file, plan, ok, bad, status
    tplan += plan; tok += ok; tbad += bad
    file = ""
  }
  /^supabase\/tests\/[^ ]*\.sql \.+ *$/ { flush(); file = $1; plan = 0; ok = 0; bad = 0; next }
  /^1\.\.[0-9]+/                       { plan = substr($0, 4) + 0; next }
  /^ok [0-9]+/                         { ok++; next }
  /^not ok [0-9]+/                     { bad++; next }
  BEGIN { printf "%-44s %8s %7s %7s\n", "test file", "planned", "passed", "failed" }
  END {
    flush()
    printf "%-44s %8d %7d %7d\n", "TOTAL", tplan, tok, tbad
    exit (tbad > 0 || failed_files > 0) ? 1 : 0
  }
'
