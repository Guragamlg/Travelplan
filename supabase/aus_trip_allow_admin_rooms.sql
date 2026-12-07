-- Upgrade an existing isolated The Long Way schema so an administrator can
-- provision another room without deleting or rotating the existing room.
-- The composite primary key, marker foreign keys, RLS and public-role ban on
-- marker inserts remain in place. This touches no KAIROS table or Auth setting.
begin;
drop index if exists public.aus_trip_single_room;
commit;
