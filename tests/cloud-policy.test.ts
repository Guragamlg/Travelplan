import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';

// Real Postgres/RLS in an isolated WASM database, with minimal Supabase Auth
// and Realtime shims. This does not replace integration testing against Supabase.
test('cloud migration restricts room events and invitations to authenticated members',async()=>{
  const db=await PGlite.create({extensions:{pgcrypto}});
  const alice='11111111-1111-4111-8111-111111111111';
  const bob='22222222-2222-4222-8222-222222222222';
  const eve='33333333-3333-4333-8333-333333333333';
  const code='0123456789abcdef0123456789abcdef';
  const secondCode='fedcba9876543210fedcba9876543210';
  const replacementCode='a1b2c3d4e5f60123a1b2c3d4e5f60123';
  try{
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      create publication supabase_realtime;
    `);
    await db.query('insert into auth.users(id) values ($1),($2),($3)',[alice,bob,eve]);
    await db.exec(await readFile('supabase/migrations/202612060001_long_way_private_sync.sql','utf8'));
    const impersonate=async (id:string)=>{
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    };
    const payload=(id:string)=>JSON.stringify({id,kind:'ping',createdAt:'2026-12-01T00:00:00.000Z',data:{message:'hello'}});
    await impersonate(alice);
    const created=await db.query<{room:string}>('select public.longway_create_room($1) as room',[code]);
    const room=created.rows[0].room;
    await db.query('insert into public.longway_events(room_id,id,payload) values ($1,$2,$3::jsonb)',[room,'event-one',payload('event-one')]);
    const hash=await db.query<{invite_hash:string}>('select invite_hash from public.longway_rooms where id=$1',[room]);
    assert.notEqual(hash.rows[0].invite_hash,code);

    await impersonate(bob);
    assert.equal((await db.query('select * from public.longway_events where room_id=$1',[room])).rows.length,0);
    await assert.rejects(db.query('insert into public.longway_events(room_id,id,payload) values ($1,$2,$3::jsonb)',[room,'event-two',payload('event-two')]));
    await assert.rejects(db.query('select public.longway_join_room($1)',['invalid-invite-code-0000']));
    const joined=await db.query<{room:string}>('select public.longway_join_room($1) as room',[code]);
    assert.equal(joined.rows[0].room,room);
    assert.equal((await db.query('select * from public.longway_events where room_id=$1',[room])).rows.length,1);
    await db.query('insert into public.longway_events(room_id,id,payload) values ($1,$2,$3::jsonb)',[room,'event-two',payload('event-two')]);
    await assert.rejects(db.query('update public.longway_events set payload=$2::jsonb where room_id=$1',[room,payload('event-one')]));
    await assert.rejects(db.query('delete from public.longway_events where room_id=$1',[room]));
    await assert.rejects(db.query('select public.longway_rotate_invite($1,$2)',[room,replacementCode]));
    await assert.rejects(db.query('insert into public.longway_events(room_id,id,payload) values ($1,$2,$3::jsonb)',[room,'wrong-id',payload('different-id')]));
    // The client's conflict-ignore upload must preserve the first immutable event.
    await db.query('insert into public.longway_events(room_id,id,payload) values ($1,$2,$3::jsonb) on conflict (room_id,id) do nothing',[room,'event-one',payload('event-one')]);

    await impersonate(alice);
    await db.query('select public.longway_rotate_invite($1,$2)',[room,replacementCode]);
    await impersonate(bob);
    assert.equal((await db.query('select * from public.longway_events where room_id=$1',[room])).rows.length,2);
    await impersonate(eve);
    await assert.rejects(db.query('select public.longway_join_room($1)',[code]));
    const other=await db.query<{room:string}>('select public.longway_create_room($1) as room',[secondCode]);
    await db.query('insert into public.longway_events(room_id,id,payload) values ($1,$2,$3::jsonb)',[other.rows[0].room,'event-other',payload('event-other')]);
    assert.equal((await db.query('select * from public.longway_events where room_id=$1',[room])).rows.length,0);
    await db.query('select public.longway_join_room($1)',[replacementCode]);
    assert.equal((await db.query('select * from public.longway_events where room_id=$1',[room])).rows.length,2);
    await impersonate(alice);
    assert.equal((await db.query('select * from public.longway_events where room_id=$1',[room])).rows.length,2);
    assert.equal((await db.query('select * from public.longway_events where room_id=$1',[other.rows[0].room])).rows.length,0);
    await db.exec('reset role; set role anon');
    await assert.rejects(db.query('select * from public.longway_events'));
    await assert.rejects(db.query('select public.longway_join_room($1)',[code]));
  }finally{await db.close();}
});
