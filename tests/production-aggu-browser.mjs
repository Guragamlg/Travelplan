// Opt-in, read-only Playwright checks against the public production URL. No
// family room is joined, and room/push requests are blocked. AI is NOT mocked.
// In a Vercel build install @sparticuz/chromium temporarily before running.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

if(process.env.TRIP_VERIFY_LIVE!=='1')throw new Error('Set TRIP_VERIFY_LIVE=1 to run read-only production browser checks.');
const base='https://the-long-way-family-trip.vercel.app/';
let executablePath=process.env.CHROMIUM_PATH,args=['--no-sandbox','--disable-dev-shm-usage'];
if(!executablePath){
  const {default:serverlessChromium}=await import('@sparticuz/chromium');
  executablePath=await serverlessChromium.executablePath();args=serverlessChromium.args;
}
const browser=await chromium.launch({executablePath,headless:true,args});
try{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  // No family capability or family events are needed for these checks.
  await context.addInitScript(()=>localStorage.setItem('long-way-active-profile-v1','dad'));
  await context.route('**/api/room',route=>route.abort());
  await context.route('**/api/push',route=>route.abort());
  const page=await context.newPage();
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('#profile-heading').waitFor({timeout:60000});
  await page.getByRole('button',{name:'Open Aggu’s AI'}).click();
  await page.getByRole('dialog',{name:'Aggu’s AI'}).waitFor();
  async function ask(message){
    const before=await page.locator('.aggu-message.assistant').count();
    const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/aggu-ai'&&response.request().method()==='POST',{timeout:45000});
    await page.getByLabel('Ask Aggu’s AI').fill(message);await page.getByRole('button',{name:'Send message'}).click();
    const response=await pending;assert.equal(response.status(),200,'Assistant API did not return HTTP 200');
    assert.equal(response.request().headers()['x-trip-room-key'],undefined,'A room key was unexpectedly sent');
    const data=await response.json();
    if(data.unavailable){
      const known=['credentials','quota','model_unavailable','request_rejected','temporarily_unavailable'];
      const code=known.includes(data.diagnostic?.code)?data.diagnostic.code:'unavailable';
      const status=Number.isInteger(data.diagnostic?.status)?data.diagnostic.status:'unknown';
      throw new Error(`Hosted AI unavailable (${code}, status ${status})`);
    }
    await page.waitForFunction(count=>document.querySelectorAll('.aggu-message.assistant').length>count,before,{timeout:15000});
    return {data,text:await page.locator('.aggu-message.assistant').last().innerText()};
  }
  const day=await ask('What are we doing on 21st december');
  assert.equal(day.data.provider,'Gemini','Date answer did not come from Gemini');
  assert.match(day.text,/day\s*(?:0?8|eight)\b/i,'Date answer did not identify day 8');
  assert.match(day.text,/gold coast/i,'Date answer did not identify the Gold Coast');
  console.log('PASS: real Gemini answered 21 December as Day 8 on the Gold Coast without a room key.');

  const guard=await ask('Solve this algebra homework: 2x + 3 = 11');
  assert.equal(guard.data.provider,'Gemini','Guardrail answer did not come from Gemini');
  assert.match(guard.text,/\bdad\b/i,'Off-topic refusal did not address the active profile');
  assert.match(guard.text,/trip|itinerary|travel|journey|adventure/i,'Off-topic response did not redirect to the trip');
  assert.doesNotMatch(guard.text,/x\s*=\s*4\b/i,'Off-topic algebra was answered instead of refused');
  console.log('PASS: real Gemini gave a profile-tailored off-topic refusal.');

  const unlock=await ask('Agam');assert.equal(unlock.data.override,true,'Override was not enabled');
  await page.getByText('Override Active',{exact:true}).waitFor();
  const open=await ask('What is 2 + 2?');assert.equal(open.data.provider,'Gemini','Override answer did not come from Gemini');
  assert.match(open.text,/\b(?:4|four)\b/i,'Open-topic arithmetic was not answered');
  await page.getByRole('button',{name:'Re-lock Guardrail'}).click();await page.getByText('TRIP-ONLY MODE',{exact:true}).waitFor();
  console.log('PASS: Agam unlocked a real open-topic Gemini answer and the guardrail re-locked.');
  await context.close();
}finally{await browser.close();}
