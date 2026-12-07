import test from 'node:test';
import assert from 'node:assert/strict';
import {enforceRateLimit,readBoundedJson,resetDevelopmentLimits,clientIdentity} from '../src/lib/api-security';
import {normalizeRoomKey,roomFingerprint,validRoomKey} from '../src/lib/room-key';
import {createHash} from 'node:crypto';
import {safeSharedEvent} from '../src/lib/validate-shared-event';

const req=()=>new Request('https://trip.example/api/fx');
test('production limiting fails closed and sends only a keyed client hash to Supabase',async()=>{
  const keys=['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','TRIP_SERVER_SECRET','VERCEL_ENV','VERCEL'] as const;
  const old=Object.fromEntries(keys.map(k=>[k,process.env[k]])),original=globalThis.fetch;
  try{
    process.env.VERCEL_ENV='production';delete process.env.TRIP_SERVER_SECRET;delete process.env.NEXT_PUBLIC_SUPABASE_URL;resetDevelopmentLimits();
    assert.equal((await enforceRateLimit(req(),'fx'))?.status,503);
    process.env.NEXT_PUBLIC_SUPABASE_URL='https://project.supabase.co';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='sb_publishable_test';process.env.TRIP_SERVER_SECRET='a'.repeat(64);process.env.VERCEL='1';resetDevelopmentLimits();
    const request=new Request('https://trip.example/api/fx',{headers:{'x-vercel-forwarded-for':'192.0.2.5'}});
    let body:Record<string,string>={};globalThis.fetch=async(input,options)=>{assert.equal(new URL(String(input)).pathname,'/rest/v1/rpc/aus_trip_consume_limit');body=JSON.parse(String(options?.body));return Response.json(7);};
    const response=await enforceRateLimit(request,'fx');assert.equal(response?.status,429);assert.equal(response?.headers.get('Retry-After'),'7');
    assert.equal(body.p_route,'fx');assert.match(body.p_client,/^[0-9a-f]{64}$/);assert.notEqual(body.p_client,'192.0.2.5');assert.equal(body.p_secret,'a'.repeat(64));
    globalThis.fetch=async()=>{throw new Error('offline');};resetDevelopmentLimits();assert.equal((await enforceRateLimit(request,'fx'))?.status,503);
    delete process.env.VERCEL;assert.equal(clientIdentity(request),'shared');
  }finally{globalThis.fetch=original;for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}resetDevelopmentLimits();}
});

test('room fingerprint hashes the normalized private key, not the key bytes',async()=>{
  const key=normalizeRoomKey(`${'A'.repeat(32)}-${'A'.repeat(32)}`);
  assert.equal(validRoomKey(key),true);assert.equal(validRoomKey('bad'),false);
  assert.equal(await roomFingerprint(key),createHash('sha256').update(key,'utf8').digest('hex'));
  assert.notEqual(await roomFingerprint(key),createHash('sha256').update(Buffer.from(key,'hex')).digest('hex'));
});

test('JSON parsing caps real UTF-8 and chunked bytes, content type and malformed data',async()=>{
  const make=(body:BodyInit,headers:HeadersInit={})=>new Request('https://trip.example/',{method:'POST',headers:{'Content-Type':'application/json',...headers},body,duplex:'half'} as RequestInit);
  assert.deepEqual(await readBoundedJson(make('{"ok":true}'),20),{ok:true});
  await assert.rejects(readBoundedJson(make('{"x":"😀😀😀"}'),15),/too large/);
  await assert.rejects(readBoundedJson(make('{',{}),20),/Invalid JSON/);
  const chunks=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(8));controller.enqueue(new Uint8Array(8));controller.close();}});
  await assert.rejects(readBoundedJson(make(chunks),10),/too large/);
  const plain=new Request('https://trip.example/',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}'});
  await assert.rejects(readBoundedJson(plain,10),/JSON request/);
});

test('shared events reject control characters, unknown fields and untrusted photo links',()=>{
  const ping={id:'ping-123',kind:'ping',createdAt:'2026-12-01T00:00:00Z',data:{message:'Hello',sender:'Dad'}};
  assert.ok(safeSharedEvent(ping));assert.equal(safeSharedEvent({...ping,data:{...ping.data,extra:'secret'}}),false);assert.equal(safeSharedEvent({...ping,data:{message:'hello\u0000'}}),false);
  const place={id:'place-123',kind:'place',createdAt:ping.createdAt,data:{day:1,name:'Lookout',note:'',photo:'https://evil.example/x',photoSource:'https://commons.wikimedia.org/wiki/File:x',photoCredit:'Author',photoLicense:'CC0'}};
  assert.equal(safeSharedEvent(place),false);
  assert.ok(safeSharedEvent({...place,data:{...place.data,photo:'https://thumb.wikimedia.org/wikipedia/a.jpg'}}));
  assert.equal(safeSharedEvent({...place,id:'longway-day-01-v1'}),false);
});
