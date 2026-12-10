import test from 'node:test';
import assert from 'node:assert/strict';
import {planAgguBatch,undoAgguBatch} from '../src/lib/aggu-planner';
import {encodeAgguBatch,historyFingerprint} from '../src/lib/aggu-batch';
import {aiBatchHistory,allTripStops,visibleExpenses} from '../src/lib/trip-events';
import {projectedDays} from '../src/lib/trip-dynamic';
import {encodeDaySummary} from '../src/lib/trip-dynamic-schema';
import {encodeEntryChange,encodeStopChange} from '../src/lib/trip-mutations';
import {checklistItems} from '../src/lib/checklists';
import {safeSharedEvent} from '../src/lib/validate-shared-event';
import {mergeEvents,type TripEvent} from '../src/lib/storage';
import {days} from '../src/lib/trip';
import type {AgguToolCall} from '../src/lib/aggu-schema';

const stamp=(second:number)=>`2026-01-01T00:00:${String(second).padStart(2,'0')}.000Z`;
const event=(id:string,second:number,kind:TripEvent['kind'],data:TripEvent['data']):TripEvent=>({id,kind,data,createdAt:stamp(second)});
const plan=(events:TripEvent[],calls:AgguToolCall[],message:string,parentId:string,second:number)=>
  planAgguBatch({events,calls,userMessage:message,author:'Family',parentId,now:new Date(stamp(second))});

test('late older offline mutations replay beneath newer server batches and preserve unrelated fields',()=>{
  const server=plan([],[
    {name:'update_day_summary',args:{dayNumber:2,title:'Server day'}},
    {name:'update_itinerary_stop',args:{stopId:'base-3-3',notes:'Server stop note'}},
  ],'Update the day and update the stop','server-batch',10);
  const offlineDay=event('offline-day',5,'note',encodeDaySummary(2,{title:'Offline day',subtitle:'Offline subtitle'}));
  const offlineStop=event('offline-stop',6,'note',encodeStopChange(3,{op:'update',id:'base-3-3',patch:{note:'Offline stop note',time:'08:30'}}));
  const lateExpense=event('offline-expense',7,'expense',{description:'Offline lunch',amount:12,category:'Food'});
  const first=mergeEvents([server.event],[offlineDay,offlineStop,lateExpense]);
  const second=mergeEvents([lateExpense,offlineStop,offlineDay],[server.event]);
  assert.deepEqual(first,second);assert.equal(aiBatchHistory(first)[0].accepted,true);
  assert.equal(projectedDays(first)[1].title,'Server day');assert.equal(projectedDays(first)[1].subtitle,'Offline subtitle');
  const stop=allTripStops(first).find(item=>item.id==='base-3-3')!;
  assert.equal(stop.note,'Server stop note');assert.equal(stop.time,'08:30');assert.equal(visibleExpenses(first).length,1);
  const laterDay=event('newest-day',15,'note',encodeDaySummary(2,{title:'Newest day'}));
  const laterStop=event('newest-stop',16,'note',encodeStopChange(3,{op:'update',id:'base-3-3',patch:{note:'Newest stop note'}}));
  const full=[...first,laterStop,laterDay];
  assert.equal(aiBatchHistory(full)[0].accepted,true);assert.equal(projectedDays(full)[1].title,'Newest day');
  assert.equal(allTripStops(full).find(item=>item.id==='base-3-3')?.note,'Newest stop note');
  assert.deepEqual(projectedDays(full),projectedDays(full.slice().reverse()));
  assert.deepEqual(allTripStops(full),allTripStops(full.slice().reverse()));
});

