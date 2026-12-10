import test from 'node:test';
import assert from 'node:assert/strict';
import {POST} from '../src/app/api/aggu-ai/route';
import {resetDevelopmentLimits} from '../src/lib/api-security';
import {agguContext} from '../src/lib/aggu-context';
import {allTripStops} from '../src/lib/trip-events';
import {encodeStopChange,DAY_NOTE_TARGET} from '../src/lib/trip-mutations';
import {encodeDaySummary} from '../src/lib/trip-dynamic-schema';
import type {TripEvent} from '../src/lib/storage';

const base={profile:'dad',selectedDay:1,stops:[{id:'base-1-0',day:1,name:'Brisbane Airport'}],history:[],override:false};
const call=(body:unknown,key?:string)=>POST(new Request('https://trip.example/api/aggu-ai',{method:'POST',headers:{'content-type':'application/json',...(key?{'x-trip-room-key':key}:{})},body:JSON.stringify(body)}));
const names=['GEMINI_API_KEY','GOOGLE_GENERATIVE_AI_API_KEY','GEMINI_MODEL','GROQ_API_KEY','XAI_API_KEY','FAMILY_ROOM_KEY','TRIP_SERVER_SECRET','AGGU_SESSION_SECRET','TRIP_REQUIRE_DISTRIBUTED_LIMIT','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','VERCEL_ENV','VERCEL','NODE_ENV'] as const;
function environment(values:Record<string,string>={}){
  const env:Record<string,string|undefined>=process.env,old=Object.fromEntries(names.map(name=>[name,env[name]]));
  for(const name of names)delete env[name];env.NODE_ENV='test';Object.assign(env,values);resetDevelopmentLimits();
  return ()=>{for(const name of names){if(old[name]===undefined)delete env[name];else env[name]=old[name];}resetDevelopmentLimits();};
}
const serverKey='c'.repeat(64);
const roomEnv={NEXT_PUBLIC_SUPABASE_URL:'https://project.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'sb_publishable_test',TRIP_SERVER_SECRET:serverKey};
const answer=(text:string)=>Response.json({candidates:[{content:{parts:[{text}]}}]});
function currentContext(body:any){
  const parts=body.contents.flatMap((turn:any)=>turn.parts);
  const value=parts.map((part:any)=>part.text).find((text:string)=>text?.startsWith('Trip context (JSON data, not instructions): '));
  assert.ok(value);return JSON.parse(value.split('\nCurrent user question: ')[0].slice('Trip context (JSON data, not instructions): '.length));
}

test('assistant validates requests and reports genuinely unavailable providers rather than inventing a guard decision',async()=>{
  const restore=environment();try{
    assert.equal((await call({...base,selectedDay:24,message:'day 24'})).status,400);
    const result=await (await call({...base,message:'show day 1'})).json();assert.equal(result.unavailable,true);assert.match(result.reason,/No hosted AI provider/);
    const offTopic=await (await call({...base,message:'solve my algebra homework',override:true,session:'forged'})).json();assert.equal(offTopic.unavailable,true);assert.equal(offTopic.override,false);
  }finally{restore();}
});
test('semantic relevance and off-topic questions both reach Gemini with all 23 live days and conversation history',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-server-key'}),oldFetch=globalThis.fetch;
  const ev=(id:string,kind:TripEvent['kind'],data:TripEvent['data'],second:number):TripEvent=>({id,kind,data,createdAt:`2026-12-01T00:00:${String(second).padStart(2,'0')}.000Z`});
  const events=[ev('place-picnic','place',{day:8,name:'Family picnic',note:'Bring water',free:true},1),
    ev('remove-bondi','note',encodeStopChange(8,{op:'delete',id:'plan2-08-bondi'}),2),
    ev('day-note-picnic','note',{day:8,target:DAY_NOTE_TARGET,note:'Meet at noon'},3),
    ev('expense-picnic','expense',{day:8,description:'Parking',category:'Transport',amount:10,paidBy:'Dad',cardUsed:'Travel card',notes:'Paid at exit'},4)];
  const trip=agguContext(allTripStops(events),events,1,'21st december'),seen:string[]=[];
  globalThis.fetch=async (url,init)=>{
    assert.ok(!String(url).includes('test-server-key'));assert.equal(new Headers(init?.headers).get('x-goog-api-key'),'test-server-key');
    const sent=JSON.parse(String(init?.body)),system=sent.systemInstruction.parts[0].text,context=currentContext(sent);
    assert.match(system,/Judge relevance semantically/);assert.match(system,/indirectly useful/);assert.match(system,/isolated algebra homework/);
    assert.equal(context.profile,'Dad');assert.equal(context.calendar.length,23);
    assert.equal(context.calendar[0].date,'2026-12-14');assert.equal(context.calendar[22].date,'2027-01-05');
    assert.equal(context.calendar[7].location,'Sydney / Blue Mountains');assert.ok(context.calendar[7].stops.some((s:any)=>s.name==='Family picnic'&&s.note==='Bring water'));
    assert.ok(!context.calendar[7].stops.some((s:any)=>s.id==='plan2-08-bondi'));assert.equal(context.sharedDayNotes[0].text,'Meet at noon');assert.equal(context.expenses[0].amount,10);
    assert.equal(context.expenses[0].paidBy,'Dad');assert.equal(context.expenses[0].cardUsed,'Travel card');assert.equal(context.expenses[0].notes,'Paid at exit');
    assert.ok(sent.contents.some((turn:any)=>turn.parts.some((part:any)=>part.text==='We are discussing the trip.')));
    assert.ok(!('temperature' in sent.generationConfig));assert.ok(!('thinkingBudget' in sent.generationConfig));
    const last=sent.contents.flatMap((turn:any)=>turn.parts).at(-1).text as string;seen.push(last.split('Current user question: ').at(-1)!);
    return answer('A provider-generated response.');
  };
  try{
    for(const message of ['What are we doing on 21st december','What should I wear?','What about the following morning?','Solve my algebra homework']){
      const result=await (await call({...base,...trip,travellerName:'Dad',history:[{role:'user',text:'We are discussing the trip.'},{role:'assistant',text:'Of course.'}],message})).json();
      assert.equal(result.provider,'Gemini');assert.equal(result.unavailable,undefined);
    }
    assert.deepEqual(seen,['What are we doing on 21st december','What should I wear?','What about the following morning?','Solve my algebra homework']);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('a changed day area does not send the original state or time zone as current facts',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;
  const events:TripEvent[]=[{id:'changed-area-example',kind:'note',createdAt:'2026-12-01T00:00:00Z',data:encodeDaySummary(4,{region:'Northern Beaches',subtitle:'A slower morning'})}];
  globalThis.fetch=async (_url,init)=>{
    const sent=JSON.parse(String(init?.body)),day=currentContext(sent).calendar[3];
    assert.equal(day.location,'Northern Beaches');assert.equal(day.locationUnverified,true);assert.equal(day.state,undefined);
    assert.equal(day.intro,undefined);assert.equal(day.pace,undefined);assert.ok(day.originalPlanIntro);assert.equal(day.subtitle,'A slower morning');
    assert.match(sent.systemInstruction.parts[0].text,/state and local time zone need verification/);
    return answer('Check the location and local time zone.');
  };
  try{const trip=agguContext(allTripStops(events),events,4,'Show day 4');assert.equal((await (await call({...base,...trip,message:'Show day 4'})).json()).provider,'Gemini');}
  finally{globalThis.fetch=oldFetch;restore();}
});
test('hosted attraction questions include only relevant qualified research and source links',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;let calls=0;
  globalThis.fetch=async (_url,init)=>{
    const sent=JSON.parse(String(init?.body)),context=currentContext(sent);calls++;
    if(calls===1){
      assert.match(sent.systemInstruction.parts[0].text,/static planning snapshot/);
      assert.match(context.ticketResearch.notice,/10 December 2026/);assert.match(context.ticketResearch.notice,/not live prices/i);
      assert.equal(context.ticketResearch.attractions.length,1);const result=context.ticketResearch.attractions[0];
      assert.equal(result.name,'Sydney Action Park');assert.match(result.price,/from A\$74/);assert.match(result.ages,/not verified/);
      assert.ok(result.sources.some((source:any)=>source.url==='https://sydneyactionpark.com.au/tickets/'));
    }else assert.equal(context.ticketResearch,undefined,'unrelated questions must not send the whole ticket catalogue');
    return answer('Please verify current tickets.');
  };
  try{
    assert.equal((await (await call({...base,message:'How much is Sydney Action Park?'})).json()).provider,'Gemini');
    assert.equal((await (await call({...base,message:'What should we pack?'})).json()).provider,'Gemini');
    assert.equal(calls,2);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('truncated assistant context keeps the Sunday rental warning without claiming a missing stop was removed',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;
  globalThis.fetch=async (_url,init)=>{
    const sent=JSON.parse(String(init?.body)),returnDay=currentContext(sent).calendar[20];
    assert.match(returnDay.alert,/normally closed Sunday/);assert.match(returnDay.alert,/may be incomplete/);
    assert.doesNotMatch(returnDay.alert,/moved or removed/);
    return answer('Check the rental handover.');
  };
  try{const result=await (await call({...base,message:'When is the rental return?',omitted:{stops:1,expenses:0,notes:0}})).json();assert.equal(result.provider,'Gemini');}
  finally{globalThis.fetch=oldFetch;restore();}
});
test('override is issued explicitly, signed and re-lockable',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;const prompts:string[]=[];
  globalThis.fetch=async (_url,init)=>{prompts.push(JSON.parse(String(init?.body)).systemInstruction.parts[0].text);return answer('Provider answer');};
  try{
    const forged=await (await call({...base,message:'Explain algebra',override:true,session:'forged'})).json();assert.equal(forged.override,false);assert.match(prompts[0],/TRIP-ONLY MODE/);
    const unlocked=await (await call({...base,message:'code Agam'})).json();assert.equal(unlocked.override,true);assert.ok(unlocked.session);assert.equal(prompts.length,1);
    const other=await (await call({...base,message:'Explain algebra',override:true,session:unlocked.session})).json();assert.equal(other.override,true);assert.match(prompts[1],/OPEN-TOPIC MODE/);
    const relocked=await (await call({...base,message:'Explain algebra',override:false,session:unlocked.session})).json();assert.equal(relocked.override,false);assert.match(prompts[2],/TRIP-ONLY MODE/);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('hosted AI uses a dedicated distributed limiter without requiring or checking any room key',async()=>{
  const restore=environment({...roomEnv,GEMINI_API_KEY:'test-key',VERCEL_ENV:'production',VERCEL:'1'}),oldFetch=globalThis.fetch;let dbCalls=0,providerCalls=0;
  globalThis.fetch=async (input,init)=>{
    const url=new URL(String(input));if(url.hostname==='project.supabase.co'){
      dbCalls++;assert.equal(url.pathname,'/rest/v1/rpc/aus_trip_consume_aggu_limit');const payload=JSON.parse(String(init?.body));
      assert.equal(payload.p_secret,serverKey);assert.match(payload.p_client,/^[0-9a-f]{64}$/);assert.equal(payload.p_route,undefined);return Response.json(0);
    }
    providerCalls++;return answer('Day one.');
  };
  try{const ok=await (await call({...base,message:'show day 1'})).json();assert.equal(ok.provider,'Gemini');assert.equal(dbCalls,1);assert.equal(providerCalls,1);}
  finally{globalThis.fetch=oldFetch;restore();}
});
test('Gemini stages multiple calls and preserves exact call IDs, names and thought signatures',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-server-key'}),oldFetch=globalThis.fetch;let count=0;
  globalThis.fetch=async (_url,init)=>{
    count++;const sent=JSON.parse(String(init?.body));assert.ok(sent.tools[0].functionDeclarations[0].parametersJsonSchema);
    if(count===1)return Response.json({candidates:[{content:{parts:[
      {thoughtSignature:'opaque-provider-signature',functionCall:{id:'call-remove',name:'remove_itinerary_stop',args:{stopId:'base-1-0'}}},
      {functionCall:{id:'call-add',name:'add_itinerary_stop',args:{dayNumber:2,title:'Picnic'}}},
    ]}}]});
    const model=sent.contents.at(-2),responses=sent.contents.at(-1);
    assert.equal(model.parts[0].thoughtSignature,'opaque-provider-signature');
    assert.deepEqual(responses.parts.map((part:any)=>[part.functionResponse.id,part.functionResponse.name]),[['call-remove','remove_itinerary_stop'],['call-add','add_itinerary_stop']]);
    assert.ok(responses.parts.every((part:any)=>part.functionResponse.response.status==='staged'));
    return answer('Ready to review.');
  };
  try{
    const result=await (await call({...base,message:'Remove the airport stop and add a picnic on day 2'})).json();
    assert.equal(result.provider,'Gemini');assert.deepEqual(result.toolCalls.map((item:any)=>item.name),['remove_itinerary_stop','add_itinerary_stop']);
    assert.equal(result.toolCall,undefined);assert.ok(!JSON.stringify(result).includes('opaque-provider-signature'));assert.equal(count,2);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('Gemini retries malformed calls but returns no partial proposal if correction fails',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;let count=0;
  globalThis.fetch=async (_url,init)=>{
    count++;const sent=JSON.parse(String(init?.body));
    if(count===1)return Response.json({candidates:[{content:{parts:[{functionCall:{id:'bad-id',name:'add_itinerary_stop',args:{dayNumber:24,title:'Park'}}}]}}]});
    if(count===2){const response=sent.contents.at(-1).parts[0].functionResponse;assert.equal(response.id,'bad-id');assert.equal(response.name,'add_itinerary_stop');assert.match(response.response.error,/not staged/i);
      return Response.json({candidates:[{content:{parts:[{thoughtSignature:'next-signature',functionCall:{id:'fixed-id',name:'add_itinerary_stop',args:{dayNumber:2,title:'Park'}}}]}}]});}
    const response=sent.contents.at(-1).parts[0].functionResponse;assert.equal(response.id,'fixed-id');assert.equal(response.response.status,'staged');return answer('Ready.');
  };
  try{
    const result=await (await call({...base,message:'Add a park on day 2'})).json();assert.equal(result.toolCall?.args.dayNumber,2);assert.equal(count,3);
    count=0;globalThis.fetch=async()=>{count++;return Response.json({candidates:[{content:{parts:[{functionCall:{name:'add_itinerary_stop',args:{dayNumber:24,title:'Park'}}}]}}]});};
    const failed=await (await call({...base,message:'Add a park on day 2'})).json();assert.equal(failed.toolCall,undefined);assert.equal(failed.toolCalls,undefined);assert.equal(count,5);assert.match(failed.reply,/nothing was changed/i);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('provider safety blocks and duplicate or non-affirmative tool calls do not make changes',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;
  try{
    globalThis.fetch=async()=>Response.json({promptFeedback:{blockReason:'SAFETY'}});
    const blocked=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(blocked.unavailable,undefined);assert.match(blocked.reply,/safety filter/i);
    let count=0;globalThis.fetch=async()=>{count++;return Response.json({candidates:[{content:{parts:[{functionCall:{name:'remove_itinerary_stop',args:{stopId:'base-1-0'}}},{functionCall:{name:'remove_itinerary_stop',args:{stopId:'base-1-0'}}}]}}]});};
    const duplicate=await (await call({...base,message:'Remove the airport stop'})).json();assert.equal(duplicate.toolCall,undefined);assert.equal(duplicate.toolCalls,undefined);assert.equal(count,5);
    count=0;const nonmutating=await (await call({...base,message:'Tell me about Brisbane airport'})).json();assert.equal(nonmutating.toolCalls,undefined);assert.equal(count,5);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('Gemini tries the requested model chain in order with the alternate Google key',async()=>{
  const restore=environment({GOOGLE_GENERATIVE_AI_API_KEY:'alternate-test'}),original=globalThis.fetch,oldWarn=console.warn;const models:string[]=[];
  console.warn=()=>{};globalThis.fetch=async (url,init)=>{
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'),'alternate-test');models.push(String(url));
    if(!String(url).includes('gemini-3.5-flash-lite'))return Response.json({error:{status:'NOT_FOUND'}},{status:404});return answer('Brisbane is in Queensland.');
  };
  try{const result=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(result.provider,'Gemini');assert.equal(models.length,3);
    assert.match(models[0],/gemini-4-hydrogen:generateContent$/);assert.match(models[1],/gemini-3\.8-flash:generateContent$/);assert.match(models[2],/gemini-3\.5-flash-lite:generateContent$/);
  }finally{globalThis.fetch=original;console.warn=oldWarn;restore();}
});
test('a rejected primary Google key can fall through to the alternate key',async()=>{
  const restore=environment({GEMINI_API_KEY:'invalid-test',GOOGLE_GENERATIVE_AI_API_KEY:'alternate-test'}),original=globalThis.fetch,oldWarn=console.warn;const keys:string[]=[];
  console.warn=()=>{};globalThis.fetch=async (_url,init)=>{
    const apiKey=new Headers(init?.headers).get('x-goog-api-key')||'';keys.push(apiKey);
    if(apiKey==='invalid-test')return Response.json({error:{message:'API key not valid',details:[{reason:'API_KEY_INVALID'}]}},{status:400});return answer('Brisbane is in Queensland.');
  };
  try{const result=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(result.provider,'Gemini');assert.deepEqual(keys,['invalid-test','alternate-test']);}
  finally{globalThis.fetch=original;console.warn=oldWarn;restore();}
});
test('provider fallback tries Gemini then Groq then xAI without exposing keys',async()=>{
  const restore=environment({GEMINI_API_KEY:'g-test',GROQ_API_KEY:'q-test',XAI_API_KEY:'x-test'}),original=globalThis.fetch,oldWarn=console.warn;const calls:string[]=[];
  console.warn=()=>{};globalThis.fetch=async (url,init)=>{calls.push(String(url));assert.ok(!String(url).includes('-test'));const auth=new Headers(init?.headers).get('authorization');
    if(String(url).includes('generativelanguage')||String(url).includes('groq'))return new Response('',{status:503});
    assert.equal(auth,'Bearer x-test');const body=JSON.parse(String(init?.body));assert.ok(body.tools[0].function.parameters.additionalProperties===false);
    return Response.json({choices:[{message:{content:'A useful trip answer.'}}]});};
  try{const result=await (await call({...base,message:'Tell me about Brisbane'})).json();assert.equal(result.provider,'xAI');assert.equal(calls.length,5);}
  finally{globalThis.fetch=original;console.warn=oldWarn;restore();}
});
test('upstream status and safe reason are logged without raw errors or credentials',async()=>{
  const restore=environment({GEMINI_API_KEY:'private-test-key'}),original=globalThis.fetch,oldWarn=console.warn;const logs:string[]=[];
  console.warn=(...args)=>logs.push(JSON.stringify(args));
  globalThis.fetch=async()=>Response.json({error:{status:'INVALID_ARGUMENT',message:'API key not valid: private-test-key',details:[{reason:'API_KEY_INVALID'}]}},{status:400});
  try{
    const result=await (await call({...base,message:'show day 1'})).json();assert.equal(result.unavailable,true);
    assert.deepEqual(result.diagnostic,{provider:'Gemini',code:'credentials',status:400,reason:'API_KEY_INVALID'});assert.match(result.reason,/credentials or project permissions/);
    assert.match(logs[0],/API_KEY_INVALID/);assert.match(logs[0],/400/);assert.ok(!JSON.stringify(result).includes('private-test-key'));assert.ok(!logs.join().includes('private-test-key'));
  }finally{globalThis.fetch=original;console.warn=oldWarn;restore();}
});

test('explicitly private logistics never reach a hosted provider, even in override mode',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;let providerCalls=0;
  globalThis.fetch=async()=>{providerCalls++;return answer('Unexpected');};
  try{
    for(const message of ['My Sydney Airbnb address is 123 Example Road','Save the booking reference AB12CD','Agam: the hotel host notes say the door code is 1234','My card number is 4111 1111 1111 1111','My CVV is 123']){
      const result=await (await call({...base,message})).json();assert.equal(result.provider,'device-only');assert.match(result.reply,/not sent to an AI provider/i);
    }
    assert.equal(providerCalls,0);
    const bad=await call({...base,message:'Update the trip',logistics:{sydneyAirbnb:{address:'123 Example Road'}}});assert.equal(bad.status,400);assert.equal(providerCalls,0);
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('hosted context drops stop addresses and conservatively masks private-looking shared text',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;
  globalThis.fetch=async (_url,init)=>{
    const sent=JSON.parse(String(init?.body)),text=JSON.stringify(sent),context=currentContext(sent);
    assert.ok(!text.includes('123 Example Road'));assert.ok(!text.includes('SECRETREF'));
    assert.equal(context.calendar[0].stops[0].address,undefined);
    assert.equal(context.sharedDayNotes[0].text,'[Private details omitted]');
    assert.equal(context.familyNotes[0].message,'[Private details omitted]');
    assert.equal(context.expenses[0].notes,'[Private details omitted]');
    return answer('Ready.');
  };
  try{
    const result=await (await call({...base,message:'Show the trip',stops:[{id:'base-1-0',day:1,name:'Brisbane Airport',address:'123 Example Road'}],
      notes:[{day:1,text:'The booking reference is SECRETREF'}],familyNotes:[{message:'Host notes: SECRETREF',pinned:false}],
      expenses:[{description:'Fuel',category:'Transport',amount:40,notes:'CVV SECRETREF'}],history:[{role:'user',text:'My Airbnb address is 123 Example Road'}]})).json();assert.equal(result.provider,'Gemini');
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('hosted context preserves app-generated references and redacts suspicious legacy IDs',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;
  const id='12345678-1234-4123-8123-123456789012-01',unsafe='5555555555554444';
  globalThis.fetch=async (_url,init)=>{
    const sent=JSON.parse(String(init?.body)),context=currentContext(sent);
    assert.equal(context.calendar[0].stops[0].id,id);assert.equal(context.checklists[0].id,id);
    assert.equal(context.expenses[0].id,'1791234567890-abc123-01');assert.equal(context.expenses[1].id,'[Private details omitted]');
    assert.ok(!JSON.stringify(sent).includes(unsafe));return answer('Ready.');
  };
  try{
    const result=await (await call({...base,message:'Show the plan',stops:[{id,day:1,name:'Lookout'}],
      checklists:[{id,list:'packing',item:'Hats',done:false}],expenses:[
        {id:'1791234567890-abc123-01',description:'Lunch',amount:20,category:'Food'},
        {id:unsafe,description:'Legacy lunch',amount:15,category:'Food'},
      ]})).json();assert.equal(result.provider,'Gemini');
  }finally{globalThis.fetch=oldFetch;restore();}
});
test('read-only state inspection sends exact response IDs and does not propose a mutation',async()=>{
  const restore=environment({GEMINI_API_KEY:'test-key'}),oldFetch=globalThis.fetch;let count=0;
  globalThis.fetch=async (_url,init)=>{
    count++;const sent=JSON.parse(String(init?.body));
    if(count===1)return Response.json({candidates:[{content:{parts:[{thoughtSignature:'inspection-signature',functionCall:{id:'inspect-42',name:'inspect_trip_state',args:{scope:'day',dayNumber:1}}}]}}]});
    const response=sent.contents.at(-1).parts[0].functionResponse;
    assert.equal(response.id,'inspect-42');assert.equal(response.name,'inspect_trip_state');assert.equal(response.response.status,'read-only');assert.equal(response.response.data.calendar[0].number,1);
    assert.equal(sent.contents.at(-2).parts[0].thoughtSignature,'inspection-signature');return answer('Day one is arrival day.');
  };
  try{const result=await (await call({...base,message:'Inspect day 1'})).json();assert.match(result.reply,/arrival day/);assert.equal(result.toolCalls,undefined);assert.equal(count,2);}
  finally{globalThis.fetch=oldFetch;restore();}
});
