# Supabase advisor results for the HUMURA database

Read from the hosted HUMURA project (Postgres 17.12) with the security, performance and health advisors:

- run 1: 2026-12-21 07:40 UTC, after migrations 1-11
- run 2: 2026-12-21 23:10 UTC, after migration 12
- run 3: 2026-12-25 06:46 UTC, after migrations 13 (public species list) and 14 (pork on)
- run 4: 2026-12-31 08:45 UTC, after migration 15 (Phase 3 account self-service)

No ERROR-level finding. No finding points at a missing RLS policy, an exposed table, a mutable `search_path` or an
unguarded function.

## Summary

| Advisor                                                                                                                                                                      | Level | Run 1 | Run 2 | Run 3 | Run 4 | Disposition                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ----- | ----- | ----- | ----- | --------------------------------------------- |
| [rls_enabled_no_policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)                                                           | INFO  | 2     | 2     | 2     | 2     | by design                                     |
| [anon_security_definer_function_executable](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)                   | WARN  | 1     | 1     | 1     | 1     | by design                                     |
| [authenticated_security_definer_function_executable](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) | WARN  | 23    | 23    | 23    | 25    | by design                                     |
| [unindexed_foreign_keys](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)                                                         | INFO  | 14    | 0     | 0     | 0     | fixed by migration 12                         |
| [unused_index](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)                                                                             | INFO  | 29    | 40    | 39    | 39    | expected: the database has had no traffic yet |
| [multiple_permissive_policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies)                                             | WARN  | 6     | 6     | 6     | 6     | accepted                                      |
| health                                                                                                                                                                       |       | 0     | 0     | 0     | 0     |                                               |

## Security

### rls_enabled_no_policy (INFO, 2): `counters`, `order_pin_secrets`

Deny-all on purpose. RLS is on, there is no policy, and no API role (service_role included) holds any privilege on
either table. Only SECURITY DEFINER functions owned by `postgres` read or write them. `order_pin_secrets` holds the
salted bcrypt hashes of delivery PINs; keeping them out of every API role means a leaked service key cannot read
them. Migration 12 added a table comment saying so, which the dashboard shows. Guarded by `10_schema_security`
(the only tables without a policy are these two, and no API role has any privilege on them).

### anon_security_definer_function_executable (WARN, 1): `get_public_catalog_preview()`

The one function anonymous visitors may call (guarded by `10_schema_security`: anon can execute exactly this one).
It returns, per species and cut: the three names (en/rw/fr), the lowest **retail** price in RWF, the storage
temperature and a coarse availability flag (`in_stock`, `low` under 20 kg, `out`), for published products in active,
unexpired batches of active species. It does not return wholesale or hospitality prices, exact stock or batch codes.

**Decided (owner, 2026-12):** retail prices stay public on the landing page.

### authenticated_security_definer_function_executable (WARN, 25)

These 25 functions are the application's RPC API, so signed-in users must be able to call them. Each one starts with
its own gate. `_require_role` checks the role first and then requires MFA (aal2) for staff.

