// Phase 5 convoy, privacy and historical-note regression. Everything here is
// local or mocked; it is not live charging telemetry or a real-device test.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const base=process.env.BASE_URL||'http://127.0.0.1:3000';
if(!process.env.CHROMIUM_PATH)throw new Error('Set CHROMIUM_PATH.');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[],requests=[];
const oldNote='Optional Coffs Harbour overnight: stop if traffic or fatigue makes the return unsafe. Book accommodation, adjust the next day and continue only when rested.';
const configure=async(context,seed=false)=>{
  await context.addInitScript(({seed,oldNote})=>{
    localStorage.setItem('long-way-active-profile-v1','uncle');
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});
    if(seed&&!localStorage.getItem('phase5-seeded')){
      const events=[
        {id:'old-coffs-note',kind:'note',createdAt:'2026-12-01T00:00:00.000Z',data:{day:9,target:'__trip_day_note_v1__',note:oldNote}},
        {id:'shared-convoy-logistics',kind:'note',createdAt:'2026-12-01T00:00:01.000Z',data:{day:1,target:'__trip_logistics_v1__',note:JSON.stringify({sydneyAirbnb:{checkIn:'20 December 2026',checkOut:'25 December 2026'},familyHeadcount:{adults:5},rentalCar:{vehicle:'Family van'}})}},
      ];
      localStorage.setItem('long-way-events',JSON.stringify(events));localStorage.setItem('phase5-seeded','yes');
    }
  },{seed,oldNote});
  await context.route('**/api/weather?*',r=>r.fulfill({json:{temperature:26,uv:8}}));
  await context.route('**/api/fx',r=>r.fulfill({json:{rate:2.4,date:'2026-12-01',source:'fixture'}}));
  await context.route('**/api/aggu-ai',r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:{provider:'mock',reply:'Ready to help.'}});});
  await context.route('**/api/room',r=>r.abort());await context.route('**/api/push',r=>r.abort());
};
const open=async context=>{const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base,{waitUntil:'load',timeout:90000});await page.locator('#profile-heading').waitFor();return page;};
const savedEvents=page=>page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('long-way-trip-v1');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});const rows=await new Promise((resolve,reject)=>{const request=db.transaction('events').objectStore('events').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});db.close();return rows;});
const shareCodes=async page=>{
  await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('tab',{name:'Offline QR'}).click();await page.locator('.paste-details summary').click();
  const codes=[];
  for(;;){await page.getByRole('button',{name:'Copy my code'}).click();codes.push(await page.evaluate(()=>window.__copied));const next=page.getByRole('button',{name:'Next QR page'});if(!await next.count()||await next.isDisabled())break;await next.click();}
  await page.getByRole('button',{name:'Close',exact:true}).click();return codes;
};
const importCodes=async(page,codes)=>{
  await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('tab',{name:'Offline QR'}).click();await page.locator('.paste-details summary').click();
  for(const code of codes){await page.getByPlaceholder('Paste the family update code').fill(code);await page.getByRole('button',{name:'Import update'}).click();}
  await page.getByRole('button',{name:'Close',exact:true}).click();
};
try{
  await mkdir('.arena/screenshots',{recursive:true});
  const desktop=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await configure(desktop,true);
  const page=await open(desktop),panel=page.getByLabel('Two-car convoy status');
  await panel.getByText(/8 travellers · Sydney stay 20 December 2026–25 December 2026/).waitFor();
  await panel.getByRole('heading',{name:'Family van'}).waitFor();await panel.getByText('Dad · rental',{exact:true}).waitFor();
  assert.match(await panel.textContent(),/manual reminders on this device, not live vehicle readings or shared tracking/);
  assert.match(await panel.textContent(),/360 km/);
  await panel.getByLabel('Dad vehicle readiness').selectOption('ready');
  await panel.getByLabel('Uncle vehicle readiness').selectOption('stop');
  const command=page.locator('.charging-command');
  await command.getByLabel('Confirm the actual EV model, highway range, charge port and roadside cover.').check();
  await command.getByText(/Saved on this device only/).waitFor();
  await page.waitForFunction(async()=>{const request=indexedDB.open('long-way-trip-v1');return await new Promise(resolve=>{request.onsuccess=()=>{const db=request.result;const r=db.transaction('events').objectStore('events').getAll();r.onsuccess=()=>{resolve(r.result.length===2);db.close();};};});});
  assert.deepEqual((await savedEvents(page)).map(e=>e.id).sort(),['old-coffs-note','shared-convoy-logistics']);

  // Another tab on this device stays consistent without putting a status in the event log.
  const tab=await open(desktop),other=tab.getByLabel('Two-car convoy status');
  await tab.waitForFunction(()=>document.querySelector('[aria-label="Uncle vehicle readiness"]')?.value==='stop');
  assert.equal(await other.getByLabel('Dad vehicle readiness').inputValue(),'ready');
  await other.getByLabel('Uncle vehicle readiness').selectOption('ready');
  await page.waitForFunction(()=>document.querySelector('[aria-label="Uncle vehicle readiness"]')?.value==='ready');
  await tab.locator('.charging-command').getByLabel('Set up charging apps, payment and a backup contactless card before departure.').check();
  await page.waitForFunction(()=>[...document.querySelectorAll('.charging-command input')][2]?.checked===true);
  await tab.close();

  await page.getByRole('button',{name:'Open Aggu’s AI'}).click();await page.getByLabel('Ask Aggu’s AI').fill('Show day 6');await page.getByRole('button',{name:'Send message'}).click();
  await page.getByText('Ready to help.',{exact:true}).waitFor();
  assert.equal(requests.length,1);assert.equal(requests[0].logistics.sydneyAirbnb.checkOut,'25 December 2026');
  assert.ok(!JSON.stringify(requests[0]).includes('Confirm the actual EV model, highway range, charge port and roadside cover.'),'device-only checklist was sent to Aggu');
  assert.ok(!JSON.stringify(requests[0]).includes('long-way-convoy-status-v1'));
  await page.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();

  const codes=await shareCodes(page);
  const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});await configure(phone);
  const mobile=await open(phone),mobilePanel=mobile.getByLabel('Two-car convoy status');
  assert.equal(await mobilePanel.getByLabel('Dad vehicle readiness').inputValue(),'unchecked');assert.equal(await mobilePanel.getByLabel('Uncle vehicle readiness').inputValue(),'unchecked');
  await importCodes(mobile,codes);
  await mobilePanel.getByText(/8 travellers · Sydney stay 20 December 2026–25 December 2026/).waitFor();
  assert.equal(await mobilePanel.getByLabel('Dad vehicle readiness').inputValue(),'unchecked');assert.equal(await mobilePanel.getByLabel('Uncle vehicle readiness').inputValue(),'unchecked');
  assert.equal(await mobile.locator('.charging-command input:checked').count(),0);
  await mobilePanel.scrollIntoViewIfNeeded();await mobile.screenshot({path:'.arena/screenshots/phase5-convoy-mobile.png'});
  assert.deepEqual(await mobile.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]),[390,390]);

  // A day-9 note created by the previous route is preserved and can be removed;
  // removing it writes a compensating event, not a destructive history edit.
  await page.getByRole('button',{name:'Day by day'}).click();await page.getByRole('button',{name:/Into the Blue Mountains/}).click();
  const historical=page.locator('.overnight-option');await historical.getByText(/from an earlier route; review or remove it/).waitFor();
  await page.locator('.shared-day-notes').getByText(oldNote,{exact:true}).waitFor();
  await historical.getByRole('button',{name:/Added · remove note/}).click();
  await historical.waitFor({state:'detached'});assert.equal(await page.locator('.shared-day-notes').count(),0);
  await page.waitForFunction(async()=>{const request=indexedDB.open('long-way-trip-v1');return await new Promise(resolve=>{request.onsuccess=()=>{const db=request.result;const r=db.transaction('events').objectStore('events').getAll();r.onsuccess=()=>{resolve(r.result.length===3);db.close();};};});});
  const history=await savedEvents(page);assert.ok(history.some(e=>e.id==='old-coffs-note'));assert.equal(history.length,3);
  await page.reload({waitUntil:'load'});await page.getByRole('button',{name:'Day by day'}).click();await page.getByRole('button',{name:/Into the Blue Mountains/}).click();
  assert.equal(await page.locator('.overnight-option').count(),0);
  await page.getByRole('button',{name:/Christmas Eve, northbound/}).click();
  await page.getByLabel('Fuel and charging hubs for day 11').getByText(/Separate charging backups/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Add Coffs Harbour Overnight'}).count(),1);
  assert.deepEqual(errors,[]);
  await phone.close();await desktop.close();
  console.log('Phase 5 browser passed: projected convoy logistics, device-only readiness/checklist across tabs and QR, historical note removal, safety research and mobile layout.');
}finally{await browser.close();}
