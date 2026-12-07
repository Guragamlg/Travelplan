import test from 'node:test';
import assert from 'node:assert/strict';
import {GET as mapResource} from '../src/app/api/map-resource/route';
import {allowedMapPath,proxyMapUrl} from '../src/lib/map-resource';
import {downloadMapRegion,mapRegions,savedMaps,tileNumbers} from '../src/lib/offline-maps';
import {createMapLimiter} from '../src/lib/map-throttle';

const originalFetch=globalThis.fetch;
test('map proxy only serves bounded, known OpenFreeMap resources with an identifying User-Agent',async()=>{
  for(const path of ['/styles/liberty','/styles/dark','/planet','/sprites/ofm_f384/ofm@2x.png','/fonts/Noto%20Sans%20Regular/0-255.pbf','/planet/20261122_124456_pt/12/3788/2381.pbf'])assert.ok(allowedMapPath(path),path);
  for(const path of ['/styles/../../secret','//example.com/x','/fonts/evil/0-255.pbf','/planet/abc/15/0/0.pbf','/planet/abc/3/9/0.pbf','/planet/a/1/0/0.pbf?secret=1','/planet/20261122_124456_pt/14/1/1.pbf','/fonts/Noto%20Sans%20Regular/1-255.pbf'])assert.equal(allowedMapPath(path),false,path);
  assert.throws(()=>proxyMapUrl('https://example.com/secret'));
  assert.throws(()=>proxyMapUrl('https://tiles.openfreemap.org/planet?x=1'));
  const seen:RequestInit[]=[];
  globalThis.fetch=async(_input,init)=>{seen.push(init||{});return new Response('map',{headers:{'content-type':'application/json'}});};
  try{
    const request=(path:string,headers?:HeadersInit)=>new Request(`https://trip.example${path}`,{headers});
    assert.equal((await mapResource(request('/api/map-resource?path=%2Fstyles%2Fliberty'))).status,200);
    assert.match(new Headers(seen[0].headers).get('user-agent')||'',/TheLongWayFamilyTrip/);
    assert.equal((await mapResource(request('/api/map-resource?path=%2Funknown'))).status,400);
    globalThis.fetch=async()=>new Response(new Uint8Array(500_001));
    assert.equal((await mapResource(request('/api/map-resource?path=%2Fstyles%2Fliberty',{'x-longway-offline':'1'}))).status,413);
  }finally{globalThis.fetch=originalFetch;}
});

test('each predefined regional download stays well below the tile limit',()=>{
  for(const region of mapRegions){
    let total=0;for(let z=0;z<=12;z++){const tiles=tileNumbers(region.bounds,z);assert.ok(tiles.every(([,x,y])=>x>=0&&y>=0&&x<2**z&&y<2**z&&allowedMapPath(`/planet/20261122_124456_pt/${z}/${x}/${y}.pbf`)));total+=tiles.length*(z<=6?2:1);}
    assert.ok(total>0&&total<=3000,`${region.name}: ${total}`);
  }
});

test('map proxy throttling bounds a warm instance but is explicitly not distributed',()=>{
  const limiter=createMapLimiter({windowMs:1000,perClient:2,global:3,parallel:2,maxClients:3});
  const one=limiter.acquire('a',5000),two=limiter.acquire('a',5000);assert.ok(one.ok&&two.ok);
  assert.equal(limiter.acquire('b',5001).ok,false,'concurrent in-flight bound');
  one.release();one.release();assert.equal(limiter.acquire('a',5001).ok,false,'per-client window bound');
  const three=limiter.acquire('b',5001);assert.ok(three.ok);two.release();three.release();
  assert.equal(limiter.acquire('c',5001).ok,false,'total window bound');
  const reset=limiter.acquire('a',6001);assert.ok(reset.ok);reset.release();
});

class MemoryCache{
  entries=new Map<string,Response>();
  key(value:RequestInfo|URL){return new URL(typeof value==='string'?value:value instanceof URL?value.href:value.url,'https://trip.example').href;}
  async put(key:RequestInfo|URL,response:Response){this.entries.set(this.key(key),response.clone());}
  async match(key:RequestInfo|URL){return this.entries.get(this.key(key))?.clone();}
  async keys(){return [...this.entries.keys()].map(url=>new Request(url));}
}
class MemoryCaches{
  data=new Map<string,MemoryCache>();
  async open(name:string){if(!this.data.has(name))this.data.set(name,new MemoryCache());return this.data.get(name)!;}
  async keys(){return [...this.data.keys()];}
  async delete(name:string){return this.data.delete(name);}
}

test('an explicitly requested region downloads sequentially and incomplete replacements are discarded',async()=>{
  const oldCaches=(globalThis as {caches?:unknown}).caches,oldNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');const caches=new MemoryCaches();
  Object.defineProperty(globalThis,'caches',{value:caches,configurable:true});
  Object.defineProperty(globalThis,'navigator',{value:{locks:{request:(_name:string,_options:unknown,callback:(lock:object)=>unknown)=>Promise.resolve(callback({}))}},configurable:true});
  let requests=0,active=0,maxActive=0,fail=false;
  globalThis.fetch=async input=>{
    requests++;active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,0));active--;
    const path=new URL(String(input),'https://trip.example').searchParams.get('path')||'';
    if(fail&&requests>3)return new Response('fail',{status:503});
    if(path.startsWith('/styles/'))return Response.json({version:8,sprite:'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',sources:{openmaptiles:{type:'vector',url:'https://tiles.openfreemap.org/planet'},ne2_shaded:{type:'raster',tiles:['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png']}},layers:[]});
    if(path==='/planet')return Response.json({tiles:['https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf']});
    return new Response('tile',{headers:{'content-type':'application/octet-stream'}});
  };
  try{
    const region=mapRegions.find(value=>value.id==='blue-mountains')!;const progress:string[]=[];
    const completed=await downloadMapRegion(region,value=>progress.push(value));
    assert.equal(maxActive,1);assert.ok(completed.tiles>100&&completed.tiles<3000);assert.ok(completed.bytes<49_000_000);
    assert.equal((await savedMaps()).length,1);assert.ok(progress.some(value=>value.includes('map tiles')));
    assert.ok(!(await caches.keys()).some(name=>name.startsWith('long-way-map-temp-')));
    fail=true;requests=0;
    await assert.rejects(downloadMapRegion(region,()=>{}));
    assert.equal((await savedMaps())[0].cacheName,completed.cacheName,'previous complete area survives a failed replacement');
    assert.ok(!(await caches.keys()).some(name=>name.startsWith('long-way-map-temp-')));
    // A quota failure during the final copy also retains the last completed version.
    fail=false;requests=0;const open=caches.open.bind(caches);
    caches.open=async name=>{const result=await open(name);if(name.startsWith('long-way-map-region-')&&name!==completed.cacheName)result.put=async()=>{throw new DOMException('full','QuotaExceededError');};return result;};
    await assert.rejects(downloadMapRegion(region,()=>{}),/Not enough browser storage/);
    assert.equal((await savedMaps())[0].cacheName,completed.cacheName);
    assert.ok(!(await caches.keys()).some(name=>name.startsWith('long-way-map-temp-')));
    Object.defineProperty(globalThis,'navigator',{value:{},configurable:true});
    await assert.rejects(downloadMapRegion(region,()=>{}),/Web Locks/);
  }finally{globalThis.fetch=originalFetch;if(oldCaches===undefined)delete (globalThis as {caches?:unknown}).caches;else Object.defineProperty(globalThis,'caches',{value:oldCaches,configurable:true});if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator);else delete (globalThis as {navigator?:unknown}).navigator;}
});
