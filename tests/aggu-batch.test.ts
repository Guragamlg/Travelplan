import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAgguTool, type AgguToolCall } from '../src/lib/aggu-schema';
import { planAgguBatch, undoAgguBatch } from '../src/lib/aggu-planner';
import { decodeAgguBatch, encodeAgguBatch, historyFingerprint } from '../src/lib/aggu-batch';
import { aiBatchHistory, allTripStops, stopsForDay, visibleExpenses, visiblePings } from '../src/lib/trip-events';
import { projectedDays, projectedLogistics } from '../src/lib/trip-dynamic';
import { CORE_STOP_IDS, encodeStopChange } from '../src/lib/trip-mutations';
import { checklistItems } from '../src/lib/checklists';
import { safeSharedEvent } from '../src/lib/validate-shared-event';
import { encodeOfflineBatches, decodeOfflineUpdate, joinOfflineParts, parseOfflinePart } from '../src/lib/offline-sync';
import { days } from '../src/lib/trip';
import { placePhoto } from '../src/lib/place-photos';
import { isAustralianPoint } from '../src/lib/australian-coordinates';
import { mergeEvents, type TripEvent } from '../src/lib/storage';

function call(name:string,args:unknown):AgguToolCall{const parsed=parseAgguTool(name,args);assert.ok(parsed,name);return parsed;}
function plan(name:string,args:unknown,message:string,events:TripEvent[]=[]){return planAgguBatch({events,calls:[call(name,args)],userMessage:message,author:'Dad'});}
function snapshot(events:TripEvent[]){return {
  stops:allTripStops(events).filter(item=>!item.deleted).map(({id,day,order,name,note,time,kind,coordinates})=>({id,day,order,name,note,time,kind,coordinates})),
  days:projectedDays(events).map(({title,location,subtitle,summaryNotes,weatherTip,driveWarning})=>({title,location,subtitle:subtitle||'',summaryNotes:summaryNotes||'',weatherTip:weatherTip||'',driveWarning:driveWarning||''})),
  logistics:projectedLogistics(events),expenses:visibleExpenses(events).map(item=>item.data),pings:visiblePings(events).map(item=>item.data),checklists:checklistItems(events),
};}

test('batch encoding accepts all canonical lz-string padding variants and QR round trips',()=>{
  for(let i=0;i<80;i++){
    const {event}=plan('add_expense',{title:`Coffee ${i}`,amountAud:4.5,category:'Food'},'add an expense');
    assert.ok(safeSharedEvent(event));assert.ok(decodeAgguBatch(event));
    const encoded=encodeOfflineBatches([event]).pages;
    const received=encoded.length===1?decodeOfflineUpdate(encoded[0].code):joinOfflineParts(encoded.map(page=>parseOfflinePart(page.code)!));
    assert.deepEqual(received,[event]);assert.equal(aiBatchHistory(received)[0].accepted,true);
  }
});

test('validated changes remain atomic when an older unrelated offline event arrives',()=>{
  const calls=[call('add_itinerary_stop',{dayNumber:2,title:'Picnic'},),call('add_expense',{title:'Picnic supplies',amountAud:18,category:'Food'})];
  const {event}=planAgguBatch({events:[],calls,userMessage:'Add a picnic stop and add an expense',author:'Mom'});
  assert.equal(aiBatchHistory([event])[0].accepted,true);
  assert.ok(allTripStops([event]).some(item=>item.name==='Picnic'&&!item.deleted));assert.equal(visibleExpenses([event]).length,1);
  const concurrent:TripEvent={id:'other-device-update',kind:'ping',createdAt:new Date(Date.parse(event.createdAt)-1).toISOString(),data:{message:'Hello'}};
  const one=mergeEvents([event],[concurrent]),two=mergeEvents([concurrent],[event]);assert.deepEqual(one,two);
  assert.equal(aiBatchHistory(one)[0].accepted,true);assert.equal(allTripStops(one).some(item=>item.name==='Picnic'),true);assert.equal(visibleExpenses(one).length,1);
  assert.equal(historyFingerprint([{...concurrent,data:{sender:'Dad',message:'Hello'}}]),historyFingerprint([{...concurrent,data:{message:'Hello',sender:'Dad'}}]));
});

