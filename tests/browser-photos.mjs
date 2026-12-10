// End-to-end photo review, independent of real external providers.
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import LZString from 'lz-string';
const children=event=>{if(event?.data?.target!=='__aggu_batch_v1__')return [];const data=event.data,encoded=[data.note,...['part1','part2','part3','part4','part5'].map(key=>data[key]||'')].join('');return JSON.parse(LZString.decompressFromBase64(encoded)).changes;};
const base=process.env.BASE_URL||'http://127.0.0.1:3000';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const errors=[];await mkdir('.arena/screenshots',{recursive:true});await mkdir('.arena/pdf-review',{recursive:true});
const photo=(title,sha)=>({url:`https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/${title}.jpg/900px-${title}.jpg`,source:`https://commons.wikimedia.org/wiki/File:${title}.jpg`,
  credit:'Test Photographer',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',sha1:sha.repeat(40),alt:`${title} in Brisbane`,caption:`${title} · verify this match`});
const manual=photo('Test_New_Lookout','f'),aggu=photo('Coastal_Rock_Lookout','e');
const imageBytes=await readFile('public/places/base-3-4.jpg');
// A valid JPEG with distinct bytes, so jsPDF does not deduplicate it with a bundled image.
const headerEnd=4+imageBytes.readUInt16BE(4);
const familyFixture=Buffer.concat([imageBytes.subarray(0,headerEnd),Buffer.from([255,254,0,9]),Buffer.from('Fixture'),imageBytes.subarray(headerEnd)]);
const setup=async context=>{
  await context.addInitScript(()=>localStorage.setItem('long-way-active-profile-v1','guragam'));
  await context.route('**/api/weather?*',r=>r.fulfill({json:{temperature:27,uv:7}}));
  await context.route('**/api/fx',r=>r.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test'}}));
};
try{
  const desktop=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});await setup(desktop);
  await desktop.route('https://upload.wikimedia.org/**',r=>r.fulfill({status:200,contentType:'image/jpeg',body:imageBytes}));
  await desktop.route('**/api/enrich-place?*',r=>r.fulfill({json:{name:'Test New Lookout',latitude:-27.45,longitude:153.05,description:'Check the view.'}}));
  const exclusions=[];
  await desktop.route('**/api/place-photo',r=>{const body=r.request().postDataJSON();exclusions.push(body.exclude);return r.fulfill({json:{photo:body.place.includes('Coastal Rock')?aggu:manual}});});
  await desktop.route('**/api/aggu-ai',r=>r.fulfill({json:{provider:'test',override:false,reply:'Please review.',toolCall:{name:'add_itinerary_stop',args:{dayNumber:3,title:'Coastal Rock Lookout',category:'nature',time:'09:45',address:'1 Example Road, Brisbane',coordinates:{lat:-27.45,lon:153.05},notes:'Bring water.',estimatedCostAud:12.5}}}}));
  const p=await desktop.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base,{waitUntil:'load'});await p.locator('#profile-heading').waitFor();
  await p.getByRole('button',{name:'Day by day'}).click();
  const initial=p.locator('.stop-item');await initial.first().waitFor();assert.equal(await initial.count(),3);
  assert.equal(new Set(await initial.locator('.stop-photo img').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('src')))).size,3);
  await initial.first().getByRole('button',{name:/Expand photo/}).click();
  const expanded=p.getByRole('dialog',{name:'Brisbane Airport (BNE)'});await expanded.waitFor();assert.match(await expanded.textContent(),/Kgbo.*CC BY-SA 4\.0/);
  await p.screenshot({path:'.arena/screenshots/photo-lightbox-desktop.png'});await expanded.getByRole('button',{name:'Close'}).click();
  await p.getByRole('button',{name:'Add a stop'}).click();await p.getByLabel('Place name').fill('Test New Lookout');await p.getByRole('button',{name:'Find place online'}).click();
  await p.getByText(/Review the suggested image below/).waitFor({timeout:30000});const confirm=p.getByLabel('This image matches; use it for this stop');
  assert.equal(await confirm.isChecked(),false);await confirm.check();await p.getByRole('button',{name:'Save stop'}).click();
  let added=p.locator('.stop-item').filter({has:p.getByRole('heading',{name:'Test New Lookout',exact:true})});await added.waitFor();
  assert.match(await added.locator('img').getAttribute('src'),/Test_New_Lookout/);assert.match(await added.textContent(),/Test Photographer.*CC BY 4\.0/);
  // A broken or repeated lookup is not silently reused, even when a provider returns it again.
  await p.getByRole('button',{name:'Add a stop'}).click();await p.getByLabel('Place name').fill('Another Lookout');await p.getByRole('button',{name:'Find place online'}).click();
  await p.getByText(/No verified photo suggestion is available/).waitFor();assert.ok(exclusions.at(-1).includes(`sha1:${'f'.repeat(40)}`));
  await p.getByRole('button',{name:'Save stop'}).click();
  const missing=p.locator('.stop-item').filter({has:p.getByRole('heading',{name:'Another Lookout',exact:true})});assert.match(await missing.textContent(),/PHOTO UNAVAILABLE/);assert.equal(await missing.locator('img').count(),0);
  // Aggu uses the same opt-in photo review and stores the attribution with the event.
  await p.getByRole('button',{name:'Aggu’s AI',exact:true}).click();
  await p.getByLabel('Ask Aggu’s AI').fill('Add "Coastal Rock Lookout" to day 3');await p.getByRole('button',{name:'Send message'}).click();
  await p.getByText('REVIEW THE CHANGE').waitFor({timeout:30000});
  const agguCheck=p.getByLabel('This image matches; use it for this stop.');assert.equal(await agguCheck.isChecked(),false);await agguCheck.check();
  await p.getByRole('button',{name:'Apply change'}).click();await p.getByText(/saved on this device\./i).last().waitFor();
  await p.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
  await p.getByRole('button',{name:/Koalas & a city lookout/}).click();
  const agguStop=p.locator('.stop-item').filter({has:p.getByRole('heading',{name:/Coastal Rock Lookout/})});await agguStop.waitFor();
  assert.match(await agguStop.locator('img').getAttribute('src'),/Coastal_Rock_Lookout/);assert.match(await agguStop.textContent(),/Test Photographer/);
  await p.waitForFunction(async()=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('long-way-trip-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    const result=await new Promise((resolve,reject)=>{const req=db.transaction('events').objectStore('events').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});db.close();
    return result.some(event=>event.data.target==='__aggu_batch_v1__');
  });
  const stored=await p.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('long-way-trip-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    const events=await new Promise((resolve,reject)=>{const req=db.transaction('events').objectStore('events').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});db.close();return events.find(event=>event.data.target==='__aggu_batch_v1__');
  });
  const detail=children(stored).find(event=>event.data.name==='Coastal Rock Lookout');assert.ok(detail);assert.ok(Object.keys(stored.data).length<=15);assert.ok(Object.keys(detail.data).length>15);assert.equal(detail.data.photoLicenseUrl,'https://creativecommons.org/licenses/by/4.0/');
  assert.equal(detail.data.time,'09:45');assert.equal(detail.data.estimatedCostAud,12.5);assert.equal(detail.data.lat,-27.45);assert.equal(detail.data.lon,153.05);
  await p.reload({waitUntil:'load'});await p.getByRole('button',{name:'Day by day'}).click();await p.getByRole('button',{name:/Koalas & a city lookout/}).click();
  const reloaded=p.locator('.stop-item').filter({has:p.getByRole('heading',{name:/Coastal Rock Lookout/})});await reloaded.waitFor();
  assert.equal(await reloaded.getByRole('link',{name:'CC BY 4.0'}).getAttribute('href'),'https://creativecommons.org/licenses/by/4.0/');
  await desktop.close();

  // A fresh device caches all baseline pictures before claiming offline readiness.
  const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});await setup(phone);
  const m=await phone.newPage();m.on('pageerror',e=>errors.push(e.message));await m.goto(base,{waitUntil:'load'});await m.locator('#profile-heading').waitFor();
  await m.getByRole('button',{name:/Connection status/}).click();await m.getByText('Guide saved offline',{exact:true}).waitFor({timeout:90000});
  const count=await m.evaluate(async()=>{const c=await caches.open('long-way-shell-v16');return (await c.keys()).filter(req=>new URL(req.url).pathname.startsWith('/places/')&&req.url.endsWith('.jpg')).length;});assert.equal(count,84);
  await m.getByRole('button',{name:'Close',exact:true}).click();
  // Seed a readable Wikimedia response (as a successful CORS image load would)
  // to test the actual worker's offline image-to-PDF path without provider access.
  await m.evaluate(async({url,bytes})=>{const cache=await caches.open('long-way-wiki-v1');await cache.put(url,new Response(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)),{headers:{'content-type':'image/jpeg'}}));},{url:manual.url,bytes:familyFixture.toString('base64')});
  await phone.route('**/api/enrich-place?*',r=>r.fulfill({json:{name:'Test New Lookout',latitude:-27.45,longitude:153.05}}));
  await phone.route('**/api/place-photo',r=>r.fulfill({json:{photo:manual}}));
  await m.getByRole('button',{name:'Days',exact:true}).click();await m.getByRole('button',{name:'Add a stop'}).click();
  await m.getByLabel('Place name').fill('Test New Lookout');await m.getByRole('button',{name:'Find place online'}).click();
  await m.getByText(/Review the suggested image below/).waitFor({timeout:30000});await m.getByLabel('This image matches; use it for this stop').check();await m.getByRole('button',{name:'Save stop'}).click();
  await m.getByRole('heading',{name:'Test New Lookout'}).waitFor();
  await phone.setOffline(true);await m.reload({waitUntil:'domcontentloaded'});await m.getByRole('button',{name:'Days',exact:true}).click();
  const first=m.locator('.stop-item').first();await first.locator('img').waitFor();await m.waitForFunction(()=>{const img=document.querySelector('.stop-item img');return img&&img.complete&&img.naturalWidth>0;});
  assert.equal(await first.locator('img').getAttribute('src'),'/places/base-1-0.jpg');
  const familyPhoto=m.locator('.stop-item').filter({has:m.getByRole('heading',{name:'Test New Lookout',exact:true})});await familyPhoto.waitFor();
  await m.waitForFunction(()=>{const heading=[...document.querySelectorAll('.stop-item h5')].find(node=>node.textContent==='Test New Lookout');const img=heading?.closest('.stop-item')?.querySelector('img');return img&&img.complete&&img.naturalWidth>0;});
  const familyDownload=await Promise.all([m.waitForEvent('download',{timeout:120000}),familyPhoto.getByRole('button',{name:'Place PDF'}).click()]);
  const familyPdf=(await readFile(await familyDownload[0].path())).toString('latin1');assert.equal((familyPdf.match(/\/Subtype \/Image/g)||[]).length,1);assert.match(familyPdf,/Test Photographer/);
  await m.getByRole('button',{name:/Wildlife & an old friend/}).click();
  const koala=m.locator('.stop-item').filter({has:m.getByRole('heading',{name:'Featherdale Sydney Wildlife Park',exact:true})});
  assert.match(await koala.textContent(),/not Featherdale Wildlife Park/);assert.equal(await koala.locator('img').getAttribute('src'),'/places/phase5-10-featherdale.jpg');
  await koala.scrollIntoViewIfNeeded();await m.screenshot({path:'.arena/screenshots/photo-stop-mobile.png'});
  assert.deepEqual(await m.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]),[390,390]);
  const download=async(button,name)=>{const [d]=await Promise.all([m.waitForEvent('download',{timeout:120000}),button.click()]);const path=`.arena/pdf-review/browser-${name}.pdf`;await d.saveAs(path);return (await readFile(path)).toString('latin1');};
  const placePdf=await download(koala.getByRole('button',{name:'Place PDF'}),'place');assert.equal((placePdf.match(/\/Subtype \/Image/g)||[]).length,1);assert.match(placePdf,/not Featherdale Wildlife Park/);
  const dayPdf=await download(m.getByRole('button',{name:'Day PDF'}),'day');assert.equal((dayPdf.match(/\/Subtype \/Image/g)||[]).length,4);assert.match(dayPdf,/creativecommons\.org/);
  const master=await download(m.getByRole('button',{name:'Master trip PDF'}),'master');assert.equal((master.match(/\/Subtype \/Image/g)||[]).length,47);assert.match(master,/not Yamanto Central/);assert.match(master,/Test New Lookout/);
  await phone.close();assert.deepEqual(errors,[]);
  console.log('Photo browser checks passed: labelled, attributed and expandable images; manual/Aggu opt-in; duplicate rejection; 84 retained offline stop-photo assets; cached family photo; offline place, day and master PDFs.');
}finally{await browser.close();}
