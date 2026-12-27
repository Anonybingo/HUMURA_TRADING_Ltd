-- =============================================================================
-- 20261225000100_enable_pork.sql
-- HUMURA sells pork (owner decision, 2026-12). Rabbit stays inactive.
-- Pork is already non_halal with its own segregation group: its batches must be
-- marked non_halal (tg_batch_handling_check), and a cart mixing it with halal
-- product follows the setting segregation.mixed_cart_policy.
-- =============================================================================
update public.meat_types set is_active = true where slug = 'pork';
