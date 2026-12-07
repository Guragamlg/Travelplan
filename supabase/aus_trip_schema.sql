-- The Long Way: isolated family tables and a small shared rate limiter.
-- Apply once to the authorised project. This migration fails on name collisions.
-- It changes no pre-existing table or Auth setting. Only the six family tables
-- are added to the existing Realtime publication; rate-limit tables stay private.
-- A private server key AND the family capability are required by RLS. The server
-- key also authorises the limiter, so public PostgREST calls cannot bypass API
-- validation and quotas. Keys themselves must never be committed or put in URLs.
-- Realtime Postgres Changes cannot carry these private request headers. The app
-- uses Broadcast for content-free hints and authenticated polling for the data.

begin;

create table public.aus_trip_itinerary (
  room_id text not null check (room_id ~ '^[0-9a-f]{64}$'),
  id text not null check (length(id) between 5 and 100),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and length(payload::text) <= 8000
    and payload ? 'id' and payload ? 'kind' and payload->>'id' = id and payload->>'kind' in ('place','note','base_day')
  ),
  created_at timestamptz not null default now(),
  primary key (room_id, id)
);
create table public.aus_trip_members (
  room_id text not null check (room_id ~ '^[0-9a-f]{64}$'),
  id text not null check (length(id) between 5 and 100),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and length(payload::text) <= 8000
    and payload ? 'id' and payload ? 'kind' and payload->>'id' = id and payload->>'kind' in ('member')
  ),
  created_at timestamptz not null default now(),
  primary key (room_id, id)
);
create table public.aus_trip_messages (
  room_id text not null check (room_id ~ '^[0-9a-f]{64}$'),
  id text not null check (length(id) between 5 and 100),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and length(payload::text) <= 8000
    and payload ? 'id' and payload ? 'kind' and payload->>'id' = id and payload->>'kind' in ('ping')
  ),
  created_at timestamptz not null default now(),
  primary key (room_id, id)
);
create table public.aus_trip_expenses (
  room_id text not null check (room_id ~ '^[0-9a-f]{64}$'),
  id text not null check (length(id) between 5 and 100),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and length(payload::text) <= 8000
    and payload ? 'id' and payload ? 'kind' and payload->>'id' = id and payload->>'kind' in ('expense')
  ),
  created_at timestamptz not null default now(),
  primary key (room_id, id)
);
create table public.aus_trip_checklists (
  room_id text not null check (room_id ~ '^[0-9a-f]{64}$'),
  id text not null check (length(id) between 5 and 100),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and length(payload::text) <= 8000
    and payload ? 'id' and payload ? 'kind' and payload->>'id' = id and payload->>'kind' in ('checklist')
  ),
  created_at timestamptz not null default now(),
  primary key (room_id, id)
);
create table public.aus_trip_push_subscriptions (
  room_id text not null check (room_id ~ '^[0-9a-f]{64}$'),
  id text not null check (id ~ '^[0-9a-f]{64}$'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and length(payload::text) <= 4096),
  created_at timestamptz not null default now(),
  primary key (room_id, id)
);

-- Secrets are provisioned as fingerprints only, after this schema is applied.
-- Neither the raw secret nor unbounded client-supplied counters are exposed.
create table public.aus_trip_server_config (
  singleton boolean primary key default true check (singleton),
  server_secret_hash text not null check (server_secret_hash ~ '^[0-9a-f]{64}$')
);
create table public.aus_trip_rate_limits (
  route text not null,
  subject text not null,
  hits integer not null check (hits >= 1),
  expires_at timestamptz not null,
  primary key (route, subject)
);
alter table public.aus_trip_server_config enable row level security;
alter table public.aus_trip_server_config force row level security;
alter table public.aus_trip_rate_limits enable row level security;
alter table public.aus_trip_rate_limits force row level security;
revoke all on public.aus_trip_server_config, public.aus_trip_rate_limits from public, anon, authenticated;

-- SECURITY DEFINER has a fixed search path and only returns a boolean. A browser
-- possessing a family key cannot read/write the tables directly via PostgREST.
create function public.aus_trip_server_authorized() returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((
    select (coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb ->> 'x-aus-trip-server-key') ~ '^[0-9a-f]{64}$'
      and server_secret_hash = encode(sha256(convert_to((coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb ->> 'x-aus-trip-server-key'),'UTF8')),'hex')
    from public.aus_trip_server_config where singleton
  ),false)
