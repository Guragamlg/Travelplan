import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOverride} from '../src/lib/aggu-guard';
import {parseAgguTool,toolMatchesUserIntent} from '../src/lib/aggu-schema';
import {localAggu} from '../src/lib/aggu-local';
import {agguContext,resolveTripDay} from '../src/lib/aggu-context';
import {allTripStops} from '../src/lib/trip-events';
import {days} from '../src/lib/trip';
import {encodeStopChange,DAY_NOTE_TARGET} from '../src/lib/trip-mutations';
import type {TripEvent} from '../src/lib/storage';

test('override syntax is session-oriented and explicit',()=>{
  assert.deepEqual(parseOverride('Agam'),{unlock:true,rest:''});assert.deepEqual(parseOverride('code Agam'),{unlock:true,rest:''});
  assert.deepEqual(parseOverride('Agam: what is this?'),{unlock:true,rest:'what is this?'});
  assert.deepEqual(parseOverride('code Agam: hello'),{unlock:true,rest:'hello'});assert.equal(parseOverride('The word Agam appears here').unlock,false);
});
test('tool arguments are validated and action intent is separate from topic relevance',()=>{
  assert.equal(parseAgguTool('remove_itinerary_stop',{stopId:'base-1-0',extra:'bad'}),null);
  assert.equal(parseAgguTool('add_itinerary_stop',{dayNumber:24,title:'Park'}),null);
  assert.equal(parseAgguTool('move_stop_to_day',{stopId:'base-1-0',targetDayNumber:2.5}),null);
  const valid=parseAgguTool('remove_itinerary_stop',{stopId:'base-1-0'});assert.ok(valid);
  assert.equal(toolMatchesUserIntent(valid,'Tell me about day 1'),false);
  assert.equal(toolMatchesUserIntent(valid,'Could we take the airport stop off the plan?'),true);
  assert.equal(toolMatchesUserIntent(valid,"Don't remove the airport stop"),false);
  assert.equal(toolMatchesUserIntent(valid,'Please do not remove the airport stop'),false);
  const add=parseAgguTool('add_itinerary_stop',{dayNumber:3,title:'Lookout'});assert.ok(add);
  assert.equal(toolMatchesUserIntent(add,'Could we fit the lookout into day 3?'),true);
});
test('dates are resolved in trip time, with Australian numeric and ordinal formats',()=>{
  for(const text of ['21st december','December 21','21 Dec 2026','21/12','21/12/2026','2026-12-21','day 8'])assert.deepEqual(resolveTripDay(text),{day:8},text);
  for(const text of ['5 Jan','5th January 2027','05/01/27','2027-01-05'])assert.deepEqual(resolveTripDay(text),{day:23},text);
  for(const text of ['21 December 2027','6 January','day 24','31/11/2026'])assert.deepEqual(resolveTripDay(text),{outside:true},text);
  assert.equal(resolveTripDay('Can we talk?'),null);
});
test('offline guide returns detailed current day state and never classifies arbitrary questions by keywords',()=>{
  const event=(id:string,kind:TripEvent['kind'],data:TripEvent['data'],second:number):TripEvent=>({id,kind,data,createdAt:`2026-12-01T00:00:${String(second).padStart(2,'0')}.000Z`});
  const added=event('place-test-one','place',{day:8,name:'Family picnic',note:'Bring water',free:true,time:'10:30'},1);
  const deleted=event('delete-test-one','note',encodeStopChange(8,{op:'delete',id:'plan2-08-bondi'}),2);
  const renamed=event('rename-test-one','note',encodeStopChange(8,{op:'update',id:'plan2-08-luna',patch:{name:'Updated park',note:'Meet at the gate'}}),3);
  const shared=event('shared-test-one','note',{day:8,target:DAY_NOTE_TARGET,note:'Pack hats'},4);
  const expense=event('expense-test-one','expense',{day:8,description:'Parking',category:'Transport',amount:12.5},5);
  const events=[added,deleted,renamed,shared,expense],stops=allTripStops(events).filter(s=>!s.deleted);
  const reply=localAggu('What are we doing on 21st december','dad',1,stops,false,events).reply;
  for(const text of ['Day 8','Monday, 21 December 2026','Sydney / Blue Mountains','Family picnic','Bring water','10:30','Updated park','Meet at the gate','Scenic World','Merlin Pass','Pack hats','A$12.50'])assert.ok(reply.includes(text),text);
  assert.ok(!reply.includes('Bondi Beach'));
  assert.match(localAggu('5 January 2028','dad',1,stops).reply,/outside this itinerary/i);
  const open=localAggu('solve homework','dad',1,stops).reply;assert.match(open,/hosted ai is unavailable/i);assert.doesNotMatch(open,/compass is set/i);
});
test('bounded provider context preserves all normal live stops and flags truncation',()=>{
  const stops=allTripStops([]);const result=agguContext(stops,[],1,'21st December');
  assert.equal(result.stops.length,days.reduce((total,day)=>total+day.places.length,0));assert.equal(result.omitted.stops,0);
  assert.equal(result.stops[0].day,8);assert.ok(result.stops.some(stop=>stop.name.includes('Scenic World')));
  const many=Array.from({length:300},(_,i)=>({...stops[0],id:`extra-${i}`,name:`Extra ${i}`,day:(i%23)+1}));
  const limited=agguContext(many,[],1,'day 8');assert.ok(limited.stops.length<=250);assert.ok(limited.omitted.stops>0);
});
test('offline assistant handles explicit commands and avoids guessing ambiguous stops',()=>{
  const stops=[{id:'base-1-0',day:1,name:'Brisbane Airport'},{id:'base-23-0',day:23,name:'Brisbane Airport'}];
  assert.equal(localAggu('remove "Brisbane Airport"','dad',1,stops).toolCall,undefined);
  assert.equal(localAggu('Move "Brisbane Airport" to day 2','dad',1,stops).toolCall,undefined);
  const move=localAggu('Move "Brisbane Airport" from day 1 to day 2','dad',1,stops).toolCall;
  assert.deepEqual(move,{name:'move_stop_to_day',args:{stopId:'base-1-0',targetDayNumber:2}});
  assert.equal(localAggu('Add "Beach" to day 3','dad',1,stops).toolCall?.name,'add_itinerary_stop');
  assert.equal(localAggu('Don\u0027t remove "Brisbane Airport" on day 1','dad',1,stops).toolCall,undefined);
  assert.equal(localAggu('Log expense $9 for "Taxi" on day 24','dad',1,stops).toolCall,undefined);
});
