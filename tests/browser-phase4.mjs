// Focused Phase 4 UI/privacy regression. Provider, weather and photo services
// are mocked; no real family room or hosted AI provider is touched.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import LZString from 'lz-string';

const base=process.env.BASE_URL||'http://127.0.0.1:3000';
if(!process.env.CHROMIUM_PATH)throw new Error('Set CHROMIUM_PATH.');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[],requests=[],lookups=[];
const batch=event=>{if(event?.data?.target!=='__aggu_batch_v1__')return null;const data=event.data;return JSON.parse(LZString.decompressFromBase64([data.note,...['part1','part2','part3','part4','part5'].map(key=>data[key]||'')].join('')));};
const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
try{
  await context.addInitScript(()=>{
    localStorage.setItem('long-way-active-profile-v1','guragam');
    if(!localStorage.getItem('phase4-seeded')){
      const events=[
        {id:'privacy-seed-place',kind:'place',createdAt:'2026-12-01T00:00:00.000Z',data:{day:2,name:'Legacy lookout',note:'Booking reference SECRETFROMNOTE',address:'123 Hidden Road'}},
        {id:'privacy-seed-ping',kind:'ping',createdAt:'2026-12-01T00:00:01.000Z',data:{message:'Host notes SECRETFROMPING',sender:'Family'}},
        {id:'privacy-seed-stay',kind:'place',createdAt:'2026-12-01T00:00:02.000Z',data:{day:2,name:'Legacy family Airbnb',note:'Old shared stay',lat:-33.91,lon:151.11}},
        {id:'changed-family-count',kind:'note',createdAt:'2026-12-01T00:00:03.000Z',data:{day:1,target:'__trip_logistics_v1__',note:'{"familyHeadcount":{"adults":5}}'}},
      ];
      localStorage.setItem('long-way-events',JSON.stringify(events));localStorage.setItem('phase4-seeded','yes');
      localStorage.setItem('long-way-private-sydney-airbnb-v1','PRIVATE-ADDRESS-FIELD');
    }
  });
  await context.route('**/api/weather?*',route=>route.fulfill({json:{temperature:26,uv:8}}));
  await context.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test'}}));
  await context.route('**/api/enrich-place?*',route=>{lookups.push(route.request().url());return route.fulfill({status:404,json:{error:'No test pin'}});});
  await context.route('**/api/place-photo',route=>{lookups.push(route.request().postData());return route.fulfill({json:{photo:null}});});
  await context.route('**/api/aggu-ai',route=>{
    const body=route.request().postDataJSON(),raw=JSON.stringify(body);requests.push(body);
    for(const secret of ['PRIVATE-ADDRESS-FIELD','SECRETFROMNOTE','SECRETFROMPING','123 Hidden Road'])assert.ok(!raw.includes(secret),`leaked ${secret}`);
    if(body.message==='Update day 2 title and add an expense and add a packing item')return route.fulfill({json:{provider:'mock',reply:'Please review the coordinated proposal.',toolCalls:[
      {name:'update_day_summary',args:{dayNumber:2,title:'Family picnic day',region:'Northern Beaches',notes:'Pack sunhats'}},
      {name:'add_expense',args:{title:'Batch picnic lunch',amountAud:18,category:'Food',dayNumber:2,paidBy:'Mom',cardUsed:'Travel card',notes:'Paid at counter'}},
      {name:'manage_checklist',args:{action:'add',listType:'packing',itemText:'Batch sun hats'}},
    ]}});
    if(body.message==='Post a family note and notify the family')return route.fulfill({json:{provider:'mock',reply:'Please review.',toolCall:{name:'post_family_note',args:{message:'Meet at car',notifyFamily:true}}}});
    return route.fulfill({json:{provider:'mock',reply:'Ready to help.'}});
  });
  async function open(){const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(base,{waitUntil:'load',timeout:90000});await page.locator('#profile-heading').waitFor();return page;}
  async function ask(page,text){await page.getByLabel('Ask Aggu’s AI').fill(text);await page.getByRole('button',{name:'Send message'}).click();}
  async function savedEvents(page){return page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('long-way-trip-v1');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});const all=await new Promise((resolve,reject)=>{const request=db.transaction('events').objectStore('events').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});db.close();return all;});}
  async function apply(page){const check=page.getByLabel(/I reviewed the core, destructive or multiple changes/);if(await check.count())await check.check();const button=page.getByRole('button',{name:/^Apply changes?$/});await button.click();await button.waitFor({state:'hidden'});}

  const page=await open();await page.getByRole('button',{name:'Open Aggu’s AI'}).click();
  await ask(page,'My Sydney Airbnb address is 123 Hidden Road');
  await page.getByText(/This message was not saved or sent to the app server/).waitFor();assert.equal(requests.length,0);
  const card='4111 1111 1111 1111';await ask(page,`My card number is ${card}`);
  await page.getByText(/This message was not saved or sent to the app server/).nth(1).waitFor();assert.equal(requests.length,0);
  assert.equal(await page.getByText(`My card number is ${card}`,{exact:true}).count(),0);
  assert.ok(!JSON.stringify(await savedEvents(page)).includes(card));assert.ok(!(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).includes(card));
  await ask(page,'Show day 2');await page.getByText('Ready to help.',{exact:true}).waitFor();assert.equal(requests.length,1);
  assert.ok(requests[0].stops.some(stop=>stop.name==='Legacy lookout'&&stop.note==='[Private details omitted]'));
  assert.ok(requests[0].familyNotes.some(note=>note.message==='[Private details omitted]'));
  assert.ok(!requests[0].history.some(item=>item.text.includes('Hidden Road')||item.text.includes(card)));

  const question='Update day 2 title and add an expense and add a packing item';
  await ask(page,question);await page.getByText('REVIEW THE CHANGES',{exact:true}).waitFor();
  const review=page.locator('.aggu-diff');assert.match(await review.textContent(),/Family picnic day/);assert.match(await review.textContent(),/Batch picnic lunch/);assert.match(await review.textContent(),/Batch sun hats/);
  assert.match(await review.textContent(),/Payer/);assert.match(await review.textContent(),/Mom/);assert.match(await review.textContent(),/Card label/);assert.match(await review.textContent(),/Travel card/);assert.match(await review.textContent(),/Paid at counter/);
  assert.equal(await review.getByRole('button',{name:'Apply changes'}).isDisabled(),true);
  assert.equal((await savedEvents(page)).filter(event=>batch(event)).length,0,'review must not write');

  // Another tab appends an ordinary update while the review is open.
  const other=await open();await other.getByRole('button',{name:'Our family',exact:true}).click();await other.getByPlaceholder('Write a message for the family…').fill('Later family edit');await other.getByRole('button',{name:'Add ping'}).click();await other.getByText('Later family edit',{exact:true}).waitFor();
  await page.waitForFunction(async()=>{const db=await new Promise(resolve=>{const req=indexedDB.open('long-way-trip-v1');req.onsuccess=()=>resolve(req.result);});const all=await new Promise(resolve=>{const req=db.transaction('events').objectStore('events').getAll();req.onsuccess=()=>resolve(req.result);});db.close();return all.some(item=>item.data.message==='Later family edit');});
  // BroadcastChannel follows the durable write; focus also refreshes from IndexedDB.
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForTimeout(300);
  await review.getByLabel(/I reviewed the core, destructive or multiple changes/).check();await review.getByRole('button',{name:'Apply changes'}).click();
  await page.getByText(/trip changed while you were reviewing/i).waitFor();assert.equal((await savedEvents(page)).filter(event=>batch(event)).length,0,'stale review must not partially write');

  await ask(page,question);await page.getByText('REVIEW THE CHANGES',{exact:true}).waitFor();await apply(page);
  await page.getByText(/3 coordinated trip changes saved on this device/).first().waitFor();
  let saved=await savedEvents(page),envelopes=saved.filter(event=>batch(event));assert.equal(envelopes.length,1);assert.equal(batch(envelopes[0]).changes.length,3);
  assert.equal(lookups.length,0,'no unrelated image or geocoder lookups for non-place changes');

  // Undo and redo are new, reviewed, atomic compensating updates.
  await page.getByRole('button',{name:'Undo 3 coordinated trip changes'}).click();await page.getByText('REVIEW THE RESTORE',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Apply change',exact:true}).isDisabled(),true);await apply(page);
  await page.getByRole('button',{name:'Undo undo 3 coordinated trip changes'}).click();await page.getByText('REVIEW THE RESTORE',{exact:true}).waitFor();await apply(page);
  saved=await savedEvents(page);envelopes=saved.filter(event=>batch(event));assert.equal(envelopes.length,3);assert.ok(envelopes.every(event=>Object.keys(event.data).length<=8));
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').length),0,'batches made before joining must not queue room alerts');

  await ask(page,'Post a family note and notify the family');await page.getByText('REVIEW THE CHANGE',{exact:true}).waitFor();
  await page.getByText(/Connect to a family room before applying the requested alert/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Apply change',exact:true}).isDisabled(),true);
  assert.equal((await savedEvents(page)).filter(event=>batch(event)).length,3,'an unconnected alert must not silently post');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
  await page.getByRole('button',{name:'Day by day',exact:true}).click();await page.getByRole('button',{name:/Family picnic day/}).click();await page.getByText('Pack sunhats',{exact:true}).waitFor();
  const stay=page.locator('.stop-item').filter({has:page.getByRole('heading',{name:'Legacy family Airbnb'})});
  await stay.getByText('Private location not sent to Maps').waitFor();assert.equal(await stay.getByRole('link',{name:/Maps/}).count(),0);
  await page.getByText('Location and time zone unverified',{exact:true}).waitFor();
  await page.getByText(/Original plan image/).waitFor();
  await page.getByRole('button',{name:'Co-pilot mode'}).click();const copilot=page.getByRole('dialog',{name:'Co-pilot mode'});
  await copilot.getByText(/Location and local time zone are unverified/).waitFor();await copilot.getByText('Pack sunhats',{exact:true}).waitFor();await copilot.getByRole('button',{name:'Close'}).click();
  await page.getByRole('button',{name:'The route',exact:true}).click();await page.getByText('ORIGINAL ROUTE SKETCH',{exact:true}).waitFor();
  const changedChapter=page.locator('.route-stop-list button').filter({hasText:'Day 2 · Northern Beaches'});await changedChapter.click();
  await page.getByRole('heading',{name:'Family picnic day'}).waitFor();
  await page.getByRole('button',{name:'Attractions & deals',exact:true}).click();
  await page.getByRole('button',{name:'View Sydney Action Park details'}).click();
  const attraction=page.getByRole('dialog',{name:'Sydney Action Park'});await attraction.getByRole('button',{name:'Add optional stop'}).click();
  const daySelect=attraction.getByLabel('Choose a day');assert.match(await daySelect.locator('option[value="2"]').textContent(),/Northern Beaches/);await daySelect.selectOption('2');
  await attraction.getByText(/Changed area; check travel time and local time zone/).waitFor();await attraction.getByRole('button',{name:'Close'}).click();
  await page.getByRole('button',{name:'Family comparison',exact:true}).click();await page.getByText(/Current shared group: 5 adults/).waitFor();await page.getByText(/Estimates do not automatically recalculate/).waitFor();
  await page.getByRole('button',{name:'Budget & food',exact:true}).click();await page.getByText('Batch picnic lunch',{exact:true}).waitFor();
  const expense=page.locator('.expense-row').filter({hasText:'Batch picnic lunch'});await expense.getByText(/Day 2 · Payer: Mom · Card: Travel card/).waitFor();await expense.getByText('Paid at counter',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Our family',exact:true}).click();await page.getByText('Batch sun hats',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Overview',exact:true}).click();await page.getByText('LAST 20 COORDINATED CHANGES').waitFor();assert.ok(await page.locator('.history-list > div').count()>=3);
  await page.reload({waitUntil:'load'});await page.locator('#profile-heading').waitFor();await page.getByText('LAST 20 COORDINATED CHANGES').waitFor();await page.waitForFunction(()=>document.querySelectorAll('.history-list > div').length>=3);
  await other.close();
  // Structured legacy mutations carry opaque IDs; a numeric-heavy UUID must
  // not be mistaken for a payment card and block a normal stop removal.
  const references=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  try{
    await references.addInitScript(()=>{
      localStorage.setItem('long-way-active-profile-v1','guragam');
      localStorage.setItem('long-way-events',JSON.stringify([{id:'12345678-1234-4123-8123-123456789012',kind:'place',createdAt:'2026-12-01T00:00:00.000Z',data:{day:8,name:'Sydney Action Park',note:'Optional idea',attractionId:'sydney-action'}}]));
    });
    const ref=await references.newPage();ref.on('pageerror',error=>errors.push(error.message));await ref.goto(base,{waitUntil:'load'});await ref.locator('#profile-heading').waitFor();
    await ref.getByRole('button',{name:'Attractions & deals',exact:true}).click();await ref.getByRole('button',{name:'View Sydney Action Park details'}).click();
    const detail=ref.getByRole('dialog',{name:'Sydney Action Park'});await detail.getByText(/A related stop is already here/).waitFor();
    await detail.getByRole('button',{name:'Remove',exact:true}).click();await detail.getByRole('button',{name:'Yes, remove stop'}).click();
    await detail.getByText(/Optional stop removed from the plan/).waitFor();await detail.getByRole('button',{name:'Add optional stop'}).waitFor();
  }finally{await references.close();}
  // The general home area and four core anchors must follow a reviewed move;
  // a failed durable write must not show or sync any part of the proposal.
  const anchors=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  try{
    await anchors.addInitScript(()=>{if(!localStorage.getItem('long-way-active-profile-v1'))localStorage.setItem('long-way-active-profile-v1','dad');localStorage.setItem('long-way-private-base','PRIVATE-ANCHOR-ONLY');});
    await anchors.route('**/api/weather?*',route=>route.fulfill({json:{temperature:26,uv:8}}));
    await anchors.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test'}}));
    await anchors.route('**/api/aggu-ai',route=>{
      assert.ok(!JSON.stringify(route.request().postDataJSON()).includes('PRIVATE-ANCHOR-ONLY'));
      return route.fulfill({json:{provider:'mock',reply:'Review these moves.',toolCalls:[
        {name:'move_stop_to_day',args:{stopId:'base-3-0',targetDayNumber:4}},
        {name:'move_stop_to_day',args:{stopId:'base-6-0',targetDayNumber:20}},
        {name:'move_stop_to_day',args:{stopId:'base-1-0',targetDayNumber:2}},
        {name:'move_stop_to_day',args:{stopId:'base-23-0',targetDayNumber:22}},
        {name:'update_trip_logistics',args:{homeBase:{area:'Newcastle, NSW'}}},
      ]}});
    });
    const moved=await anchors.newPage();moved.on('pageerror',error=>errors.push(error.message));await moved.goto(base,{waitUntil:'load'});await moved.locator('#profile-heading').waitFor();
    await moved.getByRole('button',{name:'Open Aggu’s AI'}).click();await moved.getByLabel('Ask Aggu’s AI').fill('Move the rental and airport stops and update the general home area');await moved.getByRole('button',{name:'Send message'}).click();
    await moved.getByText('REVIEW THE CHANGES',{exact:true}).waitFor();await moved.getByLabel(/I reviewed the core, destructive or multiple changes/).check();
    await moved.evaluate(()=>{window.__restoreIndexedDB=indexedDB.open.bind(indexedDB);indexedDB.open=()=>{throw new Error('blocked for test');};});
    await moved.getByRole('button',{name:'Apply changes'}).click();await moved.getByText(/Coordinated changes need working IndexedDB/).waitFor();
    await moved.evaluate(()=>{indexedDB.open=window.__restoreIndexedDB;});
    assert.equal((await savedEvents(moved)).filter(event=>batch(event)).length,0,'failed persistence applies nothing');
    await moved.getByRole('button',{name:'Apply changes'}).click();await moved.getByText(/5 coordinated trip changes saved on this device/).first().waitFor();
    await moved.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
    await moved.getByText(/Planner: pickup day 4 · return day 20/).waitFor();
    await moved.getByRole('button',{name:'Pickup stop · day 4'}).click();await moved.locator('.day-photo-content').getByText(/DAY 04/).waitFor();
    await moved.getByRole('button',{name:'Overview',exact:true}).click();await moved.getByRole('button',{name:'Return stop · day 20'}).click();await moved.locator('.day-photo-content').getByText(/DAY 20/).waitFor();
    await moved.getByRole('button',{name:'Co-pilot mode'}).click();const movedCopilot=moved.getByRole('dialog',{name:'Co-pilot mode'});await movedCopilot.getByText(/rental-return stop was moved in the planner only/).waitFor();await movedCopilot.getByRole('button',{name:'Close'}).click();
    await moved.getByRole('button',{name:'Overview',exact:true}).click();await moved.getByRole('button',{name:'Settings: switch profile and preferences'}).click();await moved.getByRole('button',{name:'Switch profile',exact:true}).click();
    await moved.locator('.profile-picker').getByRole('button',{name:/Uncle/}).click();await moved.getByRole('dialog',{name:'Your settings'}).getByRole('button',{name:'Close'}).click();
    await moved.getByRole('button',{name:'See arrival stop · day 2'}).click();await moved.locator('.day-photo-content').getByText(/DAY 02/).waitFor();
    await moved.getByRole('button',{name:'Overview',exact:true}).click();await moved.getByRole('button',{name:'See departure stop · day 22'}).click();await moved.locator('.day-photo-content').getByText(/DAY 22/).waitFor();
    await moved.getByRole('button',{name:'Our family',exact:true}).click();await moved.getByText('Current shared general home area: Newcastle, NSW.').waitFor();
    assert.equal(await moved.getByLabel('Private home base address').inputValue(),'PRIVATE-ANCHOR-ONLY');assert.equal(await moved.getByRole('link',{name:'Map the suburb only'}).count(),0);
    await moved.getByText(/Original area link hidden because the shared plan changed/).waitFor();
  }finally{await anchors.close();}
  // On a short phone screen, the entire review remains scrollable and its
  // confirmation and apply controls are reachable without horizontal overflow.
  const phone=await browser.newContext({viewport:{width:375,height:667},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  try{
    await phone.addInitScript(()=>localStorage.setItem('long-way-active-profile-v1','mom'));
    await phone.route('**/api/weather?*',route=>route.fulfill({json:{temperature:26,uv:8}}));
    await phone.route('**/api/fx',route=>route.fulfill({json:{rate:2.4,date:'2026-12-01',source:'test'}}));
    await phone.route('**/api/aggu-ai',route=>route.fulfill({json:{provider:'mock',reply:'Please review.',toolCalls:[
      {name:'update_day_summary',args:{dayNumber:2,title:'Mobile family day'}},
      {name:'add_expense',args:{title:'Mobile lunch',amountAud:18,category:'Food',dayNumber:2}},
    ]}}));
    const mobile=await phone.newPage();mobile.on('pageerror',error=>errors.push(error.message));await mobile.goto(base,{waitUntil:'load'});await mobile.locator('#profile-heading').waitFor();
    await mobile.getByRole('button',{name:'Open Aggu’s AI'}).click();await mobile.getByLabel('Ask Aggu’s AI').fill('Update day 2 and add an expense');await mobile.getByRole('button',{name:'Send message'}).click();
    await mobile.getByText('REVIEW THE CHANGES',{exact:true}).waitFor();const dialog=mobile.getByRole('dialog',{name:'Aggu’s AI'}),box=await dialog.boundingBox();
    assert.ok(box&&box.x>=0&&box.y>=0&&box.width<=375&&box.y+box.height<=668);assert.deepEqual(await mobile.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]),[375,375]);
    const button=mobile.getByRole('button',{name:'Apply changes'});assert.equal(await button.isDisabled(),true);
    await mobile.getByLabel(/I reviewed the core, destructive or multiple changes/).check();await button.click();await mobile.getByText(/2 coordinated trip changes saved on this device/).first().waitFor();
  }finally{await phone.close();}
  assert.deepEqual(errors,[]);
  console.log('Phase 4 browser passed: privacy guards, atomic persistence failure, cross-tab conflict, review/undo/redo, moved anchors, projections, reload and short-screen controls. Hosted providers mocked.');
}finally{await context.close();await browser.close();}
