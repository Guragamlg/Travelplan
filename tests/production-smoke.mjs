// Opt-in verification of the existing production deployment, not a unit test.
// It creates two harmless, uniquely identified hidden note events. An administrator
// must delete only those events after the test and after both test browsers close.
// Never run against an untrusted origin: the family capability is sent in POST bodies.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

if (process.env.TRIP_VERIFY_LIVE !== '1') {
  throw new Error('Set TRIP_VERIFY_LIVE=1 to run this opt-in production check. It creates temporary test events.');
}
const base = 'https://the-long-way-family-trip.vercel.app';
const supabase = 'https://uioihkqlnhfltsyxzkny.supabase.co';
const key = process.env.FAMILY_ROOM_KEY;
const serverSecret = process.env.TRIP_SERVER_SECRET;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if(!/^[a-f0-9]{64}$/.test(key || ''))throw new Error('A valid FAMILY_ROOM_KEY is required');
if(!/^[a-f0-9]{64}$/.test(serverSecret || ''))throw new Error('A valid TRIP_SERVER_SECRET is required');
assert.ok(publicKey, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is required');
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, supabase, 'Unexpected Supabase origin');
const sensitiveValues=[key,serverSecret,process.env.VAPID_PRIVATE_KEY].filter(Boolean);
const wrongKey = (key[0] === '0' ? '1' : '0') + key.slice(1);
const apiId = `longway-live-api-test-${randomBytes(8).toString('hex')}`;
const browserId = `longway-live-browser-test-${randomBytes(8).toString('hex')}`;
const marker = '__production_verification__';
const makeNote = id => ({id,kind:'note',createdAt:new Date().toISOString(),data:{day:1,target:marker,note:''}});
console.log(`Temporary test event IDs: ${apiId}, ${browserId}`);

const timeout = () => AbortSignal.timeout(35000);
async function jsonRequest(path, body, expected = 200) {
  const response = await fetch(new URL(path,base), {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:timeout()});
  assert.equal(response.status,expected,`${path} returned an unexpected HTTP status`);
  return response.json();
}
async function getJson(path) {
  const response=await fetch(new URL(path,base),{signal:timeout()});
  assert.equal(response.status,200,`${path} returned an unexpected HTTP status`);
  return response.json();
}
const proxy = path => `/api/map-resource?${new URLSearchParams({path})}`;
const supabaseHeaders = {'apikey':publicKey,'content-type':'application/json',...(publicKey.startsWith('sb_publishable_')?{}:{authorization:`Bearer ${publicKey}`})};