test('expense and checklist mutations use the same LWW replay as itinerary changes',()=>{
  const expense=event('seed-expense',1,'expense',{description:'Lunch',amount:10,category:'Food'});
  const checklist=event('seed-hat',1,'checklist',{list:'packing',item:'Hat',done:false,itemId:'seed-hat',action:'add'});
  const server=plan([expense,checklist],[
    {name:'update_or_remove_expense',args:{expenseId:expense.id,action:'update',updates:{amountAud:20}}},
    {name:'manage_checklist',args:{action:'toggle',listType:'packing',itemText:'Hat',itemId:'seed-hat'}},
  ],'Update expense and check the checklist','costs-batch',10);
  const oldExpense=event('old-expense-edit',5,'note',encodeEntryChange(1,{op:'update',id:expense.id,patch:{amount:15,category:'Travel'}}));
  const oldChecklist=event('old-checklist-edit',6,'checklist',{list:'packing',item:'Hat',done:false,itemId:'seed-hat',action:'toggle'});
  const history=[server.event,oldExpense,checklist,oldChecklist,expense];
  assert.equal(aiBatchHistory(history)[0].accepted,true);
  assert.equal(visibleExpenses(history)[0].data.amount,20);assert.equal(visibleExpenses(history)[0].data.category,'Travel');
  assert.equal(checklistItems(history)[0].done,true);
  const newerExpense=event('new-expense-edit',15,'note',encodeEntryChange(1,{op:'update',id:expense.id,patch:{amount:25}}));
  const newerChecklist=event('new-checklist-edit',16,'checklist',{list:'packing',item:'Hat',done:false,itemId:'seed-hat',action:'toggle'});
  assert.equal(visibleExpenses([...history,newerExpense])[0].data.amount,25);
  assert.equal(checklistItems([...history,newerChecklist])[0].done,false);
});

test('equal timestamps use parent ID and preserve the child order without interleaving',()=>{
  const seed=event('seed-list',1,'checklist',{list:'packing',item:'Hat',done:false,itemId:'seed-list',action:'add'});
  const grouped=plan([seed],[
    {name:'update_itinerary_stop',args:{stopId:'base-3-3',notes:'First in batch'}},
    {name:'update_itinerary_stop',args:{stopId:'base-3-3',notes:'Second in batch'}},
    {name:'manage_checklist',args:{action:'toggle',listType:'packing',itemText:'Hat',itemId:'seed-list'}},
    {name:'manage_checklist',args:{action:'toggle',listType:'packing',itemText:'Hat',itemId:'seed-list'}},
  ],'Update the stop and check the checklist','aaaaa',10);
  const stop=event('aaaaa-00x',10,'note',encodeStopChange(3,{op:'update',id:'base-3-3',patch:{note:'Later parent wins'}}));
  const checklist=event('aaaaa-02x',10,'checklist',{list:'packing',item:'Hat',done:true,itemId:'seed-list',action:'toggle'});
  const events=[checklist,grouped.event,seed,stop];
  assert.equal(aiBatchHistory(events)[0].accepted,true);
  assert.equal(allTripStops(events).find(item=>item.id==='base-3-3')?.note,'Later parent wins');
  assert.equal(checklistItems(events).find(item=>item.id==='seed-list')?.done,true);
  const earlierParent=event('00000',10,'note',encodeStopChange(3,{op:'update',id:'base-3-3',patch:{note:'Earlier parent loses'}}));
  assert.equal(allTripStops([...events,earlierParent]).find(item=>item.id==='base-3-3')?.note,'Later parent wins');
});

