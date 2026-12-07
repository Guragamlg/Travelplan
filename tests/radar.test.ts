import test from 'node:test';
import assert from 'node:assert/strict';
import {GET} from '../src/app/api/radar/route';
import {resetDevelopmentLimits} from '../src/lib/api-security';
import {approximateSearchLocation, distanceKm} from '../src/lib/radar';
const request=(query:string)=>new Request(`https://trip.example/api/radar?${query}`);

test('radar rejects invalid searches, rounds the search area and computes distances',async()=>{
  resetDevelopmentLimits();assert.equal((await GET(request('type=bad&lat=-27&lon=153'))).status,400);
  assert.equal((await GET(request('type=fuel&lat=500&lon=153'))).status,400);
  assert.deepEqual(approximateSearchLocation(-27.474321,153.023456),[-27.47,153.02]);
  assert.equal(distanceKm(-27,153,-27,153),0);assert.ok(distanceKm(-27,153,-27.01,153)>1);
});
test('radar returns truthful OSM metadata and never sends the name filter upstream',async()=>{
  resetDevelopmentLimits();const original=globalThis.fetch;let upstream='',query='';
  globalThis.fetch=async(input,init)=>{upstream=String(input);query=String(init?.body);return Response.json({elements:[
    {id:10,type:'node',lat:-27.47,lon:153.02,tags:{name:'City parking',charge:'$4/hour',maxheight:'2.1',fee:'yes'}},
    {id:11,type:'node',lat:-28,lon:153,tags:{name:'Far away parking'}},
  ]});};
  try{const response=await GET(request('type=parking&lat=-27.474321&lon=153.023456&q=City'));const body=await response.json();
    assert.equal(body.places.length,1);assert.equal(body.places[0].charge,'$4/hour');assert.equal(body.places[0].height,'2.1');assert.equal(body.pricesAvailable,false);
    assert.equal(new URL(upstream).hostname,'overpass.private.coffee');assert.match(query,/around:6000,-27\.47,153\.02/);
    assert.ok(!query.includes('-27.474321'));assert.ok(!query.toLowerCase().includes('city'));
  }finally{globalThis.fetch=original;}
});
test('radar uses nearby Photon tag search for fuel even when names lack petrol',async()=>{
  resetDevelopmentLimits();const original=globalThis.fetch;const requests:string[]=[];
  globalThis.fetch=async input=>{
    const url=String(input);requests.push(url);
    return url.includes('overpass')?new Response('',{status:503}):Response.json({features:[
      {properties:{name:'BP',osm_key:'amenity',osm_value:'fuel',osm_type:'W',osm_id:1,street:'Milton Road'},geometry:{coordinates:[153.0234,-27.4743]}},
      {properties:{name:'Shell',osm_key:'amenity',osm_value:'fuel',osm_type:'N',osm_id:1},geometry:{coordinates:[153.02,-27.47]}},
      {properties:{name:'Wrong type',osm_key:'amenity',osm_value:'cafe'},geometry:{coordinates:[153.02,-27.47]}},
      {properties:{name:'Wrong key',osm_key:'shop',osm_value:'fuel'},geometry:{coordinates:[153.02,-27.47]}},
      {properties:{name:'Far away',osm_key:'amenity',osm_value:'fuel'},geometry:{coordinates:[153.02,-28]}},
    ]});
  };
  try{
    const body=await (await GET(request('type=fuel&lat=-27.474321&lon=153.023456'))).json();
    assert.equal(body.source,'Photon fallback');assert.deepEqual(body.places.map((p:{name:string})=>p.name),['BP','Shell']);
    assert.deepEqual(body.places.map((p:{id:string})=>p.id),['photon-W-1','photon-N-1']);assert.equal(body.pricesAvailable,false);
    const url=new URL(requests[1]);assert.equal(url.hostname,'photon.komoot.io');assert.equal(url.pathname,'/reverse');
    assert.equal(url.searchParams.get('lat'),'-27.47');assert.equal(url.searchParams.get('lon'),'153.02');
    assert.equal(url.searchParams.get('radius'),'6');assert.equal(url.searchParams.get('limit'),'50');
    assert.deepEqual(url.searchParams.getAll('osm_tag'),['amenity:fuel']);assert.equal(url.searchParams.has('q'),false);
    resetDevelopmentLimits();requests.length=0;
    const filtered=await (await GET(request('type=fuel&lat=-27.474321&lon=153.023456&q=Shell'))).json();
    assert.deepEqual(filtered.places.map((p:{name:string})=>p.name),['Shell']);assert.equal(new URL(requests[1]).searchParams.has('q'),false);
  }finally{globalThis.fetch=original;}
});
test('radar asks Photon for all supported food categories and handles provider outages',async()=>{
  resetDevelopmentLimits();const original=globalThis.fetch;let photon='';
  globalThis.fetch=async input=>{
    if(String(input).includes('overpass'))throw new Error('offline');
    photon=String(input);return Response.json({features:[
      {properties:{name:'Corner Cafe',osm_key:'amenity',osm_value:'cafe',osm_id:3},geometry:{coordinates:[153.02,-27.47]}},
      {properties:{name:'Restaurant',osm_key:'amenity',osm_value:'restaurant',osm_id:4},geometry:{coordinates:[153.02,-27.47]}},
    ]});
  };
  try{
    const body=await (await GET(request('type=food&lat=-27.47&lon=153.02'))).json();
    assert.equal(body.places.length,2);assert.deepEqual(new URL(photon).searchParams.getAll('osm_tag'),['amenity:restaurant','amenity:cafe','amenity:fast_food']);
    resetDevelopmentLimits();globalThis.fetch=async()=>{throw new Error('offline');};
    assert.equal((await GET(request('type=fuel&lat=-27.47&lon=153.02'))).status,503);
  }finally{globalThis.fetch=original;}
});
