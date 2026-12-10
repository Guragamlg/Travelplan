// Optional end-to-end smoke test. Start `npm run start` first and supply CHROMIUM_PATH.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {chromium} from 'playwright-core';

const require=createRequire(import.meta.url);
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{QRCodeSVG}=require('qrcode.react');
const base=process.env.BASE_URL || 'http://127.0.0.1:3000';
const executablePath=process.env.CHROMIUM_PATH;
if(!executablePath) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-features=WebRtcHideLocalIpsWithMdns','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const errors=[];
const options={viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true,permissions:['microphone']};

async function configure(context){
  await context.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});});
  // Deterministic data; server-side provider parsing is covered by apis.test.ts.
  await context.route('**/api/weather?*',route=>route.fulfill({status:200,json:{temperature:26,uv:8}}));
  await context.route('**/api/fx',route=>route.fulfill({status:200,json:{rate:2.4,date:'2026-12-01',source:'Fawaz Ahmed exchange-api',fallback:false}}));
  await context.route('**/api/enrich-place?*',route=>route.fulfill({status:200,json:{name:'Family detour',description:'A place to pause',latitude:-27.5,longitude:153.1,photo:null}}));
  await context.route('**/api/place-photo',r=>r.fulfill({json:{photo:null}}));
  await context.route('**/*.tile.openstreetmap.org/**',route=>route.abort());
}
async function newPage(context){
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'load',timeout:90000});
  await page.getByRole('heading',{level:1}).first().waitFor();
  const picker=page.locator('.profile-picker');
  if(await picker.isVisible())await picker.getByRole('button',{name:/Guragam/}).click();
  return page;
}
async function waitSaved(page){
  await page.getByRole('button',{name:/Connection status/}).click();
  await page.getByText('Guide saved offline',{exact:true}).waitFor({timeout:45000});
}
async function closeDialog(page){await page.getByRole('button',{name:'Close',exact:true}).click();}
async function sendPing(page,text){
  await page.getByRole('button',{name:'Family',exact:true}).click();
  await page.getByPlaceholder('Write a message for the family…').fill(text);
  await page.getByRole('button',{name:'Add ping'}).click();
  await page.getByText(text,{exact:true}).waitFor();
}
async function decodeRenderedQR(page){
  return page.evaluate(async()=>{
    const svg=document.querySelector('.qr-box svg').outerHTML.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" ');
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    try{
      const image=new Image();image.src=url;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=448;canvas.height=448;
      const context=canvas.getContext('2d');context.imageSmoothingEnabled=false;context.drawImage(image,0,0,448,448);
      const pixels=context.getImageData(0,0,448,448);
      return window.jsQR(pixels.data,pixels.width,pixels.height)?.data;
    }finally{URL.revokeObjectURL(url);}
  });
}
async function readQRCodes(page,decode=false){
  const summary=page.locator('.paste-details summary');if(!(await page.locator('.paste-details').evaluate(el=>el.open)))await summary.click();
  const codes=[];
  for(;;){
    await page.getByRole('button',{name:'Copy my code'}).click();
    codes.push(await page.evaluate(()=>window.__copied));
    if(decode)assert.equal(await decodeRenderedQR(page),codes.at(-1));
    const next=page.getByRole('button',{name:'Next QR page'});
    if(!(await next.count()) || await next.isDisabled())break;
    await next.click();
  }
  return codes;
}
async function importCodes(page,codes){
  if(!(await page.locator('.paste-details').evaluate(el=>el.open)))await page.locator('.paste-details summary').click();
  for(const code of codes){await page.getByPlaceholder('Paste the family update code').fill(code);await page.getByRole('button',{name:'Import update'}).click();}
}

