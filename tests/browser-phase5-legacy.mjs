// Upgrade test using an actual Phase 4 build on a separate origin. Everything
// is local or mocked; no real family room or provider is contacted.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const current=process.env.BASE_URL||'http://127.0.0.1:3000',legacy=process.env.LEGACY_BASE_URL||'http://127.0.0.1:3002';
if(!process.env.CHROMIUM_PATH)throw new Error('Set CHROMIUM_PATH.');
if(new URL(current).origin===new URL(legacy).origin)throw new Error('Use separate current and Phase 4 build origins.');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[],legacyOrigin=new URL(legacy).origin;let upgraded=false;
async function setup(context,isLegacy=false){
  if(isLegacy)await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(upgraded&&url.origin===legacyOrigin&&!url.pathname.startsWith('/api/'))return route.fulfill({response:await route.fetch({url:new URL(url.pathname+url.search,current).href})});
    return route.continue();
  });
  await context.addInitScript(()=>{
    localStorage.setItem('long-way-active-profile-v1','guragam');
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});
  });
  await context.route('**/api/room',r=>r.abort());await context.route('**/api/push',r=>r.abort());
  await context.route('**/api/weather?*',r=>r.fulfill({json:{temperature:26,uv:8}}));
  await context.route('**/api/fx',r=>r.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test'}}));
  await context.route('**/api/aggu-ai',r=>{
    assert.ok(!r.request().postData().includes('PRIVATE-LEGACY-SYDNEY'));
    return r.fulfill({json:{provider:'mock',reply:'Review the old itinerary changes.',toolCalls:[
      {name:'update_itinerary_stop',args:{stopId:'plan2-09-koala',updates:{note:'Old batch: visit only if time allows'}}},
      {name:'update_trip_logistics',args:{sydneyAirbnb:{checkOut:'25 December 2026'}}},
    ]}});
  });
}
async function open(context,url){const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url,{waitUntil:'load',timeout:90000});await page.locator('#profile-heading').waitFor();return page;}
const saved=page=>page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('long-way-trip-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});const rows=await new Promise((resolve,reject)=>{const r=db.transaction('events').objectStore('events').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});db.close();return rows;});
async function codes(page){
  await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('tab',{name:'Offline QR'}).click();await page.locator('.paste-details summary').click();const out=[];
  for(;;){await page.getByRole('button',{name:'Copy my code'}).click();out.push(await page.evaluate(()=>window.__copied));const next=page.getByRole('button',{name:'Next QR page'});if(!await next.count()||await next.isDisabled())break;await next.click();}
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();return out;
}
async function importCodes(page,pages){
  await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('tab',{name:'Offline QR'}).click();await page.locator('.paste-details summary').click();let count=0;
  for(const value of pages){await page.getByPlaceholder('Paste the family update code').fill(value);await page.getByRole('button',{name:'Import update'}).click();await page.waitForFunction(()=>document.querySelector('.paste-details textarea')?.value==='');count+=Number(/Added (\d+) update/.exec(await page.locator('.sync-content .result-message').textContent())?.[1]||0);}
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();return count;
}
async function edit(page,name,note){const stop=page.locator('.stop-item').filter({has:page.getByRole('heading',{name,exact:true})});await stop.getByRole('button',{name:'Edit note'}).click();await page.getByLabel('Notes').fill(note);await page.getByRole('button',{name:'Save note'}).click();await stop.getByText(note,{exact:true}).waitFor();}
async function checkPlan(page){
  await page.getByRole('button',{name:'Day by day',exact:true}).click();
  await page.getByRole('button',{name:/Sea World & the shore/}).click();await page.getByText('Old Sea World note',{exact:true}).waitFor();
  await page.getByRole('button',{name:/Hello, Sydney Harbour/}).click();const taronga=page.locator('.stop-item').filter({has:page.getByRole('heading',{name:'Taronga Zoo · alternative',exact:true})});
  await taronga.getByText('Old Taronga note',{exact:true}).waitFor();await taronga.getByText(/Recovered from the previous itinerary/).waitFor();
  await page.getByRole('button',{name:/Into the Blue Mountains/}).click();const koala=page.locator('.stop-item').filter({has:page.getByRole('heading',{name:'Port Macquarie Koala Hospital · alternative',exact:true})});
  await koala.getByText('Old batch: visit only if time allows',{exact:true}).waitFor();await koala.getByText(/Recovered from the previous itinerary/).waitFor();
  await page.locator('.overnight-option').getByText(/from an earlier route; review or remove it/).waitFor();
  await page.getByRole('button',{name:'Overview',exact:true}).click();await page.getByLabel('Two-car convoy status').getByText(/25 December 2026/).waitFor();
}
const previous=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'}),latest=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
try{
  await setup(previous,true);await setup(latest);const old=await open(previous,legacy),fresh=await open(latest,current);
  await old.getByRole('button',{name:'Our family',exact:true}).click();await old.getByLabel('Private Sydney Airbnb address').fill('PRIVATE-LEGACY-SYDNEY');await old.getByRole('button',{name:'Save Sydney address privately'}).click();
  await old.getByRole('button',{name:'Day by day',exact:true}).click();
  await old.getByRole('button',{name:/A day of big smiles/}).click();await edit(old,'Sea World · alternative','Old Sea World note');
  await old.getByRole('button',{name:/Hello, Sydney Harbour/}).click();await edit(old,'Taronga Zoo · alternative','Old Taronga note');
  await old.getByRole('button',{name:/The flexible way home/}).click();await old.getByRole('button',{name:'Add Coffs Harbour Overnight'}).click();
  await old.locator('.shared-day-notes').getByText(/Optional Coffs Harbour overnight/).waitFor();
  await old.getByRole('button',{name:'Open Aggu’s AI'}).click();await old.getByLabel('Ask Aggu’s AI').fill('Update the Koala Hospital note and Sydney checkout date');await old.getByRole('button',{name:'Send message'}).click();
  await old.getByText('REVIEW THE CHANGES',{exact:true}).waitFor();await old.getByLabel(/I reviewed the core, destructive or multiple changes/).check();await old.getByRole('button',{name:'Apply changes'}).click();
  await old.getByText(/2 coordinated trip changes saved on this device/).first().waitFor();await old.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
  await old.waitForFunction(async()=>{const request=indexedDB.open('long-way-trip-v1');return await new Promise(resolve=>{request.onsuccess=()=>{const db=request.result;const r=db.transaction('events').objectStore('events').getAll();r.onsuccess=()=>{resolve(r.result.length===4);db.close();};};});});
  const before=await saved(old);assert.equal(before.length,4);assert.ok(before.some(e=>e.data.target==='__aggu_batch_v1__'));assert.ok(!JSON.stringify(before).includes('PRIVATE-LEGACY-SYDNEY'));
  const pages=await codes(old);assert.ok(pages.length>1);assert.equal(await importCodes(fresh,pages),4);
  await checkPlan(fresh);await fresh.getByRole('button',{name:'Our family',exact:true}).click();assert.equal(await fresh.getByLabel('Private Sydney Airbnb address').inputValue(),'');
  // Serve the current build at the old origin: its same device retains both
  // history and the private field while the projection changes to Phase 5.
  upgraded=true;await old.reload({waitUntil:'load',timeout:90000});await old.locator('#profile-heading').waitFor();await checkPlan(old);
  await old.getByRole('button',{name:'Our family',exact:true}).click();assert.equal(await old.getByLabel('Private Sydney Airbnb address').inputValue(),'PRIVATE-LEGACY-SYDNEY');
  assert.deepEqual((await saved(old)).sort((a,b)=>a.id.localeCompare(b.id)),before.sort((a,b)=>a.id.localeCompare(b.id)));
  assert.deepEqual(errors,[]);
  console.log('Phase 4 → 5 upgrade passed: real earlier UI edits, retired-stop recovery, atomic batch, QR, shared stay and same-origin private data retention.');
}finally{await previous.close();await latest.close();await browser.close();}
