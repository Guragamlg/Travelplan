// Cross-version QR regression against two independently served production builds.
// BASE_URL is the current app; LEGACY_BASE_URL is the Phase 2 build (ef17387).
// Both browser contexts are disposable. No cloud room or production data is used.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const current=process.env.BASE_URL||'http://127.0.0.1:3000';
const legacy=process.env.LEGACY_BASE_URL||'http://127.0.0.1:3002';
if(!process.env.CHROMIUM_PATH)throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
if(new URL(current).origin===new URL(legacy).origin)throw new Error('Current and previous builds must use separate origins.');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[];
async function setup(context){
  await context.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});});
  await context.route('**/api/room',route=>route.abort());await context.route('**/api/push',route=>route.abort());
  await context.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test',fallback:false}}));
  await context.route('**/api/weather?*',route=>route.fulfill({json:{temperature:26,uv:8}}));
}
async function open(context,base){
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'load',timeout:90000});const picker=page.locator('.profile-picker');await picker.waitFor({state:'visible',timeout:30000});
  await picker.getByRole('button',{name:/Guragam/}).click();await picker.waitFor({state:'hidden'});
  return page;
}
async function connect(page){await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('dialog',{name:'Stay in the loop'}).waitFor();}
async function close(page){await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();}
async function codes(page){
  await connect(page);await page.locator('.paste-details summary').click();const result=[];
  for(;;){await page.getByRole('button',{name:'Copy my code'}).click();result.push(await page.evaluate(()=>window.__copied));
    const next=page.getByRole('button',{name:'Next QR page'});if(!await next.count()||await next.isDisabled())break;await next.click();}
  await close(page);return result;
}
async function importCodes(page,pages){
  await connect(page);await page.locator('.paste-details summary').click();let count=0;
  for(const value of pages){await page.getByPlaceholder('Paste the family update code').fill(value);await page.getByRole('button',{name:'Import update'}).click();
    await page.waitForFunction(()=>document.querySelector('.paste-details textarea')?.value==='');
    count+=Number(/Added (\d+) update/.exec(await page.locator('.sync-content .result-message').textContent())?.[1]||0);}
  await close(page);return count;
}
const latest=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
const previous=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
try{
  await setup(latest);await setup(previous);const a=await open(latest,current),b=await open(previous,legacy);
  await a.getByRole('button',{name:'Attractions & deals',exact:true}).click();
  await a.getByRole('button',{name:'View Sydney Action Park details'}).click();
  let detail=a.getByRole('dialog',{name:'Sydney Action Park'});await detail.getByRole('button',{name:'Add optional stop'}).click();
  await detail.getByLabel('Shared planning note').fill('Cross-version test note.');await detail.getByRole('button',{name:'Save optional stop'}).click();
  await detail.getByText(/Optional stop saved on day 8/).waitFor();await close(a);
  assert.equal(await importCodes(b,await codes(a)),1,'previous version must accept and retain the new event via QR');
  await b.getByRole('button',{name:'Day by day',exact:true}).click();await b.getByRole('button',{name:/Mountains or beach/}).click();
  const oldStop=b.locator('.stop-item').filter({has:b.getByRole('heading',{name:'Sydney Action Park',exact:true})});await oldStop.waitFor();
  assert.match(await oldStop.textContent(),/Optional idea: Cross-version test note/);
  assert.match(await oldStop.textContent(),/Photo unavailable/i,'previous app cannot resolve the new guide image');
  const oldMapLink=new URL(await oldStop.getByRole('link',{name:/Maps/}).getAttribute('href'));
  assert.equal(oldMapLink.searchParams.get('query'),'Sydney Action Park, Australia','older map must not treat the optional pin as an ordinary route point');
  await oldStop.getByRole('button',{name:'Edit note'}).click();await b.getByLabel('Notes').fill('Optional idea: Updated from previous app.');
  await b.getByRole('button',{name:'Save note'}).click();await b.getByText('Optional idea: Updated from previous app.',{exact:true}).waitFor();
  assert.equal(await importCodes(a,await codes(b)),1,'new client must accept the prior client’s separate note event');
  await a.getByRole('button',{name:'Day by day',exact:true}).click();await a.getByRole('button',{name:/Darling Harbour, together/}).click();
  const newStop=a.locator('.stop-item').filter({has:a.getByRole('heading',{name:'Sydney Action Park',exact:true})});await newStop.waitFor();
  assert.match(await newStop.textContent(),/OPTIONAL/);assert.match(await newStop.textContent(),/Updated from previous app/);
  assert.match(await newStop.textContent(),/Mary and Andrew/,'current app must retain its attributed guide photo');
  const newMapLink=new URL(await newStop.getByRole('link',{name:/Maps/}).getAttribute('href'));
  assert.match(newMapLink.searchParams.get('query'),/^-33\.8,150\.91$/,'current app must resolve the optional coordinates');
  await a.getByRole('button',{name:'Attractions & deals',exact:true}).click();await a.getByRole('button',{name:'View Sydney Action Park details'}).click();
  detail=a.getByRole('dialog',{name:'Sydney Action Park'});await detail.getByRole('button',{name:'Remove'}).click();
  await detail.getByRole('button',{name:'Yes, remove stop'}).click();await detail.getByText(/Optional stop removed/).waitFor();await close(a);
  assert.equal(await importCodes(b,await codes(a)),1,'previous app must receive the compensating removal');
  await oldStop.waitFor({state:'hidden'});assert.deepEqual(errors,[]);
  console.log('Cross-version QR passed: previous app retains a labelled unpinned idea, edits round-trip, and removal reconciles; current app keeps its optional pin and attributed photo.');
}finally{await latest.close();await previous.close();await browser.close();}
