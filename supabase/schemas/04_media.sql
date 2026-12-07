-- GIAI ĐOẠN MEDIA: avatar và ảnh nền phòng.
-- Yêu cầu: đã chạy 02_profiles.sql và 03_rooms.sql.

alter table public.profiles
  add column if not exists avatar_url text;

alter table public.rooms
  add column if not exists cover_url text;

grant select, insert, update on public.profiles to authenticated;
grant select, insert on public.rooms to authenticated;
grant update (is_live, cover_url) on public.rooms to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('room-covers', 'room-covers', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read avatars" on storage.objects;
create policy "Public read avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Users upload own avatar" on storage.objects;
create policy "Users upload own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users update own avatar" on storage.objects;
create policy "Users update own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Public read room covers" on storage.objects;
create policy "Public read room covers"
  on storage.objects for select
  using (bucket_id = 'room-covers');

drop policy if exists "Hosts upload room cover" on storage.objects;
create policy "Hosts upload room cover"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'room-covers'
    and exists (
      select 1
      from public.rooms
      where public.rooms.id::text = (storage.foldername(name))[1]
        and public.rooms.host_id = (select auth.uid())
    )
  );

drop policy if exists "Hosts update room cover" on storage.objects;
create policy "Hosts update room cover"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'room-covers'
    and exists (
      select 1
      from public.rooms
      where public.rooms.id::text = (storage.foldername(name))[1]
        and public.rooms.host_id = (select auth.uid())
    )
  )
  with check (
    bucket_id = 'room-covers'
    and exists (
      select 1
      from public.rooms
      where public.rooms.id::text = (storage.foldername(name))[1]
        and public.rooms.host_id = (select auth.uid())
    )
  );
