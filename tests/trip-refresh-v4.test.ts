import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {days} from '../src/lib/trip';
import {legacyDaysV2} from '../src/lib/trip-legacy-v2';

const a='a'.repeat(64),b='b'.repeat(64),marker='longway-room-marker-v1';
const setup=async()=>{
  const db=await PGlite.create();
  await db.exec(`create table public.aus_trip_itinerary(room_id text not null,id text not null,payload jsonb not null,created_at timestamptz not null default now(),primary key(room_id,id));
    create table public.unrelated_sentinel(id int primary key,value text);insert into public.unrelated_sentinel values(7,'untouched');`);
  for(const room of [a,b])await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[room,marker,JSON.stringify({id:marker,kind:'note',data:{target:'__room_marker__',note:'marker'}})]);
  await db.exec(await readFile('supabase/aus_trip_itinerary_refresh_v3.sql','utf8'));
  await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[a,'family-event',JSON.stringify({id:'family-event',kind:'note',data:{note:'do not modify'}})]);
  return db;
};
const patch=async(room:string)=> (await readFile('supabase/aus_trip_itinerary_refresh_v4.sql','utf8')).replace('REPLACE_WITH_FAMILY_KEY_SHA256',room);
const rows=async(db:PGlite,room:string)=> (await db.query<{day:unknown}>("select payload->'day' as day from public.aus_trip_itinerary where room_id=$1 and payload->>'kind'='base_day' order by id",[room])).rows.map(row=>row.day);
const all=async(db:PGlite)=> (await db.query<{room_id:string;id:string;payload:string;created_at:string}>('select room_id,id,payload::text,created_at::text from public.aus_trip_itinerary order by room_id,id')).rows;

test('v4 refresh is scoped to one marker room, preserves family and unrelated data, and is idempotent',async()=>{
  const db=await setup();try{
    const before=await all(db),other=before.filter(row=>row.room_id===b),event=before.find(row=>row.id==='family-event');
    assert.deepEqual(await rows(db,a),legacyDaysV2);assert.deepEqual(await rows(db,b),legacyDaysV2);
    await db.exec(await patch(a));await db.exec(await patch(a));
    assert.deepEqual(await rows(db,a),days);assert.deepEqual(await rows(db,b),legacyDaysV2);
    const after=await all(db);assert.deepEqual(after.filter(row=>row.room_id===b),other);assert.deepEqual(after.find(row=>row.id==='family-event'),event);
    assert.deepEqual(after.filter(row=>row.id===marker),before.filter(row=>row.id===marker));
    assert.deepEqual(after.map(row=>[row.room_id,row.id,row.created_at]),before.map(row=>[row.room_id,row.id,row.created_at]));
    assert.deepEqual((await db.query('select * from public.unrelated_sentinel')).rows,[{id:7,value:'untouched'}]);
  }finally{await db.close();}
});

test('v4 fails closed for a changed baseline, invalid target or missing marker',async()=>{
  const db=await setup();try{
    await db.exec("update public.aus_trip_itinerary set payload=jsonb_set(payload,'{day,title}',to_jsonb('Unexpected family baseline'::text)) where room_id='"+a+"' and id='longway-day-08-v1'");
    const before=await all(db);
    await assert.rejects(db.exec(await patch(a)),/not the expected v3 or v4/);await db.exec('rollback');assert.deepEqual(await all(db),before);
    await assert.rejects(db.exec(await patch('bad')),/Set the provisioned trip room fingerprint/);await db.exec('rollback');assert.deepEqual(await all(db),before);
    await assert.rejects(db.exec(await patch('c'.repeat(64))),/Trip room marker not found/);await db.exec('rollback');assert.deepEqual(await all(db),before);
  }finally{await db.close();}
});

test('v4 postflight rolls back a corrupted generated payload completely',async()=>{
  const db=await setup();try{
    const before=await all(db),sql=(await patch(a)).replace('Touchdown, Brisbane','Unexpected generated title');
    await assert.rejects(db.exec(sql),/refresh verification failed/);await db.exec('rollback');assert.deepEqual(await all(db),before);
  }finally{await db.close();}
});

