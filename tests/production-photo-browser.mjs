// Opt-in, read-only production photo smoke. No family room is joined and no
// shared event is written. BASE_URL may point to a local build for development.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

if(process.env.TRIP_VERIFY_LIVE!=='1')throw new Error('Set TRIP_VERIFY_LIVE=1 to run read-only production checks.');
const base=process.env.BASE_URL||'https://the-long-way-family-trip.vercel.app/';
let executablePath=process.env.CHROMIUM_PATH,args=['--no-sandbox','--disable-dev-shm-usage'];
if(!executablePath){
  const {default:serverlessChromium}=await import('@sparticuz/chromium');
  executablePath=await serverlessChromium.executablePath();args=serverlessChromium.args;
}
const browser=await chromium.launch({executablePath,headless:true,args});
try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  await context.addInitScript(()=>localStorage.setItem('long-way-active-profile-v1','guragam'));
  await context.route('**/api/room',route=>route.abort());await context.route('**/api/push',route=>route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'load',timeout:90000});await page.locator('#profile-heading').waitFor({timeout:60000});
  await page.getByRole('button',{name:/Connection status/}).click();
  await page.getByText('Guide saved offline',{exact:true}).waitFor({timeout:120000});
  const cached=await page.evaluate(async()=>{
    const shell=await caches.open('long-way-shell-v16'),keys=await shell.keys();
    const response=await shell.match('/places/phase5-10-featherdale.jpg'),action=await shell.match('/attractions/sydney-action-park.jpg');
    return {count:keys.filter(request=>new URL(request.url).pathname.startsWith('/places/')&&request.url.endsWith('.jpg')).length,
      guideCount:keys.filter(request=>new URL(request.url).pathname.startsWith('/attractions/')&&request.url.endsWith('.jpg')).length,
      image:response?Array.from(new Uint8Array(await response.arrayBuffer())):null,
      action:action?Array.from(new Uint8Array(await action.arrayBuffer())):null};
  });
  assert.equal(cached.count,84,'All 84 retained stop-photo assets must be cached');assert.equal(cached.guideCount,6,'All six attraction photos must be cached');assert.ok(cached.image&&cached.action);
  const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal(sha256(Buffer.from(cached.image)),sha256(await readFile('public/places/phase5-10-featherdale.jpg')),'Deployed representative photo differs from the reviewed asset');
  assert.equal(sha256(Buffer.from(cached.action)),sha256(await readFile('public/attractions/sydney-action-park.jpg')),'Deployed attraction photo differs from the reviewed asset');
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Days',exact:true}).click();
  await page.getByRole('button',{name:/Wildlife & an old friend/}).click();
  const stop=page.locator('.stop-item').filter({has:page.getByRole('heading',{name:'Featherdale Sydney Wildlife Park',exact:true})});
  await stop.waitFor();await stop.locator('img').evaluate(image=>image.decode());
  assert.match(await stop.textContent(),/not Featherdale Wildlife Park/);assert.match(await stop.textContent(),/Quartl.*CC BY-SA 3\.0/);
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:120000}),stop.getByRole('button',{name:'Place PDF'}).click()]);
  const pdf=(await readFile(await download.path())).toString('latin1');
  assert.equal((pdf.match(/\/Subtype \/Image/g)||[]).length,1);assert.match(pdf,/not Featherdale Wildlife Park/);
  assert.match(pdf,/Quartl/);assert.match(pdf,/commons\.wikimedia\.org/);assert.doesNotMatch(pdf,/Photo unavailable in this export/);
  // The optional addition remains entirely in this disposable browser profile.
  await page.getByRole('button',{name:'Explore',exact:true}).click();
  await page.getByRole('button',{name:'View Sydney Action Park details'}).click();
  const attraction=page.getByRole('dialog',{name:'Sydney Action Park'});
  await attraction.getByRole('button',{name:'Add optional stop'}).click();await attraction.getByRole('button',{name:'Save optional stop'}).click();
  await attraction.getByText(/Optional stop saved on day 8/).waitFor();await attraction.getByRole('button',{name:'Open day'}).click();
  const optional=page.locator('.stop-item').filter({has:page.getByRole('heading',{name:'Sydney Action Park',exact:true})});
  await optional.waitFor();await optional.locator('img').evaluate(image=>image.decode());assert.match(await optional.textContent(),/OPTIONAL.*Mary and Andrew/s);
  const [attractionDownload]=await Promise.all([page.waitForEvent('download',{timeout:120000}),optional.getByRole('button',{name:'Place PDF'}).click()]);
  const attractionPdf=(await readFile(await attractionDownload.path())).toString('latin1');
  assert.equal((attractionPdf.match(/\/Subtype \/Image/g)||[]).length,1);assert.match(attractionPdf,/Mary and Andrew/);assert.match(attractionPdf,/CC BY 4\.0/);
  assert.doesNotMatch(attractionPdf,/Photo unavailable in this export/);
  assert.deepEqual(errors,[]);
  console.log('PASS: 84 retained stop-photo assets and six attraction photos cached; both attributed offline PDFs worked. No room joined.');
  await context.close();
}finally{await browser.close();}