test('multi-field restore and redo replay atomically around a late intervening offline edit',()=>{
  const original=plan([],[
    {name:'update_itinerary_stop',args:{stopId:'base-3-3',notes:'Batch note'}},
    {name:'update_day_summary',args:{dayNumber:2,title:'Batch day'}},
  ],'Update the stop and update the day','original-batch',10);
  const undo=undoAgguBatch([original.event],original.event.id,'Family');
  const between=event('late-offline-stop',20,'note',encodeStopChange(3,{op:'update',id:'base-3-3',patch:{note:'Intervening note',time:'08:30'}}));
  const merged=[undo.event,between,original.event];
  assert.ok(aiBatchHistory(merged).every(item=>item.accepted));
  const restored=allTripStops(merged).find(item=>item.id==='base-3-3')!;
  assert.equal(restored.note,allTripStops([]).find(item=>item.id==='base-3-3')!.note);
  assert.equal(restored.time,'08:30','undo must not erase an unrelated intermediate field');
  assert.equal(projectedDays(merged)[1].title,days[1].title);
  const redo=undoAgguBatch(merged,undo.event.id,'Family');
  const redone=[...merged,redo.event];
  assert.ok(aiBatchHistory(redone).every(item=>item.accepted));
  const redoneStop=allTripStops(redone).find(item=>item.id==='base-3-3')!;
  assert.equal(redoneStop.note,'Intervening note','redo restores the actual state immediately before the undo');
  assert.equal(redoneStop.time,'08:30');assert.equal(projectedDays(redone)[1].title,'Batch day');
  const newer:TripEvent={id:'newest-after-redo',kind:'note',createdAt:new Date(Date.parse(redo.event.createdAt)+1).toISOString(),data:encodeStopChange(3,{op:'update',id:'base-3-3',patch:{note:'Latest note'}})};
  assert.equal(allTripStops([...redone,newer]).find(item=>item.id==='base-3-3')?.note,'Latest note');
});

test('a dependent batch waits as a whole for missing records and accepts once they arrive',()=>{
  const add=plan([],[{name:'add_itinerary_stop',args:{dayNumber:2,title:'Dependency stop'}}],'Add a stop','first-batch',1);
  const id=add.batch.changes[0].id;
  const dependent=plan([add.event],[
    {name:'update_itinerary_stop',args:{stopId:id,notes:'Updated stop'}},
    {name:'update_day_summary',args:{dayNumber:2,title:'Dependent day'}},
  ],'Update the stop and update the day','second-batch',10);
  assert.equal(aiBatchHistory([dependent.event])[0].accepted,false);
  assert.equal(projectedDays([dependent.event])[1].title,days[1].title,'no partial day change');
  const merged=[dependent.event,add.event];
  assert.ok(aiBatchHistory(merged).every(item=>item.accepted));
  assert.equal(allTripStops(merged).find(item=>item.id===id)?.note,'Updated stop');
  assert.equal(projectedDays(merged)[1].title,'Dependent day');
  assert.notEqual(historyFingerprint(merged),historyFingerprint([dependent.event]));
});

test('malformed envelopes and tampered restore children never partially apply',()=>{
  const original=plan([],[
    {name:'update_itinerary_stop',args:{stopId:'base-3-3',notes:'Kept note'}},
    {name:'update_day_summary',args:{dayNumber:2,title:'Kept day'}},
  ],'Update the stop and update the day','safe-batch',10);
  const undo=undoAgguBatch([original.event],original.event.id,'Family');
  const altered=structuredClone(undo.batch);
  const dayChild=altered.changes.find(child=>child.data.target==='__trip_day_summary_v1__');
  assert.ok(dayChild);dayChild.data=encodeDaySummary(2,{title:'Tampered restore'});
  const tampered={...undo.event,data:encodeAgguBatch(altered)};
  assert.equal(safeSharedEvent(tampered),true,'shape alone is not sufficient for a restore');
  assert.equal(aiBatchHistory([original.event,tampered]).at(-1)?.accepted,false);
  assert.equal(projectedDays([original.event,tampered])[1].title,'Kept day');
  assert.equal(allTripStops([original.event,tampered]).find(item=>item.id==='base-3-3')?.note,'Kept note');
  const invalid=structuredClone(original.batch);invalid.changes[0].id='not-the-bound-child';
  const bad={...original.event,data:encodeAgguBatch(invalid)};
  assert.equal(safeSharedEvent(bad),false);assert.equal(aiBatchHistory([bad]).length,0);
  assert.equal(projectedDays([bad])[1].title,days[1].title);
});