test('fresh-room seed is atomic, scoped and idempotent; it rejects missing markers and collisions',async()=>{
  const db=await PGlite.create();
  const seed=await readFile('supabase/aus_trip_itinerary_seed.sql','utf8');
  const apply=(room:string,sql=seed)=>db.exec(sql.replace('REPLACE_WITH_FAMILY_KEY_SHA256',room));
  try{
    await db.exec(`create table public.aus_trip_itinerary(room_id text not null,id text not null,payload jsonb not null,created_at timestamptz not null default now(),primary key(room_id,id));
      create table public.unrelated_sentinel(id int primary key,value text);insert into public.unrelated_sentinel values(7,'untouched');`);
    for(const room of [a,b])await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[room,marker,JSON.stringify({id:marker,kind:'note',data:{target:'__room_marker__',note:''}})]);
    await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[a,'family-event',JSON.stringify({id:'family-event',kind:'note',data:{note:'do not modify'}})]);
    const before=await all(db);
    await assert.rejects(apply('bad'),/Set the provisioned trip room fingerprint/);await db.exec('rollback');assert.deepEqual(await all(db),before);
    await assert.rejects(apply('c'.repeat(64)),/Trip room marker not found/);await db.exec('rollback');assert.deepEqual(await all(db),before);
    await apply(a);const once=await all(db);await apply(a);assert.deepEqual(await all(db),once);
    assert.deepEqual(await rows(db,a),days);assert.deepEqual(await rows(db,b),[]);
    assert.deepEqual(once.filter(row=>row.room_id===b),before.filter(row=>row.room_id===b));
    assert.deepEqual(once.find(row=>row.id==='family-event'),before.find(row=>row.id==='family-event'));
    assert.deepEqual(once.filter(row=>row.id===marker),before.filter(row=>row.id===marker));
    assert.deepEqual((await db.query('select * from public.unrelated_sentinel')).rows,[{id:7,value:'untouched'}]);

    await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[b,'longway-day-01-v1',JSON.stringify({id:'longway-day-01-v1',kind:'note',data:{note:'family collision'}})]);
    const collision=await all(db);await assert.rejects(apply(b),/collides with a family event/);await db.exec('rollback');assert.deepEqual(await all(db),collision);
    await db.query('delete from public.aus_trip_itinerary where room_id=$1 and id=$2',[b,'longway-day-01-v1']);
    await db.query("insert into public.aus_trip_itinerary(room_id,id,payload) select $2,id,payload from public.aus_trip_itinerary where room_id=$1 and id='longway-day-01-v1'",[a,b]);
    const partial=await all(db);await assert.rejects(apply(b),/not empty or the expected v3 or v4/);await db.exec('rollback');assert.deepEqual(await all(db),partial);
    await db.query("delete from public.aus_trip_itinerary where room_id=$1 and payload->>'kind'='base_day'",[b]);
    const empty=await all(db),corrupt=seed.replace('Touchdown, Brisbane','Corrupted generated title');
    await assert.rejects(apply(b,corrupt),/refresh verification failed/);await db.exec('rollback');assert.deepEqual(await all(db),empty);
    await db.query("update public.aus_trip_itinerary set payload=jsonb_set(payload,'{data,target}',to_jsonb('wrong'::text)) where room_id=$1 and id=$2",[b,marker]);
    const malformed=await all(db);await assert.rejects(apply(b),/marker not found or malformed/);await db.exec('rollback');assert.deepEqual(await all(db),malformed);
  }finally{await db.close();}
});

test('v4 refuses malformed physical IDs even when the payload digest is unchanged',async()=>{
  const db=await setup();try{
    const digest=async()=> (await db.query<{digest:string}>("select md5(string_agg(payload::text,'|' order by id)) digest from public.aus_trip_itinerary where room_id=$1 and payload->>'kind'='base_day'",[a])).rows[0].digest;
    const original=await digest();
    // Both IDs sort first, so checking only the JSONB payload digest misses it.
    await db.query("update public.aus_trip_itinerary set id='longway-day-00-v1' where room_id=$1 and id='longway-day-01-v1'",[a]);
    assert.equal(await digest(),original);
    const before=await all(db);await assert.rejects(db.exec(await patch(a)),/not the expected v3 or v4/);await db.exec('rollback');assert.deepEqual(await all(db),before);
  }finally{await db.close();}
});

test('compact v4 transport reconstructs the canonical baseline, preserves other data, and fails closed',async()=>{
  const db=await setup();try{
    const before=await all(db),canonical=await readFile('supabase/aus_trip_itinerary_refresh_v4.sql','utf8');
    const compact=await readFile('supabase/aus_trip_itinerary_refresh_v4_compact.sql','utf8');
    // Both transport forms use the exact same lock, preflight and postflight.
    assert.equal(compact.slice(0,compact.indexOf('-- Generated by scripts/generate-trip-refresh-v4-compact.ts.')),
      canonical.slice(0,canonical.indexOf('with seed(day) as (values\n')));
    assert.equal(compact.slice(compact.indexOf('do $postflight$')),canonical.slice(canonical.indexOf('do $postflight$')));
    const sql=compact.replace('REPLACE_WITH_FAMILY_KEY_SHA256',a);
    await assert.rejects(db.exec(sql.replace('Two cars, one long road','Corrupted title')),/refresh verification failed/);
    await db.exec('rollback');assert.deepEqual(await all(db),before);
    await db.exec(sql);assert.deepEqual(await rows(db,a),days);assert.deepEqual(await rows(db,b),legacyDaysV2);
    const after=await all(db);
    assert.deepEqual(after.filter(row=>row.room_id===b||row.id==='family-event'||row.id===marker),
      before.filter(row=>row.room_id===b||row.id==='family-event'||row.id===marker));
    assert.deepEqual(after.map(row=>[row.room_id,row.id,row.created_at]),before.map(row=>[row.room_id,row.id,row.created_at]));
    await db.exec(sql);assert.deepEqual(await all(db),after);
  }finally{await db.close();}
});
