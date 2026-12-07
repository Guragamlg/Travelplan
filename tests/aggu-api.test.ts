import test from 'node:test';import assert from 'node:assert/strict';
import {POST} from '../src/app/api/aggu-ai/route';
import {resetDevelopmentLimits} from '../src/lib/api-security';
const base={profile:'dad',selectedDay:1,stops:[{id:'base-1-0',day:1,name:'Brisbane Airport'}],history:[],override:false};
const call=(body:unknown)=>POST(new Request('https://trip.example/api/aggu-ai',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));

test('assistant validates payload and preserves local fallback without keys',async()=>{
  resetDevelopmentLimits();assert.equal((await call({...base,selectedDay:24,message:'day 24'})).status,400);
  const result=await (await call({...base,message:'show day 1'})).json();assert.equal(result.unavailable,true);
  const guarded=await (await call({...base,message:'solve my algebra homework',override:true,session:'forged'})).json();assert.equal(guarded.provider,'guardrail');assert.match(guarded.reply,/Dad/);
});
test('override is issued only after explicit code and can be reused',async()=>{
  resetDevelopmentLimits();const unlocked=await (await call({...base,message:'Agam'})).json();assert.equal(unlocked.override,true);assert.ok(unlocked.session);
  const other=await (await call({...base,message:'solve my algebra homework',override:true,session:unlocked.session})).json();assert.equal(other.override,true);assert.equal(other.unavailable,true);
  const relocked=await (await call({...base,message:'solve my algebra homework',override:false,session:unlocked.session})).json();assert.equal(relocked.provider,'guardrail');
});
test('Gemini tool calls are validated and gated by user intent',async()=>{
  resetDevelopmentLimits();const oldFetch=globalThis.fetch,oldKey=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY='test-server-key';
  let sawKey=false;
  globalThis.fetch=async (_url,init)=>{sawKey=new Headers(init?.headers).get('x-goog-api-key')==='test-server-key';const sent=JSON.parse(String(init?.body));assert.ok(sent.tools[0].functionDeclarations[0].parametersJsonSchema);assert.equal(sent.tools[0].functionDeclarations[0].parameters,undefined);assert.ok(!String(_url).includes('test-server-key'));return Response.json({candidates:[{content:{parts:[{functionCall:{name:'remove_itinerary_stop',args:{stopId:'base-1-0'}}}]}}]});};
  try{
    const nonmutating=await (await call({...base,message:'Tell me about Brisbane airport'})).json();assert.equal(nonmutating.toolCall,undefined);
    const mutating=await (await call({...base,message:'Remove Brisbane airport from the trip'})).json();assert.equal(mutating.toolCall?.name,'remove_itinerary_stop');assert.equal(mutating.provider,'Gemini');assert.ok(sawKey);
  }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey;}
});
test('a configured provider is protected by the family room capability',async()=>{
  resetDevelopmentLimits();const oldFetch=globalThis.fetch,oldKey=process.env.GEMINI_API_KEY,oldRoom=process.env.FAMILY_ROOM_KEY;
  process.env.GEMINI_API_KEY='test-key';process.env.FAMILY_ROOM_KEY='a'.repeat(64);let called=false;
  globalThis.fetch=async()=>{called=true;return Response.json({candidates:[{content:{parts:[{text:'Day one.'}]}}]});};
  try{const denied=await (await call({...base,message:'show day 1'})).json();assert.equal(denied.unavailable,true);assert.match(denied.reason,/family room/i);assert.equal(called,false);
    const ok=await POST(new Request('https://trip.example/api/aggu-ai',{method:'POST',headers:{'content-type':'application/json','x-trip-room-key':'a'.repeat(64)},body:JSON.stringify({...base,message:'show day 1'})}));
    assert.equal((await ok.json()).provider,'Gemini');assert.equal(called,true);
  }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey;if(oldRoom===undefined)delete process.env.FAMILY_ROOM_KEY;else process.env.FAMILY_ROOM_KEY=oldRoom;}
});
test('provider fallback tries Gemini, then Groq, then xAI without exposing keys',async()=>{
  resetDevelopmentLimits();const original=globalThis.fetch,env={...process.env};
  process.env.GEMINI_API_KEY='g-test';process.env.GROQ_API_KEY='q-test';process.env.XAI_API_KEY='x-test';delete process.env.FAMILY_ROOM_KEY;
  const calls:string[]=[];
  globalThis.fetch=async (url,init)=>{calls.push(String(url));assert.ok(!String(url).includes('-test'));const auth=new Headers(init?.headers).get('authorization');
    if(String(url).includes('generativelanguage')||String(url).includes('groq'))return new Response('',{status:503});
    assert.equal(auth,'Bearer x-test');const body=JSON.parse(String(init?.body));assert.ok(body.tools[0].function.parameters.additionalProperties===false);
    return Response.json({choices:[{message:{content:'A useful trip answer.'}}]});};
  try{const result=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(result.provider,'xAI');assert.equal(calls.length,3);}
  finally{globalThis.fetch=original;for(const k of ['GEMINI_API_KEY','GROQ_API_KEY','XAI_API_KEY','FAMILY_ROOM_KEY'] as const){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}}
});
