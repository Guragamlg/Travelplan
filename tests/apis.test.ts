import test from 'node:test';
import assert from 'node:assert/strict';
import {GET as weather} from '../src/app/api/weather/route';
import {GET as nearby} from '../src/app/api/nearby/route';
import {GET as fx} from '../src/app/api/fx/route';
import {GET as enrich} from '../src/app/api/enrich-place/route';
import {resetDevelopmentLimits} from '../src/lib/api-security';

const originalFetch=globalThis.fetch;
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const req=(path:string)=>new Request(`https://trip.example${path}`);

test('weather and nearby reject invalid coordinates without sending an upstream request',async()=>{
  globalThis.fetch=async()=>{throw new Error('must not call upstream');};
  try{
    assert.equal((await weather(req('/api/weather?lat=500&lon=153'))).status,400);
    assert.equal((await nearby(req('/api/nearby?lat=-27&lon=nan'))).status,400);
    assert.equal((await weather(req('/api/weather'))).status,400);
  }finally{globalThis.fetch=originalFetch;}
});

test('weather and FX parse provider responses and handle unavailable services',async()=>{
  globalThis.fetch=async input=>String(input).includes('open-meteo') ? json({current:{temperature_2m:28.2,weather_code:1,time:'2026-12-15T10:00'},daily:{uv_index_max:[9]},timezone:'Australia/Brisbane'}) : json({date:'2026-12-01',aud:{aed:2.387125}});
  try {
    const weatherData=await (await weather(req('/api/weather?lat=-27.4&lon=153'))).json();
    assert.equal(weatherData.temperature,28.2);assert.equal(weatherData.uv,9);
    const currency=await (await fx(req('/api/fx'))).json();assert.equal(currency.rate,2.387125);assert.equal(currency.date,'2026-12-01');
    globalThis.fetch=async()=>{throw new Error('offline');};
    assert.equal((await weather(req('/api/weather?lat=-27.4&lon=153'))).status,503);
    assert.equal((await fx(req('/api/fx'))).status,503);
  } finally {globalThis.fetch=originalFetch;}
});

test('FX falls back to the mirror and rejects invalid data from both sources',async()=>{
  const requests:string[]=[];
  globalThis.fetch=async input=>{
    const url=String(input);requests.push(url);
    if(url.includes('cdn.jsdelivr.net'))return json({date:'2026-02-30',aud:{aed:0}});
    return json({date:'2026-12-02',aud:{aed:2.42}});
  };
  try{
    const result=await (await fx(req('/api/fx'))).json();
    assert.equal(result.rate,2.42);assert.equal(result.date,'2026-12-02');
    assert.equal(result.source,'Fawaz Ahmed exchange-api');assert.equal(requests.length,2);
    globalThis.fetch=async()=>json({date:'2026-12-02',aud:{aed:-1}});
    assert.equal((await fx(req('/api/fx'))).status,503);
  }finally{globalThis.fetch=originalFetch;}
});

test('nearby search filters unnamed and distant results and preserves dietary hints',async()=>{
  resetDevelopmentLimits();globalThis.fetch=async()=>json({elements:[
    {id:1,lat:-27.4,lon:153,tags:{name:'Cafe',amenity:'cafe','diet:vegetarian':'yes'}},
    {id:2,center:{lat:-27.405,lon:153.005},tags:{name:'Market',shop:'supermarket'}},
    {id:3,tags:{amenity:'restaurant'}},
    {id:4,lat:-27.5,lon:153.1,tags:{name:'Far cafe',amenity:'cafe'}},
  ]});
  try{const response=await nearby(req('/api/nearby?lat=-27.4&lon=153'));const body=await response.json();assert.equal(body.places.length,2);assert.deepEqual(body.places[0].dietary,['vegetarian']);assert.equal(body.places[1].lat,-27.405);}
  finally{globalThis.fetch=originalFetch;}
});

test('nearby search falls back to bounded Photon food categories when Overpass is unavailable',async()=>{
  resetDevelopmentLimits();const requests:string[]=[];
  globalThis.fetch=async input=>{
    const url=String(input);requests.push(url);
    if(url.includes('overpass.private.coffee'))throw new Error('service unavailable');
    return json({features:[
      {properties:{osm_id:42,name:'Family Cafe',osm_key:'amenity',osm_value:'cafe',street:'Mary St',city:'Brisbane'},geometry:{coordinates:[153.02,-27.47]}},
      {properties:{osm_id:43,name:'Missing location',osm_key:'amenity',osm_value:'restaurant'},geometry:{coordinates:['invalid',-27.47]}},
      {properties:{osm_id:44,name:'Unrelated',osm_key:'shop',osm_value:'clothes'},geometry:{coordinates:[153.02,-27.47]}},
    ]});
  };
  try{
    const response=await nearby(req('/api/nearby?lat=-27.474321&lon=153.023456'));const body=await response.json();
    assert.equal(response.status,200);assert.equal(body.source,'Photon fallback');assert.equal(body.places.length,1);
    assert.equal(body.places[0].type,'cafe');assert.deepEqual(body.places[0].dietary,[]);assert.equal(body.places[0].lat,-27.47);
    const photon=new URL(requests[1]);assert.equal(photon.hostname,'photon.komoot.io');assert.equal(photon.pathname,'/reverse');
    assert.equal(photon.searchParams.get('lat'),'-27.47');assert.equal(photon.searchParams.get('lon'),'153.02');assert.equal(photon.searchParams.get('radius'),'2.5');
    assert.deepEqual(photon.searchParams.getAll('osm_tag'),['amenity:restaurant','amenity:cafe','amenity:fast_food','shop:supermarket']);
    resetDevelopmentLimits();globalThis.fetch=async()=>{throw new Error('offline');};assert.equal((await nearby(req('/api/nearby?lat=-27.47&lon=153.02'))).status,503);
  }finally{globalThis.fetch=originalFetch;}
});

test('place lookup returns only Wikimedia photos with file-page attribution',async()=>{
  resetDevelopmentLimits();
  let trusted=true;
  globalThis.fetch=async input=>{
    const url=new URL(String(input));
    if(url.hostname==='photon.komoot.io')return json({features:[{properties:{name:'Lookout'},geometry:{coordinates:[153,-27.4]}}]});
    if(url.searchParams.has('generator'))return json({query:{pages:[{title:'Lookout',description:'A lookout',pageimage:'Lookout.jpg',thumbnail:{source:'https://upload.wikimedia.org/example.jpg'}}]}});
    return json({query:{pages:[{imageinfo:[{descriptionurl:trusted?'https://commons.wikimedia.org/wiki/File:Lookout.jpg':'https://evil.example/wiki/File:Lookout.jpg',extmetadata:{Artist:{value:'<a href="/">Jane &amp; Jo</a>'},LicenseShortName:{value:'CC BY-SA 4.0'}}}]}]}});
  };
  try{
    assert.equal((await enrich(req('/api/enrich-place?q=x'))).status,400);
    const good=await (await enrich(req('/api/enrich-place?q=Lookout'))).json();
    assert.equal(good.latitude,-27.4);assert.equal(good.photo.credit,'Jane & Jo');assert.equal(good.photo.license,'CC BY-SA 4.0');
    resetDevelopmentLimits();trusted=false;const bad=await (await enrich(req('/api/enrich-place?q=Lookout'))).json();assert.equal(bad.photo,null);
    resetDevelopmentLimits();globalThis.fetch=async()=>{throw new Error('offline');};
    assert.equal((await enrich(req('/api/enrich-place?q=Lookout'))).status,404);
  }finally{globalThis.fetch=originalFetch;}
});
