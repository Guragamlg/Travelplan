import test from 'node:test';
import assert from 'node:assert/strict';
import {days} from '../src/lib/trip';
import {allTripStops,assertStopRevision,placesForDay,visibleDayNotes,visibleExpenses} from '../src/lib/trip-events';
import {DAY_NOTE_TARGET,encodeEntryChange,encodeStopChange} from '../src/lib/trip-mutations';
import {prepareAgguAction} from '../src/lib/aggu-actions';
import {parseAgguTool} from '../src/lib/aggu-schema';
import {safeSharedEvent} from '../src/lib/validate-shared-event';
import {mergeEvents,type TripEvent} from '../src/lib/storage';
import {calendarText,createTripPDF} from '../src/lib/documents';
const event=(id:string,kind:TripEvent['kind'],data:TripEvent['data'],second:number):TripEvent=>({id,kind,data,createdAt:`2026-12-01T00:00:${String(second).padStart(2,'0')}.000Z`});
const change=(id:string,op:Parameters<typeof encodeStopChange>[1],second:number)=>event(id,'note',encodeStopChange(1,op),second);

test('stable IDs support move, edit, delete and undo consistently across replicas and PDF',()=>{
  const add=event('place-new-one','place',{day:1,name:'Family detour',note:'Bring water',free:false,lat:-27.5,lon:153.1,time:'09:30',estimatedCostAud:4.5},1);
  const update=change('edit-one',{op:'update',id:add.id,patch:{name:'New detour',note:'Meet here',day:3}},2);
  const remove=change('delete-one',{op:'delete',id:'base-1-0'},3);
  const beforeUndo=[add,update,remove];
  assert.ok(beforeUndo.every(safeSharedEvent));
  assert.equal(placesForDay(days[0],beforeUndo).some(s=>s.id==='base-1-0'),false);
  assert.equal(placesForDay(days[2],beforeUndo).find(s=>s.id===add.id)?.name,'New detour');
  const pdf=createTripPDF(beforeUndo).output();assert.ok(pdf.includes('New detour'));assert.ok(pdf.includes('09:30'));assert.ok(pdf.includes('Estimate: A$4.50'));
  const undo=change('undo-delete',{op:'undo',id:'base-1-0',of:remove.id},4);
  const history=[...beforeUndo,undo];
  assert.equal(placesForDay(days[0],history).find(s=>s.id==='base-1-0')?.name,'Brisbane Airport (BNE)');
  assert.deepEqual(allTripStops(mergeEvents([],history)),allTripStops(mergeEvents([],history.slice().reverse())));
});

test('undo restores long legacy notes and will not erase a newer edit',()=>{
  const long='a'.repeat(490);
  const add=event('place-long-one','place',{day:1,name:'Same name',note:long,free:false},1);
  const edit=change('edit-long-one',{op:'update',id:add.id,patch:{note:'Short'}},2);
  const undo=change('undo-long-one',{op:'undo',id:add.id,of:edit.id},3);
  assert.equal(allTripStops([add,edit,undo]).find(s=>s.id===add.id)?.note,long);
  const other=change('other-edit-one',{op:'update',id:add.id,patch:{note:'Newer edit'}},3);
  const lateUndo=change('late-undo-one',{op:'undo',id:add.id,of:edit.id},4);
  assert.equal(allTripStops([add,edit,other,lateUndo]).find(s=>s.id===add.id)?.note,'Newer edit');
});

test('stale observed revisions cannot overwrite a newer note, move or removal',async()=>{
  const {encodeStopNote}=await import('../src/lib/trip-mutations');
  const add=event('place-guard-one','place',{day:1,name:'Lookout',note:'Original',free:false},1);
  const note=event('note-guard-one','note',encodeStopNote(1,add.id,'Changed elsewhere'),2);
  const moved=change('move-guard-one',{op:'update',id:add.id,patch:{day:2}},3);
  const removed=change('delete-guard-one',{op:'delete',id:add.id},4);
  assert.doesNotThrow(()=>assertStopRevision([add],add.id,add.id));
  assert.throws(()=>assertStopRevision([add,note],add.id,add.id),/changed while you were editing/);
  assert.throws(()=>assertStopRevision([add,note,moved],add.id,note.id),/changed while you were editing/);
  assert.throws(()=>assertStopRevision([add,note,moved,removed],add.id,removed.id),/changed while you were editing/);
  assert.doesNotThrow(()=>assertStopRevision([add,note,moved,removed],add.id,removed.id,true));
});

