-- Extra live-room features: likes, chat moderation, room managers, notices and image messages.
-- Run after 02_profiles.sql, 03_rooms.sql, 04_media.sql and 06_chat.sql.

alter table public.rooms
  add column if not exists like_count integer not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'rooms_like_count_nonnegative'
      and conrelid = 'public.rooms'::regclass
  ) then
    alter table public.rooms
      add constraint rooms_like_count_nonnegative check (like_count >= 0);
  end if;
end $$;

revoke update on public.rooms from authenticated;
grant update (is_live, cover_url) on public.rooms to authenticated;
grant select, update, delete on public.profiles to service_role;
grant select, insert, update, delete on public.rooms to service_role;

create table if not exists public.room_likes (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

alter table public.room_likes enable row level security;
grant select, insert on public.room_likes to authenticated;
grant all on public.room_likes to service_role;

drop policy if exists "Users can read their own room likes" on public.room_likes;
create policy "Users can read their own room likes"
  on public.room_likes for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can like live rooms once" on public.room_likes;
create policy "Users can like live rooms once"
  on public.room_likes for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.rooms
      where public.rooms.id = room_likes.room_id
        and public.rooms.is_live = true
    )
  );

create or replace function public.update_room_like_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.rooms
    set like_count = like_count + 1
    where id = new.room_id;
    return new;
  end if;

  update public.rooms
  set like_count = greatest(like_count - 1, 0)
  where id = old.room_id;
  return old;
end;
$$;

revoke all on function public.update_room_like_count() from public, anon, authenticated;

drop trigger if exists update_room_like_count on public.room_likes;
create trigger update_room_like_count
  after insert or delete on public.room_likes
  for each row execute function public.update_room_like_count();

