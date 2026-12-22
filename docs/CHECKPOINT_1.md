# Checkpoint 1: hardened database layer

Checkpoint date: 2026-12-22. Phase 1 is **not finished**: this checkpoint is the database half (schema, security,
RPCs, tests, hosted deployment). The Next.js scaffold now ships with it: see [PHASE_1.md](PHASE_1.md).

## What is in the repository

| Path                                                                                                                                                           | What it is                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `supabase/migrations/`                                                                                                                                         | 12 forward-only migrations, all applied to the hosted project (table below)                                                                                                                                                    |
| `supabase/migrations.sha256`                                                                                                                                   | SHA-256 of every applied migration; CI fails if one is edited or deleted                                                                                                                                                       |
| `supabase/tests/`                                                                                                                                              | pgTAP suite: 9 files, 357 assertions                                                                                                                                                                                           |
| `supabase/seed.sql`                                                                                                                                            | Demo data: 9 users, 4 batches, 16 products, 16 stock-ledger rows, 30 delivery slots. Refuses to run unless `app_settings.environment` is `"development"`. **Never loaded on the hosted project**                               |
| `scripts/db/`                                                                                                                                                  | `db-test.sh` (throwaway PostgreSQL 16 plus pgTAP), `seed-local.sh`, `tap-summary.sh`, `check-migration-checksums.sh`, and `local_bootstrap_*.sql` (a small emulation of the Supabase roles and schemas the migrations rely on) |
| `.github/workflows/db-tests.yml`                                                                                                                               | Runs the checks on every push and pull request. **Never run on GitHub yet**                                                                                                                                                    |
| `.gitattributes`, `.gitignore`                                                                                                                                 | LF endings for scripts and SQL; secrets, key files, dumps and build output ignored                                                                                                                                             |
| `docs/`                                                                                                                                                        | this file, `GIT_AND_CI_NOTES.md`, `DB_ADVISORS.md`                                                                                                                                                                             |
| `package.json`, `tsconfig.json`, `postcss.config.mjs`, `components.json`, `vitest.config.ts`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, `.nvmrc` | **Unverified drafts** from 2026-12-19. Nothing has been installed or built from them and the dependency versions in `package.json` have not been checked                                                                       |

## Not in this checkpoint (delivered next)

`next.config.ts` (security headers), `src/proxy.ts` (nonce CSP), the Serwist service worker, `.env.example`,
`messages/en.json`, `messages/rw.json`, `messages/fr.json`, the design system and guarded pages, the ESLint rules,
`README.md` and the other Phase 6 documents.

## Migrations

| #   | File                                              | What it adds                                                                                                                                                                                                                      |
| --- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `20261219000100_foundation`                       | `counters`, 23 enums, helper functions (updated-at and immutability triggers, running counters, random strings and PINs, constant-time compare); closes Supabase's default grants on new functions and tables                     |
| 2   | `20261219000200_identity_access`                  | `profiles`, `business_profiles`, `app_settings` (13 production settings, including the fail-closed `environment` flag), `gate_devices`; role and MFA helpers; RLS, column grants, aal2 restrictive policies; the new-user trigger |
| 3   | `20261219000300_catalog`                          | `meat_types`, `slaughter_batches`, `products`, `delivery_zones`, `delivery_slots`                                                                                                                                                 |
| 4   | `20261219000400_orders_payments`                  | `orders`, `order_items`, `order_pin_secrets`, `payments`, `payment_events`, `pending_approvals`                                                                                                                                   |
| 5   | `20261219000500_ledgers_audit`                    | `stock_movements`, `audit_logs`, `gate_logs`, `notifications`; immutable ledgers, the stock-apply trigger and the audit triggers                                                                                                  |
| 6   | `20261219000600_storage`                          | private `avatars` (256 KB) and `documents` (5 MB) buckets, public `products` bucket (1 MB), storage policies                                                                                                                      |
| 7   | `20261219000700_rpc_identity`                     | onboarding, approval with signed pass, client status, staff roles, gate devices                                                                                                                                                   |
| 8   | `20261219000800_rpc_inventory_orders`             | catalog RPCs, batch intake, checkout and reservation, payments, refunds, four-eyes approvals, catch weight, ledger reconcile                                                                                                      |
| 9   | `20261219000900_rpc_pin_gate`                     | delivery PIN lifecycle and gate verification                                                                                                                                                                                      |
| 10  | `20261219001000_reference_data`                   | 6 species and 4 delivery zones (production lookup data only)                                                                                                                                                                      |
| 11  | `20261219001100_schedule_reservation_release`     | pg_cron job (every minute) that releases expired stock holds                                                                                                                                                                      |
| 12  | `20261219001200_fk_indexes_and_cron_housekeeping` | 14 foreign-key indexes, daily cleanup of pg_cron run history, table comments                                                                                                                                                      |