| Function                                                                                                        | Who passes the gate                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `approve_client(p_profile_id, p_buyer_tier, p_customer_code, p_qr_key_id, p_qr_signature)`                      | super_admin                                                                                |
| `current_staff_role()`                                                                                          | any signed-in user; returns only the caller's own staff role (used inside RLS policies)    |
| `decide_four_eyes_approval(p_approval_id, p_approve, p_note)`                                                   | super_admin, finance_officer, factory_manager; the approver must differ from the requester |
| `generate_customer_code()`                                                                                      | super_admin                                                                                |
| `get_catalog(p_species, p_handling, p_category)`                                                                | approved clients; prices follow the client's tier                                          |
| `get_public_catalog_preview()`                                                                                  | everyone, anonymous included (see above)                                                   |
| `is_approved_client()`                                                                                          | any signed-in user; returns only the caller's own status (used inside RLS policies)        |
| `issue_delivery_pin(p_order_id)`                                                                                | an approved client, for their own order only                                               |
| `log_stock_adjustment(p_product_id, p_movement_type, p_delta_kg, p_reason)`                                     | super_admin, factory_manager (large write-offs need a second approver)                     |
| `reconcile_stock_ledger()`                                                                                      | super_admin, factory_manager, finance_officer; also service_role for scheduled jobs        |
| `record_batch_intake(p_product_id, p_kg, p_note)`                                                               | super_admin, factory_manager                                                               |
| `record_catch_weight(p_order_item_id, p_actual_kg)`                                                             | super_admin, factory_manager                                                               |
| `register_gate_device(p_label)`                                                                                 | super_admin                                                                                |
| `request_refund(p_payment_id, p_amount_rwf, p_reason)`                                                          | super_admin, finance_officer (second approver required)                                    |
| `request_business_review(p_payload)`                                                                            | an approved client, for their own business (sends it back for review)                      |
| `reserve_order_stock(p_zone_id, p_slot_id, p_delivery_address, p_payment_method, p_items, p_client_request_id)` | approved clients                                                                           |
| `revoke_gate_device(p_device_id)`                                                                               | super_admin                                                                                |
| `set_client_status(p_profile_id, p_action, p_reason)`                                                           | super_admin                                                                                |
| `set_staff_role(p_profile_id, p_role)`                                                                          | super_admin                                                                                |
| `submit_client_onboarding(p_payload)`                                                                           | the signed-in client whose account is incomplete or rejected                               |
| `unlock_delivery_pin(p_order_id, p_note)`                                                                       | super_admin, dispatcher                                                                    |
| `update_my_delivery_details(p_payload)`                                                                         | an approved client, for their own delivery details only                                    |
| `verify_delivery_pin(p_delivery_number, p_pin, p_device_token)`                                                 | gate_officer, dispatcher, super_admin                                                      |
| `verify_gate_code(p_device_token, p_code, p_direction, p_method, p_vehicle_plate, p_note)`                      | gate_officer, super_admin (plus a valid enrolled device token)                             |
| `verify_manual_payment(p_payment_id, p_approve, p_note)`                                                        | super_admin, finance_officer                                                               |

Advisors only see that a function is callable. They do not look inside it. These tests do:

- `10_schema_security` pins the execution surface (anon: exactly one function; no `_*` or `tg_*` function is
  executable by any API role; every SECURITY DEFINER function pins `search_path` to empty).
- `60_rpc_authorization_matrix` calls every exposed RPC that needs a role or an approved account (21 today) with NULL arguments as two different
  signed-in users who have no role and no approved account (one who has not finished onboarding, one awaiting
  approval). Every call must be refused by the function's own gate (`42501` or `28000` with an `HM_*` message) before any
  argument is looked at. A positive control proves the probe flags an RPC that has no gate. A future RPC that forgets
  its gate fails this test.
- Per-feature tests (`20`-`50`) cover the role and MFA matrix for each function.

## Performance

### unindexed_foreign_keys (INFO, 14): fixed by migration 12

All 14 were `ON DELETE NO ACTION`. Migration 12 added a covering index for each (partial where the column is
nullable). For the three composite keys the existing single-column index was replaced by a composite with the same
leading column.

