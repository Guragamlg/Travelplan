import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {days} from '../src/lib/trip';
import {legacyDaysV2} from '../src/lib/trip-legacy-v2';
import {encodeStopChange} from '../src/lib/trip-mutations';
import {safeSharedEvent} from '../src/lib/validate-shared-event';

test('administrator-provisioned rooms remain isolated and cannot be claimed by public roles',async()=>{
  const db=await PGlite.create();
  const keyA='a'.repeat(64),keyB='b'.repeat(64),serverKey='c'.repeat(64),marker='longway-room-marker-v1';
  const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
  const payload=(id:string,kind='ping')=>JSON.stringify({id,kind,createdAt:'2026-12-01T00:00:00.000Z',data:kind==='note'?{day:1,target:'__room_marker__',note:''}:{message:'hello'}});
  try{
    await db.exec(`create role anon; create role authenticated;
      create table public.kairos_untouched(id int primary key, value text);
      alter table public.kairos_untouched enable row level security;
      create policy original_kairos on public.kairos_untouched for select using(false);
      create publication supabase_realtime;`);
    const sql=await readFile('supabase/aus_trip_schema.sql','utf8');
    await db.exec(sql);
    // Recreate the legacy singleton index, then exercise the explicit upgrade later.
    await db.exec("create unique index aus_trip_single_room on public.aus_trip_itinerary ((true)) where id='longway-room-marker-v1'");
    // Failing rather than altering a pre-existing table protects unrelated projects.
    await assert.rejects(db.exec(sql));await db.exec('rollback');
    const published=(await db.query<{tablename:string}>("select tablename from pg_publication_tables where pubname='supabase_realtime'")).rows;
    assert.deepEqual(published.map(x=>x.tablename).sort(),['aus_trip_checklists','aus_trip_expenses','aus_trip_itinerary','aus_trip_members','aus_trip_messages','aus_trip_push_subscriptions']);
    const original=await db.query<{policyname:string}>("select policyname from pg_policies where tablename='kairos_untouched'");
    assert.deepEqual(original.rows.map(x=>x.policyname),['original_kairos']);
    await db.query('insert into public.aus_trip_server_config(server_secret_hash) values($1)',[hash(serverKey)]);
    await db.exec('set role anon');
    assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,0);
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'first-event',payload('first-event')]));
    const header=async(key:string,server=serverKey)=>db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-aus-trip-key':key,'x-aus-trip-server-key':server})]);
    await header(keyA);
    // Events cannot be written to a room without its marker, even with a valid header.
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'first-event',payload('first-event')]));
    // Neither public role can claim an unprovisioned room, even with its own key.
    await assert.rejects(db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),marker,payload(marker,'note')]));
    await db.exec('set role authenticated');await header(keyB);
    await assert.rejects(db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyB),marker,payload(marker,'note')]));
    // An administrator provisions only the key fingerprint; the secret never enters SQL.
    await db.exec('reset role');
    await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),marker,payload(marker,'note')]);
    const seed=await readFile('supabase/aus_trip_itinerary_seed.sql','utf8');
    const seedRoom=(key:string)=>db.exec(seed.replace('REPLACE_WITH_FAMILY_KEY_SHA256',hash(key)));
    await seedRoom(keyA);await seedRoom(keyA); // Reapplying the same seed is idempotent.
    const seeded=(await db.query<{day:unknown}>("select payload->'day' as day from public.aus_trip_itinerary where payload->>'kind'='base_day' order by id")).rows.map(row=>row.day);
    assert.deepEqual(seeded,days);
    await db.exec('set role anon');await header(keyA,'wrong');
    assert.equal((await db.query('select * from public.aus_trip_itinerary')).rows.length,0);
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'no-server-key',payload('no-server-key')]));
    await header(keyA);
    assert.equal((await db.query("select * from public.aus_trip_itinerary where payload->>'kind'='base_day'")).rows.length,23);
    await assert.rejects(db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'longway-day-24-v1',JSON.stringify({id:'longway-day-24-v1',kind:'base_day',day:{number:24}})]));
    const place={id:'trip-place-test',kind:'place',createdAt:'2026-12-01T00:00:00.000Z',data:{day:3,name:'Test lookout',note:'Bring water',free:false,category:'nature',time:'09:30',lat:-27.5,lon:153.1}};
    const change={id:'trip-change-test',kind:'note',createdAt:'2026-12-01T00:00:01.000Z',data:encodeStopChange(3,{op:'update',id:place.id,patch:{day:4}})};
    const undo={id:'trip-undo-test',kind:'note',createdAt:'2026-12-01T00:00:02.000Z',data:encodeStopChange(3,{op:'undo',id:place.id,of:change.id})};
    const expense={id:'trip-expense-test',kind:'expense',createdAt:'2026-12-01T00:00:03.000Z',data:{description:'Parking',amount:12.5,category:'Transport',day:4}};
    for(const event of [place,change,undo,expense])assert.ok(safeSharedEvent(event));
    for(const event of [place,change,undo])await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),event.id,JSON.stringify(event)]);
    await db.query('insert into public.aus_trip_expenses(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),expense.id,JSON.stringify(expense)]);
    assert.equal((await db.query("select id from public.aus_trip_itinerary where id like 'trip-%-test'")).rows.length,3);
    await db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'first-event',payload('first-event')]);
    assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,1);
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyB),'wrong-room',payload('wrong-room')]));
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'wrong-kind',payload('wrong-kind','expense')]));
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'missing-kind',JSON.stringify({id:'missing-kind'})]));
    await assert.rejects(db.query('update public.aus_trip_messages set payload=$1::jsonb',[payload('first-event')]));
    await assert.rejects(db.query('delete from public.aus_trip_messages'));
    await db.query('insert into public.aus_trip_push_subscriptions(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),hash('endpoint'),'{"endpoint":"test"}']);
    await header(keyB);
    assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,0);
    assert.equal((await db.query("select id from public.aus_trip_itinerary where id like 'trip-%-test'")).rows.length,0);
    assert.equal((await db.query('select * from public.aus_trip_expenses')).rows.length,0);
    assert.equal((await db.query('select * from public.aus_trip_push_subscriptions')).rows.length,0);
    assert.equal((await db.query('delete from public.aus_trip_push_subscriptions returning id')).rows.length,0);
    // A public caller cannot create a marker or write an event into an unprovisioned room.
    await assert.rejects(db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb) on conflict (room_id,id) do nothing',[hash(keyB),marker,payload(marker,'note')]));
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyB),'second-event',payload('second-event')]));
    await db.exec('reset role');
    // An old installation prevents even an administrator from provisioning B.
    await assert.rejects(db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyB),marker,payload(marker,'note')]));
    await db.exec(await readFile('supabase/aus_trip_allow_admin_rooms.sql','utf8'));
    await db.query('insert into public.aus_trip_itinerary(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyB),marker,payload(marker,'note')]);
    await seedRoom(keyA);
    assert.equal((await db.query("select id from public.aus_trip_itinerary where payload->>'kind'='base_day'")).rows.length,23); // No cross-room seed.
    await seedRoom(keyB);
    assert.equal((await db.query("select id from public.aus_trip_itinerary where payload->>'kind'='base_day'")).rows.length,46);
    // Refresh only the bundled rows for already-provisioned rooms. Preserve the
    // marker, every family event, timestamps and unrelated project data exactly.
    await db.exec("insert into public.kairos_untouched values(7,'sentinel')");
    await db.query("update public.aus_trip_itinerary set payload=jsonb_set(payload,'{day,title}',to_jsonb('Old plan'::text)) where room_id=$1 and id='longway-day-08-v1'",[hash(keyA)]);
    const protectedRows=()=>db.query("select room_id,id,payload::text,created_at::text from public.aus_trip_itinerary where payload->>'kind'<>'base_day' order by room_id,id");
    const before=(await protectedRows()).rows;
    const refresh=await readFile('supabase/aus_trip_itinerary_refresh_v3.sql','utf8');
    await db.exec(refresh);await db.exec(refresh);
    assert.deepEqual((await protectedRows()).rows,before);
    assert.deepEqual((await db.query('select * from public.kairos_untouched')).rows,[{id:7,value:'sentinel'}]);
    for(const key of [keyA,keyB]){
      const current=(await db.query<{day:unknown}>("select payload->'day' as day from public.aus_trip_itinerary where room_id=$1 and payload->>'kind'='base_day' order by id",[hash(key)])).rows.map(row=>row.day);
      assert.deepEqual(current,legacyDaysV2);
    }
    const v4=await readFile('supabase/aus_trip_itinerary_refresh_v4.sql','utf8');
    await db.exec(v4.replace('REPLACE_WITH_FAMILY_KEY_SHA256',hash(keyA)));
    const unmodifiedB=(await db.query<{day:unknown}>("select payload->'day' as day from public.aus_trip_itinerary where room_id=$1 and payload->>'kind'='base_day' order by id",[hash(keyB)])).rows.map(row=>row.day);
    assert.deepEqual(unmodifiedB,legacyDaysV2);
    await db.exec(v4.replace('REPLACE_WITH_FAMILY_KEY_SHA256',hash(keyB)));
    assert.deepEqual((await protectedRows()).rows,before);
    for(const key of [keyA,keyB]){const current=(await db.query<{day:unknown}>("select payload->'day' as day from public.aus_trip_itinerary where room_id=$1 and payload->>'kind'='base_day' order by id",[hash(key)])).rows.map(row=>row.day);assert.deepEqual(current,days);}
    await db.exec('set role anon');await header(keyB);
    assert.equal((await db.query("select id from public.aus_trip_itinerary where payload->>'kind'='base_day'")).rows.length,23);
    assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,0);
    await db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyB),'second-event',payload('second-event')]);
    assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,1);
    await header(keyA);
    assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,1);
    assert.equal((await db.query("select * from public.aus_trip_messages where id='second-event'")).rows.length,0);
    // Even direct PostgREST-style inserts cannot grow a table without bound.
    await db.query(`insert into public.aus_trip_messages(room_id,id,payload)
      select $1, 'event-' || n, jsonb_build_object('id','event-' || n,'kind','ping','data',jsonb_build_object('message','hello'))
      from generate_series(1,999) n`,[hash(keyA)]);
    await assert.rejects(db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),'over-capacity',payload('over-capacity')]),/aus_trip_capacity_reached/);
    await db.query('insert into public.aus_trip_messages(room_id,id,payload) values($1,$2,$3::jsonb) on conflict (room_id,id) do nothing',[hash(keyA),'first-event',payload('first-event')]);
    assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,1000);
    await db.query(`insert into public.aus_trip_push_subscriptions(room_id,id,payload)
      select $1, encode(sha256(convert_to('endpoint-' || n,'UTF8')),'hex'), '{"endpoint":"test"}'::jsonb
      from generate_series(1,49) n`,[hash(keyA)]);
    await assert.rejects(db.query('insert into public.aus_trip_push_subscriptions(room_id,id,payload) values($1,$2,$3::jsonb)',[hash(keyA),hash('too-many'),'{"endpoint":"test"}']),/aus_trip_capacity_reached/);
    await db.query('insert into public.aus_trip_push_subscriptions(room_id,id,payload) values($1,$2,$3::jsonb) on conflict (room_id,id) do nothing',[hash(keyA),hash('endpoint'),'{"endpoint":"test"}']);
    assert.equal((await db.query('delete from public.aus_trip_push_subscriptions returning id')).rows.length,50);
    await header('weak');assert.equal((await db.query('select * from public.aus_trip_messages')).rows.length,0);
    await assert.rejects(db.query('select * from public.aus_trip_rate_limits'));
    await assert.rejects(db.query('select public.aus_trip_consume_limit($1,$2,$3)',['bad','nearby',hash('ip')]));
    for(let i=0;i<12;i++)assert.equal((await db.query<{result:number}>('select public.aus_trip_consume_limit($1,$2,$3) result',[serverKey,'nearby',hash('ip')])).rows[0].result,0);
    assert.ok((await db.query<{result:number}>('select public.aus_trip_consume_limit($1,$2,$3) result',[serverKey,'nearby',hash('ip')])).rows[0].result>0);
    for(let i=0;i<30;i++)assert.equal((await db.query<{result:number}>('select public.aus_trip_consume_limit($1,$2,$3) result',[serverKey,'enrich-place',hash('ip'+i)])).rows[0].result,0);
    assert.ok((await db.query<{result:number}>('select public.aus_trip_consume_limit($1,$2,$3) result',[serverKey,'enrich-place',hash('ip-over')])).rows[0].result>0);
    assert.equal((await db.query<{result:number}>('select public.aus_trip_consume_limit($1,$2,$3) result',[serverKey,'photon',hash('one')])).rows[0].result,0);
    assert.ok((await db.query<{result:number}>('select public.aus_trip_consume_limit($1,$2,$3) result',[serverKey,'photon',hash('another')])).rows[0].result>0);
  }finally{await db.close();}
});
