import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import {bindCloudRoom, loadCloudRoomBinding, loadEvents, makeEvent, mergeEvents, saveEvents, validEvent, type TripEvent} from '../src/lib/storage';

class MemoryStorage implements Storage {
  private data = new Map<string,string>();
  get length(){return this.data.size;}
  clear(){this.data.clear();}
  getItem(key:string){return this.data.get(key) ?? null;}
  key(index:number){return [...this.data.keys()][index] ?? null;}
  removeItem(key:string){this.data.delete(key);}
  setItem(key:string,value:string){this.data.set(key,String(value));}
}
let factory:IDBFactory, local:MemoryStorage;
const event=(id:string,message:string,createdAt='2026-12-01T00:00:00.000Z'):TripEvent=>({id,kind:'ping',createdAt,data:{message}});
beforeEach(()=>{
  factory=new IDBFactory(); local=new MemoryStorage();
  Object.defineProperty(globalThis,'indexedDB',{value:factory,configurable:true,writable:true});
  Object.defineProperty(globalThis,'localStorage',{value:local,configurable:true,writable:true});
});

test('validation accepts all app payloads and rejects malformed or oversized input',()=>{
  const values:TripEvent[]=[
    makeEvent('ping',{message:'Hungry',sender:'Family'}),
    makeEvent('member',{memberId:'dad',name:'Dad',role:''}),
    makeEvent('expense',{description:'Coffee',amount:4.5,category:'Food'}),
    makeEvent('note',{day:3,target:'Lone Pine',note:''}),
    makeEvent('place',{day:3,name:'Detour',note:'Bring water',free:true,lat:-27.4,lon:153,photo:'https://upload.wikimedia.org/a.jpg'}),
  ];
  assert.ok(values.every(validEvent));
  assert.equal(validEvent({...values[0],data:{message:'x'.repeat(181)}}),false);
  assert.equal(validEvent({...values[3],data:{day:24,target:'place',note:'x'}}),false);
  assert.equal(validEvent({...values[2],data:{description:'x',amount:Infinity,category:'Food'}}),false);
  assert.equal(validEvent({...values[1],createdAt:'not-a-date'}),false);
  assert.equal(validEvent({...values[0],extra:'unexpected'}),false);
  assert.equal(validEvent({...values[0],data:{message:'hello',...Object.fromEntries(Array.from({length:7},(_,i)=>[`extra${i}`,'x'.repeat(1000)]))}}),false);
  assert.equal(validEvent(null),false);
});

test('merge is sorted and preserves the first immutable copy of an id',()=>{
  const first=event('event-1','first'), duplicate=event('event-1','replacement'), earlier=event('event-2','earlier','2026-11-30T00:00:00.000Z');
  assert.deepEqual(mergeEvents([first,duplicate],[earlier,duplicate]),[earlier,first]);
  assert.deepEqual(mergeEvents([], [event('event-b','b'),event('event-a','a')]).map(e=>e.id), ['event-a','event-b']);
});

test('IndexedDB keeps immutable records and merges concurrent saves',async()=>{
  await Promise.all([saveEvents([event('event-1','one')]),saveEvents([event('event-2','two')])]);
  assert.equal(await saveEvents([event('event-1','do not replace'),event('event-3','three')]),true);
  assert.deepEqual((await loadEvents()).map(e=>e.data.message),['one','two','three']);
});

test('fallback writes merge and migrate into IndexedDB when it returns',async()=>{
  await saveEvents([event('event-1','on indexeddb')]);
  Object.defineProperty(globalThis,'indexedDB',{value:{open(){throw new Error('blocked');}},configurable:true});
  assert.equal(await saveEvents([event('event-2','offline A')]),true);
  assert.equal(await saveEvents([event('event-3','offline B')]),true);
  assert.deepEqual((await loadEvents()).map(e=>e.data.message),['offline A','offline B']);
  Object.defineProperty(globalThis,'indexedDB',{value:factory,configurable:true});
  assert.deepEqual((await loadEvents()).map(e=>e.data.message),['on indexeddb','offline A','offline B']);
  local.removeItem('long-way-events');
  assert.deepEqual((await loadEvents()).map(e=>e.data.message),['on indexeddb','offline A','offline B']);
});

test('failure of both storage mechanisms is reported',async()=>{
  Object.defineProperty(globalThis,'indexedDB',{value:{open(){throw new Error('blocked');}},configurable:true});
  local.setItem=()=>{throw new Error('quota');};
  assert.equal(await saveEvents([event('event-1','unsaved')]),false);
});

test('a cloud history can be bound atomically to only one room across tabs',async()=>{
  const a='11111111-2222-4333-8444-555555555555', b='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const results=await Promise.allSettled([bindCloudRoom(a),bindCloudRoom(b)]);
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(results.filter(result=>result.status==='rejected').length,1);
  const selected=await loadCloudRoomBinding();
  assert.ok(selected===a || selected===b);
  const other=selected===a?b:a;
  await assert.rejects(bindCloudRoom(other),/already bound/);
  // A partial localStorage clear does not remove the IndexedDB binding.
  local.removeItem('long-way-bound-room');
  assert.equal(await loadCloudRoomBinding(),selected);
  assert.equal(local.getItem('long-way-bound-room'),selected);
  await assert.rejects(bindCloudRoom(other),/already bound/);
});

test('cloud binding fails closed if storage copies disagree or IndexedDB is blocked',async()=>{
  const a='11111111-2222-4333-8444-555555555555', b='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  await bindCloudRoom(a);
  local.setItem('long-way-bound-room',b);
  await assert.rejects(loadCloudRoomBinding(),/disagree/);
  Object.defineProperty(globalThis,'indexedDB',{value:{open(){throw new Error('blocked');}},configurable:true});
  local.removeItem('long-way-bound-room');
  await assert.rejects(loadCloudRoomBinding());
});


test('a surviving mirror restores the room binding after IndexedDB is removed',async()=>{
  const a='11111111-2222-4333-8444-555555555555', b='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  await bindCloudRoom(a);
  await new Promise<void>((resolve,reject)=>{const request=indexedDB.deleteDatabase('long-way-trip-v1');request.onsuccess=()=>resolve();request.onerror=()=>reject(request.error);});
  assert.equal(await loadCloudRoomBinding(),a);
  await assert.rejects(bindCloudRoom(b),/already bound/);
});
