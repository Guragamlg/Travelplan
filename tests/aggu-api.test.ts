import test from 'node:test';
import assert from 'node:assert/strict';
import {POST} from '../src/app/api/aggu-ai/route';
import {resetDevelopmentLimits} from '../src/lib/api-security';

const base={profile:'dad',selectedDay:1,stops:[{id:'base-1-0',day:1,name:'Brisbane Airport'}],history:[],override:false};
const call=(body:unknown,key?:string)=>POST(new Request('https://trip.example/api/aggu-ai',{method:'POST',headers:{'content-type':'application/json',...(key?{'x-trip-room-key':key}:{})},body:JSON.stringify(body)}));
const names=['GEMINI_API_KEY','GOOGLE_GENERATIVE_AI_API_KEY','GEMINI_MODEL','GROQ_API_KEY','XAI_API_KEY','FAMILY_ROOM_KEY','TRIP_SERVER_SECRET','TRIP_REQUIRE_DISTRIBUTED_LIMIT','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','VERCEL_ENV','VERCEL','NODE_ENV'] as const;
function environment(values:Record<string,string>={}){
  const env:Record<string,string|undefined>=process.env,old=Object.fromEntries(names.map(name=>[name,env[name]]));
  for(const name of names)delete env[name];env.NODE_ENV='test';
  Object.assign(env,values);resetDevelopmentLimits();
  return ()=>{for(const name of names){if(old[name]===undefined)delete env[name];else env[name]=old[name];}resetDevelopmentLimits();};
}
const roomKey='a'.repeat(64),serverKey='c'.repeat(64);
const roomEnv={NEXT_PUBLIC_SUPABASE_URL:'https://project.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'sb_publishable_test',TRIP_SERVER_SECRET:serverKey};
function postgres(input:RequestInfo|URL,init?:RequestInit,exists=true):Response|null{
  const url=new URL(String(input));if(url.hostname!=='project.supabase.co')return null;
  if(url.pathname.endsWith('/rpc/aus_trip_consume_limit'))return Response.json(0);
  assert.equal(url.pathname,'/rest/v1/aus_trip_itinerary');
  const headers=new Headers(init?.headers);assert.equal(headers.get('x-aus-trip-server-key'),serverKey);
  const good=headers.get('x-aus-trip-key')===roomKey;
  return Response.json(good&&exists?[{id:'longway-room-marker-v1'}]:[]);
}

test('assistant validates payload and preserves local fallback without keys',async()=>{
  const restore=environment();try{
    assert.equal((await call({...base,selectedDay:24,message:'day 24'})).status,400);
    const result=await (await call({...base,message:'show day 1'})).json();assert.equal(result.unavailable,true);
    const guarded=await (await call({...base,message:'solve my algebra homework',override:true,session:'forged'})).json();assert.equal(guarded.provider,'guardrail');assert.match(guarded.reply,/Dad/);
  }finally{restore();}
});
test('override is issued only after explicit code and can be reused',async()=>{
  const restore=environment();try{
    const unlocked=await (await call({...base,message:'Agam'})).json();assert.equal(unlocked.override,true);assert.ok(unlocked.session);
    const other=await (await call({...base,message:'solve my algebra homework',override:true,session:unlocked.session})).json();assert.equal(other.override,true);assert.equal(other.unavailable,true);
    const relocked=await (await call({...base,message:'solve my algebra homework',override:false,session:unlocked.session})).json();assert.equal(relocked.provider,'guardrail');
  }finally{restore();}
});
test('Gemini tool calls are validated and gated by user intent',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-server-key'}),oldFetch=globalThis.fetch;let sawKey=false;
  globalThis.fetch=async (_url,init)=>{sawKey=new Headers(init?.headers).get('x-goog-api-key')==='test-server-key';const sent=JSON.parse(String(init?.body));assert.ok(sent.tools[0].functionDeclarations[0].parametersJsonSchema);assert.equal(sent.tools[0].functionDeclarations[0].parameters,undefined);assert.ok(!String(_url).includes('test-server-key'));return Response.json({candidates:[{content:{parts:[{functionCall:{name:'remove_itinerary_stop',args:{stopId:'base-1-0'}}}]}}]});};
  try{
    const nonmutating=await (await call({...base,message:'Tell me about Brisbane airport'})).json();assert.equal(nonmutating.toolCall,undefined);
    const mutating=await (await call({...base,message:'Remove Brisbane airport from the trip'})).json();assert.equal(mutating.toolCall?.name,'remove_itinerary_stop');assert.equal(mutating.provider,'Gemini');assert.ok(sawKey);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('hosted AI requires an administrator-provisioned room marker, not just a configured key',async()=>{
  const restore=environment({...roomEnv,GEMINI_API_KEY:'test-key',FAMILY_ROOM_KEY:roomKey}),oldFetch=globalThis.fetch;let providerCalls=0,exists=false;
  globalThis.fetch=async (input,init)=>{
    const db=postgres(input,init,exists);if(db)return db;
    providerCalls++;return Response.json({candidates:[{content:{parts:[{text:'Day one.'}]}}]});
  };
  try{
    const denied=await (await call({...base,message:'show day 1'})).json();assert.equal(denied.unavailable,true);assert.match(denied.reason,/family room/i);assert.equal(providerCalls,0);
    assert.equal((await (await call({...base,message:'show day 1'},roomKey)).json()).unavailable,true);assert.equal(providerCalls,0);
    exists=true;
    assert.equal((await (await call({...base,message:'show day 1'},'b'.repeat(64))).json()).unavailable,true);assert.equal(providerCalls,0);
    const ok=await (await call({...base,message:'show day 1'},roomKey)).json();assert.equal(ok.provider,'Gemini');assert.equal(providerCalls,1);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('provider fallback tries Gemini, then Groq, then xAI without exposing keys',async()=>{
  const restore=environment({GEMINI_API_KEY:'g-test',GROQ_API_KEY:'q-test',XAI_API_KEY:'x-test'}),original=globalThis.fetch;const calls:string[]=[];
  globalThis.fetch=async (url,init)=>{calls.push(String(url));assert.ok(!String(url).includes('-test'));const auth=new Headers(init?.headers).get('authorization');
    if(String(url).includes('generativelanguage')||String(url).includes('groq'))return new Response('',{status:503});
    assert.equal(auth,'Bearer x-test');const body=JSON.parse(String(init?.body));assert.ok(body.tools[0].function.parameters.additionalProperties===false);
    return Response.json({choices:[{message:{content:'A useful trip answer.'}}]});};
  try{const result=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(result.provider,'xAI');assert.equal(calls.length,3);}
  finally{globalThis.fetch=original;restore();}
});
test('Google alternate key tries the requested 2.5 models before the 3.5 fallback',async()=>{
  const restore=environment({GOOGLE_GENERATIVE_AI_API_KEY:'alternate-test'}),original=globalThis.fetch;const models:string[]=[];
  globalThis.fetch=async (url,init)=>{
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'),'alternate-test');models.push(String(url));
    if(!String(url).includes('gemini-3.5-flash-lite'))return new Response('',{status:404});
    return Response.json({candidates:[{content:{parts:[{text:'Brisbane is in Queensland.'}]}}]});
  };
  try{
    const result=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(result.provider,'Gemini');assert.equal(models.length,3);
    assert.match(models[0],/gemini-2\.5-flash-lite:generateContent$/);assert.match(models[1],/gemini-2\.5-flash:generateContent$/);assert.match(models[2],/gemini-3\.5-flash-lite:generateContent$/);
  }finally{globalThis.fetch=original;restore();}
});
test('a rejected primary Google key can fall through to the alternate key',async()=>{
  const restore=environment({GEMINI_API_KEY:'invalid-test',GOOGLE_GENERATIVE_AI_API_KEY:'alternate-test'}),original=globalThis.fetch;const keys:string[]=[];
  globalThis.fetch=async (_url,init)=>{
    const apiKey=new Headers(init?.headers).get('x-goog-api-key')||'';keys.push(apiKey);
    if(apiKey==='invalid-test')return Response.json({error:{message:'API key not valid',details:[{reason:'API_KEY_INVALID'}]}},{status:400});
    return Response.json({candidates:[{content:{parts:[{text:'Brisbane is in Queensland.'}]}}]});
  };
  try{const result=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(result.provider,'Gemini');assert.deepEqual(keys,['invalid-test','alternate-test']);}
  finally{globalThis.fetch=original;restore();}
});
test('invalid provider keys produce a safe diagnostic only after room verification',async()=>{
  const restore=environment({...roomEnv,GEMINI_API_KEY:'private-test-key'}),original=globalThis.fetch;let providerCalls=0;
  globalThis.fetch=async (input,init)=>{
    const db=postgres(input,init);if(db)return db;
    providerCalls++;return Response.json({error:{message:'API key not valid: private-test-key',details:[{reason:'API_KEY_INVALID'}]}},{status:400});
  };
  try{
    const unauthorized=await (await call({...base,message:'show day 1'})).json();assert.equal(providerCalls,0);assert.equal(unauthorized.diagnostic,undefined);
    const result=await (await call({...base,message:'show day 1'},roomKey)).json();
    assert.equal(result.unavailable,true);assert.deepEqual(result.diagnostic,{provider:'Gemini',code:'credentials'});assert.match(result.reason,/credentials or project permissions/);
    assert.ok(!JSON.stringify(result).includes('private-test-key'));assert.equal(providerCalls,1);
  }finally{globalThis.fetch=original;restore();}
});
