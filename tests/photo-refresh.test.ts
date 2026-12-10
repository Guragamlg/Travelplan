import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {legacyDaysV2} from '../src/lib/trip-legacy-v2';

const marker='longway-room-marker-v1';
const setup=async()=>{
  const db=await PGlite.create();
  await db.exec(`create table public.aus_trip_itinerary(room_id text not null,id text not null,payload jsonb not null,created_at timestamptz not null default now(),primary key(room_id,id));
    create table public.unrelated_sentinel(id int primary key,value text);
    insert into public.unrelated_sentinel values(7,'untouched');`);
  for(const room of ['one','two'])await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[room,marker,JSON.stringify({id:marker,kind:'note',data:{note:'marker'}})]);
  await db.exec(await readFile('supabase/aus_trip_itinerary_refresh_v2.sql','utf8'));
  await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)', ['one','family-event',JSON.stringify({id:'family-event',kind:'note',data:{note:'private'}})]);
  await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)', ['unmarked','other-row',JSON.stringify({id:'other-row',kind:'base_day',day:{places:[]}})]);
  return db;
};
const protectedRows=(db:PGlite)=>db.query("select room_id,id,payload::text,created_at::text from public.aus_trip_itinerary where id='longway-room-marker-v1' or payload->>'kind'<>'base_day' or room_id='unmarked' order by room_id,id");

test('guarded v2-to-v3 photo refresh matches the full seed, is repeatable and preserves other rows',async()=>{
  const db=await setup();
  try{
    const before=(await protectedRows(db)).rows;
    const timestamps=(await db.query('select room_id,id,created_at::text from public.aus_trip_itinerary order by room_id,id')).rows;
    const patch=await readFile('supabase/aus_trip_itinerary_photo_refresh_v3.sql','utf8');
    await db.exec(patch);await db.exec(patch);
    assert.deepEqual((await protectedRows(db)).rows,before);
    assert.deepEqual((await db.query('select room_id,id,created_at::text from public.aus_trip_itinerary order by room_id,id')).rows,timestamps);
    assert.deepEqual((await db.query('select * from public.unrelated_sentinel')).rows,[{id:7,value:'untouched'}]);
    for(const room of ['one','two']){
      const rows=(await db.query<{day:unknown}>("select payload->'day' as day from public.aus_trip_itinerary where room_id=$1 and payload->>'kind'='base_day' order by id",[room])).rows;
      assert.deepEqual(rows.map(row=>row.day),legacyDaysV2);
    }
  }finally{await db.close();}
});

test('guarded photo refresh rolls back instead of overwriting an unexpected baseline',async()=>{
  const db=await setup();
  try{
    await db.exec("update public.aus_trip_itinerary set payload=jsonb_set(payload,'{day,title}',to_jsonb('Family-modified baseline'::text)) where room_id='one' and id='longway-day-08-v1'");
    const before=(await db.query('select room_id,id,payload::text,created_at::text from public.aus_trip_itinerary order by room_id,id')).rows;
    await assert.rejects(db.exec(await readFile('supabase/aus_trip_itinerary_photo_refresh_v3.sql','utf8')),/baseline is not the expected/);
    await db.exec('rollback');
    assert.deepEqual((await db.query('select room_id,id,payload::text,created_at::text from public.aus_trip_itinerary order by room_id,id')).rows,before);
  }finally{await db.close();}
});

test('postflight rolls back an incomplete photo mapping without partial updates',async()=>{
  const db=await setup();
  try{
    const before=(await db.query('select room_id,id,payload::text,created_at::text from public.aus_trip_itinerary order by room_id,id')).rows;
    const original=await readFile('supabase/aus_trip_itinerary_photo_refresh_v3.sql','utf8');
    const match=original.match(/\$photos\$(.*?)\$photos\$/);assert.ok(match);
    const mapping=JSON.parse(match[1]);mapping.pop();
    const incomplete=original.replace(match[0],`$photos$${JSON.stringify(mapping)}$photos$`);
    await assert.rejects(db.exec(incomplete),/photo refresh verification failed/);
    await db.exec('rollback');
    assert.deepEqual((await db.query('select room_id,id,payload::text,created_at::text from public.aus_trip_itinerary order by room_id,id')).rows,before);
  }finally{await db.close();}
});
