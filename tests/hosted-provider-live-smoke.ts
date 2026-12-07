// Opt-in: run the current server handler with the configured provider and an
// already provisioned room key. No family events are written. Never log keys,
// room history, provider responses or raw upstream errors.
import assert from 'node:assert/strict';
import {POST} from '../src/app/api/aggu-ai/route';

async function main(){
  if(process.env.TRIP_VERIFY_HOSTED!=='1')throw new Error('Set TRIP_VERIFY_HOSTED=1 to run the hosted-provider check.');
  const roomKey=process.env.FAMILY_ROOM_KEY;
  if(!/^[a-f0-9]{64}$/.test(roomKey||''))throw new Error('A provisioned FAMILY_ROOM_KEY is required.');
  const request=new Request('https://trip.example/api/aggu-ai',{
    method:'POST',headers:{'content-type':'application/json','x-trip-room-key':roomKey!},
    body:JSON.stringify({message:'What is the date for day 1 of our trip?',profile:'dad',selectedDay:1,stops:[],history:[],override:false}),
  });
  const providers=['Gemini','Groq','xAI'],codes=['credentials','quota','model_unavailable','request_rejected','temporarily_unavailable'];
  const response=await POST(request);assert.equal(response.status,200,'Assistant returned an unexpected HTTP status');
  const result=await response.json();
  if(result.unavailable||!providers.includes(result.provider)||typeof result.reply!=='string'||!result.reply){
    let source=providers.includes(result.diagnostic?.provider)?result.diagnostic.provider:'unknown';
    let code=codes.includes(result.diagnostic?.code)?result.diagnostic.code:'unavailable';
    if(result.reason==='Join the family room on this device to use the hosted assistant.'){source='room';code='not_provisioned';}
    else if(result.reason==='Family room verification is temporarily unavailable. Try again online.'){source='room';code='verification_unavailable';}
    else if(result.reason==='No hosted AI provider is configured. The local guide is available.'){source='local';code='not_configured';}
    throw new Error(`Hosted assistant unavailable (${source}: ${code})`);
  }
  console.log(`PASS: live room verification and ${result.provider} hosted response (no event writes)`);
}
void main().catch(error=>{
  // Only emit fixed, locally generated messages; do not forward arbitrary
  // provider/network exceptions or any response body to build logs.
  const message=error instanceof Error&&/^(Hosted assistant unavailable \((Gemini|Groq|xAI|unknown|room|local): (credentials|quota|model_unavailable|request_rejected|temporarily_unavailable|unavailable|not_provisioned|verification_unavailable|not_configured)\)|Set TRIP_VERIFY_HOSTED=1 to run the hosted-provider check\.|A provisioned FAMILY_ROOM_KEY is required\.)$/.test(error.message)?error.message:'Hosted-provider check failed.';
  console.error(message);process.exitCode=1;
});