test('every core anchor is identified and requires confirmation for removal or movement',()=>{
  assert.equal(CORE_STOP_IDS.size,6);
  for(const id of CORE_STOP_IDS){
    assert.equal(allTripStops([]).find(item=>item.id===id)?.core,true,id);
    const result=plan('remove_itinerary_stop',{stopId:id},'Remove that stop');
    assert.equal(result.batch.requiresConfirmation,true,id);assert.match(result.batch.warnings.join(' '),/core/i);
  }
});

test('undo and undo-of-undo preserve the whole projection, including reorder and summaries',()=>{
  const examples:[string,unknown,string][]=[
    ['add_itinerary_stop',{dayNumber:3,title:'Picnic',insertAtIndex:1},'Add picnic'],
    ['remove_itinerary_stop',{stopId:'base-1-0'},'Remove airport'],
    ['update_day_summary',{dayNumber:1,title:'A new arrival'},'Update day title'],
    ['update_trip_logistics',{familyHeadcount:{cars:3}},'Update logistics'],
    ['add_expense',{title:'Lunch',amountAud:42,category:'Food'},'Add expense'],
    ['manage_checklist',{action:'add',listType:'packing',itemText:'Sun hats'},'Add a checklist item'],
    ['post_family_note',{message:'See you soon',pinned:true},'Post and pin a family note'],
    ['swap_days',{dayNumberA:2,dayNumberB:3},'Swap days'],
    ['replace_day_plan',{dayNumber:2,newTitle:'Quiet day',newStops:[{title:'Park'}]},'Replace day plan'],
  ];
  for(const [name,args,message] of examples){
    const first=plan(name,args,message),undo=undoAgguBatch([first.event],first.event.id,'Dad');
    assert.deepEqual(snapshot([first.event,undo.event]),snapshot([]),`${name} undo`);
    const redo=undoAgguBatch([first.event,undo.event],undo.event.id,'Dad');
    assert.deepEqual(snapshot([first.event,undo.event,redo.event]),snapshot([first.event]),`${name} redo`);
    assert.ok(aiBatchHistory([first.event,undo.event,redo.event]).every(item=>item.accepted));
  }
});

test('restores that remove newly added data require explicit confirmation',()=>{
  const additions:[string,unknown,string][]=[
    ['add_itinerary_stop',{dayNumber:2,title:'Picnic'},'Add a picnic'],
    ['add_expense',{title:'Lunch',amountAud:12,category:'Food'},'Add an expense'],
    ['manage_checklist',{action:'add',listType:'packing',itemText:'Hats'},'Add a checklist item'],
    ['post_family_note',{message:'Meet at noon'},'Post a family note'],
  ];
  for(const [name,args,message] of additions){
    const first=plan(name,args,message),undo=undoAgguBatch([first.event],first.event.id,'Dad');
    assert.equal(undo.batch.requiresConfirmation,true,`${name} restore removes the new entry`);
  }
});

test('a restore cannot erase newer changes and no-op/invalid requests save nothing',()=>{
  const first=plan('remove_itinerary_stop',{stopId:'base-1-0'},'Remove airport');
  const newer:TripEvent={id:'later-family-ping',kind:'ping',createdAt:new Date(Date.parse(first.event.createdAt)+1).toISOString(),data:{message:'Hello'}};
  assert.throws(()=>undoAgguBatch([first.event,newer],first.event.id,'Dad'),/newer trip updates/i);
  assert.throws(()=>plan('update_day_summary',{dayNumber:1,title:days[0].title},'Update day'),/nothing to change/i);
  assert.equal(parseAgguTool('add_itinerary_stop',{dayNumber:24,title:'Outside trip'}),null);
  assert.equal(parseAgguTool('update_trip_logistics',{sydneyAirbnb:{address:'a private address'}}),null);
  assert.equal(parseAgguTool('update_trip_logistics',{flights:{bookingReference:'secret'}}),null);
  assert.equal(parseAgguTool('remove_itinerary_stop',{stopId:'base-1-0',extra:'no'}),null);
});

