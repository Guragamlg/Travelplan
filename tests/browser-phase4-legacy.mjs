// Cross-version compatibility against an actual earlier app build (Phase 2 or 3).
// All services and the room are mocked. Use separate current and legacy servers.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const current=process.env.BASE_URL||'http://127.0.0.1:3000';
const legacy=process.env.LEGACY_BASE_URL||'http://127.0.0.1:3002';
if(!process.env.CHROMIUM_PATH)throw new Error('Set CHROMIUM_PATH.');
if(new URL(current).origin===new URL(legacy).origin)throw new Error('Use separate current and previous build servers.');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[],events=new Map(),key='b'.repeat(64),legacyOrigin=new URL(legacy).origin;
let upgraded=false;
async function setup(context,isLegacy=false){
  if(isLegacy)await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(upgraded&&url.origin===legacyOrigin&&!url.pathname.startsWith('/api/')){
      // Serve the new build at the old origin after reload. IndexedDB, local
      // storage and the room key stay in the very same browser origin.
      const target=new URL(url.pathname+url.search,current).href;
      return route.fulfill({response:await route.fetch({url:target})});
    }
    return route.continue();
  });
  await context.addInitScript(()=>{
    localStorage.setItem('long-way-active-profile-v1','guragam');
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});
  });
  await context.route('**/api/room',route=>{
    const body=route.request().postDataJSON();
    if(body.key!==key)return route.fulfill({status:404,json:{error:'Unknown test room'}});
    if(body.action==='probe')return route.fulfill({json:{exists:true}});
    if(body.action==='read')return route.fulfill({json:{events:[...events.values()]}});
    if(body.action==='write'){
      const inserted=[];for(const event of body.events)if(!events.has(event.id)){events.set(event.id,event);inserted.push(event.id);}
      return route.fulfill({json:{inserted}});
    }
    return route.fulfill({status:400,json:{error:'Unknown test action'}});
  });
  await context.route('**/api/push',route=>route.fulfill({json:{accepted:0}}));
  await context.route('**/api/weather?*',route=>route.fulfill({json:{temperature:26,uv:8}}));
  await context.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test'}}));
  await context.route('**/api/enrich-place?*',route=>route.fulfill({status:404,json:{error:'No fixture pin'}}));
  await context.route('**/api/place-photo',route=>route.fulfill({json:{photo:null}}));
  await context.route('**/api/aggu-ai',route=>route.fulfill({json:{provider:'mock',reply:'Please review both changes.',toolCalls:[
    {name:'update_day_summary',args:{dayNumber:2,title:'Upgrade family day'}},
    {name:'add_itinerary_stop',args:{dayNumber:2,title:'Upgrade family lookout',notes:'A shared family stop'}},
  ]}}));
}
async function open(context,base){
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'load',timeout:90000});await page.locator('#profile-heading').waitFor();return page;
}
async function connectDialog(page){await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('dialog',{name:'Stay in the loop'}).waitFor();}
async function closeDialog(page){await page.getByRole('dialog',{name:'Stay in the loop'}).getByRole('button',{name:'Close',exact:true}).click();}
async function codes(page){
  await connectDialog(page);await page.locator('.paste-details summary').click();const result=[];
  for(;;){await page.getByRole('button',{name:'Copy my code'}).click();result.push(await page.evaluate(()=>window.__copied));
    const next=page.getByRole('button',{name:'Next QR page'});if(!await next.count()||await next.isDisabled())break;await next.click();}
  await closeDialog(page);return result;
}
async function importCodes(page,pages){
  await connectDialog(page);await page.locator('.paste-details summary').click();let added=0;
  for(const code of pages){await page.getByPlaceholder('Paste the family update code').fill(code);await page.getByRole('button',{name:'Import update'}).click();
    await page.waitForFunction(()=>document.querySelector('.paste-details textarea')?.value==='');
    added+=Number(/Added (\d+) update/.exec(await page.locator('.sync-content .result-message').textContent())?.[1]||0);}
  await closeDialog(page);return added;
}
async function savedEvents(page){return page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('long-way-trip-v1');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  const all=await new Promise((resolve,reject)=>{const request=db.transaction('events').objectStore('events').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});db.close();return all;
});}
async function join(page){await connectDialog(page);await page.getByRole('tab',{name:'Online sync'}).click();await page.getByLabel('Family room key').fill(key);await page.getByRole('button',{name:'Join room',exact:true}).click();await page.getByText('Family room connected',{exact:true}).waitFor({timeout:30000});await closeDialog(page);}
const latest=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
const previous=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
try{
  await setup(latest);await setup(previous,true);
  const a=await open(latest,current),b=await open(previous,legacy);
  await a.evaluate(()=>localStorage.setItem('long-way-private-base','PRIVATE-ONLY-UPGRADE-TEST'));
  await a.getByRole('button',{name:'Open Aggu’s AI'}).click();
  await a.getByLabel('Ask Aggu’s AI').fill('Update day 2 title and add Upgrade family lookout');await a.getByRole('button',{name:'Send message'}).click();
  await a.getByText('REVIEW THE CHANGES',{exact:true}).waitFor();await a.getByLabel(/I reviewed the core, destructive or multiple changes/).check();await a.getByRole('button',{name:'Apply changes'}).click();
  await a.getByText(/2 coordinated trip changes saved on this device/).first().waitFor();await a.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
  const pages=await codes(a);assert.ok(pages.length>1,'the compressed batch should use multipart QR');
  assert.equal(await importCodes(b,pages),1,'old client retains the complete envelope');
  await b.waitForFunction(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('long-way-trip-v1');r.onsuccess=()=>resolve(r.result);});const all=await new Promise(resolve=>{const r=db.transaction('events').objectStore('events').getAll();r.onsuccess=()=>resolve(r.result);});db.close();return all.some(event=>event.data.target==='__aggu_batch_v1__');});
  const oldData=await savedEvents(b);assert.equal(oldData.filter(event=>event.data.target==='__aggu_batch_v1__').length,1);
  assert.ok(!JSON.stringify(oldData).includes('PRIVATE-ONLY-UPGRADE-TEST'));
  await b.getByRole('button',{name:'Day by day',exact:true}).click();await b.getByRole('button',{name:/A day to just be/}).click();
  assert.equal(await b.getByRole('heading',{name:'Upgrade family lookout'}).count(),0,'old app must not show a partial change');
  assert.equal(await b.getByRole('button',{name:/Upgrade family day/}).count(),0,'old app cannot project the new summary');
  assert.equal(await b.locator('.shared-day-notes').count(),0,'the reserved envelope is not rendered as a note');

  // Both versions retain the same envelope in a mocked room. A normal older
  // client edit still syncs forward without re-sending private local fields.
  const batchWrite=a.waitForResponse(response=>response.url().endsWith('/api/room')&&response.ok()&&response.request().method()==='POST'&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>event.data.target==='__aggu_batch_v1__'),{timeout:30000});
  await join(a);await batchWrite;await join(b);
  await b.getByRole('button',{name:'Our family',exact:true}).click();await b.getByPlaceholder('Write a message for the family…').fill('Old client says hello');
  const pingWrite=b.waitForResponse(response=>response.url().endsWith('/api/room')&&response.ok()&&response.request().method()==='POST'&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>event.data.message==='Old client says hello'),{timeout:30000});
  await b.getByRole('button',{name:'Add ping'}).click();await pingWrite;
  await a.getByRole('button',{name:'Our family',exact:true}).click();await a.evaluate(()=>window.dispatchEvent(new Event('focus')));await a.getByText('Old client says hello',{exact:true}).waitFor({timeout:30000});
  assert.equal([...events.values()].filter(event=>event.data.target==='__aggu_batch_v1__').length,1);
  assert.ok(!JSON.stringify([...events.values()]).includes('PRIVATE-ONLY-UPGRADE-TEST'));

  // Keep the previous phone's browser origin and data, but serve the new build
  // on reload: the previously hidden envelope should now project in full.
  upgraded=true;await b.reload({waitUntil:'load',timeout:90000});await b.locator('#profile-heading').waitFor();
  await b.getByRole('button',{name:'Day by day',exact:true}).click();await b.getByRole('button',{name:/Upgrade family day/}).click();
  await b.getByRole('heading',{name:'Upgrade family lookout'}).waitFor();await b.getByText('A shared family stop',{exact:true}).waitFor();
  assert.equal((await savedEvents(b)).filter(event=>event.data.target==='__aggu_batch_v1__').length,1);
  assert.deepEqual(errors,[]);
  console.log('Earlier-app compatibility passed: multipart QR retains an opaque atomic batch, mocked cloud reconciles, and same-origin upgrade displays the complete change.');
}finally{await latest.close();await previous.close();await browser.close();}
