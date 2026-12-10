// Two disposable browser profiles exercise the guide, including disconnected
// concurrent additions. The only exchanged data are synthetic QR test events.
// Start a production build and set CHROMIUM_PATH; no family room is joined.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const base=process.env.BASE_URL||'http://127.0.0.1:3000';
if(!process.env.CHROMIUM_PATH)throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[];
async function configure(context){
  await context.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});});
  await context.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'Fawaz Ahmed exchange-api',fallback:false}}));
  await context.route('**/api/weather?*',route=>route.fulfill({json:{temperature:26,uv:8}}));
}
async function open(context){
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'load',timeout:90000});
  const picker=page.locator('.profile-picker');await picker.waitFor({state:'visible',timeout:30000});
  await picker.getByRole('button',{name:/Guragam/}).click();await picker.waitFor({state:'hidden'});
  return page;
}
async function connection(page){await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('dialog',{name:'Stay in the loop'}).waitFor();}
async function close(page){await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();}
async function readCodes(page){
  await connection(page);
  await page.locator('.paste-details summary').click();const codes=[];
  for(;;){
    await page.getByRole('button',{name:'Copy my code'}).click();codes.push(await page.evaluate(()=>window.__copied));
    const next=page.getByRole('button',{name:'Next QR page'});
    if(!await next.count()||await next.isDisabled())break;
    await next.click();
  }
  await close(page);return codes;
}
async function importCodes(page,codes){
  await connection(page);await page.locator('.paste-details summary').click();let added=0;
  for(const code of codes){
    await page.getByPlaceholder('Paste the family update code').fill(code);await page.getByRole('button',{name:'Import update'}).click();
    await page.waitForFunction(()=>document.querySelector('.paste-details textarea')?.value==='');
    const result=await page.locator('.sync-content .result-message').textContent();
    added+=Number(/Added (\d+) update/.exec(result)?.[1]||0);
  }
  await close(page);return added;
}
async function enterHub(page,mobile=false){await page.getByRole('button',{name:mobile?'Explore':'Attractions & deals',exact:true}).click();await page.getByRole('heading',{name:/More stories/}).waitFor();}
async function openActionPark(page){
  await page.getByLabel('Search attractions').fill('Sydney Action Park');
  await page.getByRole('button',{name:'View Sydney Action Park details'}).click();
  const dialog=page.getByRole('dialog',{name:'Sydney Action Park'});await dialog.waitFor();return dialog;
}
async function addActionPark(dialog,day,note){
  await dialog.getByRole('button',{name:'Add optional stop'}).click();
  await dialog.getByLabel('Choose a day').selectOption(String(day));await dialog.getByLabel('Shared planning note').fill(note);
  await dialog.getByRole('button',{name:'Save optional stop'}).click();
  await dialog.getByText(`Optional stop saved on day ${day}.`,{exact:false}).waitFor();
}