test('day dates are immutable, map bounds are Australian, and an address edit clears bundled imagery',()=>{
  const edit=plan('update_day_summary',{dayNumber:8,title:'Mountain day',region:'Sydney'},'Update day 8');
  assert.equal(projectedDays([edit.event])[7].title,'Mountain day');
  assert.deepEqual(projectedDays([edit.event]).map(day=>[day.number,day.date,day.weekday]),days.map(day=>[day.number,day.date,day.weekday]));
  assert.equal(isAustralianPoint(-44,112),true);assert.equal(isAustralianPoint(-10,154),true);
  assert.equal(isAustralianPoint(-44.01,112),false);assert.equal(isAustralianPoint(-33,154.01),false);
  assert.equal(parseAgguTool('add_itinerary_stop',{dayNumber:3,title:'Outside',coordinates:{lat:-45,lon:151}}),null);
  const change:TripEvent={id:'address-changed',kind:'note',createdAt:'2026-12-01T00:00:00Z',data:encodeStopChange(3,{op:'update',id:'base-3-3',patch:{address:'A different address'}})};
  const stop=allTripStops([change]).find(item=>item.id==='base-3-3')!;
  assert.equal(stop.coordinates,undefined);assert.equal(placePhoto(days[2],stop),null);
});

test('nested malformed events and tampered inverse templates are rejected',()=>{
  const {event,batch}=plan('add_expense',{title:'Coffee',amountAud:6,category:'Food'},'Add expense');
  const invalid={...batch,changes:batch.changes.map((child,index)=>index?child:{...child,data:{...child.data,amount:-10}})};
  assert.equal(safeSharedEvent({...event,data:encodeAgguBatch(invalid)}),false);
  const unsafeInverse={...batch,inverse:[{kind:'note' as const,data:{day:1,target:'__trip_stop_v1__',note:'not JSON'}}]};
  assert.equal(safeSharedEvent({...event,data:encodeAgguBatch(unsafeInverse)}),false);
  const tampered=structuredClone(batch);tampered.changes[0].id='another-child-id';
  assert.equal(safeSharedEvent({...event,data:encodeAgguBatch(tampered)}),false);
});

test('ordering uses the chosen sequence and swap keeps non-core order',()=>{
  const result=plan('move_or_reorder_stop',{stopId:'base-3-5',targetDayNumber:3,targetIndex:1},'Reorder the day');
  const group=stopsForDay(allTripStops([result.event]),3);assert.equal(group[1].id,'base-3-5');
  const swap=plan('swap_days',{dayNumberA:2,dayNumberB:3},'Swap days');
  const fromThree=stopsForDay(allTripStops([]),3).filter(item=>!item.core).map(item=>item.id);
  assert.deepEqual(stopsForDay(allTripStops([swap.event]),2).map(item=>item.id),fromThree);
  assert.equal(stopsForDay(allTripStops([swap.event]),3).some(item=>item.id==='base-3-0'),true);
});

test('expense review includes shared payer, card label, day and notes and blocks obvious payment secrets',()=>{
  const result=plan('add_expense',{title:'Lunch',amountAud:20,category:'Food',dayNumber:2,paidBy:'Mom',cardUsed:'Travel card',notes:'Paid at counter'},'Add an expense');
  const review=JSON.stringify(result.batch);for(const text of ['Category','Food','Day 2','Payer','Mom','Card label','Travel card','Paid at counter'])assert.ok(review.includes(text),text);
  assert.equal(visibleExpenses([result.event])[0].data.cardUsed,'Travel card');
  assert.throws(()=>plan('add_expense',{title:'Lunch',amountAud:20,category:'Food',cardUsed:'4111 1111 1111 1111'},'Add an expense'),/card numbers or security codes/);
  assert.throws(()=>plan('add_expense',{title:'Lunch',amountAud:20,category:'Food',notes:'CVV 123'},'Add an expense'),/card numbers or security codes/);
  assert.throws(()=>plan('add_itinerary_stop',{dayNumber:2,title:'Public lookout',address:'Card no. 5555 5555 5555 4444'},'Add a stop'),/card numbers or security codes/);
  assert.doesNotThrow(()=>plan('add_itinerary_stop',{dayNumber:2,title:'Public lookout',address:'1 Example Road'},'Add a stop'));
});

