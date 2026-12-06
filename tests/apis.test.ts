import test from 'node:test';
import assert from 'node:assert/strict';
import {GET as weather} from '../src/app/api/weather/route';
import {GET as nearby} from '../src/app/api/nearby/route';
import {GET as fx} from '../src/app/api/fx/route';
import {GET as enrich} from '../src/app/api/enrich-place/route';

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
  globalThis.fetch=async input=>String(input).includes('open-meteo') ? json({current:{temperature_2m:28.2,weather_code:1,time:'2026-12-15T10:00'},daily:{uv_index_max:[9]},timezone:'Australia/Brisbane'}) : json({rates:{USD:0.65},date:'2026-12-01'});
  try {
    const weatherData=await (await weather(req('/api/weather?lat=-27.4&lon=153'))).json();
    assert.equal(weatherData.temperature,28.2);assert.equal(weatherData.uv,9);
    const currency=await (await fx()).json();assert.equal(currency.rate,0.65*3.6725);
    globalThis.fetch=async()=>{throw new Error('offline');};
    assert.equal((await weather(req('/api/weather?lat=-27.4&lon=153'))).status,503);
    assert.equal((await fx()).status,503);
  } finally {globalThis.fetch=originalFetch;}
});

test('nearby search filters unnamed results and preserves coordinates and dietary hints',async()=>{
  globalThis.fetch=async()=>json({elements:[
    {id:1,lat:-27.4,lon:153,tags:{name:'Cafe',amenity:'cafe','diet:vegetarian':'yes'}},
    {id:2,center:{lat:-27.5,lon:153.1},tags:{name:'Market',shop:'supermarket'}},
    {id:3,tags:{amenity:'restaurant'}},
  ]});
  try{const response=await nearby(req('/api/nearby?lat=-27.4&lon=153'));const body=await response.json();assert.equal(body.places.length,2);assert.deepEqual(body.places[0].dietary,['vegetarian']);assert.equal(body.places[1].lat,-27.5);}
  finally{globalThis.fetch=originalFetch;}
});

test('nearby search falls back to a bounded Nominatim restaurant query when Overpass is unavailable',async()=>{
  const requests:string[]=[];
  globalThis.fetch=async input=>{
    const url=String(input);requests.push(url);
    if(url.includes('overpass-api.de'))throw new Error('service unavailable');
    return json([{place_id:42,name:'Family Cafe',lat:'-27.47',lon:'153.02',type:'restaurant',display_name:'Family Cafe, Mary St, Brisbane',extratags:{cuisine:'malaysian','diet:halal':'yes'}},{place_id:43,name:'Missing location',lat:'invalid',lon:'153.02'}]);
  };
  try{
    const response=await nearby(req('/api/nearby?lat=-27.47&lon=153.02'));const body=await response.json();
    assert.equal(response.status,200);assert.equal(body.source,'Nominatim fallback');assert.equal(body.places.length,1);
    assert.equal(body.places[0].type,'malaysian');assert.deepEqual(body.places[0].dietary,['halal']);assert.equal(body.places[0].lat,-27.47);
    assert.equal(new URL(requests[1]).searchParams.get('bounded'),'1');assert.ok(new URL(requests[1]).searchParams.has('viewbox'));
    globalThis.fetch=async()=>{throw new Error('offline');};assert.equal((await nearby(req('/api/nearby?lat=-27.47&lon=153.02'))).status,503);
  }finally{globalThis.fetch=originalFetch;}
});

test('place lookup returns only Wikimedia photos with file-page attribution',async()=>{
  let trusted=true;
  globalThis.fetch=async input=>{
    const url=new URL(String(input));
    if(url.hostname==='nominatim.openstreetmap.org')return json([{name:'Lookout',display_name:'Australia',lat:'-27.4',lon:'153.0'}]);
    if(url.searchParams.has('generator'))return json({query:{pages:[{title:'Lookout',description:'A lookout',pageimage:'Lookout.jpg',thumbnail:{source:'https://upload.wikimedia.org/example.jpg'}}]}});
    return json({query:{pages:[{imageinfo:[{descriptionurl:trusted?'https://commons.wikimedia.org/wiki/File:Lookout.jpg':'https://evil.example/wiki/File:Lookout.jpg',extmetadata:{Artist:{value:'<a href="/">Jane &amp; Jo</a>'},LicenseShortName:{value:'CC BY-SA 4.0'}}}]}]}});
  };
  try{
    assert.equal((await enrich(req('/api/enrich-place?q=x'))).status,400);
    const good=await (await enrich(req('/api/enrich-place?q=Lookout'))).json();
    assert.equal(good.latitude,-27.4);assert.equal(good.photo.credit,'Jane & Jo');assert.equal(good.photo.license,'CC BY-SA 4.0');
    trusted=false;const bad=await (await enrich(req('/api/enrich-place?q=Lookout'))).json();assert.equal(bad.photo,null);
    globalThis.fetch=async()=>{throw new Error('offline');};
    assert.equal((await enrich(req('/api/enrich-place?q=Lookout'))).status,404);
  }finally{globalThis.fetch=originalFetch;}
});