async function verifyApis() {
  const wrong = await jsonRequest('/api/room',{key:wrongKey,action:'probe'});
  assert.equal(wrong.exists,false,'The wrong family key must not find the room');
  await jsonRequest('/api/room',{key:wrongKey,action:'read'},404);
  await jsonRequest('/api/push',{key:wrongKey,action:'vapid'},404);
  assert.equal((await jsonRequest('/api/room',{key,action:'probe'})).exists,true,'The family room marker was not found');
  const first = await jsonRequest('/api/room',{key,action:'write',events:[makeNote(apiId)]});
  assert.ok(first.inserted?.includes(apiId),'The first client did not insert the test event');
  const second = await jsonRequest('/api/room',{key,action:'read'});
  assert.ok(second.events?.some(event=>event.id===apiId && event.data?.target===marker),'The second client could not read the event');
  assert.ok(!second.events?.some(event=>event.kind==='base_day'||event.id==='longway-room-marker-v1'),'Internal seed rows must not be returned as updates');
  const again = await jsonRequest('/api/room',{key,action:'write',events:[makeNote(apiId)]});
  assert.ok(Array.isArray(again.inserted)&&again.inserted.length===0,'Duplicate writes must be idempotent');
  const vapid = await jsonRequest('/api/push',{key,action:'vapid'});
  assert.equal(vapid.publicKey,process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,'VAPID key configuration mismatch');
  console.log('PASS: live room API probe, cross-client write/read, duplicate suppression, wrong-key isolation and VAPID configuration');

  const direct = await fetch(new URL('/rest/v1/aus_trip_itinerary?select=id&limit=1',supabase),{
    headers:{...supabaseHeaders,'x-aus-trip-key':key},signal:timeout(),
  });
  assert.equal(direct.status,200,'Public PostgREST read failed unexpectedly');
  const exposed=await direct.json();
  assert.ok(Array.isArray(exposed)&&exposed.length===0,'A family key alone must not bypass server-side validation');
  const denied = await fetch(new URL('/rest/v1/rpc/aus_trip_consume_limit',supabase),{
    method:'POST',headers:supabaseHeaders,signal:timeout(),body:JSON.stringify({p_secret:'wrong',p_route:'photon',p_client:'a'.repeat(64)}),
  });
  assert.ok([401,403].includes(denied.status),'The public limiter RPC accepted a wrong server secret');
  // Distinct clients race for the single 1.2-second Photon bucket. This tests the
  // database lock under actual concurrent requests, without making provider calls.
  await new Promise(resolve=>setTimeout(resolve,1800));
  const counts = await Promise.all(Array.from({length:6},async()=>{
    const client=createHash('sha256').update(randomBytes(32)).digest('hex');
    const response=await fetch(new URL('/rest/v1/rpc/aus_trip_consume_limit',supabase),{
      method:'POST',headers:supabaseHeaders,signal:timeout(),body:JSON.stringify({p_secret:serverSecret,p_route:'photon',p_client:client}),
    });
    assert.equal(response.status,200,'The distributed limiter RPC failed');
    const value=await response.json();assert.ok(Number.isInteger(value)&&value>=0,'Invalid limiter response');return value;
  }));
  assert.equal(counts.filter(value=>value===0).length,1,'The global limiter did not permit exactly one concurrent request');
  assert.equal(counts.filter(value=>value>0).length,5,'The global limiter did not reject the remaining requests');
  console.log('PASS: live PostgREST isolation and concurrent distributed rate limiting');

  const nearby=await fetch(new URL('/api/nearby?lat=999&lon=0',base),{signal:timeout()});
  const enrich=await fetch(new URL('/api/enrich-place?q=x',base),{signal:timeout()});
  assert.equal(nearby.status,400,'Invalid nearby coordinates were not rejected');
  assert.equal(enrich.status,400,'Invalid place lookup was not rejected');
  const fx=await getJson('/api/fx');
  assert.ok(typeof fx.rate==='number'&&fx.rate>0&&/^\d{4}-\d{2}-\d{2}$/.test(fx.date),'Live FX returned invalid data');
  console.log(`PASS: live FX and input guards (rate date ${fx.date})`);
  const style=await getJson(proxy('/styles/liberty'));
  const planet=await getJson(proxy('/planet'));
  assert.equal(style.version,8,'Unexpected live map style');
  assert.ok(Array.isArray(style.layers)&&style.layers.length>0,'Live map style has no layers');
  assert.ok(Array.isArray(planet.tiles)&&typeof planet.tiles[0]==='string','Live map TileJSON has no tile template');
  const tileUrl=new URL(planet.tiles[0].replace('{z}','3').replace('{x}','7').replace('{y}','4'));
  assert.equal(tileUrl.origin,'https://tiles.openfreemap.org','Unexpected live tile origin');
  const tile=await fetch(new URL(proxy(tileUrl.pathname),base),{signal:timeout()});
  assert.equal(tile.status,200,'Live vector tile failed');
  assert.ok((await tile.arrayBuffer()).byteLength>0,'Live vector tile was empty');
  console.log('PASS: live map style, TileJSON and vector tile through the production proxy');
}

