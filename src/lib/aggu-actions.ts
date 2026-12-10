import type { AgguToolCall } from './aggu-schema';
import type { TripEvent } from './storage';
import { allTripStops, type TripStop } from './trip-events';
import { DAY_NOTE_TARGET, encodeStopChange, type StopChange, type StopPatch } from './trip-mutations';
import { attractionsByName, linkedAttractionStops, optionalAttractionNote } from './attraction-guide';
import { mayContainPrivateLogistics, privateAccommodationName } from './logistics-privacy';

type Row={label:string;before?:string;after:string};
export type ActionPlan={
  kind:'place'|'stop-change'|'expense'|'day-note';
  day:number; title:string; rows:Row[]; data:TripEvent['data'];
  targetId?:string; expectedRevision?:string; core:boolean;
};
const display=(value:unknown)=>value===undefined||value===null||value===''?'Not set':String(value);
const labels:Record<keyof StopPatch,string>={day:'Day',name:'Name',note:'Note',kind:'Category',time:'Time',address:'Address',lat:'Latitude',lon:'Longitude',estimatedCostAud:'Estimated cost (AUD)',order:'Sequence',completed:'Completed',coordinatesApproximate:'Approximate pin'};
function currentValue(stop:TripStop,key:keyof StopPatch):string|number|boolean|null|undefined {
  if(key==='lat')return stop.coordinates?.[0]??null;
  if(key==='lon')return stop.coordinates?.[1]??null;
  if(key==='estimatedCostAud')return stop.estimatedCostAud??null;
  if(key==='time')return stop.time||'';
  if(key==='address')return stop.address||'';
  return stop[key];
}
function stopPlan(stop:TripStop,change:StopChange):ActionPlan {
  let rows:Row[];
  if(change.op==='delete'){
    rows=[{label:'Stop',before:stop.name,after:'Removed from the plan'},{label:'Day',before:`Day ${stop.day}`,after:'—'}];
  }else if(change.op==='update'){
    rows=[];
    for(const [field,value] of Object.entries(change.patch) as [keyof StopPatch,string|number|boolean|null][]) {
      const before=currentValue(stop,field);
      rows.push({label:labels[field],before:display(before),after:display(value)});
    }
  }else throw new Error('Unexpected action.');
  return {kind:'stop-change',day:stop.day,title:change.op==='delete'?'Remove stop':change.patch.day!==undefined?'Move or update stop':'Update stop',rows,
    data:encodeStopChange(stop.day,change),targetId:stop.id,expectedRevision:stop.revision,
    core:stop.core&&(change.op==='delete'||(change.op==='update'&&(change.patch.day!==undefined||change.patch.order!==undefined)))};
}
/** Construct a reviewable plan from a schema-checked call and the current projection.
 * No side effect is performed here. */
