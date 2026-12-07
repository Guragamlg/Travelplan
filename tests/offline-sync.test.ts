import test from 'node:test';
import assert from 'node:assert/strict';
import LZString from 'lz-string';
import {decodeOfflineUpdate, encodeOfflineBatches, joinOfflineParts, parseOfflinePart, type OfflinePart} from '../src/lib/offline-sync';
import {mergeEvents, type TripEvent} from '../src/lib/storage';

function randomText(length:number){let x=1234567;let result='';for(let i=0;i<length;i++){x=(Math.imul(x,1664525)+1013904223)>>>0;result+=String.fromCharCode(33+(x%90));}return result;}
const make=(id:number):TripEvent=>({id:`event-${String(id).padStart(4,'0')}`,kind:'ping',createdAt:'2026-12-01T10:00:00.000Z',data:{message:`Meeting point ${id}: ${randomText(50)} 🌞`}});

test('every normal QR page round-trips and covers a long history without duplicates',()=>{
  const source=Array.from({length:150},(_,i)=>make(i));
  const batch=encodeOfflineBatches([...source,source[0]]);
  assert.equal(batch.total,150);assert.ok(batch.pages.length>1);
  const collected:TripEvent[]=[];
  for(const page of batch.pages){assert.ok(page.code.length<=450);assert.equal(parseOfflinePart(page.code),null);collected.push(...decodeOfflineUpdate(page.code));}
  assert.deepEqual(mergeEvents([],collected),mergeEvents([],source));
});

test('large individual updates are split and can be reassembled in order',()=>{
  const extra=randomText(980), source:TripEvent={id:'large-event',kind:'place',createdAt:'2026-12-01T00:00:00Z',data:{day:2,name:'A detour',note:randomText(500),extra,extra2:randomText(979)}};
  const batch=encodeOfflineBatches([source]);
  assert.ok(batch.pages.length>1);assert.ok(batch.pages.every(page=>page.code.length<=450));
  const parts=batch.pages.map(page=>parseOfflinePart(page.code) as OfflinePart);
  assert.deepEqual(joinOfflineParts(parts),[source]);
  // Pages produced by the older 430-character chunk size must still import.
  const code=parts.map(part=>part.chunk).join(''),legacyCount=Math.ceil(code.length/430);
  const legacy=Array.from({length:legacyCount},(_,index)=>`LONGWAYP1:${parts[0].group}:${index+1}:${legacyCount}:${code.slice(index*430,(index+1)*430)}`);
  assert.ok(legacy.some(page=>page.length>450));
  assert.deepEqual(joinOfflineParts(legacy.map(page=>parseOfflinePart(page) as OfflinePart)),[source]);
  assert.throws(()=>joinOfflineParts(parts.slice(1)),/missing/);
  const mixed=parts.map((part,i)=>i===1?{...part,chunk:part.chunk.slice(0,-1)+'A'}:part);
  assert.throws(()=>joinOfflineParts(mixed),/belong together/);
});

test('invalid, malformed and wrong-trip QR payloads are rejected',()=>{
  assert.throws(()=>decodeOfflineUpdate('not-a-code'));
  assert.throws(()=>parseOfflinePart('LONGWAYP1:bad:1:999:abc'));
  const invalid='LONGWAY1:'+LZString.compressToEncodedURIComponent(JSON.stringify({version:1,trip:'wrong',events:[]}));
  assert.throws(()=>decodeOfflineUpdate(invalid),/invalid/);
  assert.deepEqual(decodeOfflineUpdate(encodeOfflineBatches([]).pages[0].code),[]);
});
