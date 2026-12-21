#!/usr/bin/env bash
# Applied migrations are immutable.
#
# supabase/migrations.sha256 holds the SHA-256 of every migration file that has been applied to the
# hosted project. This script fails when one of them was edited or deleted, because the hosted
# database would then no longer match the repository. A migration that is not listed yet only
# prints a note: apply it to the hosted project first, then record it.
#
#   bash scripts/db/check-migration-checksums.sh          verify
#   bash scripts/db/check-migration-checksums.sh --add    record the migration files that are not listed yet
#                                                         (never re-hashes a listed file, so it cannot bless an edit)
#
# The migration files must have LF line endings (see .gitattributes), otherwise the hashes differ on Windows.
set -euo pipefail
cd "$(dirname "$0")/../.."
LIST=supabase/migrations.sha256

is_listed() { awk -v f="$1" '$2 == f { found = 1 } END { exit !found }' "$LIST"; }

if [[ "${1:-}" == "--add" ]]; then
  touch "$LIST"
  for f in supabase/migrations/*.sql; do
    is_listed "$f" || sha256sum "$f" >> "$LIST"
  done
  sort -k2 -o "$LIST" "$LIST"
  echo "recorded: $(wc -l < "$LIST") migrations are listed in $LIST"
  exit 0
fi

[[ -f "$LIST" ]] || { echo "FATAL: $LIST is missing" >&2; exit 1; }

if ! sha256sum --check --strict --quiet "$LIST"; then
  echo "FATAL: an applied migration was edited or deleted. Never edit an applied migration; add a new forward migration instead." >&2
  exit 1
fi

for f in supabase/migrations/*.sql; do
  is_listed "$f" || echo "NOTE: $f is not recorded yet. Apply it to the hosted project, then run: bash scripts/db/check-migration-checksums.sh --add"
done
echo "migration checksums OK ($(wc -l < "$LIST") applied migrations unchanged)"
