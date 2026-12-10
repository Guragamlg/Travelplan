// Current and Phase 2 clients against one fake room, using independent browser
// profiles and local stub-configured builds. No real room is accessed or changed.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const current=process.env.BASE_URL||'http://127.0.0.1:3001';
const legacy=process.env.LEGACY_BASE_URL||'http://127.0.0.1:3002';
if(!process.env.CHROMIUM_PATH)throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
if(new URL(current).origin===new URL(legacy).origin)throw new Error('Current and previous builds must use separate origins.');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const key='a'.repeat(64),events=new Map(),errors=[];
async function setup(context){
  await context.route('**/api/room',async route=>{
    const body=route.request().postDataJSON();
    if(body.key!==key)return route.fulfill({status:404,json:{error:'Unknown test room.'}});
    if(body.action==='probe')return route.fulfill({json:{exists:true}});
    if(body.action==='read')return route.fulfill({json:{events:[...events.values()]}});
    if(body.action==='write'){
      const inserted=[];for(const item of body.events)if(!events.has(item.id)){events.set(item.id,item);inserted.push(item.id);}
      return route.fulfill({json:{inserted}});
    }
    return route.fulfill({status:400,json:{error:'Unknown test action.'}});
  });
  await context.route('**/api/push',route=>route.fulfill({json:{accepted:0}}));
  await context.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test',fallback:false}}));
  await context.route('**/api/weather?*',route=>route.fulfill({json:{temperature:26,uv:8}}));
}
async function open(context,base){
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'load',timeout:90000});const picker=page.locator('.profile-picker');await picker.waitFor({state:'visible',timeout:30000});
  await picker.getByRole('button',{name:/Guragam/}).click();await picker.waitFor({state:'hidden'});
  await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('tab',{name:'Online sync'}).click();
  await page.getByLabel('Family room key').fill(key);await page.getByRole('button',{name:'Join room',exact:true}).click();
  await page.getByText('Family room connected',{exact:true}).waitFor({timeout:30000});
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();return page;
}
function written(page,predicate){return page.waitForResponse(response=>{
  if(!response.ok()||!response.url().endsWith('/api/room')||response.request().method()!=='POST')return false;
  const body=response.request().postDataJSON();return body.action==='write'&&body.events?.some(predicate);
},{timeout:30000});}
async function focus(page){await page.evaluate(()=>window.dispatchEvent(new Event('focus')));}
const latest=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
const previous=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
try{
  await setup(latest);await setup(previous);const a=await open(latest,current),b=await open(previous,legacy);
  await a.getByRole('button',{name:'Attractions & deals',exact:true}).click();await a.getByRole('button',{name:'View Sydney Action Park details'}).click();
  let detail=a.getByRole('dialog',{name:'Sydney Action Park'});await detail.getByRole('button',{name:'Add optional stop'}).click();
  await detail.getByLabel('Shared planning note').fill('Mock cloud compatibility.');
  const creation=written(a,item=>item.data.attractionId==='sydney-action');await detail.getByRole('button',{name:'Save optional stop'}).click();await creation;
  const added=[...events.values()].find(item=>item.data.attractionId==='sydney-action');assert.ok(added);
  assert.equal(added.data.lat,undefined);assert.equal(added.data.lon,undefined);
  assert.deepEqual([added.data.optionLat,added.data.optionLon],[-33.8,150.91]);
  await b.getByRole('button',{name:'Day by day',exact:true}).click();await b.getByRole('button',{name:/Mountains or beach/}).click();await focus(b);
  const oldStop=b.locator('.stop-item').filter({has:b.getByRole('heading',{name:'Sydney Action Park',exact:true})});await oldStop.waitFor({timeout:30000});
  assert.match(await oldStop.textContent(),/Optional idea: Mock cloud compatibility/);
  assert.equal(new URL(await oldStop.getByRole('link',{name:/Maps/}).getAttribute('href')).searchParams.get('query'),'Sydney Action Park, Australia');
  await oldStop.getByRole('button',{name:'Edit note'}).click();await b.getByLabel('Notes').fill('Optional idea: Changed by the previous client.');
  const update=written(b,item=>item.kind==='note'&&item.data.note==='Optional idea: Changed by the previous client.');
  await b.getByRole('button',{name:'Save note'}).click();await update;
  await detail.getByRole('button',{name:'Close',exact:true}).click();await a.getByRole('button',{name:'Day by day',exact:true}).click();
  await a.getByRole('button',{name:/Darling Harbour, together/}).click();await focus(a);
  const newStop=a.locator('.stop-item').filter({has:a.getByRole('heading',{name:'Sydney Action Park',exact:true})});
  await newStop.getByText('Optional idea: Changed by the previous client.',{exact:true}).waitFor({timeout:30000});
  assert.match(await newStop.textContent(),/OPTIONAL.*Mary and Andrew/s);
  await a.getByRole('button',{name:'Attractions & deals',exact:true}).click();await a.getByRole('button',{name:'View Sydney Action Park details'}).click();
  detail=a.getByRole('dialog',{name:'Sydney Action Park'});await detail.getByRole('button',{name:'Remove'}).click();
  const removal=written(a,item=>item.kind==='note'&&String(item.data.note).includes(added.id));
  await detail.getByRole('button',{name:'Yes, remove stop'}).click();await removal;await focus(b);await oldStop.waitFor({state:'hidden',timeout:30000});
  assert.ok(events.has(added.id),'immutable original event remains in the mock room');
  assert.ok(![...events.values()].some(item=>item.kind==='expense'));assert.deepEqual(errors,[]);
  console.log('Cross-version mocked cloud passed: previous client receives a labelled unpinned stop; note and removal reconcile with the updated optional pin and photo.');
}finally{await latest.close();await previous.close();await browser.close();}
