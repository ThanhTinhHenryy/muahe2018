-- GIAI ĐOẠN 3: Phòng live.
-- Yêu cầu: đã chạy supabase/schemas/02_profiles.sql trước đó.
-- Chạy file này trong Supabase Dashboard > SQL Editor để bật tạo/xem/kết thúc phòng.

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 60),
  description text not null default '' check (char_length(description) <= 240),
  is_live boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists rooms_live_created_at_idx
  on public.rooms (created_at desc)
  where is_live = true;

alter table public.rooms enable row level security;
grant select, insert on public.rooms to authenticated;
grant update (is_live) on public.rooms to authenticated;
grant select, insert, update, delete on public.rooms to service_role;

drop policy if exists "Authenticated users can read live rooms" on public.rooms;
create policy "Authenticated users can read live rooms"
  on public.rooms for select
  to authenticated
  using (is_live = true or host_id = (select auth.uid()));

drop policy if exists "Users can create rooms as themselves" on public.rooms;
create policy "Users can create rooms as themselves"
  on public.rooms for insert
  to authenticated
  with check (host_id = (select auth.uid()));

drop policy if exists "Hosts can update their own rooms" on public.rooms;
create policy "Hosts can update their own rooms"
  on public.rooms for update
  to authenticated
  using (host_id = (select auth.uid()))
  with check (host_id = (select auth.uid()));
