-- =============================================================================
-- 20261219000600_storage.sql
-- Buckets + storage.objects RLS.
--   avatars   private  WebP only, <= 256 KB   (server re-encodes; path <uid>/<uuid>.webp)
--   documents private  PDF/JPEG/PNG, <= 5 MB  (RDB/RCA certs, licences, bank receipts)
--   products  public   WebP only, <= 1 MB     (marketing images)
-- SVG is not in any allow-list (stored-XSS). Clients get NO write policy at all:
-- uploads go through server route handlers that check real magic bytes, re-encode
-- images, randomise the object name and then write with the server key.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars',   'avatars',   false, 262144,  array['image/webp']),
  ('documents', 'documents', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']),
  ('products',  'products',  true,  1048576, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Owners read their own folder (<uid>/...).
create policy humura_avatars_read_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);
create policy humura_documents_read_own on storage.objects for select to authenticated
  using (bucket_id = 'documents' and split_part(name, '/', 1) = (select auth.uid())::text);

-- Staff who legitimately need to see them (signed URLs are minted server-side).
create policy humura_avatars_read_staff on storage.objects for select to authenticated
  using (bucket_id = 'avatars'
         and (select public.has_any_role(array['super_admin', 'gate_officer']::public.app_role[])));
create policy humura_documents_read_staff on storage.objects for select to authenticated
  using (bucket_id = 'documents'
         and (select public.has_any_role(array['super_admin', 'finance_officer']::public.app_role[])));

-- Staff need TOTP (aal2) for these buckets as well.
create policy humura_buckets_staff_requires_aal2 on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('avatars', 'documents', 'products')
         or (select public.current_staff_role()) is null
         or (select public.is_aal2()));
