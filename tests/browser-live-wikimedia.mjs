// Optional real-network smoke test. Start the built app locally and set
// TRIP_VERIFY_WIKI=1. Only this public Commons image is fetched; no room is joined.
// The suggestion API is stubbed to make the selected image deterministic, but
// the image itself must travel over the network through the actual service worker.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

if(process.env.TRIP_VERIFY_WIKI!=='1')throw new Error('Set TRIP_VERIFY_WIKI=1 to run the real Wikimedia cache smoke test.');
const base=process.env.BASE_URL||'http://127.0.0.1:3000';
const photo={
  url:'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Centenary_Highway.jpg/960px-Centenary_Highway.jpg',
  source:'https://commons.wikimedia.org/wiki/File:Centenary_Highway.jpg',
  credit:'Shiftchange',license:'Public domain',licenseUrl:'',sha1:'d83537140a00ddc5119b1b9a65a282bd7ef68068',
  alt:'Centenary Motorway in Queensland',caption:'Centenary Motorway · verify this match',
};
let executablePath=process.env.CHROMIUM_PATH,args=['--no-sandbox','--disable-dev-shm-usage'];
if(!executablePath){
  const {default:serverlessChromium}=await import('@sparticuz/chromium');
  executablePath=await serverlessChromium.executablePath();args=serverlessChromium.args;
}
const browser=await chromium.launch({executablePath,headless:true,args});
try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  await context.addInitScript(()=>localStorage.setItem('long-way-active-profile-v1','guragam'));
  await context.route('**/api/room',route=>route.abort());
  await context.route('**/api/push',route=>route.abort());
  await context.route('**/api/weather?*',route=>route.fulfill({json:{temperature:27,uv:7}}));
  await context.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test'}}));
  await context.route('**/api/enrich-place?*',route=>route.fulfill({json:{name:'Centenary Motorway',latitude:-27.6,longitude:152.9}}));
  await context.route('**/api/place-photo',route=>route.fulfill({json:{photo}}));
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'load',timeout:90000});await page.locator('#profile-heading').waitFor({timeout:60000});
  await page.getByRole('button',{name:/Connection status/}).click();
  await page.getByText('Guide saved offline',{exact:true}).waitFor({timeout:120000});
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});
  // Ensure the assertion cannot pass using a pre-seeded or previously cached response.
  await page.evaluate(async url=>(await caches.open('long-way-wiki-v1')).delete(url),photo.url);
  await page.getByRole('button',{name:'Days',exact:true}).click();
  await page.getByRole('button',{name:'Add a stop'}).click();
  await page.getByLabel('Place name').fill('Centenary Motorway');
  await page.getByRole('button',{name:'Find place online'}).click();
  const preview=page.locator('.enrich-preview img');await preview.waitFor({timeout:45000});
  await preview.evaluate(image=>image.decode());
  const cached=await page.evaluate(async url=>{
    const response=await (await caches.open('long-way-wiki-v1')).match(url);
    return response?{type:response.type,ok:response.ok,size:(await response.blob()).size}:null;
  },photo.url);
  assert.ok(cached,'The real Wikimedia response was not stored by the worker');
  assert.equal(cached.type,'cors','The cached response must be readable for PDF export');
  assert.equal(cached.ok,true);assert.ok(cached.size>2000,'Cached image is unexpectedly small');
  await page.getByLabel('This image matches; use it for this stop').check();
  await page.getByRole('button',{name:'Save stop'}).click();
  await page.getByRole('heading',{name:'Centenary Motorway',exact:true}).waitFor();
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Days',exact:true}).click();
  const stop=page.locator('.stop-item').filter({has:page.getByRole('heading',{name:'Centenary Motorway',exact:true})});
  await stop.waitFor();await stop.locator('img').evaluate(image=>image.decode());
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:120000}),stop.getByRole('button',{name:'Place PDF'}).click()]);
  const pdf=(await readFile(await download.path())).toString('latin1');
  assert.equal((pdf.match(/\/Subtype \/Image/g)||[]).length,1,'The offline PDF must embed the actual cached image');
  assert.match(pdf,/Shiftchange/);assert.match(pdf,/Centenary_Highway\.jpg/);
  assert.doesNotMatch(pdf,/Photo unavailable in this export/);assert.deepEqual(errors,[]);
  console.log(`PASS: real Wikimedia image -> service worker CORS cache (${cached.size} bytes) -> offline photo and attributed place PDF.`);
  await context.close();
}finally{await browser.close();}
