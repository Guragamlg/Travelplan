// Opt-in: run the current handler with the configured provider. No family room
// key or family events are needed. Never log keys, provider replies or raw errors.
import assert from 'node:assert/strict';
import {POST} from '../src/app/api/aggu-ai/route';
import {agguContext} from '../src/lib/aggu-context';
import {allTripStops} from '../src/lib/trip-events';

async function main(){
  if(process.env.TRIP_VERIFY_HOSTED!=='1')throw new Error('Set TRIP_VERIFY_HOSTED=1 to run the hosted-provider check.');
  const trip=agguContext(allTripStops([]),[],1,'21 December');
  const request=new Request('https://trip.example/api/aggu-ai',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({message:'What are we doing on 21st December?',profile:'dad',selectedDay:1,...trip,history:[],override:false}),
  });
  const providers=['Gemini','Groq','xAI'],codes=['credentials','quota','model_unavailable','request_rejected','temporarily_unavailable'];
  const response=await POST(request);assert.equal(response.status,200,'Assistant returned an unexpected HTTP status');
  const result=await response.json();
  if(result.unavailable||!providers.includes(result.provider)||typeof result.reply!=='string'||!result.reply){
    const source=providers.includes(result.diagnostic?.provider)?result.diagnostic.provider:'unknown';
    const code=codes.includes(result.diagnostic?.code)?result.diagnostic.code:'unavailable';
    throw new Error(`Hosted assistant unavailable (${source}: ${code})`);
  }
  console.log(`PASS: real ${result.provider} hosted response without a room key (no event writes)`);
}
void main().catch(error=>{
  const message=error instanceof Error&&/^(Hosted assistant unavailable \((Gemini|Groq|xAI|unknown): (credentials|quota|model_unavailable|request_rejected|temporarily_unavailable|unavailable)\)|Set TRIP_VERIFY_HOSTED=1 to run the hosted-provider check\.)$/.test(error.message)?error.message:'Hosted-provider check failed.';
  console.error(message);process.exitCode=1;
});