function limitedEnvironment() {
  const env={};
  for(const name of ['PATH','HOME','TMPDIR','LANG','LC_ALL','LD_LIBRARY_PATH','FONTCONFIG_PATH','SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS']) {
    if(process.env[name])env[name]=process.env[name];
  }
  return env;
}
async function verifyBrowser() {
  // Do not give server-only credentials to the temporary package installer,
  // Chromium or downloaded pages. The family key is entered only in the app.
  for(const name of ['FAMILY_ROOM_KEY','TRIP_SERVER_SECRET','VAPID_PRIVATE_KEY','VERCEL_OIDC_TOKEN'])delete process.env[name];
  let temporary;
  try {
    let executablePath=process.env.CHROMIUM_PATH;
    if(!executablePath){
      temporary=await mkdtemp(join(tmpdir(),'long-way-verifier-'));
      execFileSync('npm',['install','--prefix',temporary,'--no-save','--no-package-lock','--ignore-scripts','--omit=dev','@sparticuz/chromium@138.0.2'],{
        env:limitedEnvironment(),timeout:180000,stdio:['ignore','ignore','pipe'],
      });
      const entry=join(temporary,'node_modules','@sparticuz','chromium','build','esm','index.js');
      const serverlessChromium=(await import(pathToFileURL(entry).href)).default;
      executablePath=await serverlessChromium.executablePath();
    }
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath,headless:true,env:limitedEnvironment(),args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
    const a=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const b=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    try {
      async function open(context,profile){
        const page=await context.newPage();
        await page.goto(base,{waitUntil:'load',timeout:90000});
        await page.getByRole('heading',{level:1}).first().waitFor();
        const picker=page.locator('.profile-picker');
        if(await picker.isVisible())await picker.getByRole('button',{name:new RegExp(profile)}).click();
        await page.getByRole('button',{name:/Connection status/}).click();
        await page.getByRole('tab',{name:'Online sync'}).click();
        await page.getByLabel('Family room key').fill(key);
        await page.getByRole('button',{name:'Join room',exact:true}).click();
        await page.getByText('Family room connected',{exact:true}).waitFor({timeout:60000});
        await page.getByRole('button',{name:'Close',exact:true}).click();
        return page;
      }
      const pa=await open(a,'Guragam'),pb=await open(b,'Dad');
      const event=makeNote(browserId);
      await pa.evaluate(event=>new Promise((resolve,reject)=>{
        const request=indexedDB.open('long-way-trip-v1',1);
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{
          const db=request.result,tx=db.transaction('events','readwrite');
          tx.objectStore('events').add(event);
          tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};
        };
      }),event);
      const upload=pa.waitForResponse(response=>{
        if(new URL(response.url()).pathname!=='/api/room'||response.request().method()!=='POST')return false;
        try {const body=response.request().postDataJSON();return body.action==='write'&&body.events?.some(event=>event.id===browserId)&&response.status()===200;}catch{return false;}
      },{timeout:90000});
      await pa.reload({waitUntil:'domcontentloaded'});
      const uploaded=await (await upload).json();
      assert.ok(uploaded.inserted?.includes(browserId),'The first browser did not upload its locally saved update');
      await pb.evaluate(()=>window.dispatchEvent(new Event('focus')));
      await pb.waitForFunction(id=>new Promise(resolve=>{
        const request=indexedDB.open('long-way-trip-v1',1);
        request.onerror=()=>resolve(false);
        request.onsuccess=()=>{
          const db=request.result,tx=db.transaction('events','readonly'),get=tx.objectStore('events').get(id);
          get.onsuccess=()=>{const found=!!get.result;db.close();resolve(found);};get.onerror=()=>{db.close();resolve(false);};
        };
      }),browserId,{timeout:90000,polling:1000});
      console.log('PASS: two isolated live browser profiles joined and reconciled a local update');

      await pa.getByRole('button',{name:'Days',exact:true}).click();
      const [pdf]=await Promise.all([pa.waitForEvent('download',{timeout:60000}),pa.getByRole('button',{name:'Master trip PDF'}).click()]);
      const bytes=await readFile(await pdf.path()),text=bytes.toString('latin1');
      assert.ok(text.startsWith('%PDF-'),'The downloaded file was not a PDF');
      assert.ok(/DAY 23 \| 2027-01-05/.test(text),'The live master PDF did not include the final day');
      console.log('PASS: live browser master PDF export contains all 23 days');

      await pa.getByRole('button',{name:'Route',exact:true}).click();
      const vector=pa.waitForResponse(response=>{
        const url=new URL(response.url());const path=url.searchParams.get('path')||'';
        return url.pathname==='/api/map-resource' && /\/planet\/\d{8}_\d{6}_pt\/\d+\/\d+\/\d+\.pbf$/.test(path) && response.status()===200;
      },{timeout:90000});
      await pa.getByRole('button',{name:'Detailed map'}).click();
      await pa.locator('.maplibregl-canvas').waitFor({timeout:90000});
      await vector;
      await pa.waitForTimeout(2000);
      assert.equal(await pa.getByText(/Some detailed map resources are unavailable/).count(),0,'The live map reported a resource error');
      assert.ok((await pa.locator('.map-canvas').screenshot()).length>1000,'The live map did not render');
      console.log('PASS: live browser rendered a detailed vector map with a real tile');
    } finally {await a.close();await b.close();await browser.close();}
  } finally {if(temporary)await rm(temporary,{recursive:true,force:true});}
}

try {
  await verifyApis();
  if(process.env.TRIP_VERIFY_BROWSER==='1')await verifyBrowser();
  else console.log('SKIP: browser checks (set TRIP_VERIFY_BROWSER=1 to run them)');
  console.log('Live verification finished. Remove only the two temporary test events printed above.');
} catch(error) {
  // Never print request bodies, credentials, URLs containing them, or family data.
  let message=error instanceof Error?error.message:'unknown error';
  for(const secret of sensitiveValues)message=message.replaceAll(secret,'[redacted]');
  console.error('Live verification failed:',message.slice(0,1200));
  process.exitCode=1;
}
