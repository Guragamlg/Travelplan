// Focused desktop/mobile upgrade checks. External services are mocked; this is
// intentionally not a live AI, fuel-price or physical-device verification.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
const base=process.env.BASE_URL||'http://127.0.0.1:3000',executablePath=process.env.CHROMIUM_PATH;
if(!executablePath)throw new Error('Set CHROMIUM_PATH.');
const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const errors=[];
async function context(profile,options={}){
  const c=await browser.newContext({serviceWorkers:'block',acceptDownloads:true,...options});
  await c.addInitScript(id=>localStorage.setItem('long-way-active-profile-v1',id),profile);
  await c.route('**/api/weather?*',r=>r.fulfill({json:{temperature:26,uv:8,observedAt:'2026-12-01T12:00',timezone:'Australia/Brisbane'}}));
  await c.route('**/api/fx',r=>r.fulfill({json:{rate:2.4,date:'2026-12-01',source:'Fawaz Ahmed exchange-api',fallback:false}}));
  await c.route('**/api/enrich-place?*',r=>r.fulfill({json:{name:'Test family lookout',latitude:-27.45,longitude:153.05,photo:null}}));
  await c.route('**/api/place-photo',r=>r.fulfill({json:{photo:null}}));
  await c.route('**/api/radar?*',r=>{const url=new URL(r.request().url()),type=url.searchParams.get('type');return r.fulfill({json:{source:'OpenStreetMap test fixture',places:[{id:'osm-1',name:type==='parking'?'Test car park':type==='food'?'Test cafe':'Test fuel',type,lat:-27.45,lon:153.05,distanceKm:0.8,...(type==='parking'?{height:'2.1',charge:'$4/hour'}:{})}],pricesAvailable:false}});});
  // A mocked hosted provider exercises client-side review and projection, not live Gemini.
  await c.route('**/api/aggu-ai',r=>{
    const request=r.request(),body=request.postDataJSON(),message=body.message;
    assert.equal(request.headers()['x-trip-room-key'],undefined);assert.ok(body.stops.length>=65);assert.equal(body.profile,profile);
    assert.ok(!JSON.stringify(body).includes('PRIVATE SYDNEY TEST ADDRESS'),'private addresses are never sent to Aggu');
    const respond=value=>r.fulfill({json:{provider:'Gemini',override:body.override,...value}});
    if(message==='Agam')return r.fulfill({json:{provider:'mode switch',reply:'Override active.',override:true,session:'test-session'}});
    if(message==='Solve my algebra homework')return respond({reply:'Hey Dad, I’m Aggu’s AI, focused on our family trip. Ask about the itinerary or use the override.'});
    if(message==='What is 2 + 2?'){assert.equal(body.override,true);return respond({reply:'Two plus two is four.'});}
    if(message==='What should I wear?')return respond({reply:'Light clothes and a sunhat are useful for the trip.'});
    if(message==='What are we doing on 21st december')return respond({reply:'Day 8 on 21 December is our Sydney / Blue Mountains day.'});
    if(message==='Test a malformed request'){
      assert.equal(body.override,false);assert.ok(!body.history.some(item=>item.text.includes('What is 2 + 2?')),'open-topic history must not be sent after re-lock');
      return r.fulfill({status:400,json:{error:'Please revise that request.'}});
    }
    if(message==='Show day 8 during outage')return r.fulfill({status:503,json:{error:'Assistant is temporarily unavailable.'}});
    let call;
    if(message==='Add "Test family lookout" to day 3')call={name:'add_itinerary_stop',args:{dayNumber:3,title:'Test family lookout'}};
    if(message==='Add "Removed detour" to day 3')call={name:'add_itinerary_stop',args:{dayNumber:3,title:'Removed detour'}};
    if(message==='Remove "Removed detour" on day 3')call={name:'remove_itinerary_stop',args:{stopId:body.stops.find(s=>s.name==='Removed detour').id}};
    if(message==='Move "Test family lookout" to day 4')call={name:'move_stop_to_day',args:{stopId:body.stops.find(s=>s.name==='Test family lookout').id,targetDayNumber:4}};
    if(message==='Update "Test family lookout" note to "Bring binoculars" on day 4')call={name:'update_itinerary_stop',args:{stopId:body.stops.find(s=>s.name==='Test family lookout').id,updates:{note:'Bring binoculars'}}};
    if(message==='Log expense $12.50 for "Parking" on day 4')call={name:'add_expense_or_note',args:{title:'Parking',amountAud:12.5,category:'Transport',dayNumber:4}};
    if(message==='Add note "Meet at the gate" to day 4')call={name:'add_expense_or_note',args:{title:'Meet at the gate',dayNumber:4}};
    if(message==='Remove "Hertz Ipswich Downtown" on day 3'){
      assert.ok(body.notes.some(n=>n.text==='Meet at the gate'));assert.ok(body.expenses.some(e=>e.amount===12.5));
      call={name:'remove_itinerary_stop',args:{stopId:'base-3-0'}};
    }
    return call?respond({reply:'A suggested action for review.',toolCall:call}):r.fulfill({json:{provider:'local',unavailable:true,reason:'Provider unavailable in this test.',override:body.override}});
  });
  const page=await c.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(base,{waitUntil:'load',timeout:90000});
  await page.locator('#profile-heading').waitFor();return {c,page};
}
async function ask(page,text){const input=page.getByLabel('Ask Aggu’s AI');await input.fill(text);await page.getByRole('button',{name:'Send message'}).click();}
async function apply(page){const button=page.getByRole('button',{name:'Apply change',exact:true});await button.waitFor();const confirm=page.getByLabel(/I reviewed the core, destructive or multiple changes/);if(await confirm.count()&&!await confirm.isChecked())await confirm.check();await button.click();await button.waitFor({state:'hidden'});await page.getByText(/saved on this device\./i).last().waitFor();}
async function switchProfile(page,name){await page.getByRole('button',{name:'Settings: switch profile and preferences'}).click();await page.getByRole('button',{name:/Switch profile/}).click();await page.locator('.profile-picker').getByRole('button',{name:new RegExp(name)}).click();await page.getByRole('button',{name:'Close',exact:true}).click();}
try{
  const {c,page}=await context('dad',{viewport:{width:1440,height:900},geolocation:{latitude:-27.474321,longitude:153.023456},permissions:['geolocation']});
  assert.match(await page.locator('#profile-heading').textContent(),/Dad/);
  await page.getByRole('heading',{name:/Fuel & parking/}).waitFor();assert.equal(await page.locator('#mom-private-notes').count(),0);
  await page.getByText(/DAD’S DRIVER COMMAND CENTER/).waitFor();await page.getByText(/2026 RAV4 specifies 95 RON/).waitFor();
  await page.getByLabel('91 RON · cents/L').fill('189.9');await page.getByLabel('95 RON · cents/L').fill('209.9');
  await page.getByLabel('Station or area (optional)').fill('Example station');await page.getByRole('button',{name:'Save fuel prices on this device'}).click();
  await page.locator('.fuel-price-status').getByText(/Saved on this device/).waitFor();await page.reload({waitUntil:'load'});
  await page.waitForFunction(()=>document.querySelector('.fuel-price-inputs input')?.value==='189.9');
  assert.equal(await page.getByLabel('91 RON · cents/L').inputValue(),'189.9');assert.equal(await page.getByLabel('95 RON · cents/L').inputValue(),'209.9');
  await page.screenshot({path:'.arena/screenshots/dad-desktop.png',fullPage:true});
  await page.getByRole('button',{name:'Use my location'}).click();await page.getByText(/Approximate location selected/).waitFor();
  const [radarRequest]=await Promise.all([page.waitForRequest(request=>new URL(request.url()).pathname==='/api/radar'),page.getByRole('button',{name:'Search nearby'}).click()]);
  const radarUrl=new URL(radarRequest.url());assert.equal(radarUrl.searchParams.get('lat'),'-27.47');assert.equal(radarUrl.searchParams.get('lon'),'153.02');
  await page.getByText('Test fuel',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Parking',exact:true}).click();await page.getByRole('button',{name:'Search nearby'}).click();await page.getByText('Test car park',{exact:true}).waitFor();await page.getByText(/clearance/i).first().waitFor();
  await page.getByRole('button',{name:'Aggu’s AI',exact:true}).click();await page.getByRole('dialog',{name:'Aggu’s AI'}).waitFor();
  await page.screenshot({path:'.arena/screenshots/aggu-desktop.png'});
  await ask(page,'What are we doing on 21st december');await page.getByText(/Day 8 on 21 December is our Sydney \/ Blue Mountains day/).waitFor();
  await ask(page,'What should I wear?');await page.getByText(/Light clothes and a sunhat/).waitFor();
  await ask(page,'Solve my algebra homework');await page.getByText(/Hey Dad, I’m Aggu’s AI/).waitFor();
  await ask(page,'Agam');await page.getByText('Override Active',{exact:true}).waitFor();await ask(page,'What is 2 + 2?');await page.getByText('Two plus two is four.').waitFor();
  await page.getByRole('button',{name:'Re-lock Guardrail'}).click();await page.getByText('TRIP-ONLY MODE',{exact:true}).waitFor();
  await ask(page,'Test a malformed request');await page.getByText('Please revise that request.').waitFor();
  await ask(page,'Show day 8 during outage');await page.getByText(/Day 8 · Monday, 21 December 2026 · Sydney \/ Blue Mountains/).waitFor();await page.getByText(/Assistant is temporarily unavailable/).waitFor();
  await ask(page,'Add "Test family lookout" to day 3');await page.getByText('REVIEW THE CHANGE').waitFor();await page.getByText(/suggested map pin/i).waitFor();await apply(page);
  await ask(page,'Add "Removed detour" to day 3');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Remove "Removed detour" on day 3');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Move "Test family lookout" to day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Update "Test family lookout" note to "Bring binoculars" on day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await page.getByRole('button',{name:'Undo update stop'}).click();await page.getByText('REVIEW THE RESTORE',{exact:true}).waitFor();await apply(page);await page.getByText(/Undo Update stop saved on this device/).first().waitFor();
  await ask(page,'Log expense $12.50 for "Parking" on day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Add note "Meet at the gate" to day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Remove "Hertz Ipswich Downtown" on day 3');await page.getByText('REVIEW THE CHANGE').waitFor();assert.equal(await page.getByRole('button',{name:'Apply change'}).isDisabled(),true);await page.getByLabel(/I reviewed the core, destructive or multiple changes/).check();await apply(page);await page.getByRole('button',{name:'Undo remove stop'}).click();await page.getByText('REVIEW THE RESTORE',{exact:true}).waitFor();await apply(page);
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Day by day',exact:true}).click();await page.getByRole('button',{name:/Brisbane for fifty cents/}).click();
  await page.getByRole('heading',{name:'Test family lookout'}).waitFor();await page.getByText('Meet at the gate',{exact:true}).waitFor();
  assert.equal(await page.getByText('Bring binoculars',{exact:true}).count(),0);
  const [pdf]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Master trip PDF'}).click()]);const data=(await readFile(await pdf.path())).toString('latin1');assert.match(data,/Test family lookout/);assert.match(data,/Meet at the gate/);assert.match(data,/A\$12\.50/);assert.doesNotMatch(data,/Removed detour/);
  await page.getByRole('button',{name:'The route',exact:true}).click();await page.locator('.map-side-card select').selectOption('4');await page.locator('.map-current-plan').getByText('Test family lookout').waitFor();assert.equal(await page.locator('.map-current-plan').getByText('Removed detour').count(),0);
  await page.getByRole('button',{name:'Budget & food',exact:true}).click();await page.getByText('Parking',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:'Overview',exact:true}).click();await page.getByLabel('Current shared trip summary').getByText('76 stops').waitFor();await page.getByLabel('Current shared trip summary').getByText(/12\.50/).waitFor();await switchProfile(page,'Mom');
  await page.getByRole('heading',{name:/Mom’s little notes/}).waitFor();assert.equal(await page.getByRole('heading',{name:/Fuel & parking/}).count(),0);
  await page.getByLabel('Mom’s device-only notes').fill('Device-only sample note');await page.getByRole('button',{name:'Save on this device'}).click();
  await switchProfile(page,'Dad');assert.equal(await page.getByText('Device-only sample note').count(),0);
  await switchProfile(page,'Mom');assert.equal(await page.getByLabel('Mom’s device-only notes').inputValue(),'Device-only sample note');
  await switchProfile(page,'Uncle');await page.getByRole('heading',{name:'Airport pickup.'}).waitFor();await page.getByRole('heading',{name:'Keep the crew close.'}).waitFor();
  await switchProfile(page,'Guragam');await page.getByRole('heading',{name:/The whole plan/}).waitFor();await page.getByRole('button',{name:'Ask Aggu’s AI',exact:true}).first().waitFor();
  await c.close();
  const mobile=await context('mom',{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  assert.deepEqual(await mobile.page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]),[390,390]);
  await mobile.page.screenshot({path:'.arena/screenshots/mom-mobile.png',fullPage:true});
  await mobile.page.getByRole('button',{name:'Open Aggu’s AI'}).click();const dialog=mobile.page.getByRole('dialog',{name:'Aggu’s AI'});await dialog.waitFor();
  const box=await dialog.boundingBox();assert.ok(box&&box.width<=390&&box.y>0&&box.y+box.height<=845);
  await mobile.page.screenshot({path:'.arena/screenshots/aggu-mobile.png'});
  await mobile.c.setOffline(true);await ask(mobile.page,'Add "Offline beach" to day 2');await mobile.page.getByText('REVIEW THE CHANGE').waitFor();await mobile.page.getByText(/Offline: add the stop now/).waitFor();await apply(mobile.page);
  await mobile.page.getByRole('button',{name:'Close',exact:true}).click();await mobile.page.getByRole('button',{name:'Days',exact:true}).click();await mobile.page.getByRole('button',{name:/A day to just be/}).click();await mobile.page.getByRole('heading',{name:'Offline beach'}).waitFor();
  await mobile.c.close();assert.deepEqual(errors,[]);
  console.log('Upgrade browser smoke passed: mocked hosted tool proposals, review/core confirmation, add/move/edit/remove/undo, shared notes/spending across overview, days, route, budget and PDF, offline fallback and override. Provider data mocked.');
}finally{await browser.close();}
