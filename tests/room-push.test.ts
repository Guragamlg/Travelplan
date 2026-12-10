import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import webpush from 'web-push';
import {POST as roomApi} from '../src/app/api/room/route';
import {POST as pushApi} from '../src/app/api/push/route';
import {hashText,ROOM_MARKER_ID} from '../src/lib/room-server';
import {configuredVapid,validPushSubscription} from '../src/lib/push-server';
import {resetDevelopmentLimits} from '../src/lib/api-security';
import {rentalChecklists} from '../src/lib/checklists';
import {makeEvent,validEvent} from '../src/lib/storage';
import {attractionById,attractionEventData} from '../src/lib/attraction-guide';

const keyA='a'.repeat(64),keyB='b'.repeat(64),serverSecret='c'.repeat(64);
const vapid=webpush.generateVAPIDKeys();
const envKeys=['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','FAMILY_ROOM_KEY','TRIP_SERVER_SECRET','NEXT_PUBLIC_VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'] as const;
function setEnv(){const old=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));process.env.NEXT_PUBLIC_SUPABASE_URL='https://project.supabase.co';delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_test_key';process.env.FAMILY_ROOM_KEY=keyA;process.env.TRIP_SERVER_SECRET=serverSecret;process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY=vapid.publicKey;process.env.VAPID_PRIVATE_KEY=vapid.privateKey;process.env.VAPID_SUBJECT='https://trip.example';resetDevelopmentLimits();return ()=>{for(const k of envKeys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}};}
const ping={id:'family-ping-01',kind:'ping',createdAt:'2026-12-01T00:00:00Z',data:{message:'Meet at car',sender:'Dad'}};
function subscription(suffix='one'){
  const ecdh=createECDH('prime256v1');ecdh.generateKeys();
  return {endpoint:`https://fcm.googleapis.com/fcm/send/${suffix}`,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
}
const request=(body:unknown)=>new Request('https://trip.example/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
type Row={room_id:string;id:string;payload:unknown};

/** A deliberately small PostgREST double; actual PostgreSQL policy tests are separate. */
function mockPostgrest(){
  const tables=new Map<string,Row[]>();
  const get=(table:string)=>{if(!tables.has(table))tables.set(table,[]);return tables.get(table)!;};
  const fetch:typeof globalThis.fetch=async(input,options)=>{
    const url=new URL(String(input)),table=url.pathname.split('/').at(-1)!,headers=new Headers(options?.headers),key=headers.get('x-aus-trip-key')||'',room=hashText(key),method=options?.method||'GET';
    assert.equal(headers.get('apikey'),'sb_publishable_test_key');assert.equal(headers.get('authorization'),null);
    if(table==='aus_trip_consume_limit'){assert.equal(JSON.parse(String(options?.body)).p_secret,serverSecret);return Response.json(0);}
    assert.equal(headers.get('x-aus-trip-server-key'),serverSecret);
    const rows=get(table);
    if(method==='GET'){
      const id=url.searchParams.get('id')?.replace(/^eq\./,'');
      const filtered=rows.filter(row=>row.room_id===room&&(!id||row.id===id));
      const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||1000);
      return Response.json(filtered.slice(offset,offset+limit));
    }
    if(method==='POST'){
      const additions=JSON.parse(String(options?.body)) as Row[];
      const markers=get('aus_trip_itinerary').filter(row=>row.id===ROOM_MARKER_ID);
      if(additions.some(row=>row.room_id!==room))return new Response('',{status:403});
      if(table==='aus_trip_itinerary'&&additions.some(row=>row.id===ROOM_MARKER_ID))return new Response('',{status:403});
      if(additions.some(row=>row.id!==ROOM_MARKER_ID)&&!markers.some(row=>row.room_id===room))return new Response('',{status:409});
      const inserted:Row[]=[];for(const row of additions)if(!rows.some(item=>item.room_id===room&&item.id===row.id)){rows.push(row);inserted.push(row);}
      return headers.get('prefer')?.includes('return=representation')?Response.json(inserted,{status:201}):new Response(null,{status:201});
    }
    if(method==='DELETE'){
      const id=url.searchParams.get('id')?.replace(/^eq\./,'');tables.set(table,rows.filter(row=>row.room_id!==room||row.id!==id));return new Response(null,{status:204});
    }
    return new Response('',{status:405});
  };
  return {fetch,tables};
}

test('rental checklist updates are valid events',()=>{
  for(const list of Object.values(rentalChecklists))for(const item of list.items)assert.equal(validEvent(makeEvent('checklist',{list:list.id,item,done:true})),true,item);
});

test('room API verifies admin-provisioned markers, bounded updates and room isolation',async()=>{
  const oldFetch=globalThis.fetch,restoreEnv=setEnv();
  const mock=mockPostgrest();globalThis.fetch=mock.fetch;
  try{
    const call=async(body:unknown)=>{const response=await roomApi(request(body));return {status:response.status,body:await response.json()};};
    assert.equal((await call({key:'weak',action:'create'})).status,400);
    assert.equal((await call({key:keyA,action:'create'})).status,400); // no public claim route
    assert.equal((await call({key:keyA,action:'probe'})).body.exists,false);
    mock.tables.set('aus_trip_itinerary',[{room_id:hashText(keyA),id:ROOM_MARKER_ID,payload:{id:ROOM_MARKER_ID,kind:'note'}}]);
    mock.tables.get('aus_trip_itinerary')!.push({room_id:hashText(keyA),id:'longway-day-01-v1',payload:{id:'longway-day-01-v1',kind:'base_day',day:{number:1}}});
    assert.equal((await call({key:keyA,action:'probe'})).body.exists,true);
    assert.equal((await call({key:keyB,action:'create'})).status,400);
    assert.equal((await call({key:keyB,action:'probe'})).body.exists,false);
    assert.equal((await call({key:keyB,action:'read'})).status,404);
    // Setting an environment key cannot claim a room; only an admin marker can.
    process.env.FAMILY_ROOM_KEY=keyB;assert.equal((await call({key:keyB,action:'probe'})).body.exists,false);
    mock.tables.get('aus_trip_itinerary')!.push({room_id:hashText(keyB),id:ROOM_MARKER_ID,payload:{id:ROOM_MARKER_ID,kind:'note'}});
    assert.equal((await call({key:keyB,action:'probe'})).body.exists,true);
    assert.equal((await call({key:keyA,action:'write',events:[ping]})).body.inserted.length,1);
    assert.equal((await call({key:keyA,action:'write',events:[{...ping,data:{message:'overwrite'}}]})).body.inserted.length,0);
    assert.deepEqual((await call({key:keyA,action:'read'})).body.events,[ping]);
    assert.deepEqual((await call({key:keyB,action:'read'})).body.events,[]);
    const optional={id:'shared-attraction-1',kind:'place',createdAt:'2026-12-01T00:00:01Z',data:attractionEventData(attractionById('sydney-action')!,8,'Optional; check opening times.')};
    assert.equal((await call({key:keyA,action:'write',events:[optional]})).body.inserted.length,1);
    const synced=(await call({key:keyA,action:'read'})).body.events;
    assert.equal(synced.length,2);assert.deepEqual(synced.find((event:{id:string})=>event.id===ping.id),ping);
    assert.deepEqual(synced.find((event:{id:string})=>event.id===optional.id),optional);
    assert.deepEqual((await call({key:keyB,action:'read'})).body.events,[]);
    assert.equal((await call({key:keyA,action:'write',events:[{...optional,id:'invalid-attraction-1',data:{...optional.data,attractionId:'../bad'}}]})).status,400);
    assert.equal((await call({key:keyA,action:'write',events:[{...ping,id:ROOM_MARKER_ID}]})).status,400);
    assert.equal((await call({key:keyA,action:'write',events:Array(101).fill(ping)})).status,400);
    assert.equal((await call({key:keyA,action:'write',events:[{...ping,data:{message:''}}]})).status,400);
    assert.equal((await call({key:keyA,action:'write',events:[{...ping,data:{message:'hello',extra:'not allowed'}}]})).status,400);
    assert.equal((await call({key:keyA,action:'write',events:[{...ping,data:{message:'bad\u0000text'}}]})).status,400);
    assert.equal((await call({key:keyA,action:'write',events:[{...ping,id:'longway-day-01-v1'}]})).status,400);
  }finally{globalThis.fetch=oldFetch;restoreEnv();}
});

test('push endpoints, configured keys, retries and stale-subscription cleanup',async()=>{
  const oldFetch=globalThis.fetch,oldSend=webpush.sendNotification,restoreEnv=setEnv();
  const mock=mockPostgrest();globalThis.fetch=mock.fetch;
  const sent:{payload:string;endpoint:string}[]=[];let status=0;
  webpush.sendNotification=async(sub,payload)=>{if(status)throw Object.assign(new Error('push error'),{statusCode:status});sent.push({payload:String(payload),endpoint:sub.endpoint});return {statusCode:201,headers:{},body:''};};
  try{
    const sub=subscription();assert.ok(validPushSubscription(sub));
    for(const endpoint of ['http://fcm.googleapis.com/fcm/send/test','https://127.0.0.1/','https://fcm.googleapis.com.evil.test/test','https://user@fcm.googleapis.com/test'])assert.equal(validPushSubscription({...sub,endpoint}),false);
    assert.equal(configuredVapid().publicKey,vapid.publicKey);
    process.env.VAPID_PRIVATE_KEY=webpush.generateVAPIDKeys().privateKey;assert.throws(()=>configuredVapid());process.env.VAPID_PRIVATE_KEY=vapid.privateKey;
    mock.tables.set('aus_trip_itinerary',[{room_id:hashText(keyA),id:ROOM_MARKER_ID,payload:{id:ROOM_MARKER_ID,kind:'note'}}]);
    const call=async(body:unknown)=>{const response=await pushApi(request(body));return {status:response.status,body:await response.json()};};
    assert.equal((await call({key:keyB,action:'register',subscription:sub})).status,404);
    assert.equal((await call({key:keyA,action:'register',subscription:{...sub,endpoint:'https://example.com/'}})).status,400);
    assert.equal((await call({key:keyA,action:'register',subscription:sub})).status,200);
    assert.equal((await call({key:keyA,action:'test',subscription:sub})).status,200);
    assert.equal((await call({key:keyA,action:'notify',kind:'ping',eventId:ping.id})).status,404);
    await roomApi(request({key:keyA,action:'write',events:[ping]}));
    assert.equal((await call({key:keyA,action:'notify',kind:'ping',eventId:ping.id})).body.accepted,1);
    assert.equal(JSON.parse(sent.at(-1)!.payload).tag,ping.id);
    // A lost response can be retried; the shared notification tag helps replace duplicates.
    assert.equal((await call({key:keyA,action:'notify',kind:'ping',eventId:ping.id})).status,200);
    assert.equal(JSON.parse(sent.at(-1)!.payload).tag,ping.id);
    status=503;assert.equal((await call({key:keyA,action:'test',subscription:sub})).status,503);
    status=410;assert.equal((await call({key:keyA,action:'test',subscription:sub})).status,503);
    assert.equal((await call({key:keyA,action:'test',subscription:sub})).status,400);
  }finally{globalThis.fetch=oldFetch;webpush.sendNotification=oldSend;restoreEnv();}
});
