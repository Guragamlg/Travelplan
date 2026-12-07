import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {enforceRateLimit,resetDevelopmentLimits} from '../src/lib/api-security';

const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
test('Aggu production limiter is an exact distributed rolling window with protected bounded storage',async()=>{
  const db=await PGlite.create(),secret='c'.repeat(64),client=hash('client-one');
  try{
    await db.exec(`create role anon; create role authenticated;
      create table public.aus_trip_server_config(singleton boolean primary key default true,server_secret_hash text not null);
      create table public.kairos_untouched(id int primary key);
      alter table public.kairos_untouched enable row level security;
      create policy original_kairos on public.kairos_untouched for select using(false);`);
    await db.query('insert into public.aus_trip_server_config(server_secret_hash) values($1)',[hash(secret)]);
    await db.exec(await readFile('supabase/aus_trip_aggu_sliding_limit.sql','utf8'));
    const policies=await db.query<{policyname:string}>("select policyname from pg_policies where tablename='kairos_untouched'");assert.deepEqual(policies.rows.map(p=>p.policyname),['original_kairos']);
    const security=await db.query<{relrowsecurity:boolean;relforcerowsecurity:boolean}>("select relrowsecurity,relforcerowsecurity from pg_class where oid='public.aus_trip_aggu_rate_events'::regclass");
    assert.equal(security.rows[0].relrowsecurity,true);assert.equal(security.rows[0].relforcerowsecurity,true);
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.aus_trip_aggu_rate_events'));
    await assert.rejects(db.query('select public.aus_trip_consume_aggu_limit($1,$2)',['bad',client]));
    const consume=async(id:string)=>(await db.query<{value:number}>('select public.aus_trip_consume_aggu_limit($1,$2) value',[secret,id])).rows[0].value;
    for(let i=0;i<12;i++)assert.equal(await consume(client),0);
    assert.ok(await consume(client)>0);
    await db.exec(`reset role; update public.aus_trip_aggu_rate_events set requested_at=clock_timestamp()-interval '61 seconds'
      where ctid=(select ctid from public.aus_trip_aggu_rate_events order by requested_at limit 1); set role anon;`);
    // Only the oldest request expired: exactly one new request becomes available.
    assert.equal(await consume(client),0);assert.ok(await consume(client)>0);
    await db.exec('reset role; delete from public.aus_trip_aggu_rate_events; set role anon;');
    for(let i=0;i<30;i++)assert.equal(await consume(hash(`client-${i}`)),0);
    assert.ok(await consume(hash('client-over'))>0);
    await db.exec('reset role');
    assert.equal((await db.query<{count:number}>('select count(*)::integer count from public.aus_trip_aggu_rate_events')).rows[0].count,30);
    await db.exec(`update public.aus_trip_aggu_rate_events set requested_at=clock_timestamp()-interval '61 seconds'
      where ctid=(select ctid from public.aus_trip_aggu_rate_events order by requested_at limit 1); set role anon;`);
    assert.equal(await consume(hash('client-over')),0);
  }finally{await db.close();}
});
test('development Aggu limit also slides rather than resetting an entire fixed bucket',async()=>{
  const keys=['TRIP_SERVER_SECRET','NEXT_PUBLIC_SUPABASE_URL','TRIP_REQUIRE_DISTRIBUTED_LIMIT','VERCEL_ENV','VERCEL'] as const;
  const old=Object.fromEntries(keys.map(key=>[key,process.env[key]])),originalNow=Date.now;let now=1_000_000;
  try{
    for(const key of keys)delete process.env[key];Date.now=()=>now;resetDevelopmentLimits();
    const req=()=>new Request('https://trip.example/api/aggu-ai',{method:'POST'});
    for(let i=0;i<6;i++)assert.equal(await enforceRateLimit(req(),'aggu'),null);
    now+=30000;for(let i=0;i<6;i++)assert.equal(await enforceRateLimit(req(),'aggu'),null);
    assert.equal((await enforceRateLimit(req(),'aggu'))?.status,429);
    now+=30001;for(let i=0;i<6;i++)assert.equal(await enforceRateLimit(req(),'aggu'),null);
    assert.equal((await enforceRateLimit(req(),'aggu'))?.status,429);
  }finally{Date.now=originalNow;for(const key of keys){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}resetDevelopmentLimits();}
});
