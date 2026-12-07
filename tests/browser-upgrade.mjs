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
  await c.route('**/api/radar?*',r=>{const url=new URL(r.request().url()),type=url.searchParams.get('type');return r.fulfill({json:{source:'OpenStreetMap test fixture',places:[{id:'osm-1',name:type==='parking'?'Test car park':type==='food'?'Test cafe':'Test fuel',type,lat:-27.45,lon:153.05,distanceKm:0.8,...(type==='parking'?{height:'2.1',charge:'$4/hour'}:{})}],pricesAvailable:false}});});
  const page=await c.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(base,{waitUntil:'load',timeout:90000});
  await page.locator('#profile-heading').waitFor();return {c,page};
}
async function ask(page,text){const input=page.getByLabel('Ask Aggu’s AI');await input.fill(text);await page.getByRole('button',{name:'Send message'}).click();}
async function apply(page){await page.getByRole('button',{name:'Apply change'}).waitFor();await page.getByRole('button',{name:'Apply change'}).click();await page.getByText(/saved on this device\./i).last().waitFor();}
async function switchProfile(page,name){await page.getByRole('button',{name:'Settings: switch profile and preferences'}).click();await page.getByRole('button',{name:/Switch profile/}).click();await page.locator('.profile-picker').getByRole('button',{name:new RegExp(name)}).click();await page.getByRole('button',{name:'Close',exact:true}).click();}
try{
  const {c,page}=await context('dad',{viewport:{width:1440,height:900},geolocation:{latitude:-27.474321,longitude:153.023456},permissions:['geolocation']});
  assert.match(await page.locator('#profile-heading').textContent(),/Dad/);
  await page.getByRole('heading',{name:/Fuel & parking/}).waitFor();assert.equal(await page.locator('#mom-private-notes').count(),0);
  await page.screenshot({path:'.arena/screenshots/dad-desktop.png',fullPage:true});
  await page.getByRole('button',{name:'Use my location'}).click();await page.getByText(/Approximate location selected/).waitFor();
  const [radarRequest]=await Promise.all([page.waitForRequest(request=>new URL(request.url()).pathname==='/api/radar'),page.getByRole('button',{name:'Search nearby'}).click()]);
  const radarUrl=new URL(radarRequest.url());assert.equal(radarUrl.searchParams.get('lat'),'-27.47');assert.equal(radarUrl.searchParams.get('lon'),'153.02');
  await page.getByText('Test fuel',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Parking',exact:true}).click();await page.getByRole('button',{name:'Search nearby'}).click();await page.getByText('Test car park',{exact:true}).waitFor();await page.getByText(/clearance/i).first().waitFor();
  await page.getByRole('button',{name:'Aggu’s AI',exact:true}).click();await page.getByRole('dialog',{name:'Aggu’s AI'}).waitFor();
  await page.screenshot({path:'.arena/screenshots/aggu-desktop.png'});
  await ask(page,'Solve my algebra homework');await page.getByText(/Hey Dad, I’m Aggu’s AI/).waitFor();
  await ask(page,'Agam');await page.getByText('OVERRIDE ON',{exact:true}).waitFor();await page.getByRole('button',{name:'Re-lock'}).click();await page.getByText('TRIP-ONLY MODE',{exact:true}).waitFor();
  await ask(page,'Add "Test family lookout" to day 3');await page.getByText('REVIEW THE CHANGE').waitFor();await page.getByText(/suggested map pin/i).waitFor();await apply(page);
  await ask(page,'Move "Test family lookout" to day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Update "Test family lookout" note to "Bring binoculars" on day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await page.getByRole('button',{name:'Undo update stop'}).click();await page.getByText(/Update stop undone/).first().waitFor();
  await ask(page,'Log expense $12.50 for "Parking" on day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Add note "Meet at the gate" to day 4');await page.getByText('REVIEW THE CHANGE').waitFor();await apply(page);
  await ask(page,'Remove "Hertz Ipswich Downtown" on day 3');await page.getByText('REVIEW THE CHANGE').waitFor();assert.equal(await page.getByRole('button',{name:'Apply change'}).isDisabled(),true);await page.getByLabel(/I understand this is a core/).check();await apply(page);await page.getByRole('button',{name:'Undo remove stop'}).click();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Day by day',exact:true}).click();await page.getByRole('button',{name:/Brisbane for fifty cents/}).click();
  await page.getByRole('heading',{name:'Test family lookout'}).waitFor();await page.getByText('Meet at the gate',{exact:true}).waitFor();
  assert.equal(await page.getByText('Bring binoculars',{exact:true}).count(),0);
  const [pdf]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Master trip PDF'}).click()]);const data=(await readFile(await pdf.path())).toString('latin1');assert.match(data,/Test family lookout/);assert.match(data,/Meet at the gate/);assert.match(data,/A\$12\.50/);
  await page.getByRole('button',{name:'The route',exact:true}).click();await page.locator('.map-current-plan').getByText('Test family lookout').waitFor();
  await page.getByRole('button',{name:'Budget & food',exact:true}).click();await page.getByText('Parking',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:'Overview',exact:true}).click();await switchProfile(page,'Mom');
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
  console.log('Upgrade browser smoke passed: profile isolation, offline/online local guide, override/re-lock, core confirmation, stop changes/undo, spending, shared notes, PDF, map summary and responsive drawer. Provider data mocked.');
}finally{await browser.close();}
