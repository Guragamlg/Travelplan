-- Dedicated project only. Family events require Supabase Auth and explicit room membership.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.longway_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_hash text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.longway_members (
  room_id uuid not null references public.longway_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create table if not exists public.longway_events (
  room_id uuid not null references public.longway_rooms(id) on delete cascade,
  id text not null check (length(id) between 5 and 100),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and length(payload::text) <= 8000 and payload->>'id' = id),
  created_at timestamptz not null default now(),
  primary key (room_id, id)
);
create index if not exists longway_events_room_created_idx on public.longway_events(room_id, created_at);
alter table public.longway_rooms enable row level security;
alter table public.longway_members enable row level security;
alter table public.longway_events enable row level security;
revoke all on public.longway_rooms, public.longway_members, public.longway_events from public, anon, authenticated;
grant select on public.longway_rooms, public.longway_members to authenticated;
grant select, insert on public.longway_events to authenticated;

create or replace function public.longway_is_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.longway_members where room_id = p_room_id and user_id = auth.uid());
$$;
revoke all on function public.longway_is_member(uuid) from public, anon;
grant execute on function public.longway_is_member(uuid) to authenticated;

create policy "members can view their rooms" on public.longway_rooms for select to authenticated using (public.longway_is_member(id));
create policy "members can view their own membership" on public.longway_members for select to authenticated using (user_id = auth.uid());
create policy "members can read room events" on public.longway_events for select to authenticated using (public.longway_is_member(room_id));
create policy "members can add room events" on public.longway_events for insert to authenticated with check (public.longway_is_member(room_id));

create or replace function public.longway_create_room(p_invite_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_room uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(p_invite_code) < 16 or length(p_invite_code) > 128 then raise exception 'Invalid invite code'; end if;
  insert into public.longway_rooms(owner_id, invite_hash) values (auth.uid(), extensions.crypt(p_invite_code, extensions.gen_salt('bf'))) returning id into new_room;
  insert into public.longway_members(room_id, user_id) values (new_room, auth.uid());
  return new_room;
end $$;
create or replace function public.longway_join_room(p_invite_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare found_room uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(p_invite_code) < 16 or length(p_invite_code) > 128 then raise exception 'Invalid invite code'; end if;
  select id into found_room from public.longway_rooms where extensions.crypt(p_invite_code, invite_hash) = invite_hash limit 1;
  if found_room is null then raise exception 'Invite code not found'; end if;
  insert into public.longway_members(room_id,user_id) values (found_room,auth.uid()) on conflict do nothing;
  return found_room;
end $$;
-- The owner can replace a lost or exposed invitation without changing membership.
create or replace function public.longway_rotate_invite(p_room_id uuid, p_invite_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(p_invite_code) < 16 or length(p_invite_code) > 128 then raise exception 'Invalid invite code'; end if;
  update public.longway_rooms set invite_hash = extensions.crypt(p_invite_code, extensions.gen_salt('bf'))
    where id = p_room_id and owner_id = auth.uid();
  if not found then raise exception 'Only the room owner can replace the invite'; end if;
end $$;
revoke all on function public.longway_create_room(text), public.longway_join_room(text), public.longway_rotate_invite(uuid,text) from public, anon;
grant execute on function public.longway_create_room(text), public.longway_join_room(text), public.longway_rotate_invite(uuid,text) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='longway_events') then
    alter publication supabase_realtime add table public.longway_events;
  end if;
end $$;