const desktop=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
try{
  await configure(desktop);await configure(phone);
  const d=await open(desktop),m=await open(phone);
  // Verify the new worker really saved both collections, not just a version label.
  await connection(m);await m.getByText('Guide saved offline',{exact:true}).waitFor({timeout:90000});
  const cached=await m.evaluate(async()=>{const cache=await caches.open('long-way-shell-v16');const keys=await cache.keys();return {
    baseline:keys.filter(req=>new URL(req.url).pathname.startsWith('/places/')&&req.url.endsWith('.jpg')).length,
    guide:keys.filter(req=>new URL(req.url).pathname.startsWith('/attractions/')&&req.url.endsWith('.jpg')).length,
    manifest:!!await cache.match('/attractions/manifest.js'),action:!!await cache.match('/attractions/sydney-action-park.jpg')};});
  assert.deepEqual(cached,{baseline:84,guide:6,manifest:true,action:true});await close(m);

  await enterHub(d);assert.equal(await d.locator('.hub-card').count(),25);
  assert.match(await d.locator('.hub-disclaimer').textContent(),/Research snapshot: 10 December 2026/);
  await d.getByLabel('Filter attractions by region').selectOption('Sydney & surrounds');
  assert.ok(await d.locator('.hub-card').count()<25);await d.getByLabel('Filter attractions by type').selectOption('Wildlife');
  assert.ok((await d.locator('.hub-card').allTextContents()).every(text=>/Sydney & surrounds/.test(text)&&/Wildlife/.test(text)));
  await d.getByLabel('Search attractions').fill('nothing matches');await d.getByText('No places match those filters.').waitFor();
  await d.getByRole('button',{name:'Clear filters'}).click();assert.equal(await d.locator('.hub-card').count(),25);

  // Existing stops link in both directions and cannot be duplicated by the hub.
  await d.getByRole('button',{name:'View Warner Bros. Movie World details'}).click();
  let dialog=d.getByRole('dialog',{name:'Warner Bros. Movie World'});await dialog.waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Add optional stop'}).count(),0);assert.match(await dialog.textContent(),/Day 13/);
  await dialog.getByRole('button',{name:'Route',exact:true}).click();await d.locator('.map-side-card select').waitFor();
  assert.equal(await d.locator('.map-side-card select').inputValue(),'13');await d.getByRole('button',{name:'Open day 13'}).click();
  const baseline=d.locator('.stop-item').filter({has:d.getByRole('heading',{name:/Movie World/})});await baseline.waitFor();
  await baseline.getByRole('button',{name:'View Warner Bros. Movie World ticket details'}).click();
  dialog=d.getByRole('dialog',{name:'Warner Bros. Movie World'});await dialog.waitFor();
  await dialog.getByRole('button',{name:/Record a ticket purchase in Budget/}).click();
  const budget=d.getByRole('dialog',{name:'Add an expense'});await budget.waitFor();
  assert.equal(await budget.getByLabel('What was it?').inputValue(),'Warner Bros. Movie World tickets');
  assert.equal(await budget.getByLabel('Amount in AUD').inputValue(),'');assert.equal(await budget.getByLabel('Category').inputValue(),'Tickets');
  await close(d);assert.match(await d.locator('.expense-summary').textContent(),/0 expenses added/);

  await enterHub(d);dialog=await openActionPark(d);assert.match(await dialog.textContent(),/age-specific prices and free-entry rules are not verified/i);
  await addActionPark(dialog,8,'Desktop idea: check Sydney Action Park before booking.');
  assert.equal(await dialog.getByRole('button',{name:'Add optional stop'}).count(),0);
  await dialog.getByRole('button',{name:'Open day'}).click();
  const added=d.locator('.stop-item').filter({has:d.getByRole('heading',{name:'Sydney Action Park',exact:true})});await added.waitFor();
  assert.match(await added.textContent(),/OPTIONAL/);assert.match(await added.textContent(),/Mary and Andrew/);
  assert.equal(await added.locator('img').getAttribute('src'),'/attractions/sydney-action-park.jpg');
  const firstCodes=await readCodes(d);assert.ok(firstCodes.length>=1);

  // Both devices can make the same choice while disconnected. After exchanging
  // QR pages, both choices must be visible and removable without lost history.
  await phone.setOffline(true);await m.reload({waitUntil:'domcontentloaded',timeout:60000});await enterHub(m,true);
  dialog=await openActionPark(m);await addActionPark(dialog,7,'Phone idea: check travel time before booking.');
  await close(m);assert.equal(await importCodes(m,firstCodes),1);
  await m.getByRole('button',{name:'View Sydney Action Park details'}).click();dialog=m.getByRole('dialog',{name:'Sydney Action Park'});
  assert.equal(await dialog.locator('.hub-plan-row').count(),2);assert.match(await dialog.textContent(),/Two phones can add the same idea while disconnected/);
  const phoneRow=dialog.locator('.hub-plan-row').filter({hasText:'Day 7'});await phoneRow.getByRole('button',{name:'Remove'}).click();
  await dialog.getByRole('button',{name:'Yes, remove stop'}).click();
  await dialog.getByText(/Optional stop removed from the plan/).waitFor();assert.equal(await dialog.locator('.hub-plan-row').count(),1);
  assert.match(await dialog.locator('.hub-plan-row').textContent(),/Day 8/);
  const photo=dialog.locator('.hub-detail-photo img');assert.equal(await photo.getAttribute('src'),'/attractions/sydney-action-park.jpg');
  assert.ok(await photo.evaluate(image=>image.complete&&image.naturalWidth>0),'local guide photo must display offline');
  await dialog.getByRole('button',{name:'Open day'}).click();
  const offlineStop=m.locator('.stop-item').filter({has:m.getByRole('heading',{name:'Sydney Action Park',exact:true})});await offlineStop.waitFor();
  assert.match(await offlineStop.textContent(),/Desktop idea/);assert.match(await offlineStop.textContent(),/Mary and Andrew/);
  const [download]=await Promise.all([m.waitForEvent('download',{timeout:60000}),offlineStop.getByRole('button',{name:'Place PDF'}).click()]);
  const pdf=(await readFile(await download.path())).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-'));assert.match(pdf,/Sydney Action Park/);assert.match(pdf,/Mary and Andrew/);assert.match(pdf,/CC BY 4\.0/);
  assert.match(pdf,/\/Subtype\s*\/Image/,'offline PDF must embed the locally saved image');assert.doesNotMatch(pdf,/Photo unavailable/);

  const reverseCodes=await readCodes(m);assert.equal(await importCodes(d,reverseCodes),2);
  await d.getByRole('button',{name:'Attractions & deals',exact:true}).click();dialog=await openActionPark(d);
  assert.equal(await dialog.locator('.hub-plan-row').count(),1);assert.match(await dialog.locator('.hub-plan-row').textContent(),/Day 8/);
  await close(d);

  // The family comparison stays readable without horizontal scrolling on a phone.
  await enterHub(m,true);await m.getByRole('button',{name:'Family comparison'}).click();
  const dimensions=await m.locator('.hub-table-wrap').evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));
  assert.ok(dimensions.scroll<=dimensions.client+1,JSON.stringify(dimensions));
  assert.deepEqual(await m.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]),[390,390]);
  assert.match(await m.getByRole('table').textContent(),/A\$466\.30/);
  await m.getByRole('button',{name:'Switch to light mode'}).click();assert.equal(await m.locator('html').getAttribute('data-theme'),'light');
  await m.getByRole('button',{name:'Explore places'}).click();dialog=await openActionPark(m);
  await dialog.getByRole('button',{name:'Route',exact:true}).click();assert.equal(await m.locator('.map-side-card select').inputValue(),'8');
  await m.getByRole('button',{name:'Open Aggu’s AI'}).click();await m.getByLabel('Ask Aggu’s AI').fill('How much is Sydney Action Park?');await m.getByRole('button',{name:'Send message'}).click();
  await m.getByText(/Research snapshot 10 December 2026, not a live quote/).last().waitFor();assert.match(await m.getByRole('dialog',{name:'Aggu’s AI'}).textContent(),/age-specific prices and free-entry rules are not verified/i);
  assert.deepEqual(errors,[]);
  console.log(`Attractions browser checks passed: links, filters, budget, 90 cached photo assets, offline add/PDF/Aggu, ${firstCodes.length}+${reverseCodes.length} QR pages, concurrent duplicate review/removal and responsive comparison.`);
}finally{await desktop.close();await phone.close();await browser.close();}