test('expense edits, planned tickets and all five checklist types project and undo safely',()=>{
  let events:TripEvent[]=[];
  const add=plan('add_expense',{title:'Lunch',amountAud:20,category:'Food',dayNumber:2},'Add expense',events);events=[...events,add.event];
  const expenseId=visibleExpenses(events)[0].id;
  const update=plan('update_or_remove_expense',{expenseId,action:'update',updates:{title:'Family lunch',amountAud:25,notes:'Paid'}},'Update expense',events);events=[...events,update.event];
  assert.equal(visibleExpenses(events)[0].data.description,'Family lunch');assert.equal(visibleExpenses(events)[0].data.amount,25);
  const undo=undoAgguBatch(events,update.event.id,'Dad');events=[...events,undo.event];assert.equal(visibleExpenses(events)[0].data.amount,20);assert.equal(visibleExpenses(events)[0].data.notes,undefined);
  for(const listType of ['packing','souvenirs','car_dad','pre_departure','general']){
    const addItem=plan('manage_checklist',{action:'add',listType,itemText:`Item ${listType}`},'Add a checklist item',events);events=[...events,addItem.event];
    const item=checklistItems(events).find(value=>value.list===listType)!;assert.equal(item.done,false);
    const toggle=plan('manage_checklist',{action:'toggle',listType,itemText:item.item,itemId:item.id},'Check the checklist item',events);events=[...events,toggle.event];
    assert.equal(checklistItems(events).find(value=>value.id===item.id)?.done,true);
    const remove=plan('manage_checklist',{action:'remove',listType,itemText:item.item,itemId:item.id},'Remove the checklist item',events);events=[...events,remove.event];
    assert.equal(checklistItems(events).some(value=>value.id===item.id),false);
    const restored=undoAgguBatch(events,remove.event.id,'Dad');events=[...events,restored.event];assert.equal(checklistItems(events).find(value=>value.id===item.id)?.done,true);
  }
});

test('notifications, pinning and ticket budgets need explicit intent and never become purchases',()=>{
  assert.throws(()=>plan('post_family_note',{message:'Hello',pinned:true},'Post a family note'),/explicitly to pin/i);
  assert.throws(()=>plan('post_family_note',{message:'Hello',notifyFamily:true},'Post a family note'),/explicitly to notify/i);
  const alerted=plan('post_family_note',{message:'Hello',pinned:true,notifyFamily:true},'Post and pin a note and notify the family');
  assert.deepEqual(alerted.batch.notify,[alerted.batch.changes[0].id]);assert.match(JSON.stringify(alerted.batch.rows),/Family alert/);
  const post=plan('post_family_note',{message:'Hello',pinned:true},'Post and pin a note for the family');
  assert.equal(post.batch.notify.length,0);assert.equal(visiblePings([post.event])[0].data.pinned,true);
  assert.throws(()=>plan('add_attraction_to_day',{catalogId:'sydney-action',dayNumber:8,includeTicketBudget:true},'Schedule Sydney Action Park'),/explicitly request a ticket budget/i);
  const planned=plan('add_attraction_to_day',{catalogId:'astra-lumina',dayNumber:11,includeTicketBudget:true},'Schedule Astra Lumina and include the ticket budget');
  assert.equal(visibleExpenses([planned.event])[0].data.planned,true);
});
