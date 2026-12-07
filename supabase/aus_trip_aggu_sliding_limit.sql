-- Aggu-only, exact sliding-window limit. Apply after aus_trip_schema.sql.
-- No family events, KAIROS tables, authentication settings or storage are changed.
begin;
create table public.aus_trip_aggu_rate_events (
  subject text not null check (subject ~ '^[0-9a-f]{64}$'),
  requested_at timestamptz not null
);
create index aus_trip_aggu_rate_events_time on public.aus_trip_aggu_rate_events (requested_at);
alter table public.aus_trip_aggu_rate_events enable row level security;
alter table public.aus_trip_aggu_rate_events force row level security;
revoke all on public.aus_trip_aggu_rate_events from public, anon, authenticated;

-- A transaction-level table lock serializes the check and insert across all
-- serverless instances. Only admitted calls are stored: at most 30 timestamps
-- survive in any rolling minute. Client identifiers are server-HMACed IPs.
create function public.aus_trip_consume_aggu_limit(p_secret text, p_client text) returns integer
language plpgsql security definer set search_path = pg_catalog as $$
declare
  now_at timestamptz;
  current_hits integer;
  oldest timestamptz;
begin
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' or not exists (
    select 1 from public.aus_trip_server_config
    where singleton and server_secret_hash = encode(sha256(convert_to(p_secret,'UTF8')),'hex')
  ) then raise exception 'unauthorized' using errcode = '42501'; end if;
  if p_client is null or p_client !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid client' using errcode = '22023';
  end if;
  lock table public.aus_trip_aggu_rate_events in exclusive mode;
  now_at := clock_timestamp();
  delete from public.aus_trip_aggu_rate_events where requested_at <= now_at - interval '1 minute';
  select count(*), min(requested_at) into current_hits, oldest
    from public.aus_trip_aggu_rate_events where subject = p_client;
  if current_hits >= 12 then
    return greatest(1,ceil(extract(epoch from oldest + interval '1 minute' - now_at))::integer);
  end if;
  select count(*), min(requested_at) into current_hits, oldest from public.aus_trip_aggu_rate_events;
  if current_hits >= 30 then
    return greatest(1,ceil(extract(epoch from oldest + interval '1 minute' - now_at))::integer);
  end if;
  insert into public.aus_trip_aggu_rate_events(subject,requested_at) values(p_client,now_at);
  return 0;
end $$;
revoke all on function public.aus_trip_consume_aggu_limit(text,text) from public;
grant execute on function public.aus_trip_consume_aggu_limit(text,text) to anon, authenticated;
commit;