create table if not exists public.room_moderators (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  granted_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

alter table public.room_moderators enable row level security;
grant select, insert, delete on public.room_moderators to authenticated;
grant all on public.room_moderators to service_role;

drop policy if exists "Room participants can read moderators" on public.room_moderators;
create policy "Room participants can read moderators"
  on public.room_moderators for select
  to authenticated
  using (
    exists (
      select 1
      from public.rooms
      where public.rooms.id = room_moderators.room_id
        and public.rooms.is_live = true
    )
  );

drop policy if exists "Room hosts can assign moderators" on public.room_moderators;
create policy "Room hosts can assign moderators"
  on public.room_moderators for insert
  to authenticated
  with check (
    granted_by = (select auth.uid())
    and user_id <> (select auth.uid())
    and exists (
      select 1
      from public.rooms
      where public.rooms.id = room_moderators.room_id
        and public.rooms.host_id = (select auth.uid())
        and public.rooms.is_live = true
    )
  );

drop policy if exists "Room hosts can remove moderators" on public.room_moderators;
create policy "Room hosts can remove moderators"
  on public.room_moderators for delete
  to authenticated
  using (
    exists (
      select 1
      from public.rooms
      where public.rooms.id = room_moderators.room_id
        and public.rooms.host_id = (select auth.uid())
        and public.rooms.is_live = true
    )
  );

create table if not exists public.room_chat_bans (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  banned_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

alter table public.room_chat_bans enable row level security;
grant select, insert, delete on public.room_chat_bans to authenticated;
grant all on public.room_chat_bans to service_role;

drop policy if exists "Users and room hosts can read chat bans" on public.room_chat_bans;
create policy "Users and room hosts can read chat bans"
  on public.room_chat_bans for select
  to authenticated
  using (
    exists (
      select 1
      from public.rooms
      where public.rooms.id = room_chat_bans.room_id
        and public.rooms.is_live = true
        and (
          room_chat_bans.user_id = (select auth.uid())
          or public.rooms.host_id = (select auth.uid())
          or exists (
            select 1
            from public.room_moderators
            where public.room_moderators.room_id = room_chat_bans.room_id
              and public.room_moderators.user_id = (select auth.uid())
          )
        )
    )
  );

drop policy if exists "Room hosts can ban chat users" on public.room_chat_bans;
create policy "Room hosts can ban chat users"
  on public.room_chat_bans for insert
  to authenticated
  with check (
    banned_by = (select auth.uid())
    and user_id <> (select auth.uid())
    and not exists (
      select 1
      from public.rooms
      where public.rooms.id = room_chat_bans.room_id
        and public.rooms.host_id = room_chat_bans.user_id
    )
    and exists (
      select 1
      from public.rooms
      where public.rooms.id = room_chat_bans.room_id
        and public.rooms.is_live = true
        and (
          public.rooms.host_id = (select auth.uid())
          or exists (
            select 1
            from public.room_moderators
            where public.room_moderators.room_id = room_chat_bans.room_id
              and public.room_moderators.user_id = (select auth.uid())
          )
        )
    )
  );

drop policy if exists "Room hosts can unban chat users" on public.room_chat_bans;
create policy "Room hosts can unban chat users"
  on public.room_chat_bans for delete
  to authenticated
  using (
    exists (
      select 1
      from public.rooms
      where public.rooms.id = room_chat_bans.room_id
        and public.rooms.is_live = true
        and room_chat_bans.user_id <> public.rooms.host_id
        and (
          public.rooms.host_id = (select auth.uid())
          or exists (
            select 1
            from public.room_moderators
            where public.room_moderators.room_id = room_chat_bans.room_id
              and public.room_moderators.user_id = (select auth.uid())
          )
        )
    )
  );

create table if not exists public.room_events (
  id bigint generated by default as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  event_type text not null check (
    event_type in (
      'chat_banned',
      'chat_unbanned',
      'kicked',
      'manager_added',
      'manager_removed',
      'mic_up',
      'mic_down'
    )
  ),
  actor_id uuid references auth.users (id) on delete set null,
  actor_name text not null,
  target_id uuid references auth.users (id) on delete set null,
  target_name text not null,
  created_at timestamptz not null default now()
);

alter table public.room_events
  drop constraint if exists room_events_event_type_check;

alter table public.room_events
  add constraint room_events_event_type_check check (
    event_type in (
      'chat_banned',
      'chat_unbanned',
      'kicked',
      'manager_added',
      'manager_removed',
      'mic_up',
      'mic_down'
    )
  );

create index if not exists room_events_room_created_idx
  on public.room_events (room_id, created_at desc);

alter table public.room_events enable row level security;
grant select on public.room_events to authenticated;
grant all on public.room_events to service_role;

drop policy if exists "Room participants can read room events" on public.room_events;
create policy "Room participants can read room events"
  on public.room_events for select
  to authenticated
  using (
    exists (
      select 1
      from public.rooms
      where public.rooms.id = room_events.room_id
        and public.rooms.is_live = true
    )
  );

alter table public.room_messages
  add column if not exists image_path text;

alter table public.room_messages
  alter column content set default '';

alter table public.room_messages
  drop constraint if exists room_messages_content_check;

alter table public.room_messages
  add constraint room_messages_content_check
  check (
    char_length(content) <= 500
    and (char_length(btrim(content)) > 0 or image_path is not null)
  );

alter table public.room_messages
  drop constraint if exists room_messages_image_path_check;

alter table public.room_messages
  add constraint room_messages_image_path_check
  check (
    image_path is null
    or (
      split_part(image_path, '/', 1) = room_id::text
      and split_part(image_path, '/', 2) = user_id::text
    )
  );

grant select, insert, delete on public.room_messages to authenticated;
grant all on public.room_messages to service_role;

drop policy if exists "Users can send own messages to live rooms" on public.room_messages;
create policy "Users can send own messages to live rooms"
  on public.room_messages for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.rooms
      where public.rooms.id = room_messages.room_id
        and public.rooms.is_live = true
    )
    and not exists (
      select 1
      from public.room_chat_bans
      where room_chat_bans.room_id = room_messages.room_id
        and room_chat_bans.user_id = (select auth.uid())
    )
  );

drop policy if exists "Room hosts can delete chat messages" on public.room_messages;
create policy "Room hosts can delete chat messages"
  on public.room_messages for delete
  to authenticated
  using (
    exists (
      select 1
      from public.rooms
      where public.rooms.id = room_messages.room_id
        and public.rooms.host_id = (select auth.uid())
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'room-chat-images',
  'room-chat-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read room chat images" on storage.objects;
create policy "Public read room chat images"
  on storage.objects for select
  using (bucket_id = 'room-chat-images');

drop policy if exists "Users upload room chat images" on storage.objects;
create policy "Users upload room chat images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'room-chat-images'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (
      select 1
      from public.rooms
      where public.rooms.id::text = (storage.foldername(name))[1]
        and public.rooms.is_live = true
    )
    and not exists (
      select 1
      from public.room_chat_bans
      where public.room_chat_bans.room_id::text = (storage.foldername(name))[1]
        and public.room_chat_bans.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users and room hosts can delete room chat images" on storage.objects;
create policy "Users and room hosts can delete room chat images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'room-chat-images'
    and (
      (storage.foldername(name))[2] = (select auth.uid())::text
      or exists (
        select 1
        from public.rooms
        where public.rooms.id::text = (storage.foldername(name))[1]
          and public.rooms.host_id = (select auth.uid())
      )
    )
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'room_chat_bans'
  ) then
    alter publication supabase_realtime add table public.room_chat_bans;
  end if;
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'room_moderators'
  ) then
    alter publication supabase_realtime add table public.room_moderators;
  end if;
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'room_events'
  ) then
    alter publication supabase_realtime add table public.room_events;
  end if;
end $$;
