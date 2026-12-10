// Two isolated browser profiles against a deterministic fake room/push API.
// Start the app with NEXT_PUBLIC_SUPABASE_URL=https://stub.example and a dummy public key.
import assert from 'node:assert/strict';
import {createECDH,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import LZString from 'lz-string';
const batch=event=>{if(event?.data?.target!=='__aggu_batch_v1__')return null;const data=event.data,encoded=[data.note,...['part1','part2','part3','part4','part5'].map(key=>data[key]||'')].join('');return JSON.parse(LZString.decompressFromBase64(encoded));};
const children=event=>batch(event)?.changes||[];
const base=process.env.BASE_URL||'http://127.0.0.1:3000';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const keyPair=createECDH('prime256v1');keyPair.generateKeys();const vapid=keyPair.getPublicKey().toString('base64url');
let room=null,failNotify=true;const events=new Map(),subscriptions=new Map(),notify=[];
const photo={url:'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Cloud_Detailed_View.jpg/900px-Cloud_Detailed_View.jpg',
  source:'https://commons.wikimedia.org/wiki/File:Cloud_Detailed_View.jpg',credit:'Mock Photographer',license:'CC BY-SA 3.0 au',
  licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/au/',sha1:'f'.repeat(40),alt:'Mock family lookout',caption:'Mock family lookout · verify this match'};
const image=(await readFile('public/places/base-3-4.jpg')).toString('base64');
const errors=[];
async function configure(context){
  await context.addInitScript(()=>{
    // Browser push is faked, including an old key, so changing room/VAPID keys is testable.
    Object.defineProperty(window,'Notification',{configurable:true,value:{permission:'default',requestPermission:async()=> 'granted'}});
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});
    const stats={subscribed:0,unsubscribed:0};window.__pushStats=stats;
    let current={endpoint:'https://fcm.googleapis.com/fcm/send/stale',options:{applicationServerKey:new Uint8Array([1,2,3]).buffer},toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'test',auth:'test'}};},async unsubscribe(){stats.unsubscribed++;current=null;return true;}};
    PushManager.prototype.getSubscription=async()=>current;
    PushManager.prototype.subscribe=async function(options){
      stats.subscribed++;const key=options.applicationServerKey;
      current={endpoint:'https://fcm.googleapis.com/fcm/send/new-device',options:{applicationServerKey:key.buffer||key},toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'test',auth:'test'}};},async unsubscribe(){stats.unsubscribed++;current=null;return true;}};
      return current;
    };
  });
  await context.route('**/api/room',async route=>{
    const body=route.request().postDataJSON(),key=body.key;
    if(body.action==='create')return route.fulfill({status:400,json:{error:'Unknown action.'}});
    if(body.action==='probe')return route.fulfill({status:200,json:{exists:key===room}});
    if(key!==room)return route.fulfill({status:404,json:{error:'Family key not found.'}});
    if(body.action==='read')return route.fulfill({status:200,json:{events:[...events.values()]}});
    if(body.action==='write'){
      const inserted=[];for(const event of body.events)if(!events.has(event.id)){events.set(event.id,event);inserted.push(event.id);}
      return route.fulfill({status:200,json:{inserted}});
    }
    return route.fulfill({status:400,json:{error:'Bad action'}});
  });
  await context.route('**/api/push',async route=>{
    const body=route.request().postDataJSON();if(body.key!==room)return route.fulfill({status:404,json:{error:'Wrong room'}});
    if(body.action==='vapid')return route.fulfill({status:200,json:{publicKey:vapid}});
    if(body.action==='register'){subscriptions.set(body.subscription.endpoint,body.subscription);return route.fulfill({status:200,json:{message:'Alerts are enabled for this device.'}});}
    if(body.action==='unregister'){subscriptions.delete(body.subscription.endpoint);return route.fulfill({status:200,json:{message:'Alerts removed.'}});}
    if(body.action==='test')return route.fulfill({status:200,json:{message:'Test sent to the push service.'}});
    if(body.action==='notify'){
      assert.ok(events.has(body.eventId),'event must be persisted before an alert');notify.push(body.eventId);
      await new Promise(resolve=>setTimeout(resolve,150));
      if(failNotify)return route.fulfill({status:503,json:{error:'Temporary outage'}});
      return route.fulfill({status:200,json:{accepted:1,failed:0}});
    }
    return route.fulfill({status:400,json:{error:'Bad action'}});
  });
  await context.route('**/api/aggu-ai',route=>{
    const body=route.request().postDataJSON();assert.ok(!JSON.stringify(body).includes('PRIVATE OTHER CLOUD ADDRESS'));
    const message=body.message;
    if(message==='Post a family note and notify the family')return route.fulfill({json:{provider:'mock',reply:'Please review.',toolCall:{name:'post_family_note',args:{message:'Meet at car',notifyFamily:true}}}});
    if(message==='Update offline conflict day')return route.fulfill({json:{provider:'mock',reply:'Please review.',toolCall:{name:'update_day_summary',args:{dayNumber:2,title:'Older offline day'}}}});
    if(message==='Update server conflict day')return route.fulfill({json:{provider:'mock',reply:'Please review.',toolCall:{name:'update_day_summary',args:{dayNumber:2,title:'Newer server day'}}}});
    if(!message.includes('Cloud detailed lookout'))return route.fulfill({status:503,json:{error:'Test provider unavailable'}});
    return route.fulfill({json:{provider:'mock',reply:'Please review.',toolCall:{name:'add_itinerary_stop',args:{dayNumber:3,title:'Cloud detailed lookout',category:'nature',time:'09:45',address:'1 Example Road, Brisbane',coordinates:{lat:-27.45,lon:153.05},notes:'Bring water.',estimatedCostAud:12.5}}}});
  });
  await context.route('**/api/place-photo',route=>route.fulfill({json:{photo:route.request().postDataJSON().place==='Cloud detailed lookout'?photo:null}}));
  await context.route('**/api/weather?*',route=>route.fulfill({status:200,json:{temperature:26,uv:8}}));
  await context.route('**/api/fx',route=>route.fulfill({status:200,json:{rate:2.4,date:'2026-12-01',source:'Fawaz Ahmed exchange-api',fallback:false}}));
}
async function open(context,profile){
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(base,{waitUntil:'load',timeout:90000});
  await page.getByRole('heading',{level:1}).first().waitFor();const picker=page.locator('.profile-picker');if(await picker.isVisible())await picker.getByRole('button',{name:new RegExp(profile)}).click();
  return page;
}
async function connection(page){await page.getByRole('button',{name:/Connection status/}).click();await page.getByRole('tab',{name:'Online sync'}).click();}
async function close(page){await page.getByRole('button',{name:'Close',exact:true}).click();}
async function ping(page,message){await page.getByRole('button',{name:'Family',exact:true}).click();await page.getByPlaceholder('Write a message for the family…').fill(message);await page.getByRole('button',{name:'Add ping'}).click();await page.getByText(message,{exact:true}).waitFor();}
async function codes(page){
  await page.getByRole('button',{name:/Connection status/}).click();await page.locator('.paste-details summary').click();const pages=[];
  for(;;){await page.getByRole('button',{name:'Copy my code'}).click();pages.push(await page.evaluate(()=>window.__copied));
    const next=page.getByRole('button',{name:'Next QR page'});if(!await next.count()||await next.isDisabled())break;await next.click();}
  await close(page);return pages;
}
async function importCodes(page,pages){
  await page.getByRole('button',{name:/Connection status/}).click();await page.locator('.paste-details summary').click();
  for(const code of pages){await page.getByPlaceholder('Paste the family update code').fill(code);await page.getByRole('button',{name:'Import update'}).click();
    await page.waitForFunction(()=>document.querySelector('.paste-details textarea')?.value==='');}
  await close(page);
}
const a=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),b=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
try{
  await configure(a);await configure(b);const pa=await open(a,'Guragam'),pb=await open(b,'Dad');
  for(const page of [pa,pb])await page.evaluate(async({url,image})=>{const cache=await caches.open('long-way-wiki-v1');await cache.put(url,new Response(Uint8Array.from(atob(image),c=>c.charCodeAt(0)),{headers:{'content-type':'image/jpeg'}}));},{url:photo.url,image});
  await pa.getByRole('button',{name:'Family',exact:true}).click();
  await pa.getByLabel('Private home base address').fill('PRIVATE CLOUD TEST ADDRESS');
  await pa.getByRole('button',{name:'Save privately'}).click();
  await pa.getByText('Saved on this device').waitFor();
  await pa.getByLabel('Private Sydney Airbnb address').fill('PRIVATE SYDNEY CLOUD ADDRESS');
  await pa.getByRole('button',{name:'Save Sydney address privately'}).click();
  await pa.getByLabel('Other accommodation addresses',{exact:true}).fill('PRIVATE OTHER CLOUD ADDRESS');
  await pa.getByRole('button',{name:'Save Other accommodation addresses privately'}).click();
  await connection(pa);await pa.getByText('Setting up the family room for the first time?').click();
  await pa.getByRole('button',{name:'Generate a private family key'}).click();
  const invitation=(await pa.getByText('Private family key — anyone holding it can read and edit:').locator('..').locator('code').textContent()).trim();
  const fingerprint=(await pa.getByText('Setup fingerprint — share only this with the project administrator:').locator('..').locator('code').textContent()).trim();
  assert.match(invitation,/^[0-9a-f]{64}$/);assert.equal(fingerprint,createHash('sha256').update(invitation).digest('hex'));
  // The fake admin provisions the fingerprint; the public create route is not used.
  room=invitation;await pa.getByLabel('Family room key').fill(invitation);await pa.getByRole('button',{name:'Join room',exact:true}).click();
  await pa.getByText('Family room connected',{exact:true}).waitFor({timeout:30000});await close(pa);
  await connection(pb);await pb.getByLabel('Family room key').fill(invitation);await pb.getByRole('button',{name:'Join room',exact:true}).click();
  await pb.getByText('Family room connected',{exact:true}).waitFor({timeout:30000});await close(pb);

  // An old push subscription is replaced because its application-server key differs.
  await pa.getByRole('button',{name:'Settings: switch profile and preferences'}).click();
  await pa.getByRole('button',{name:'Enable family alerts'}).click();
  await pa.getByText('Alerts are enabled for this device.').waitFor({timeout:30000});
  assert.deepEqual(await pa.evaluate(()=>window.__pushStats),{subscribed:1,unsubscribed:1});assert.equal(subscriptions.size,1);
  await pa.getByRole('button',{name:'Send a test'}).click();await pa.getByText('Test sent to the push service.').waitFor();
  await pa.getByRole('button',{name:'Turn off'}).click();await pa.getByText('Family alerts disabled on this device.').waitFor();
  assert.equal(subscriptions.size,0);assert.deepEqual(await pa.evaluate(()=>window.__pushStats),{subscribed:1,unsubscribed:2});await close(pa);

  // A bound phone can create updates while offline; they upload on reconnect.
  await a.setOffline(true);await ping(pa,'Offline family update');
  assert.equal([...events.values()].some(event=>event.data.message==='Offline family update'),false);
  await a.setOffline(false);
  await pa.waitForFunction(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').length>0,null,{timeout:15000});
  await pa.waitForTimeout(600); // First alert request is deliberately rejected.
  assert.ok(notify.length>=1);assert.ok(await pa.evaluate(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').length)>0);
  failNotify=false;await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pa.waitForFunction(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').length===0,null,{timeout:20000});
  assert.ok(notify.length>=2,'failed alert was retried');
  const before=notify.length;
  await pb.getByRole('button',{name:'Family',exact:true}).click();await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pb.getByText('Offline family update',{exact:true}).waitFor({timeout:20000});await pb.waitForTimeout(500);
  assert.equal(notify.length,before,'imported updates do not generate new alerts');

  // An explicitly requested batch alert is queued only by its originating
  // joined phone. QR import on another joined offline phone must not echo it.
  await pa.getByRole('button',{name:'Open Aggu’s AI'}).click();
  await pa.getByLabel('Ask Aggu’s AI').fill('Post a family note and notify the family');await pa.getByRole('button',{name:'Send message'}).click();
  await pa.getByText('REVIEW THE CHANGE',{exact:true}).waitFor();await pa.getByText('Family alert',{exact:true}).waitFor();
  await a.setOffline(true);await b.setOffline(true);
  await pa.getByRole('button',{name:'Apply change',exact:true}).click();await pa.getByText(/requested alert will be attempted after family sync/).waitFor();
  await pa.waitForFunction(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').length>0,null,{timeout:15000});
  const alertId=await pa.evaluate(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').at(-1).id);
  assert.equal(events.has(alertId),false,'offline batch is not yet in the room');
  await pa.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
  const sharedCodes=await codes(pa);await importCodes(pb,sharedCodes);
  await pb.locator('.ping-feed').getByText('Meet at car',{exact:true}).waitFor();
  assert.equal(await pb.evaluate(id=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').some(item=>item.id===id),alertId),false,'QR import must not queue an alert');
  const batchAlert=pa.waitForResponse(response=>response.url().endsWith('/api/push')&&response.ok()&&response.request().method()==='POST'&&response.request().postDataJSON().action==='notify'&&response.request().postDataJSON().eventId===alertId,{timeout:30000});
  await a.setOffline(false);await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));await batchAlert;
  assert.ok(events.has(alertId),'the batch is stored before the push');assert.equal(batch(events.get(alertId)).notify.length,1);
  assert.equal(notify.filter(id=>id===alertId).length,1);
  await b.setOffline(false);await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));await pb.waitForTimeout(700);
  assert.equal(notify.filter(id=>id===alertId).length,1,'QR/cloud reconciliation must not echo a batch alert');

  // Both phones edit the same field independently. The older batch arrives
  // last, but cannot invalidate or overwrite the newer server batch.
  await pb.getByRole('button',{name:'Open Aggu’s AI'}).click();await pb.getByLabel('Ask Aggu’s AI').fill('Update offline conflict day');await pb.getByRole('button',{name:'Send message'}).click();
  await pb.getByText('REVIEW THE CHANGE',{exact:true}).waitFor();await b.setOffline(true);
  await pb.getByRole('button',{name:'Apply change',exact:true}).click();await pb.getByText(/Update day summary saved on this device/).waitFor();
  await pb.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
  await pa.getByRole('button',{name:'Open Aggu’s AI'}).click();await pa.getByLabel('Ask Aggu’s AI').fill('Update server conflict day');await pa.getByRole('button',{name:'Send message'}).click();
  await pa.getByText('REVIEW THE CHANGE',{exact:true}).waitFor();
  const serverWritten=pa.waitForResponse(response=>response.url().endsWith('/api/room')&&response.ok()&&response.request().method()==='POST'&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>children(event).some(child=>child.data.note?.includes('Newer server day'))),{timeout:30000});
  await pa.getByRole('button',{name:'Apply change',exact:true}).click();await serverWritten;await pa.getByRole('dialog',{name:'Aggu’s AI'}).getByRole('button',{name:'Close'}).click();
  const offlineWrittenConflict=pb.waitForResponse(response=>response.url().endsWith('/api/room')&&response.ok()&&response.request().method()==='POST'&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>children(event).some(child=>child.data.note?.includes('Older offline day'))),{timeout:30000});
  await b.setOffline(false);await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));await offlineWrittenConflict;
  const olderBatch=[...events.values()].find(event=>children(event).some(child=>child.data.note?.includes('Older offline day')));
  const newerBatch=[...events.values()].find(event=>children(event).some(child=>child.data.note?.includes('Newer server day')));
  assert.ok(Date.parse(olderBatch.createdAt)<Date.parse(newerBatch.createdAt));
  await pa.getByRole('button',{name:'Days',exact:true}).click();await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pa.getByRole('button',{name:/Newer server day/}).waitFor({timeout:30000});
  await pb.getByRole('button',{name:'Days',exact:true}).click();await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pb.getByRole('button',{name:/Newer server day/}).waitFor({timeout:30000});

  // An offline catalogue addition and its compensating removal reconcile in a
  // mocked room without creating a booking or an expense on either phone.
  await a.setOffline(true);await pa.getByRole('button',{name:'Explore',exact:true}).click();
  await pa.getByRole('button',{name:'View Sydney Action Park details'}).click();
  let attraction=pa.getByRole('dialog',{name:'Sydney Action Park'});
  await attraction.getByRole('button',{name:'Add optional stop'}).click();
  await attraction.getByRole('button',{name:'Save optional stop'}).click();
  await attraction.getByText(/Optional stop saved on day 8/).waitFor();
  assert.equal([...events.values()].some(event=>event.data.attractionId==='sydney-action'),false);
  const attractionWritten=pa.waitForResponse(response=>response.url().endsWith('/api/room')&&response.request().method()==='POST'&&response.ok()&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>event.data.attractionId==='sydney-action'),{timeout:30000});
  await a.setOffline(false);await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));await attractionWritten;
  const sharedAttraction=[...events.values()].find(event=>event.data.attractionId==='sydney-action');
  assert.ok(sharedAttraction);assert.equal(sharedAttraction.kind,'place');assert.equal(sharedAttraction.data.day,8);
  assert.equal(sharedAttraction.data.lat,undefined);assert.equal(sharedAttraction.data.lon,undefined);
  assert.equal(typeof sharedAttraction.data.optionLat,'number');assert.equal(typeof sharedAttraction.data.optionLon,'number');
  await pb.getByRole('button',{name:'Explore',exact:true}).click();await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pb.getByRole('button',{name:'View Sydney Action Park details'}).click();attraction=pb.getByRole('dialog',{name:'Sydney Action Park'});
  await attraction.getByText(/A related stop is already here/).waitFor({timeout:30000});
  assert.match(await attraction.locator('.hub-plan-row').textContent(),/Day 8/);
  assert.equal(await attraction.getByRole('button',{name:'Add optional stop'}).count(),0);
  await attraction.getByRole('button',{name:'Remove'}).click();
  const removed=pb.waitForResponse(response=>response.url().endsWith('/api/room')&&response.request().method()==='POST'&&response.ok()&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>event.kind==='note'&&event.data.note.includes(sharedAttraction.id)),{timeout:30000});
  await attraction.getByRole('button',{name:'Yes, remove stop'}).click();await removed;
  await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pa.getByRole('dialog',{name:'Sydney Action Park'}).getByRole('button',{name:'Add optional stop'}).waitFor({timeout:30000});
  assert.ok(events.has(sharedAttraction.id),'the original immutable event remains in history');
  assert.equal([...events.values()].filter(event=>event.kind==='expense').length,0);
  await pa.getByRole('dialog',{name:'Sydney Action Park'}).getByRole('button',{name:'Close'}).click();
  await pb.getByRole('dialog',{name:'Sydney Action Park'}).getByRole('button',{name:'Close'}).click();

  // Exercise the maximum-detail photo event through two separate room clients.
  await pa.getByRole('button',{name:'Open Aggu’s AI'}).click();await pa.getByLabel('Ask Aggu’s AI').fill('Add Cloud detailed lookout to day 3');await pa.getByRole('button',{name:'Send message'}).click();
  const check=pa.getByLabel('This image matches; use it for this stop.');await check.waitFor();await check.check();
  const photoWritten=pa.waitForResponse(response=>response.url().endsWith('/api/room')&&response.request().method()==='POST'&&response.ok()&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>children(event).some(child=>child.data.name==='Cloud detailed lookout')),{timeout:20000});
  const photoAlert=pa.waitForResponse(response=>{if(!response.url().endsWith('/api/push')||!response.ok()||response.request().method()!=='POST')return false;
    const body=response.request().postDataJSON();return body.action==='notify'&&children(events.get(body.eventId)).some(child=>child.data.name==='Cloud detailed lookout');},{timeout:20000});
  await pa.getByRole('button',{name:'Apply change'}).click();await photoWritten;
  const envelope=[...events.values()].find(event=>children(event).some(child=>child.data.name==='Cloud detailed lookout'));
  const photoEvent=children(envelope).find(event=>event.data.name==='Cloud detailed lookout');assert.ok(Object.keys(envelope.data).length<=15);assert.ok(Object.keys(photoEvent.data).length>15);assert.equal(photoEvent.data.photoLicenseUrl,photo.licenseUrl);
  assert.deepEqual(batch(envelope).notify,[]);await photoAlert;assert.equal(notify.filter(id=>id===envelope.id).length,1,'ordinary coordinated changes get one general room alert');
  await pa.getByRole('button',{name:'Close',exact:true}).click();await pb.getByRole('button',{name:'Days',exact:true}).click();await pb.getByRole('button',{name:/Koalas & a city lookout/}).click();
  await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const sharedPhoto=pb.locator('.stop-item').filter({has:pb.getByRole('heading',{name:/Cloud detailed lookout/})});await sharedPhoto.waitFor({timeout:20000});
  assert.match(await sharedPhoto.textContent(),/Mock Photographer/);assert.equal(await sharedPhoto.getByRole('link',{name:'CC BY-SA 3.0 au'}).getAttribute('href'),photo.licenseUrl);
  await pb.waitForTimeout(400);assert.equal(notify.filter(id=>id===envelope.id).length,1,'cloud-imported general batch alerts must not echo');

  // New assistant events remain local while offline, then reconcile across two
  // phones. A move and its compensating undo must project on the other phone.
  await a.setOffline(true);await pa.getByRole('button',{name:'Open Aggu’s AI'}).click();
  await pa.getByLabel('Ask Aggu’s AI').fill('Add \"Cloud family lookout\" to day 3');await pa.getByRole('button',{name:'Send message'}).click();
  await pa.getByRole('button',{name:'Apply change'}).click();await pa.getByText(/Add a stop saved on this device/).waitFor();
  assert.equal([...events.values()].some(event=>children(event).some(child=>child.data.name==='Cloud family lookout')),false);
  const offlineWritten=pa.waitForResponse(response=>response.url().endsWith('/api/room')&&response.request().method()==='POST'&&response.ok()&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>children(event).some(child=>child.data.name==='Cloud family lookout')),{timeout:30000});
  await pa.getByRole('button',{name:'Close',exact:true}).click();await a.setOffline(false);await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));await offlineWritten;
  await pa.waitForFunction(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').length===0,null,{timeout:20000});
  await pb.getByRole('button',{name:'Days',exact:true}).click();await pb.getByRole('button',{name:/Koalas & a city lookout/}).click();await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pb.getByRole('heading',{name:'Cloud family lookout'}).waitFor({timeout:20000});
  await pb.getByRole('button',{name:'Open Aggu’s AI'}).click();await pb.getByLabel('Ask Aggu’s AI').fill('Move \"Cloud family lookout\" to day 4');await pb.getByRole('button',{name:'Send message'}).click();
  const moveWritten=pb.waitForResponse(response=>response.url().endsWith('/api/room')&&response.request().method()==='POST'&&response.ok()&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>batch(event)?.label==='Move or update stop'),{timeout:30000});
  await pb.getByRole('button',{name:'Apply change'}).click();await pb.getByText(/Move or update stop saved on this device/).waitFor();await moveWritten;
  await pa.getByRole('button',{name:'Days',exact:true}).click();await pa.getByRole('button',{name:/A slow South Bank day/}).click();await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await pa.getByRole('heading',{name:'Cloud family lookout'}).waitFor({timeout:20000});
  await pb.getByRole('button',{name:'Undo move or update stop'}).click();await pb.getByText('REVIEW THE RESTORE',{exact:true}).waitFor();
  const undoConfirm=pb.getByLabel(/I reviewed the core, destructive or multiple changes/);if(await undoConfirm.count())await undoConfirm.check();
  const undoWritten=pb.waitForResponse(response=>response.url().endsWith('/api/room')&&response.request().method()==='POST'&&response.ok()&&response.request().postDataJSON().action==='write'&&response.request().postDataJSON().events?.some(event=>batch(event)?.label==='Undo Move or update stop'&&batch(event)?.undoOf),{timeout:30000});
  await pb.getByRole('button',{name:'Apply change',exact:true}).click();await pb.getByText(/Undo Move or update stop saved on this device/).first().waitFor();await undoWritten;
  await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));await pa.getByRole('heading',{name:'Cloud family lookout'}).waitFor({state:'hidden',timeout:20000});
  await pa.getByRole('button',{name:/Koalas & a city lookout/}).click();await pa.getByRole('heading',{name:'Cloud family lookout'}).waitFor({timeout:20000});
  await pb.getByRole('button',{name:'Close',exact:true}).click();

  // A note editor opened before another phone's update must refuse to overwrite
  // that newly observed revision, even outside the assistant review flow.
  const stopA=pa.locator('.stop-item').filter({has:pa.getByRole('heading',{name:'Cloud family lookout'})});
  const stopB=pb.locator('.stop-item').filter({has:pb.getByRole('heading',{name:'Cloud family lookout'})});
  await stopA.getByRole('button',{name:'Edit note'}).click();await pa.getByLabel('Notes').fill('Stale local note');
  await stopB.getByRole('button',{name:'Edit note'}).click();await pb.getByLabel('Notes').fill('Fresh family note');
  const written=pb.waitForResponse(response=>{
    if(!response.url().endsWith('/api/room')||response.request().method()!=='POST')return false;
    const body=response.request().postDataJSON();return response.ok()&&body.action==='write'&&body.events?.some(event=>event.data.note==='Fresh family note');
  },{timeout:20000});
  await pb.getByRole('button',{name:'Save note'}).click();await written;
  await pa.evaluate(()=>window.dispatchEvent(new Event('focus')));await stopA.getByText('Fresh family note',{exact:true}).waitFor({timeout:20000});
  await pa.getByRole('button',{name:'Save note'}).click();await pa.getByText(/This stop changed while you were editing/).waitFor();
  assert.equal(await stopA.getByText('Fresh family note',{exact:true}).count(),1);
  await pa.getByRole('button',{name:'Close',exact:true}).click();

  // Two tabs share an outbox; Web Locks avoid simultaneous duplicate sends.
  const second=await open(a,'Guragam');
  const alerted=a.waitForEvent('response',{predicate:response=>{
    if(!response.url().endsWith('/api/push')||response.request().method()!=='POST'||!response.ok())return false;
    const body=response.request().postDataJSON(),latest=[...events.values()].find(event=>event.data.message==='Two tabs, one alert');
    return body.action==='notify'&&latest&&body.eventId===latest.id;
  },timeout:20000});
  await ping(pa,'Two tabs, one alert');await second.evaluate(()=>window.dispatchEvent(new Event('focus')));await alerted;
  await pa.waitForFunction(()=>JSON.parse(localStorage.getItem('long-way-push-outbox-v1')||'[]').length===0,null,{timeout:20000});
  const latest=[...events.values()].find(event=>event.data.message==='Two tabs, one alert');assert.ok(latest);
  assert.equal(notify.filter(id=>id===latest.id).length,1);
  assert.equal(events.size,new Set(events.keys()).size);await second.close();
  assert.ok(!JSON.stringify([...events.values()]).includes('PRIVATE CLOUD TEST ADDRESS')&&!JSON.stringify([...events.values()]).includes('PRIVATE SYDNEY CLOUD ADDRESS')&&!JSON.stringify([...events.values()]).includes('PRIVATE OTHER CLOUD ADDRESS'),'private addresses must not enter the family room');
  await pb.getByRole('button',{name:'Family',exact:true}).click();
  await pb.getByLabel('Private home base address').waitFor();
  assert.equal(await pb.getByLabel('Private home base address').inputValue(),'');
  assert.equal(await pb.getByLabel('Private Sydney Airbnb address').inputValue(),'');
  assert.equal(await pb.getByLabel('Other accommodation addresses',{exact:true}).inputValue(),'');
  assert.deepEqual(errors,[]);
  console.log('Mocked two-phone cloud test passed: private join, generic and requested batch alerts, offline conflict replay, QR/cloud no-echo, attraction add/removal, atomic photo sync, reviewed undo, push retry and cross-tab deduplication.');
}finally{await a.close();await b.close();await browser.close();}