test('shared expense and day note are projected, exported and compensatable without private data',()=>{
  const expense=event('expense-one','expense',{description:'Coffee',amount:4.5,category:'Food',day:2},1);
  const note=event('day-note-one','note',{day:2,target:DAY_NOTE_TARGET,note:'Bring a picnic'},2);
  const remove=event('remove-note-one','note',encodeEntryChange(2,{op:'delete',id:note.id}),3);
  assert.ok([expense,note,remove].every(safeSharedEvent));
  assert.equal(visibleExpenses([expense,note]).length,1);assert.equal(visibleDayNotes([expense,note],2).length,1);
  assert.equal(visibleDayNotes([expense,note,remove],2).length,0);
  assert.match(createTripPDF([expense,note]).output(),/Recorded shared spending: A\$4\.50/);
  assert.match(createTripPDF([expense,note]).output(),/SHARED NOTE: Bring a picnic/);
});

test('review plans resolve exact IDs, mark core anchors, and reject malformed changes',()=>{
  const call=parseAgguTool('remove_itinerary_stop',{stopId:'base-1-0'});assert.ok(call);
  const plan=prepareAgguAction(call,[]);assert.equal(plan.core,true);assert.equal(plan.expectedRevision,'base-1-0');
  assert.match(plan.rows[0].before!,/Brisbane Airport/);
  const unknown=parseAgguTool('remove_itinerary_stop',{stopId:'missing-123'});assert.ok(unknown);
  assert.throws(()=>prepareAgguAction(unknown,[]),/no longer/);
  assert.equal(parseAgguTool('add_expense_or_note',{title:'Coffee',dayNumber:2,amountAud:0}),null);
  assert.equal(safeSharedEvent(event('invalid-op','note',{day:1,target:'__trip_stop_v1__',note:'{"op":"delete","id":"!!"}'},1)),false);
});

test('calendar uses projected stop list',()=>{
  const remove=change('delete-calendar',{op:'delete',id:'base-1-0'},1);
  const ics=calendarText({...days[0],places:placesForDay(days[0],[remove])});assert.ok(!ics.includes('Brisbane Airport'));
});

test('the detailed map follows saved pins and day moves without pretending to route roads',async()=>{
  const {tripMapData}=await import('../src/lib/trip-map');
  const add=event('map-stop-one','place',{day:1,name:'Family lookout',note:'Pause',free:true,lat:-27.5,lon:153.1},1);
  const move=change('map-move-one',{op:'update',id:add.id,patch:{day:3}},2);
  const remove=change('map-remove-one',{op:'delete',id:add.id},3);
  const first=tripMapData(allTripStops([add])),second=tripMapData(allTripStops([add,move])),third=tripMapData(allTripStops([add,move,remove]));
  assert.equal(first.stops.features.find(f=>f.properties.id===add.id)?.properties.day,1);
  assert.equal(second.stops.features.find(f=>f.properties.id===add.id)?.properties.day,3);
  assert.equal(third.stops.features.some(f=>f.properties.id===add.id),false);
  assert.notDeepEqual(first.line,second.line);assert.ok(first.days.features.length>0);
});
test('rental return remains on day 21 and a removed anchor is flagged in the PDF',()=>{
  const remove=change('remove-rental',{op:'delete',id:'base-6-0'},1);
  assert.equal(placesForDay(days[20],[]).find(stop=>stop.id==='base-6-0')?.day,21);
  const projected={...days[20],places:placesForDay(days[20],[remove])};
  assert.equal(calendarText(projected).split('BEGIN:VEVENT').length-1,1);
  assert.ok(!calendarText(projected).includes('Hertz Ipswich Downtown:'));
  assert.match(createTripPDF([remove]).output(),/original rental-return stop was moved or removed/);
});
test('new stop notes use a stable ID and do not edit another same-name stop',async()=>{
  const {encodeStopNote}=await import('../src/lib/trip-mutations');
  const a=event('place-same-a','place',{day:1,name:'Twins',note:'A',free:false},1);
  const b=event('place-same-b','place',{day:1,name:'Twins',note:'B',free:false},2);
  const note=event('note-same-a','note',encodeStopNote(1,a.id,'Only A'),3);
  assert.ok(safeSharedEvent(note));const projected=allTripStops([a,b,note]);
  assert.equal(projected.find(s=>s.id===a.id)?.note,'Only A');assert.equal(projected.find(s=>s.id===b.id)?.note,'B');
});
