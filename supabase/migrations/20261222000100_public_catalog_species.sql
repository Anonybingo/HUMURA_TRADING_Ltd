-- =============================================================================
-- 20261222000100_public_catalog_species.sql
-- Phase 2 landing page. The species tabs must follow meat_types.is_active even
-- before any product is listed, so the public preview now returns every active
-- species with its listed cuts (possibly none).
--
-- Still a marketing DTO: retail price and an availability BAND only. No tier
-- prices, exact stock, batch or KYC data. CREATE OR REPLACE keeps the function's
-- existing grants (anon and authenticated may execute it).
-- =============================================================================
create or replace function public.get_public_catalog_preview()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'species', mt.slug,
        'name_en', mt.name_en,
        'name_rw', mt.name_rw,
        'name_fr', mt.name_fr,
        'temp_min_c', mt.default_storage_temp_min_c,
        'temp_max_c', mt.default_storage_temp_max_c,
        'cuts', coalesce((
          select jsonb_agg(row_to_json(c)::jsonb order by c.cut_key)
            from (
              select coalesce(p.cut_zone_key, p.category::text) as cut_key,
                     min(p.name_en) as name_en,
                     min(p.name_rw) as name_rw,
                     min(p.name_fr) as name_fr,
                     min(p.retail_price_rwf) as retail_price_rwf,
                     case when sum(p.available_kg) <= 0 then 'out'
                          when sum(p.available_kg) < 20 then 'low'
                          else 'in_stock' end as availability
                from public.products p
                join public.slaughter_batches b
                  on b.id = p.batch_id and b.status = 'active' and b.expires_at > now()
               where p.meat_type_id = mt.id and p.is_published
               group by coalesce(p.cut_zone_key, p.category::text)
            ) c
        ), '[]'::jsonb)
      )
      order by mt.sort_order, mt.slug
    ),
    '[]'::jsonb)
  from public.meat_types mt
  where mt.is_active
$$;

comment on function public.get_public_catalog_preview() is
  'Intentionally public marketing preview: active species and their listed cuts with retail price and availability band.';
