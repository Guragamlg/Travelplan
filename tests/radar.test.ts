import test from 'node:test';
import assert from 'node:assert/strict';
import {GET} from '../src/app/api/radar/route';
import {resetDevelopmentLimits} from '../src/lib/api-security';
import {distanceKm} from '../src/lib/radar';
const request=(query:string)=>new Request(`https://trip.example/api/radar?${query}`);

test('radar rejects invalid searches and computes distances',async()=>{
  resetDevelopmentLimits();assert.equal((await GET(request('type=bad&lat=-27&lon=153'))).status,400);
  assert.equal((await GET(request('type=fuel&lat=500&lon=153'))).status,400);
  assert.equal(distanceKm(-27,153,-27,153),0);assert.ok(distanceKm(-27,153,-27.01,153)>1);
});
test('radar returns truthful OSM metadata and never invents prices',async()=>{
  resetDevelopmentLimits();const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({elements:[{id:10,type:'node',lat:-27.47,lon:153.02,tags:{name:'City parking',charge:'$4/hour',maxheight:'2.1',fee:'yes'}},{id:11,type:'node',lat:-28,lon:153,tags:{name:'Far away'}}]});
  try{const response=await GET(request('type=parking&lat=-27.47&lon=153.02'));const body=await response.json();
    assert.equal(body.places.length,1);assert.equal(body.places[0].charge,'$4/hour');assert.equal(body.places[0].height,'2.1');assert.equal(body.pricesAvailable,false);
  }finally{globalThis.fetch=original;}
});
test('radar uses a bounded Photon fallback',async()=>{
  resetDevelopmentLimits();const original=globalThis.fetch;
  globalThis.fetch=async input=>String(input).includes('overpass')?new Response('',{status:503}):Response.json({features:[{properties:{name:'Servo',osm_value:'fuel',osm_id:1},geometry:{coordinates:[153.02,-27.47]}},{properties:{name:'Other',osm_value:'cafe'},geometry:{coordinates:[153.02,-27.47]}}]});
  try{const body=await (await GET(request('type=fuel&lat=-27.47&lon=153.02'))).json();assert.equal(body.source,'Photon fallback');assert.equal(body.places.length,1);assert.equal(body.places[0].name,'Servo');}
  finally{globalThis.fetch=original;}
});