$$;
revoke all on function public.aus_trip_server_authorized() from public;
grant execute on function public.aus_trip_server_authorized() to anon, authenticated;

-- Fixed windows shared by all serverless instances. 0 means allowed; a positive
-- result is Retry-After seconds. The public RPC rejects callers without the
-- independent server secret; IP addresses are HMACed before reaching Postgres.
-- Each route is hard-coded here, not set by the caller. Global capacity is checked
-- before allocating client rows, and stale rows are cleaned opportunistically.
create function public.aus_trip_consume_limit(p_secret text, p_route text, p_client text) returns integer
language plpgsql security definer set search_path = pg_catalog as $$
declare
  now_at timestamptz := clock_timestamp();
  window_size interval;
  per_client integer;
  global_limit integer;
  current_hits integer;
  expiry timestamptz;
begin
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' or not exists (
    select 1 from public.aus_trip_server_config
    where singleton and server_secret_hash = encode(sha256(convert_to(p_secret,'UTF8')),'hex')
  ) then raise exception 'unauthorized' using errcode = '42501'; end if;
  if p_client is null or p_client !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid client' using errcode = '22023';
  end if;
  case p_route
    when 'room' then window_size := interval '10 minutes'; per_client := 300; global_limit := 3000;
    when 'push' then window_size := interval '10 minutes'; per_client := 30; global_limit := 90;
    when 'nearby' then window_size := interval '1 minute'; per_client := 12; global_limit := 30;
    when 'enrich-place' then window_size := interval '1 minute'; per_client := 12; global_limit := 30;
    when 'fx' then window_size := interval '1 minute'; per_client := 60; global_limit := 300;
    when 'weather' then window_size := interval '1 minute'; per_client := 60; global_limit := 300;
    when 'map-resource' then window_size := interval '10 minutes'; per_client := 4500; global_limit := 12000;
    -- Photon is shared by nearby fallback and place enrichment, with a minimum
    -- 1.2-second gap across all application instances.
    when 'photon' then window_size := interval '1.2 seconds'; per_client := 1; global_limit := 1;
    else raise exception 'invalid route' using errcode = '22023';
  end case;

  -- Once a client is over limit, don't let repeated attempts drain the global bucket.
  select hits, expires_at into current_hits, expiry from public.aus_trip_rate_limits
    where route=p_route and subject=p_client and expires_at>now_at;
  if found and current_hits >= per_client then
    return greatest(1,ceil(extract(epoch from expiry-now_at))::integer);
  end if;
  insert into public.aus_trip_rate_limits as lim (route,subject,hits,expires_at)
  values (p_route,'*',1,now_at+window_size)
  on conflict (route,subject) do update set
    hits=case when lim.expires_at<=now_at then 1 else least(lim.hits+1,global_limit+1) end,
    expires_at=case when lim.expires_at<=now_at then now_at+window_size else lim.expires_at end
  returning hits,expires_at into current_hits,expiry;
  if current_hits>global_limit then
    return greatest(1,ceil(extract(epoch from expiry-now_at))::integer);
  end if;
  if current_hits % 100 = 1 then
    delete from public.aus_trip_rate_limits where subject <> '*' and expires_at < now_at - interval '10 minutes';
  end if;
  insert into public.aus_trip_rate_limits as lim (route,subject,hits,expires_at)
  values (p_route,p_client,1,now_at+window_size)
  on conflict (route,subject) do update set
    hits=case when lim.expires_at<=now_at then 1 else least(lim.hits+1,per_client+1) end,
    expires_at=case when lim.expires_at<=now_at then now_at+window_size else lim.expires_at end
  returning hits,expires_at into current_hits,expiry;
  if current_hits>per_client then
    return greatest(1,ceil(extract(epoch from expiry-now_at))::integer);
  end if;
  return 0;
end $$;
revoke all on function public.aus_trip_consume_limit(text,text,text) from public;
grant execute on function public.aus_trip_consume_limit(text,text,text) to anon, authenticated;

-- The single room is established by its marker. Every event/subscription must refer
-- to that marker, and only one marker may exist. Public roles cannot insert the marker.
-- After applying this schema, an administrator must provision it using ONLY the generated
-- key's SHA-256 fingerprint, never the family key. An unprovisioned room cannot be claimed.
create unique index aus_trip_single_room on public.aus_trip_itinerary ((true))
  where id = 'longway-room-marker-v1';