try {
  // Exercise dense, maximum-length QR payloads at the app's actual 224px SVG
  // size. Some larger symbols fail in the same jsQR decoder used by cameras.
  const qrFixture=await browser.newPage();
  await qrFixture.addScriptTag({content:await readFile(require.resolve('jsqr'),'utf8')});
  for(let seed=1;seed<=5;seed++){
    let value=seed,code='LONGWAY1:',alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$';
    while(code.length<450){value=(Math.imul(value,1664525)+1013904223)>>>0;code+=alphabet[value%alphabet.length];}
    const svg=renderToStaticMarkup(React.createElement(QRCodeSVG,{value:code,size:224,level:'M',marginSize:4}));
    await qrFixture.setContent(`<div class="qr-box">${svg}</div>`);
    assert.equal(await decodeRenderedQR(qrFixture),code,'a maximum-size QR must decode at phone display size');
  }
  await qrFixture.close();
  const desktop=await browser.newContext({viewport:{width:1440,height:900}});await configure(desktop);
  const d=await newPage(desktop);
  assert.match(await d.title(),/The Long Way/);
  await d.getByRole('button',{name:'Day by day'}).click();
  await d.locator('.day-index-item').first().waitFor();
  assert.equal(await d.locator('.day-index-item').count(),23);
  await d.getByRole('button',{name:/Two cars, one long road/}).click();
  assert.equal(await d.locator('.day-photo-content h2').textContent(),'Two cars, one long road');
  assert.equal(await d.locator('.stop-item').filter({hasText:/break [123]/}).count(),3);
  await d.getByRole('button',{name:/Hello, Sydney Harbour/}).click();
  const quay=d.locator('.stop-item').filter({has:d.getByRole('heading',{name:'Circular Quay & Sydney Opera House',exact:true})});
  const rocks=d.locator('.stop-item').filter({has:d.getByRole('heading',{name:'Harbour Bridge & The Rocks',exact:true})});
  assert.match(await quay.getByRole('link',{name:/Maps/}).getAttribute('href'),/-33\.858%2C151\.214/);
  assert.match(await rocks.getByRole('link',{name:/Maps/}).getAttribute('href'),/-33\.857%2C151\.207/);
  await d.getByRole('button',{name:/Christmas Eve, northbound/}).click();
  await d.getByRole('button',{name:'Add Coffs Harbour Overnight'}).click();
  await d.locator('.shared-day-notes').getByText(/Optional Coffs Harbour overnight/).waitFor();
  await d.getByRole('button',{name:/Added · remove note/}).click();
  assert.equal(await d.locator('.shared-day-notes').count(),0);
  await desktop.close();

  const a=await browser.newContext(options), b=await browser.newContext(options);
  await configure(a);await configure(b);
  const pa=await newPage(a), pb=await newPage(b), sameDeviceTab=await newPage(a);
  await pa.locator('.mobile-clock-strip .dual-clock').waitFor();
  await sameDeviceTab.getByRole('button',{name:'Family',exact:true}).click();
  assert.deepEqual(await pa.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]),[390,390]);
  await waitSaved(pa);await closeDialog(pa);await waitSaved(pb);await closeDialog(pb);
  const cache=await pa.evaluate(async()=>{const shell=await caches.open('long-way-shell-v16');return {names:await caches.keys(),icon:!!(await shell.match('/icons/icon.svg')),places:(await shell.keys()).filter(request=>new URL(request.url).pathname.startsWith('/places/')&&request.url.endsWith('.jpg')).length};});
  assert.ok(cache.names.includes('long-way-shell-v16'));assert.equal(cache.icon,true);assert.equal(cache.places,84);

  // Preferences remain reachable on a phone and survive the local reload.
  await pa.getByRole('button',{name:'Settings: switch profile and preferences'}).click();
  await pa.getByRole('button',{name:'AED',exact:true}).click();await closeDialog(pa);
  await pa.getByRole('button',{name:'Family',exact:true}).click();
  await pa.getByLabel('Private home base address').fill('PRIVATE TEST ADDRESS 123');
  await pa.getByRole('button',{name:'Save privately'}).click();
  await pa.getByText('Saved on this device').waitFor();
  const baseMap=await pa.getByRole('link',{name:'Map the suburb only'}).getAttribute('href');
  assert.ok(baseMap.includes('Deebing'));assert.ok(!decodeURIComponent(baseMap).includes('PRIVATE TEST ADDRESS 123'));
  await pa.getByLabel('Private Sydney Airbnb address').fill('PRIVATE SYDNEY TEST ADDRESS 456');
  await pa.getByRole('button',{name:'Save Sydney address privately'}).click();
  assert.match(await pa.getByLabel('Private Sydney Airbnb address').inputValue(),/PRIVATE SYDNEY/);
  const sydneyMap=await pa.getByRole('link',{name:'Map general corridor only'}).getAttribute('href');
  assert.ok(!decodeURIComponent(sydneyMap).includes('PRIVATE SYDNEY TEST ADDRESS 456'));
  await pa.getByLabel('Other accommodation addresses',{exact:true}).fill('PRIVATE HOTEL TEST ADDRESS 789');
  await pa.getByRole('button',{name:'Save Other accommodation addresses privately'}).click();
  await pa.getByRole('button',{name:'Other accommodation addresses saved on this device'}).waitFor();
  // Enough updates to exercise QR pagination rather than just a single code.
  for(let i=0;i<35;i++)await pa.getByRole('button',{name:/^Hungry/}).first().click();
  await sendPing(pa,'Alpha update');
  await sameDeviceTab.getByText('Alpha update',{exact:true}).waitFor();
  await sendPing(sameDeviceTab,'Another tab update');
  await pa.getByText('Another tab update',{exact:true}).waitFor();
  await sameDeviceTab.close();
  await sendPing(pb,'Bravo update');

  await pa.getByRole('button',{name:'Days',exact:true}).click();
  await pa.getByRole('button',{name:/Koalas & a city lookout/}).click();
  const rental=pa.locator('.rental-checklist input').first();await rental.check();assert.equal(await rental.isChecked(),true);
  await pa.getByRole('button',{name:'Co-pilot mode'}).click();await pa.getByText(/Never use the phone while driving/).waitFor();await closeDialog(pa);
  await pa.getByRole('button',{name:/Touchdown, Brisbane/}).click();
  await pa.getByRole('button',{name:'Add a stop'}).click();
  await pa.getByLabel('Place name').fill('Family detour');
  await pa.getByRole('button',{name:'Find place online'}).click();
  await pa.getByText(/Found Family detour/).waitFor();
  await pa.getByLabel('Free to visit').check();
  await pa.getByRole('button',{name:'Save stop'}).click();
  await pa.getByRole('heading',{name:'Family detour'}).waitFor();
  assert.match(await pa.locator('.stop-item').last().getByRole('link',{name:/Maps/}).getAttribute('href'),/27\.5%2C153\.1/);

  await pa.getByRole('button',{name:'Route',exact:true}).click();
  await pa.getByRole('button',{name:'Detailed map'}).click();
  await pa.getByText(/Some map resources are unavailable/).waitFor({timeout:30000});
  await pa.getByRole('button',{name:'Show original overview'}).click();
  assert.equal(await pa.locator('.schematic-map').count(),1);

  // Reopen in airplane-mode conditions, with separate origin storage in each context.
  await a.setOffline(true);await b.setOffline(true);
  await pa.reload({waitUntil:'domcontentloaded'});await pb.reload({waitUntil:'domcontentloaded'});
  await pa.getByRole('button',{name:'Days',exact:true}).click();
  await pa.getByRole('heading',{name:'Family detour'}).waitFor();
  const [ics]=await Promise.all([pa.waitForEvent('download'),pa.getByRole('button',{name:'Download calendar reminder'}).click()]);
  const calendar=(await readFile(await ics.path())).toString('utf8');
  assert.match(calendar,/DTSTART;VALUE=DATE:20261214/);assert.match(calendar,/Family detour/);assert.match(calendar,/BEGIN:VALARM/);
  assert.ok(!calendar.includes('PRIVATE TEST ADDRESS 123')&&!calendar.includes('PRIVATE SYDNEY TEST ADDRESS 456')&&!calendar.includes('PRIVATE HOTEL TEST ADDRESS 789'),'private addresses must not enter calendar exports');
  const [pdf]=await Promise.all([pa.waitForEvent('download'),pa.getByRole('button',{name:'Master trip PDF'}).click()]);
  const pdfText=(await readFile(await pdf.path())).toString('latin1');assert.match(pdfText,/Family detour/);assert.match(pdfText,/DAY 23 \| 2027-01-05/);
  assert.ok(!pdfText.includes('PRIVATE TEST ADDRESS 123')&&!pdfText.includes('PRIVATE SYDNEY TEST ADDRESS 456')&&!pdfText.includes('PRIVATE HOTEL TEST ADDRESS 789'),'private addresses must not enter PDF exports');
  await pa.getByRole('button',{name:'Route',exact:true}).click();await pa.locator('.schematic-map').waitFor();assert.equal(await pa.locator('.schematic-map').count(),1);assert.equal(await pa.getByRole('button',{name:'Detailed map'}).isDisabled(),true);

  await pa.getByRole('button',{name:/Connection status/}).click();await pb.getByRole('button',{name:/Connection status/}).click();
  // Decode each rendered SVG using the same library as the camera scanner.
  await pa.addScriptTag({content:await readFile(require.resolve('jsqr'),'utf8')});
  const acodes=await readQRCodes(pa,true);assert.ok(acodes.length>1,'QR history should be paginated');
  // The currently displayed final page is decoded locally from a user-supplied image.
  const qrPng=await pa.locator('.qr-box svg').screenshot();
  await pb.getByLabel('Upload a family QR image').setInputFiles({name:'family-qr.png',mimeType:'image/png',buffer:qrPng});
  await pb.getByText(/Added \d+ update|No new updates|Scanned \d+ of/).waitFor();
  await importCodes(pb,acodes);await pb.getByText(/Added \d+ update|No new updates/).waitFor();
  const bcodes=await readQRCodes(pb);await importCodes(pa,bcodes);
  await closeDialog(pa);await closeDialog(pb);
  await pa.getByRole('button',{name:'Family',exact:true}).click();await pa.getByText('Bravo update',{exact:true}).waitFor();
  assert.equal(await pa.getByLabel('Other accommodation addresses',{exact:true}).inputValue(),'PRIVATE HOTEL TEST ADDRESS 789');
  await pb.getByRole('button',{name:'Family',exact:true}).click();await pb.getByText('Alpha update',{exact:true}).waitFor();
  assert.equal(await pb.getByLabel('Private home base address').inputValue(),'');
  assert.equal(await pb.getByLabel('Private Sydney Airbnb address').inputValue(),'');
  assert.equal(await pb.getByLabel('Other accommodation addresses',{exact:true}).inputValue(),'');
  const imported=await pb.evaluate(()=>new Promise((resolve,reject)=>{const q=indexedDB.open('long-way-trip-v1');q.onsuccess=()=>{const db=q.result;const r=db.transaction('events').objectStore('events').getAll();r.onsuccess=()=>{resolve(JSON.stringify(r.result));db.close();};r.onerror=()=>reject(r.error);};q.onerror=()=>reject(q.error);}));
  assert.ok(!imported.includes('PRIVATE TEST ADDRESS 123')&&!imported.includes('PRIVATE SYDNEY TEST ADDRESS 456')&&!imported.includes('PRIVATE HOTEL TEST ADDRESS 789'));

  // Restore browser networking: Chromium's offline emulation also disables local ICE.
  // The app itself uses no ICE servers or signalling service.
  await a.setOffline(false);await b.setOffline(false);
  // Local WebRTC uses manually exchanged offer/answer codes, not a signalling server.
  await pa.getByRole('button',{name:/Connection status/}).click();await pb.getByRole('button',{name:/Connection status/}).click();
  await pa.getByRole('tab',{name:'Hotspot link'}).click();await pb.getByRole('tab',{name:'Hotspot link'}).click();
  await pa.getByRole('button',{name:'Create offer'}).click();
  const offerBox=pa.getByLabel('Your connection code');await offerBox.waitFor({timeout:15000});const offer=await offerBox.inputValue();
  await pb.getByRole('button',{name:'2. Join a link'}).click();
  await pb.locator('.signal-label textarea').fill(offer);await pb.getByRole('button',{name:'Create answer'}).click();
  const answerBox=pb.getByLabel('Your connection code');await answerBox.waitFor({timeout:15000});const answer=await answerBox.inputValue();
  await pa.locator('.signal-label textarea').fill(answer);await pa.getByRole('button',{name:'Connect',exact:true}).click();
  try{await pa.getByText('Connected locally',{exact:false}).waitFor({timeout:20000});await pb.getByText('Connected locally',{exact:false}).waitFor({timeout:20000});}catch(error){console.error('Peer states:',await pa.locator('.local-status').textContent(),await pb.locator('.local-status').textContent());throw error;}
  await pa.getByPlaceholder('Type a local message').fill('Hello over local link');await pa.getByRole('button',{name:'Send',exact:true}).click();
  await pb.getByText('Hello over local link',{exact:true}).waitFor();
  await pa.getByRole('button',{name:'Enable microphone'}).click();
  const record=pa.getByRole('button',{name:'Hold to record a voice note'});await record.waitFor();
  await record.hover();await pa.mouse.down();await pa.waitForTimeout(800);await pa.mouse.up();
  await pb.locator('.local-message.family audio').waitFor({timeout:15000});
  await a.close();await b.close();
  const blocked=await browser.newContext(options);await configure(blocked);
  await blocked.addInitScript(()=>{
    Object.defineProperty(window,'indexedDB',{configurable:true,value:{open(){throw new Error('storage disabled');}}});
    Storage.prototype.setItem=function(){throw new Error('storage disabled');};
  });
  const failing=await newPage(blocked);await sendPing(failing,'Unsaved test update');
  await failing.locator('.storage-warning[role=alert]').waitFor();
  await failing.getByLabel('Private home base address').fill('Private test address');
  await failing.getByRole('button',{name:'Save privately'}).click();
  await failing.getByText('Could not save the address. Check this browser’s storage permissions.').waitFor();
  await blocked.close();
  // Simulate a previously installed worker, then update it. Readiness must wait
  // for activation, and fetches must ignore unrelated/older caches.
  const upgrade=await browser.newContext(options);await configure(upgrade);
  const oldWorker=(await readFile('public/sw.js','utf8')).replaceAll('long-way-shell-v16','long-way-shell-v15');
  await upgrade.route('**/sw.js',route=>route.fulfill({status:200,contentType:'application/javascript',body:oldWorker}));
  const up=await upgrade.newPage();up.on('pageerror',error=>errors.push(error.message));
  await up.goto(`${base}/manifest.webmanifest`);
  await up.evaluate(async()=>{const cache=await caches.open('unrelated-old-cache');await cache.put('/icons/icon.svg',new Response('OUTDATED ICON'));});
  await up.goto(base,{waitUntil:'load'});
  await up.waitForFunction(async()=>(await caches.keys()).includes('long-way-shell-v15'));
  await up.locator('.profile-picker').getByRole('button',{name:/Guragam/}).click();
  await up.getByRole('button',{name:/Connection status/}).click();
  await up.getByText('Offline save not confirmed').waitFor();
  await upgrade.unroute('**/sw.js');
  await up.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update();});
  await up.getByRole('button',{name:'Retry'}).click();
  await up.getByText('Guide saved offline').waitFor({timeout:45000});
  const upgraded=await up.evaluate(async()=>({keys:await caches.keys(),state:(await navigator.serviceWorker.getRegistration()).active.state}));
  assert.equal(upgraded.state,'activated');assert.ok(upgraded.keys.includes('long-way-shell-v16'));assert.ok(!upgraded.keys.includes('long-way-shell-v15'));
  await upgrade.setOffline(true);
  assert.match(await up.evaluate(async()=>(await fetch('/icons/icon.svg')).text()),/<svg/);
  await up.reload({waitUntil:'domcontentloaded'});await up.getByRole('heading',{name:/The long way/}).waitFor();
  await upgrade.close();
  assert.deepEqual(errors,[]);
  console.log(`Browser smoke passed: offline shell and upgrade, cross-tab persistence, save-failure warning, PDF/ICS, ${acodes.length} QR pages, private address isolation, map fallback, local text and voice.`);
} finally {await browser.close();}