| Foreign key                                        | Index                                                                       |
| -------------------------------------------------- | --------------------------------------------------------------------------- |
| `app_settings.updated_by`                          | `app_settings_updated_by_idx` (partial)                                     |
| `gate_devices.registered_by`                       | `gate_devices_registered_by_idx`                                            |
| `gate_devices.revoked_by`                          | `gate_devices_revoked_by_idx` (partial)                                     |
| `gate_logs.order_id`                               | `gate_logs_order_idx` (partial)                                             |
| `order_items (product_id, batch_id, meat_type_id)` | `order_items_product_batch_idx`, replaces `order_items_product_idx`         |
| `payments.created_by`                              | `payments_created_by_idx` (partial)                                         |
| `payments.verified_by`                             | `payments_verified_by_idx` (partial)                                        |
| `pending_approvals.approved_by`                    | `pending_approvals_approved_by_idx` (partial)                               |
| `pending_approvals.requested_by`                   | `pending_approvals_requested_by_idx`                                        |
| `products (batch_id, meat_type_id)`                | `products_batch_species_idx`, replaces `products_batch_idx`                 |
| `slaughter_batches.created_by`                     | `slaughter_batches_created_by_idx`                                          |
| `stock_movements.actor_id`                         | `stock_movements_actor_idx` (partial)                                       |
| `stock_movements.approved_by`                      | `stock_movements_approved_by_idx` (partial)                                 |
| `stock_movements (product_id, batch_id)`           | `stock_movements_product_batch_idx`, replaces `stock_movements_product_idx` |

`10_schema_security` now fails if any foreign key in `public` lacks an index that starts with its columns in order.

### unused_index (INFO, 39 in runs 3 and 4; 40 in run 2)

Postgres counts index scans since the last statistics reset and the database has had no traffic, so every index shows
as unused. The count rose from 29 to 40 because run 2 also counts the 14 new indexes and no longer counts the 3
replaced ones. Runs 3 and 4 list 39: `products_published_idx` has been used by the public preview since. Do not drop any of them now. Re-check after at least 30 days of real traffic:

```sql
select relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) as size
  from pg_stat_user_indexes
 where schemaname = 'public' and idx_scan = 0
 order by pg_relation_size(indexrelid) desc;
```

The 40: profiles (`profiles_staff_role_idx`, `profiles_status_idx`, `profiles_approved_by_idx`);
gate_devices (`gate_devices_status_idx`, `gate_devices_registered_by_idx`, `gate_devices_revoked_by_idx`);
business_profiles (`business_profiles_zone_idx`); delivery_slots (`delivery_slots_zone_date_idx`);
slaughter_batches (`slaughter_batches_species_status_idx`, `slaughter_batches_created_by_idx`);
products (`products_species_idx`, `products_published_idx`, `products_batch_species_idx`);
orders (`orders_client_idx`, `orders_status_idx`, `orders_slot_idx`, `orders_zone_idx`);
order_items (`order_items_order_idx`, `order_items_product_batch_idx`);
payments (`payments_order_idx`, `payments_open_idx`, `payments_created_by_idx`, `payments_verified_by_idx`);
pending_approvals (`pending_approvals_open_idx`, `pending_approvals_entity_idx`, `pending_approvals_approved_by_idx`, `pending_approvals_requested_by_idx`);
stock_movements (`stock_movements_order_idx`, `stock_movements_batch_idx`, `stock_movements_product_batch_idx`, `stock_movements_actor_idx`, `stock_movements_approved_by_idx`);
gate_logs (`gate_logs_client_idx`, `gate_logs_device_idx`, `gate_logs_scanned_by_idx`, `gate_logs_order_idx`);
audit_logs (`audit_logs_entity_idx`, `audit_logs_actor_idx`);
notifications (`notifications_user_idx`); app_settings (`app_settings_updated_by_idx`).

### multiple_permissive_policies (WARN, 6): accepted

`business_profiles` (`_select_own`, `_select_staff`), `gate_logs` (`_select_admin`, `_select_own_scans`),
`order_items` (`_select_own`, `_select_staff`), `orders` (`_select_own`, `_select_staff`),
`payments` (`_select_finance`, `_select_own`), `profiles` (`_select_own`, `_select_staff`).

PostgreSQL combines permissive policies for the same command with OR, so one merged policy would produce the same
predicate and the same plan. The policies stay separate so that "what a client sees" and "what staff see" can be read
and audited on their own. If you want the advisor at zero anyway, merge each pair into one policy in a new migration
and update the tests that name the policies.

## Health

No findings in any run.

## Re-run

Run 4 covers the Phase 3 change. Re-run all three after Phase 5 (payments and factory operations), and again after
the first 30 days of production traffic.
