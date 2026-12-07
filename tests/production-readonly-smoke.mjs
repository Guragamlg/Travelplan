// Opt-in, non-mutating checks against the deployed production app. The family
// capability is sent only in POST bodies/headers to this fixed, trusted origin.
// Unlike production-upgrade-smoke.mjs, this does not create any family events.
import assert from 'node:assert/strict';

if(process.env.TRIP_VERIFY_LIVE!=='1')throw new Error('Set TRIP_VERIFY_LIVE=1 to run the read-only production checks.');
const base='https://the-long-way-family-trip.vercel.app';
const key=process.env.FAMILY_ROOM_KEY;
if(!/^[a-f0-9]{64}$/.test(key||''))throw new Error('A valid FAMILY_ROOM_KEY is required.');
const wrongKey=(key[0]==='0'?'1':'0')+key.slice(1);
const sensitive=[key,wrongKey,process.env.TRIP_SERVER_SECRET,process.env.VAPID_PRIVATE_KEY,process.env.GEMINI_API_KEY,process.env.GROQ_API_KEY,process.env.XAI_API_KEY].filter(Boolean);
const timeout=()=>AbortSignal.timeout(35000);
async function post(path,body,expected=200,headers={}){
  const response=await fetch(new URL(path,base),{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body),signal:timeout()});
  assert.equal(response.status,expected,`${path} returned an unexpected HTTP status`);
  return response.json();
}
try{
  assert.equal((await post('/api/room',{key:wrongKey,action:'probe'})).exists,false);
  await post('/api/room',{key:wrongKey,action:'read'},404);
  assert.equal((await post('/api/room',{key,action:'probe'})).exists,true);
  const history=await post('/api/room',{key,action:'read'});
  assert.ok(Array.isArray(history.events),'Family history was not readable');
  console.log('PASS: live family room probe/read and wrong-key isolation (no writes)');

  const context={profile:'dad',selectedDay:1,stops:[],history:[],override:false};
  const guard=await post('/api/aggu-ai',{...context,message:'Solve my algebra homework'});
  assert.equal(guard.provider,'guardrail');
  const guide=await post('/api/aggu-ai',{...context,message:'Show day 1'},200,{'x-trip-room-key':key});
  assert.ok(guide.provider,'Assistant returned no provider or fallback');
  console.log(guide.unavailable?'PASS: assistant guardrail and local fallback':'PASS: assistant guardrail and provider response');

  const radar=await fetch(new URL('/api/radar?lat=-27.47&lon=153.02&type=fuel',base),{signal:timeout()});
  if(radar.status===200){
    const data=await radar.json();assert.ok(Array.isArray(data.places));assert.equal(data.pricesAvailable,false);
    console.log(data.places.length?`PASS: live fuel radar returned ${data.places.length} places without live-price claims`:'INCONCLUSIVE: live fuel radar returned no places; provider coverage may be incomplete');
  }else if([429,503].includes(radar.status))console.log(`UNAVAILABLE: nearby provider returned HTTP ${radar.status}`);
  else throw new Error(`Radar returned unexpected HTTP ${radar.status}`);
}catch(error){
  let message=error instanceof Error?error.message:'unknown error';
  for(const secret of sensitive)message=message.replaceAll(secret,'[redacted]');
  console.error('Read-only production verification failed:',message.slice(0,600));
  process.exitCode=1;
}