## Tests

| File                          | Assertions | Covers                                                                                                        |
| ----------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------- |
| `00000_test_helpers`          | 1          | fixture users for every role, JWT impersonation helpers                                                       |
| `10_schema_security`          | 34         | RLS coverage, grants, definer hardening, execution surface, immutability, foreign-key index coverage          |
| `15_plpgsql_check`            | 4          | static analysis of every PL/pgSQL function and trigger function                                               |
| `20_identity_rls`             | 48         | role by MFA matrix, column grants, forged JWT claims, notifications, private storage                          |
| `30_onboarding_approval`      | 57         | onboarding validation, approval with signed pass, reject/suspend/reactivate, staff roles, gate devices        |
| `40_catalog_checkout`         | 55         | stock ledger, tier-priced catalog, checkout, idempotency, slots, mixed halal carts, reservation expiry        |
| `45_payments_four_eyes`       | 55         | payment webhook (exactly once), catch weight, manual transfers, refunds, write-offs with four-eyes, reconcile |
| `50_gate_pin`                 | 99         | gate verdicts, device enrolment and revocation, delivery PIN lifecycle and lockout, deny-all PIN table        |
| `60_rpc_authorization_matrix` | 4          | every RPC refuses a signed-in user without a role or approved account                                         |
| **Total**                     | **357**    |                                                                                                               |

Run them on Ubuntu or WSL2 (the script creates a throwaway cluster on port 54329):

```bash
sudo apt-get install -y postgresql-16 postgresql-16-pgtap postgresql-16-plpgsql-check libtap-parser-sourcehandler-pgtap-perl
sudo bash scripts/db/db-test.sh            # migrations, data audit, pgTAP
sudo bash scripts/db/db-test.sh --seed     # the same, plus the demo seed (idempotent, guarded)
bash scripts/db/check-migration-checksums.sh
```

## Verification record (2026-12-21 and 2026-12-22)

- **Local:** 357 of 357 pass on a clean database and on a database with the demo seed loaded.
- **Hosted project:** organization HUMURA TRADING Ltd, project "Anonybingo's Project" (ref `jgpxttrlrwmhqnfmlveu`,
  eu-west-3, Postgres 17.12). Before the first migration it was empty: no tables, functions, enums, users or storage
  objects, no migration history, only the default extensions.
- **Applied:** all 12 migrations. The stored text of each is byte-identical to its file (MD5 and byte count compared
  for 12 of 12), and the history versions equal the filename timestamps. No demo data was loaded.
- **Fingerprint:** local and hosted were compared in 21 categories (relations, columns, comments, constraints, indexes,
  60 policies, triggers including the `auth.users` ones, 54 functions with bodies, owners and settings, EXECUTE
  grants, table, column and sequence privileges, enums, the Realtime publication, storage buckets, reference rows,
  audit rows, row counts). All 21 were identical after migrations 1-11 and again after migration 12. Expected
  differences: pg_cron jobs exist only on hosted, and hosted has Supabase's own default privileges on the `storage` schema.
- **Scheduled job:** `humura-release-expired-reservations` is active on hosted (427 of 427 runs succeeded when
  checked). `humura-prune-cron-history` runs daily at 03:17 UTC; its exact statement was run once by hand with the
  same role and deleted 0 rows.
- **Advisors:** see `DB_ADVISORS.md`.

## Changing the database from here on

1. Add a new migration file (never edit an applied one) and a test for it.
2. `sudo bash scripts/db/db-test.sh` and `sudo bash scripts/db/db-test.sh --seed` must pass.
3. Apply it to the hosted project, then run `bash scripts/db/check-migration-checksums.sh --add` and commit.