export function prepareAgguAction(call:AgguToolCall,events:TripEvent[]):ActionPlan{
  if(call.name==='search_nearby_for_dad')throw new Error('Search is not an itinerary change.');
  if(call.name==='add_itinerary_stop'){
    // An omitted `free` is already interpreted as false. Leaving it out keeps a
    // fully detailed stop plus its reviewed photo and licence within the 15-field sync cap.
    const a=call.args,candidates=attractionsByName(a.title),stops=allTripStops(events);
    if((privateAccommodationName(a.title)&&(a.address||a.coordinates))||(a.notes&&mayContainPrivateLogistics(a.notes))||mayContainPrivateLogistics(a.title))throw new Error('Keep exact accommodation locations, host notes and booking references on this device in Family.');
    for(const candidate of candidates){
      const linked=linkedAttractionStops(candidate,stops);
      if(linked.length)throw new Error(`A related ${candidate.name} stop is already on day ${linked[0].day}. Open it or ask to move it instead of adding a duplicate.`);
    }
    if(candidates.length>1)throw new Error(`That name matches more than one attraction. Specify ${candidates.map(item=>item.name).join(' or ')} instead.`);
    const attraction=candidates[0];
    const note=attraction?optionalAttractionNote(a.notes||'Check dates, travel time and tickets.'):a.notes||'Family-added stop.';
    const data:TripEvent['data']={day:a.dayNumber,name:attraction?.name||a.title,note,category:a.category||'sight'};
    if(attraction)data.attractionId=attraction.id;
    if(a.time)data.time=a.time;if(a.address)data.address=a.address;
    const point=a.coordinates||(attraction?.coordinates?{lat:attraction.coordinates[0],lon:attraction.coordinates[1]}:undefined);
    if(point){if(attraction){data.optionLat=point.lat;data.optionLon=point.lon;}else{data.lat=point.lat;data.lon=point.lon;}}
    if(a.estimatedCostAud!==undefined)data.estimatedCostAud=a.estimatedCostAud;
    const rows:Row[]=[{label:'Day',after:`Day ${a.dayNumber}`},{label:'Stop',after:attraction?.name||a.title},{label:'Category',after:a.category||'sight'}];
    if(attraction)rows.push({label:'Planning status',after:'Optional attraction · not a reservation'});
    if(a.time)rows.push({label:'Time',after:a.time});if(a.notes||attraction)rows.push({label:'Note',after:note});if(a.address)rows.push({label:'Address',after:a.address});
    if(point)rows.push({label:'Map pin',after:`${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}${attraction&&!a.coordinates?' · approximate guide location':''}`});
    if(a.estimatedCostAud!==undefined)rows.push({label:'Estimated cost',after:`A$${a.estimatedCostAud.toFixed(2)}`});
    return {kind:'place',day:a.dayNumber,title:'Add a stop',rows,data,core:false};
  }
  if(call.name==='add_expense_or_note'){
    const a=call.args;
    if(a.amountAud!==undefined){
      const amount=Math.round(a.amountAud*100)/100,category=a.category||'Other';
      return {kind:'expense',day:a.dayNumber,title:'Add an expense',rows:[{label:'Description',after:a.title},{label:'Amount',after:`A$${amount.toFixed(2)}`},{label:'Category',after:category},{label:'Day',after:`Day ${a.dayNumber}`}],data:{description:a.title,amount,category,day:a.dayNumber},core:false};
    }
    return {kind:'day-note',day:a.dayNumber,title:'Add a shared day note',rows:[{label:'Day',after:`Day ${a.dayNumber}`},{label:'Note',after:a.title}],data:{day:a.dayNumber,target:DAY_NOTE_TARGET,note:a.title},core:false};
  }
  if(call.name!=='remove_itinerary_stop'&&call.name!=='move_stop_to_day'&&call.name!=='move_or_reorder_stop'&&call.name!=='update_itinerary_stop')throw new Error('Use the batch planner for that change.');
  const stop=allTripStops(events).find(item=>item.id===call.args.stopId);
  if(!stop||stop.deleted)throw new Error('That stop is no longer on the plan. Ask again with its current name and day.');
  if(call.name==='remove_itinerary_stop')return stopPlan(stop,{op:'delete',id:stop.id});
  if(call.name==='move_stop_to_day'||call.name==='move_or_reorder_stop'){
    if(stop.day===call.args.targetDayNumber&&!(call.name==='move_or_reorder_stop'&&call.args.targetIndex!==undefined))throw new Error('That stop is already on this day.');
    return stopPlan(stop,{op:'update',id:stop.id,patch:{day:call.args.targetDayNumber,...(call.name==='move_or_reorder_stop'&&call.args.targetIndex!==undefined?{order:call.args.targetIndex}:{})}});
  }
  const patch:StopPatch={...call.args.updates,...(call.args.title!==undefined?{name:call.args.title}:{}),...(call.args.category!==undefined?{kind:call.args.category}:{}),...(call.args.timeSlot!==undefined?{time:call.args.timeSlot}:{}),...(call.args.address!==undefined?{address:call.args.address}:{}),...(call.args.notes!==undefined?{note:call.args.notes}:{}),...(call.args.estimatedCostAud!==undefined?{estimatedCostAud:call.args.estimatedCostAud}:{}),...(call.args.completed!==undefined?{completed:call.args.completed}:{})};
  if((privateAccommodationName(patch.name||stop.name)&&(patch.address||typeof patch.lat==='number'||typeof patch.lon==='number'))||(patch.note&&mayContainPrivateLogistics(patch.note))||(patch.name&&mayContainPrivateLogistics(patch.name)))throw new Error('Keep exact accommodation locations, host notes and booking references on this device in Family.');
  // An address change must not leave a stale pin representing the previous place.
  if(patch.address!==undefined&&patch.lat===undefined&&stop.coordinates){patch.lat=null;patch.lon=null;}
  return stopPlan(stop,{op:'update',id:stop.id,patch});
}