do $$
declare target text;
begin
  foreach target in array array['aus_trip_itinerary','aus_trip_members','aus_trip_messages','aus_trip_expenses','aus_trip_checklists','aus_trip_push_subscriptions'] loop
    execute format('alter table public.%I add column room_marker text not null default %L', target, 'longway-room-marker-v1');
    execute format('alter table public.%I add constraint %I check (room_marker = %L)', target, target || '_marker_check', 'longway-room-marker-v1');
    execute format('alter table public.%I add constraint %I foreign key (room_id, room_marker) references public.aus_trip_itinerary(room_id, id) deferrable initially deferred', target, target || '_marker_fk');
  end loop;
end $$;

-- Keep the trip's maximum storage bounded even when a key holder uses PostgREST
-- directly instead of our API. Advisory transaction locks serialize inserts per
-- trip table, including concurrent API batches. Existing IDs are allowed through
-- so INSERT ... ON CONFLICT DO NOTHING is still idempotent at capacity.
create function public.aus_trip_check_capacity() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare used bigint; already_present boolean; max_rows integer;
begin
  perform pg_advisory_xact_lock(hashtext('aus_trip_capacity_v1'), hashtext(tg_table_name));
  execute format('select exists (select 1 from public.%I where room_id = $1 and id = $2)',tg_table_name)
    into already_present using new.room_id,new.id;
  if already_present then return new; end if;
  execute format('select count(*) from public.%I where room_id = $1',tg_table_name)
    into used using new.room_id;
  max_rows := case when tg_table_name = 'aus_trip_push_subscriptions' then 50 else 1000 end;
  if used >= max_rows then raise exception 'aus_trip_capacity_reached' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.aus_trip_check_capacity() from public;
grant execute on function public.aus_trip_check_capacity() to anon, authenticated;
do $$
declare target text;
begin
  foreach target in array array['aus_trip_itinerary','aus_trip_members','aus_trip_messages','aus_trip_expenses','aus_trip_checklists','aus_trip_push_subscriptions'] loop
    execute format('create trigger aus_trip_capacity before insert on public.%I for each row execute function public.aus_trip_check_capacity()',target);
  end loop;
end $$;

-- Policies and grants apply to these tables only. PostgREST sets request.headers
-- for each REST request. The anonymous role by itself grants no room access.
do $$
declare
  target text;
  key_predicate constant text := $predicate$
    public.aus_trip_server_authorized() and
    (coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-aus-trip-key') ~ '^[0-9a-f]{64}$'
    and room_id = encode(sha256(convert_to((coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-aus-trip-key'), 'UTF8')), 'hex')
  $predicate$;
begin
  foreach target in array array['aus_trip_itinerary','aus_trip_members','aus_trip_messages','aus_trip_expenses','aus_trip_push_subscriptions','aus_trip_checklists'] loop
    execute format('alter table public.%I enable row level security',target);
    execute format('alter table public.%I force row level security',target);
    execute format('revoke all on table public.%I from public, anon, authenticated',target);
    execute format('grant select, insert on table public.%I to anon, authenticated',target);
    if target='aus_trip_push_subscriptions' then
      execute format('grant delete on table public.%I to anon, authenticated',target);
    end if;
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=target and policyname='aus_trip_key_select') then
      execute format('create policy aus_trip_key_select on public.%I for select to anon, authenticated using (%s)',target,key_predicate);
    end if;
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=target and policyname='aus_trip_key_insert') then
      if target='aus_trip_itinerary' then
        -- The first marker is an administrator-only provisioning operation.
        execute format('create policy aus_trip_key_insert on public.%I for insert to anon, authenticated with check ((%s) and id <> %L and payload->>''kind'' in (''place'',''note'') and id not like ''longway-day-%%'')',target,key_predicate,'longway-room-marker-v1');
      else
        execute format('create policy aus_trip_key_insert on public.%I for insert to anon, authenticated with check (%s)',target,key_predicate);
      end if;
    end if;
    if target='aus_trip_push_subscriptions' and not exists (select 1 from pg_policies where schemaname='public' and tablename=target and policyname='aus_trip_key_delete') then
      execute format('create policy aus_trip_key_delete on public.%I for delete to anon, authenticated using (%s)',target,key_predicate);
    end if;
  end loop;
end $$;

-- Publication membership is explicit and limited to the six new trip tables.
-- RLS still prevents clients without both private headers from reading any data.
alter publication supabase_realtime add table
  public.aus_trip_itinerary, public.aus_trip_members, public.aus_trip_messages,
  public.aus_trip_expenses, public.aus_trip_push_subscriptions, public.aus_trip_checklists;

commit;
