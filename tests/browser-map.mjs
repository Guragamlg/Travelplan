// Deterministic browser test of the map download/caching workflow. No provider is contacted.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {GeoJSONVT} from '@maplibre/geojson-vt';
import {fromGeojsonVt} from '@maplibre/vt-pbf';
const base=process.env.BASE_URL||'http://127.0.0.1:3000';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
// Actual pinned styles/sprites/glyphs are local test fixtures. The vector tile is
// entirely synthetic; the test never downloads OpenStreetMap or provider data.
const tile=feature=>new GeoJSONVT({type:'FeatureCollection',features:[feature]}).getTile(0,0,0);
const vector=Buffer.from(fromGeojsonVt({
  water:tile({type:'Feature',properties:{class:'ocean'},geometry:{type:'Polygon',coordinates:[[[-170,-80],[170,-80],[170,80],[-170,80],[-170,-80]]]}}),
  transportation:tile({type:'Feature',properties:{class:'primary'},geometry:{type:'LineString',coordinates:[[-170,80],[170,-80]]}}),
  place:tile({type:'Feature',properties:{class:'city',rank:1,name:'Test City',name_en:'Test City'},geometry:{type:'Point',coordinates:[0,0]}}),
},{version:2})).toString('base64');
const root=new URL('./fixtures/map/',import.meta.url),fixture={};
for(const style of ['liberty','dark']){
  const body=(await readFile(new URL(`styles/${style}.json`,root),'utf8')).replaceAll('__TILEJSON_DOMAIN__','tiles.openfreemap.org');
  fixture[`/styles/${style}`]={data:Buffer.from(body).toString('base64'),type:'application/json'};
}
for(const suffix of ['.json','.png','@2x.json','@2x.png']){
  fixture[`/sprites/ofm_f384/ofm${suffix}`]={data:(await readFile(new URL(`sprites/ofm${suffix}`,root))).toString('base64'),type:suffix.endsWith('.png')?'image/png':'application/json'};
}
for(const font of ['Regular','Bold','Italic'])for(const range of ['0-255','256-511','8192-8447']){
  fixture[`/fonts/Noto Sans ${font}/${range}.pbf`]={data:(await readFile(new URL(`fonts/${font}/${range}.pbf`,root))).toString('base64'),type:'application/x-protobuf'};
}
const errors=[];
try{
  await context.addInitScript(({vector,fixture})=>{
    const native=window.fetch.bind(window);
    window.fetch=async(input,options)=>{
      const url=new URL(typeof input==='string'?input:input instanceof Request?input.url:String(input),location.href);
      const headers=new Headers(options?.headers);
      if(url.origin!==location.origin||url.pathname!=='/api/map-resource'||headers.get('x-longway-offline')!=='1')return native(input,options);
      const path=decodeURIComponent(url.searchParams.get('path')||'');
      const saved=fixture[path];
      if(saved)return new Response(Uint8Array.from(atob(saved.data),c=>c.charCodeAt(0)),{headers:{'Content-Type':saved.type}});
      if(path==='/planet')return Response.json({tilejson:'3.0.0',minzoom:0,maxzoom:12,tiles:['https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf']});
      if(path.startsWith('/natural_earth/')&&path.endsWith('.png'))return native('/icons/icon-192.png');
      if(path.startsWith('/planet/')&&path.endsWith('.pbf'))return new Response(Uint8Array.from(atob(vector),c=>c.charCodeAt(0)));
      return new Response('Unexpected map fixture request',{status:404});
    };
  },{vector,fixture});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'load'});await page.getByRole('heading',{level:1}).first().waitFor();await page.locator('.profile-picker').getByRole('button',{name:/Guragam/}).click();
  await page.getByRole('button',{name:/Connection status/}).click();await page.getByText('Guide saved offline',{exact:true}).waitFor({timeout:45000});await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Route',exact:true}).click();
  await page.getByRole('button',{name:'Download this region'}).click();
  await page.getByText(/Ipswich & Brisbane saved/).waitFor({timeout:45000});
  await page.locator('.map-download select').selectOption('blue-mountains');
  await page.getByRole('button',{name:'Download this region'}).click();
  await page.getByText(/Blue Mountains saved/).waitFor({timeout:45000});
  const downloaded=await page.evaluate(async()=>{
    const names=(await caches.keys()).filter(name=>name.startsWith('long-way-map-region-'));
    const brisbane=names.find(name=>name.startsWith('long-way-map-region-brisbane-'));
    const cache=await caches.open(brisbane);const manifest=await (await cache.match('/__long-way-offline-map__')).json();
    return {names,brisbane,manifest,count:(await cache.keys()).length};
  });
  assert.equal(downloaded.names.length,2);assert.equal(downloaded.manifest.id,'brisbane');assert.ok(downloaded.manifest.tiles<3000);assert.ok(downloaded.count>downloaded.manifest.tiles);
  // A second tab cannot start a concurrent download on the same browser profile.
  await page.evaluate(()=>new Promise(resolve=>{void navigator.locks.request('long-way-map-download',async()=>{resolve();await new Promise(release=>{window.__releaseMapLock=release;});});}));
  const tab=await context.newPage();await tab.goto(base,{waitUntil:'load'});await tab.getByRole('button',{name:'Route',exact:true}).click();
  await tab.getByRole('button',{name:'Download this region'}).click();
  await tab.getByText(/Another map download is already running/).waitFor({timeout:30000});
  await page.evaluate(()=>window.__releaseMapLock());await tab.close();
  // A completed cache is usable after an offline reload, including the dynamically loaded renderer.
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Route',exact:true}).click();
  await page.getByRole('button',{name:'View Blue Mountains'}).click();
  await page.locator('.maplibregl-canvas').waitFor({timeout:30000});
  await page.waitForTimeout(1000);assert.equal(await page.getByText(/Some map resources are unavailable/).count(),0);
  await page.getByRole('button',{name:'View Ipswich & Brisbane'}).click();
  await page.locator('.maplibregl-canvas').waitFor({timeout:30000});
  await page.waitForFunction(()=>document.querySelector('.maplibregl-canvas')?.width>0);
  assert.ok((await page.locator('.map-canvas').screenshot()).length>1000,'dark renderer produces visible pixels');
  // Recreate the renderer with the real pinned Liberty style as well as Dark.
  await page.getByRole('button',{name:'Settings: switch profile and preferences'}).click();
  await page.getByLabel('Map style').selectOption('light');
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('.maplibregl-canvas').waitFor({timeout:30000});
  await page.waitForTimeout(1200);
  assert.ok((await page.locator('.map-canvas').screenshot()).length>1000,'light renderer produces visible pixels');
  assert.equal(await page.getByText(/Some map resources are unavailable/).count(),0);
  const fromWorker=await page.evaluate(async name=>{
    const params=new URLSearchParams({path:'/styles/dark',cache:name});const response=await fetch(`/api/map-resource?${params}`);return response.json();
  },downloaded.brisbane);
  assert.equal(fromWorker.version,8);assert.ok(fromWorker.layers.length>40);
  assert.equal(fromWorker.sources.openmaptiles.url,'https://tiles.openfreemap.org/planet');
  const tileLength=await page.evaluate(async name=>{
    const cache=await caches.open(name);const request=(await cache.keys()).find(item=>decodeURIComponent(item.url).includes('/planet/20261122_124456_pt/'));
    return request?(await (await cache.match(request)).arrayBuffer()).byteLength:0;
  },downloaded.brisbane);
  assert.equal(tileLength,Buffer.from(vector,'base64').length,'actual vector bytes are stored in the snapshot');
  const missing=await page.evaluate(async name=>{
    const params=new URLSearchParams({path:'/fonts/Noto%20Sans%20Regular/1024-1279.pbf',cache:name});
    const response=await fetch(`/api/map-resource?${params}`);return response.status;
  },downloaded.brisbane);
  assert.equal(missing,404,'missing snapshot resources must not fall back to the live provider');
  assert.equal(await page.getByText(/Some map resources are unavailable/).count(),0);
  // Independently switch all three new overlays. The Dad parking reference
  // overlaps the day-4 trip pin; its translated dot must be clickable without
  // also opening the underlying trip popup. Then hide it and open the trip pin.
  const dad=page.getByLabel('Dad · fuel & parking'),uncle=page.getByLabel('Uncle · chargers'),explore=page.getByLabel('Explore · ideas');
  assert.deepEqual([await dad.isChecked(),await uncle.isChecked(),await explore.isChecked()],[false,true,false]);
  await dad.check();await uncle.uncheck();await explore.check();
  assert.deepEqual([await dad.isChecked(),await uncle.isChecked(),await explore.isChecked()],[true,false,true]);
  await page.locator('.map-side-card select').selectOption('4');await page.waitForTimeout(900);
  const referenceCanvas=page.locator('.maplibregl-canvas'),referenceBox=await referenceCanvas.boundingBox();assert.ok(referenceBox);
  await referenceCanvas.click({position:{x:referenceBox.width/2-14,y:referenceBox.height/2}});
  const reference=page.locator('.maplibregl-popup-content').filter({hasText:'Commuter parking'});await reference.waitFor({timeout:10000});
  assert.equal(await page.locator('.maplibregl-popup-content').count(),1,'the overlapping trip pin must not open a second popup');
  assert.match(await reference.getByRole('link',{name:'Research source'}).getAttribute('href'),/translink\.com\.au/);
  await page.locator('.maplibregl-popup-close-button').click();await dad.uncheck();await uncle.check();await explore.uncheck();
  assert.deepEqual([await dad.isChecked(),await uncle.isChecked(),await explore.isChecked()],[false,true,false]);
  await page.waitForTimeout(300);await referenceCanvas.click({position:{x:referenceBox.width/2,y:referenceBox.height/2}});
  const tripPin=page.locator('.maplibregl-popup-content').filter({hasText:'Day 4.'});await tripPin.waitFor({timeout:10000});
  await page.locator('.maplibregl-popup-close-button').click();

  // Select a day whose first pin is in the saved area. The renderer centers on
  // that pin; its popup should show the same offline image and attribution.
  await page.locator('.map-side-card select').selectOption('3');
  await page.waitForTimeout(900);
  const canvas=page.locator('.maplibregl-canvas'),box=await canvas.boundingBox();assert.ok(box);
  await canvas.click({position:{x:box.width/2,y:box.height/2}});
  const popup=page.locator('.maplibregl-popup-content').filter({hasText:'Hertz Ipswich Downtown'});await popup.waitFor({timeout:10000});
  assert.match(await popup.textContent(),/Hertz Ipswich Downtown/);
  assert.match(await popup.textContent(),/not our rental car or branch/);assert.match(await popup.textContent(),/Day 3\./);
  assert.equal(await popup.locator('img').getAttribute('src'),'/places/base-3-0.jpg');
  await popup.getByRole('button',{name:/Expand photo/}).click();
  const dialog=page.getByRole('dialog',{name:'Hertz Ipswich Downtown'});await dialog.waitFor();
  assert.match(await dialog.textContent(),/LuvsMG481.*CC BY-SA 4\.0/);await dialog.getByRole('button',{name:'Close'}).click();
  assert.deepEqual(errors,[]);
  console.log(`Offline MapLibre browser test passed: ${downloaded.manifest.tiles} synthetic tiles, pinned styles/sprites/glyphs, cross-tab lock, independent reference layers, offline reload and attributed photo popup.`);
}finally{await context.close();await browser.close();}
