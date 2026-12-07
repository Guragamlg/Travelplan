// Opt-in checks against the existing production URL. The two test events are
// reserved changes to a nonexistent stop: they do not alter the visible plan.
// An administrator must remove ONLY the printed IDs after the test. Never run
// against an untrusted origin; the family capability is sent in POST bodies.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';

if(process.env.TRIP_VERIFY_LIVE!=='1')throw new Error('Set TRIP_VERIFY_LIVE=1 to run the opt-in production upgrade checks.');
const base='https://the-long-way-family-trip.vercel.app';
const key=process.env.FAMILY_ROOM_KEY;
if(!/^[a-f0-9]{64}$/.test(key||''))throw new Error('A valid FAMILY_ROOM_KEY is required.');
const random=randomBytes(8).toString('hex');
const ids=[`longway-upgrade-probe-update-${random}`,`longway-upgrade-probe-undo-${random}`];
const imaginary=`longway-nonexistent-stop-${random}`;
const now=Date.now();
const event=(id,time,change)=>({id,kind:'note',createdAt:new Date(time).toISOString(),data:{day:1,target:'__trip_stop_v1__',note:JSON.stringify(change)}});
const changes=[event(ids[0],now,{op:'update',id:imaginary,patch:{day:2}}),event(ids[1],now+1,{op:'undo',id:imaginary,of:ids[0]})];
console.log(`Temporary hidden test event IDs: ${ids.join(', ')}`);
async function post(path,body,headers={}){
  const response=await fetch(new URL(path,base),{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});
  assert.equal(response.status,200,`${path} returned HTTP ${response.status}`);
  return response.json();
}
const sensitive=[key,process.env.TRIP_SERVER_SECRET,process.env.VAPID_PRIVATE_KEY,process.env.GEMINI_API_KEY,process.env.GROQ_API_KEY,process.env.XAI_API_KEY].filter(Boolean);
try{
  const context={profile:'dad',selectedDay:1,stops:[],history:[],override:false};
  const guard=await post('/api/aggu-ai',{...context,message:'Solve my algebra homework'});
  assert.equal(guard.provider,'guardrail');
  const guide=await post('/api/aggu-ai',{...context,message:'Show day 1'},{'x-trip-room-key':key});
  if(!process.env.GEMINI_API_KEY&&!process.env.GROQ_API_KEY&&!process.env.XAI_API_KEY)assert.equal(guide.unavailable,true,'Expected local-guide fallback without provider keys');
  else assert.ok(guide.provider,'The assistant returned no provider or fallback');
  console.log('PASS: upgraded assistant API, guardrail and provider/local fallback');

  const invalid=await fetch(new URL('/api/radar?lat=999&lon=0&type=fuel',base),{signal:AbortSignal.timeout(35000)});
  assert.equal(invalid.status,400,'Radar did not reject invalid coordinates');
  const radar=await fetch(new URL('/api/radar?lat=-27.47&lon=153.02&type=fuel',base),{signal:AbortSignal.timeout(35000)});
  if(radar.status===200){const data=await radar.json();assert.ok(Array.isArray(data.places));assert.equal(data.pricesAvailable,false);console.log(data.places.length?`PASS: live radar returned ${data.places.length} OpenStreetMap places without invented prices`:'INCONCLUSIVE: live radar returned no places; provider coverage may be incomplete');}
  else if([429,503].includes(radar.status))console.log(`UNAVAILABLE: live nearby provider returned HTTP ${radar.status}`);
  else throw new Error(`Radar returned unexpected HTTP ${radar.status}`);

  const probe=await post('/api/room',{key,action:'probe'});assert.equal(probe.exists,true);
  const inserted=await post('/api/room',{key,action:'write',events:changes});
  assert.ok(ids.every(id=>inserted.inserted?.includes(id)),'Reserved changes were not inserted');
  const history=await post('/api/room',{key,action:'read'});
  assert.ok(ids.every(id=>history.events?.some(item=>item.id===id&&item.data?.target==='__trip_stop_v1__')),'Reserved changes were not read back');
  const repeat=await post('/api/room',{key,action:'write',events:changes});assert.equal(repeat.inserted?.length,0);
  console.log('PASS: live family room accepts, reads and deduplicates upgraded change/undo events');
  console.log('Remove ONLY the two temporary hidden test event IDs printed above.');
}catch(error){
  let message=error instanceof Error?error.message:'unknown error';
  for(const secret of sensitive)message=message.replaceAll(secret,'[redacted]');
  console.error('Upgrade verification failed:',message.slice(0,600));
  process.exitCode=1;
}
