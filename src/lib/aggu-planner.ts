import { parseAgguTool, toolMatchesUserIntent, type AgguToolCall, type AgguToolName } from './aggu-schema';
import { encodeAgguBatch, historyFingerprint, type AgguBatch, type BatchRow, type BatchTemplate } from './aggu-batch';
import { aiBatchHistory, allTripStops, stopsForDay, visibleExpenses, type TripStop } from './trip-events';
import { checklistItems } from './checklists';
import { projectedDays, projectedLogistics } from './trip-dynamic';
import { encodeDaySummary, encodeLogistics, parseDaySummary, parseLogistics, type DaySummaryPatch, type LogisticsPatch } from './trip-dynamic-schema';
import { DAY_NOTE_TARGET, encodeEntryChange, encodeStopChange, parseEntryChange, parseStopChange, type StopPatch } from './trip-mutations';
import { attractionById, attractionsByName, linkedAttractionStops } from './attraction-guide';
import { isAustralianPoint } from './australian-coordinates';
import { mayContainPrivateCredentials, mayContainPrivateLogistics, privateAccommodationName, privateLogisticsRequest } from './logistics-privacy';
import { makeEvent, type EventKind, type TripEvent } from './storage';
import { safeNestedSharedEvent, safeSharedEvent } from './validate-shared-event';
import { photoAlreadyUsed, photoEventFields } from './place-photo-client';
import type { ResolvedPlacePhoto } from './place-photos';

const MAX_CALLS=12;
const labels:Record<AgguToolName,string>={
  add_itinerary_stop:'Add a stop',update_itinerary_stop:'Update stop',remove_itinerary_stop:'Remove stop',
  move_stop_to_day:'Move or update stop',move_or_reorder_stop:'Move or reorder stop',update_day_summary:'Update day summary',
  swap_days:'Swap days',replace_day_plan:'Replace day plan',add_attraction_to_day:'Add an attraction',
  update_trip_logistics:'Update trip logistics',add_expense:'Add an expense',update_or_remove_expense:'Update an expense',
  manage_checklist:'Update checklist',post_family_note:'Post family note',inspect_trip_state:'Inspect trip',
  add_expense_or_note:'Add expense or note',search_nearby_for_dad:'Search nearby',
};
const shown=(value:unknown)=>value===undefined||value===null||value===''?'Not set':typeof value==='boolean'?(value?'Yes':'No'):String(value);
const stopLabels:Record<keyof StopPatch,string>={day:'Day',name:'Name',note:'Note',kind:'Category',time:'Time',address:'Address',lat:'Latitude',lon:'Longitude',estimatedCostAud:'Estimated cost (AUD)',order:'Sequence',completed:'Completed',coordinatesApproximate:'Approximate pin'};
const proposalReferences=new Set(['stopId','expenseId','itemId','catalogId']);
function hasPrivateProposalText(value:unknown):boolean {
  if(typeof value==='string')return mayContainPrivateLogistics(value);
  if(Array.isArray(value))return value.some(hasPrivateProposalText);
  // Public street addresses are permitted after the stop name is checked, but
  // credentials never are. Record IDs are opaque references that must resolve
  // to an existing record or catalogue entry before they affect a proposal.
  return Boolean(value&&typeof value==='object'&&Object.entries(value).some(([key,item])=>
    key==='address'?typeof item==='string'&&mayContainPrivateCredentials(item):!proposalReferences.has(key)&&hasPrivateProposalText(item)));
}
function stopValue(stop:TripStop,key:keyof StopPatch):unknown {
  if(key==='lat')return stop.coordinates?.[0]??null;
  if(key==='lon')return stop.coordinates?.[1]??null;
  return stop[key];
}
function row(label:string,before:unknown,after:unknown):BatchRow{return {label:label.slice(0,120),before:shown(before).slice(0,500),after:shown(after).slice(0,500)};}
function calendarWarnings(warnings:Set<string>,day:number){
  if(day>=11&&day<=13)warnings.add('Christmas and Boxing Day closures or reduced hours may affect this plan. Confirm with each venue.');
  if(day===6||day===11)warnings.add('Queensland and NSW are in different time zones during the trip. Check local arrival and departure times.');
  if(day>=11&&day<=21)warnings.add('NSW holiday double-demerit periods may apply; check official dates and drive safely.');
}
export type PlanOptions={events:TripEvent[];calls:AgguToolCall[];userMessage:string;author:string;parentId?:string;now?:Date;
  /** User-reviewed photos keyed by the index of their add-stop call. */
  photos?:Readonly<Record<number,ResolvedPlacePhoto>>};

/** Construct a whole transaction in memory. No storage or network side effects
 * occur until the user confirms the resulting envelope. Every tool is parsed
 * again on the client and each child is checked using the shared-event rules. */
export function planAgguBatch({events,calls,userMessage,author,parentId,now,photos={}}:PlanOptions):{event:TripEvent;batch:AgguBatch}{
  if(!calls.length||calls.length>MAX_CALLS)throw new Error(`A proposal must contain 1–${MAX_CALLS} operations.`);
  if(privateLogisticsRequest(userMessage))throw new Error('Keep private logistics details on this device in Family.');
  const checked=calls.map(call=>parseAgguTool(call.name,call.args));
  if(checked.some(call=>!call)||!checked.every(call=>call&&toolMatchesUserIntent(call,userMessage)))throw new Error('The proposed actions are invalid or do not match the request. No changes were made.');
  if(checked.some(call=>call&&hasPrivateProposalText(call.args)))throw new Error('Keep exact accommodation addresses, host notes and booking references on this device in Family. Never enter card numbers or security codes here.');
  if(Object.keys(photos).some(key=>!/^\d+$/.test(key)||checked[Number(key)]?.name!=='add_itinerary_stop'))throw new Error('A reviewed photo does not match an added stop.');
  const latest=events.reduce((max,event)=>Math.max(max,Date.parse(event.createdAt)||0),0),clock=(now||new Date()).getTime();
  if(!Number.isFinite(clock)||latest>clock+300000)throw new Error('A trip update is dated in the future. Check the device clock before saving.');
  const parent=parentId?{id:parentId,kind:'note' as const,createdAt:new Date(Math.max(clock,latest+1)).toISOString(),data:{day:1,target:'__preview__',note:''}}:
    makeEvent('note',{day:1,target:'__preview__',note:''},latest);
  if(parent.id.length>97||!/^[A-Za-z0-9_-]{5,97}$/.test(parent.id))throw new Error('Unable to create a safe transaction ID.');
  const changes:TripEvent[]=[],inverse:BatchTemplate[]=[],rows:BatchRow[]=[],warnings=new Set<string>(),touched=new Set<string>(),notify:string[]=[];
  const stopChanges=new Map<string,{day:number;first:string;last:string}>(),newStops=new Set<string>();
  let requiresConfirmation=false;
  const working=()=>[...events,...changes];
  const childId=()=>`${parent.id}-${String(changes.length).padStart(2,'0')}`;
  const add=(kind:EventKind,data:TripEvent['data'],undo?:BatchTemplate)=>{
    if(changes.length>=80)throw new Error('This proposal is too large for one atomic change. Split it into smaller requests.');
    const event:TripEvent={id:childId(),kind,createdAt:parent.createdAt,data};
    if(!safeNestedSharedEvent(event))throw new Error('A proposed update failed validation. No changes were made.');
    changes.push(event);if(undo)inverse.unshift(undo);return event;
  };
  const stopChange=(stop:TripStop,change:Parameters<typeof encodeStopChange>[1])=>{
    if(stop.core){requiresConfirmation=true;warnings.add('A core arrival, rental or departure anchor is affected. Planner edits do not change real bookings.');}
    calendarWarnings(warnings,stop.day);
    const event=add('note',encodeStopChange(stop.day,change));touched.add(`stop:${stop.id}`);
    if(!newStops.has(stop.id)){const previous=stopChanges.get(stop.id);stopChanges.set(stop.id,{day:previous?.day??stop.day,first:previous?.first??event.id,last:event.id});}
  };
  const updateStop=(stop:TripStop,patch:StopPatch)=>{
    const privateLodging=privateAccommodationName(patch.name||stop.name);
    if((privateLodging&&(patch.address||typeof patch.lat==='number'||typeof patch.lon==='number'))||(patch.note&&mayContainPrivateLogistics(patch.note))||(patch.name&&mayContainPrivateLogistics(patch.name)))throw new Error('Keep exact accommodation locations and private details on this device in Family.');
    const actual=Object.fromEntries(Object.entries(patch).filter(([key,value])=>JSON.stringify(stopValue(stop,key as keyof StopPatch))!==JSON.stringify(value))) as StopPatch;
    // A day move resets order in the projection, so explicitly carry it when
    // swapping plans even if its numeric value has not changed.
    if(patch.day!==undefined&&patch.day!==stop.day&&patch.order!==undefined)actual.order=patch.order;
    if(!Object.keys(actual).length)return;
    for(const [key,value] of Object.entries(actual))if(JSON.stringify(stopValue(stop,key as keyof StopPatch))!==JSON.stringify(value))rows.push(row(`${stop.name} · ${stopLabels[key as keyof StopPatch]}`,stopValue(stop,key as keyof StopPatch),value));
    if((actual.name!==undefined&&actual.name!==stop.name)||(actual.address!==undefined&&actual.address!==stop.address)){
      if(stop.coordinates&&actual.lat===undefined)rows.push(row(`${stop.name} · Map pin`,stop.coordinates.join(', '),'Cleared until verified'));
      rows.push(row(`${stop.name} · Photo`,'Current image if available','Cleared until verified'));
      warnings.add('A changed location needs its map pin and photo checked again.');
    }
    if(actual.lat!==undefined&&actual.lat!==null&&!isAustralianPoint(actual.lat,actual.lon))throw new Error('Coordinates must be within the Australia bounding box.');
    stopChange(stop,{op:'update',id:stop.id,patch:actual});if(actual.day!==undefined)calendarWarnings(warnings,actual.day);
  };
  const deleteStop=(stop:TripStop)=>{requiresConfirmation=true;rows.push(row(`${stop.name} · Stop`,`Day ${stop.day}`,'Removed from plan'));stopChange(stop,{op:'delete',id:stop.id});};
  const reorder=(items:TripStop[])=>{items.forEach((item,index)=>{const current=allTripStops(working()).find(value=>value.id===item.id&&!value.deleted);if(current&&current.order!==index)updateStop(current,{order:index});});};
  const addStop=(day:number,input:{title:string;category?:string;timeSlot?:string;address?:string;notes?:string;estimatedCostAud?:number},point?:{lat:number;lon:number},catalogId?:string,photo?:ResolvedPlacePhoto)=>{
    if((privateAccommodationName(input.title)&&(input.address||point))||mayContainPrivateLogistics(input.title)||(input.notes&&mayContainPrivateLogistics(input.notes)))throw new Error('Keep exact accommodation locations and private details on this device in Family.');
    if(point&&!isAustralianPoint(point.lat,point.lon))throw new Error('Coordinates must be within the Australia bounding box.');
    const existingStops=allTripStops(working());
    if(photo&&(catalogId||photoAlreadyUsed(photo,existingStops)))throw new Error('That photo is already used or belongs to a catalogue stop. Review the suggested image again.');
    const existing=stopsForDay(existingStops,day),order=existing.length?Math.max(...existing.map(stop=>stop.order))+1:0,id=childId();
    const data:TripEvent['data']={day,name:input.title.trim(),note:input.notes||'Family-added stop.',category:input.category||'sight',order,
      ...(input.timeSlot?{time:input.timeSlot}:{}),...(input.address?{address:input.address}:{}),
      ...(input.estimatedCostAud!==undefined?{estimatedCostAud:input.estimatedCostAud}:{}),
      ...(catalogId?{attractionId:catalogId,scheduled:true}:{}),
      ...(point?(catalogId?{optionLat:point.lat,optionLon:point.lon}:{lat:point.lat,lon:point.lon}):{}),
      ...(photo?photoEventFields(photo):{})};
    add('place',data,{kind:'note',data:encodeStopChange(day,{op:'delete',id})});newStops.add(id);touched.add(`stop:${id}`);
    rows.push(row(`${input.title} · Stop`,'Not planned',`Day ${day}${input.timeSlot?` · ${input.timeSlot}`:''}`));
    rows.push(row(`${input.title} · Category`,'Not set',input.category||'sight'));
    if(input.notes)rows.push(row(`${input.title} · Note`,'Not set',input.notes));
    if(input.address)rows.push(row(`${input.title} · Public venue address`,'Not set',input.address));
    if(input.estimatedCostAud!==undefined)rows.push(row(`${input.title} · Estimated cost`,'Not set',`A$${input.estimatedCostAud.toFixed(2)}`));
    if(point)rows.push(row(`${input.title} · Map pin`,'Not set',`${point.lat}, ${point.lon} · verify before travel`));
    if(photo)rows.push(row(`${input.title} · Photo`,'Not set',`${photo.credit} · ${photo.license}`));
    calendarWarnings(warnings,day);
    if(!point)warnings.add('New stops without a verified map point are not shown as pins. Verify locations before navigating.');
    return id;
  };
  const updateDay=(day:number,patch:DaySummaryPatch)=>{
    const value=projectedDays(working())[day-1];if(!value)throw new Error('Invalid day.');
    const before:Record<string,string>={title:value.title,region:value.location,subtitle:value.subtitle||'',notes:value.summaryNotes||'',weatherTip:value.weatherTip||'',driveWarning:value.driveWarning||''};
    const changed=Object.fromEntries(Object.entries(patch).filter(([key,next])=>next!==undefined&&before[key]!==next)) as DaySummaryPatch;
    if(!Object.keys(changed).length)return;
    const previous=Object.fromEntries(Object.keys(changed).map(key=>[key,before[key]])) as DaySummaryPatch;
    add('note',encodeDaySummary(day,changed),{kind:'note',data:encodeDaySummary(day,previous)});touched.add(`day:${day}`);
    for(const [key,next] of Object.entries(changed))rows.push(row(`Day ${day} · ${key}`,before[key],next));
    if(changed.region!==undefined)warnings.add('A changed day area has no verified centre or time zone. Weather and nearby searches will not use the old centre.');
    calendarWarnings(warnings,day);
  };
  const expense=(input:{title:string;amountAud:number;category:string;dayNumber?:number;paidBy?:string;cardUsed?:string;notes?:string;planned?:boolean})=>{
    const id=childId(),day=input.dayNumber||1,data:TripEvent['data']={description:input.title,amount:Math.round(input.amountAud*100)/100,category:input.category,
      ...(input.dayNumber?{day:input.dayNumber}:{}),...(input.paidBy?{paidBy:input.paidBy}:{}),...(input.cardUsed?{cardUsed:input.cardUsed}:{}),...(input.notes?{notes:input.notes}:{}),...(input.planned?{planned:true}:{})};
    add('expense',data,{kind:'note',data:encodeEntryChange(day,{op:'delete',id})});touched.add(`expense:${id}`);
    rows.push(row(`${input.title} · ${input.planned?'Ticket estimate':'Expense'}`,'Not recorded',`A$${Number(data.amount).toFixed(2)}`));
    rows.push(row(`${input.title} · Category`,'Not set',input.category));
    rows.push(row(`${input.title} · Day`,'Not set',input.dayNumber?`Day ${input.dayNumber}`:'Trip-wide'));
    if(input.paidBy)rows.push(row(`${input.title} · Payer`,'Not set',input.paidBy));
    if(input.cardUsed)rows.push(row(`${input.title} · Card label`,'Not set',input.cardUsed));
    if(input.notes)rows.push(row(`${input.title} · Notes`,'Not set',input.notes));
  };
  for(const [callIndex,call] of (checked as AgguToolCall[]).entries()){
    if(call.name==='inspect_trip_state'||call.name==='search_nearby_for_dad')throw new Error('Read-only actions cannot be included in a change proposal.');
    if(call.name==='add_itinerary_stop'){
      const a=call.args,matches=attractionsByName(a.title);
      if(matches.length>1)throw new Error('That name matches multiple attractions. Please specify which one.');
      const attraction=matches[0];if(attraction&&linkedAttractionStops(attraction,allTripStops(working())).length)throw new Error('A related attraction is already on the itinerary.');
      const point=a.coordinates||(attraction?.coordinates?{lat:attraction.coordinates[0],lon:attraction.coordinates[1]}:undefined);
      const id=addStop(a.dayNumber,{...a,title:attraction?.name||a.title,timeSlot:a.timeSlot||a.time},point,attraction?.id,photos[callIndex]);
      if(attraction)warnings.add('This is a plan, not a ticket or reservation. Check opening hours and availability.');
      if(a.insertAtIndex!==undefined){const all=stopsForDay(allTripStops(working()),a.dayNumber),item=all.find(stop=>stop.id===id)!;const rest=all.filter(stop=>stop.id!==id);rest.splice(Math.min(a.insertAtIndex,rest.length),0,item);reorder(rest);}
    }else if(call.name==='update_itinerary_stop'){
      const a=call.args,stop=allTripStops(working()).find(item=>item.id===a.stopId&&!item.deleted);if(!stop)throw new Error('A stop no longer exists. Ask again using its current name.');
      const patch:StopPatch={...a.updates,...(a.title!==undefined?{name:a.title}:{}),...(a.category!==undefined?{kind:a.category}:{}),...(a.timeSlot!==undefined?{time:a.timeSlot}:{}),...(a.address!==undefined?{address:a.address}:{}),...(a.notes!==undefined?{note:a.notes}:{}),...(a.estimatedCostAud!==undefined?{estimatedCostAud:a.estimatedCostAud}:{}),...(a.completed!==undefined?{completed:a.completed}:{})};
      updateStop(stop,patch);
    }else if(call.name==='remove_itinerary_stop'){
      const stop=allTripStops(working()).find(item=>item.id===call.args.stopId&&!item.deleted);if(!stop)throw new Error('A stop no longer exists.');deleteStop(stop);
    }else if(call.name==='move_stop_to_day'||call.name==='move_or_reorder_stop'){
      const stop=allTripStops(working()).find(item=>item.id===call.args.stopId&&!item.deleted);if(!stop)throw new Error('A stop no longer exists.');
      const target=call.args.targetDayNumber,index=call.name==='move_or_reorder_stop'?call.args.targetIndex:undefined;
      if(stop.day!==target)updateStop(stop,{day:target});else if(index===undefined)throw new Error('That stop is already on this day.');
      const rest=stopsForDay(allTripStops(working()),target).filter(item=>item.id!==stop.id),moved=allTripStops(working()).find(item=>item.id===stop.id)!;
      rest.splice(Math.min(index??rest.length,rest.length),0,moved);reorder(rest);
    }else if(call.name==='update_day_summary'){
      const {dayNumber,...patch}=call.args;updateDay(dayNumber,patch);
    }else if(call.name==='swap_days'){
      requiresConfirmation=true;warnings.add('The calendar dates stay fixed. Core anchors stay on their original days; confirm any real bookings separately.');
      const {dayNumberA:a,dayNumberB:b}=call.args,one=projectedDays(working())[a-1],two=projectedDays(working())[b-1];
      const fields=(value:typeof one)=>({title:value.title,region:value.location,subtitle:value.subtitle||'',notes:value.summaryNotes||'',weatherTip:value.weatherTip||'',driveWarning:value.driveWarning||''});
      updateDay(a,fields(two));updateDay(b,fields(one));
      for(const stop of allTripStops(working()).filter(item=>!item.deleted&&!item.core&&(item.day===a||item.day===b)))updateStop(stop,{day:stop.day===a?b:a,order:stop.order});
    }else if(call.name==='replace_day_plan'){
      requiresConfirmation=true;warnings.add('This replaces non-core stops only. Core anchors and real bookings remain unchanged.');
      const {dayNumber,newTitle,newStops}=call.args;
      for(const stop of stopsForDay(allTripStops(working()),dayNumber).filter(item=>!item.core))deleteStop(stop);
      updateDay(dayNumber,{title:newTitle});for(const stop of newStops)addStop(dayNumber,stop);
    }else if(call.name==='add_attraction_to_day'){
      const {catalogId,dayNumber,timeSlot,includeTicketBudget}=call.args,attraction=attractionById(catalogId);if(!attraction)throw new Error('That attraction is not in the Explore catalogue.');
      if(linkedAttractionStops(attraction,allTripStops(working())).length)throw new Error('A related attraction is already on the itinerary.');
      const point=attraction.coordinates?{lat:attraction.coordinates[0],lon:attraction.coordinates[1]}:undefined;
      addStop(dayNumber,{title:attraction.name,category:'activity',timeSlot,notes:'Scheduled idea · confirm hours and tickets.'},point,catalogId);
      warnings.add('The attraction is a plan, not a ticket or reservation. Confirm availability.');
      if(includeTicketBudget){if(!/\b(budget|cost|estimate|ticket|price)\b/i.test(userMessage))throw new Error('Please explicitly request a ticket budget before adding an estimate.');
        if(attraction.price.aud===undefined)throw new Error('No family ticket estimate is available for this attraction. Specify an amount separately.');
        expense({title:`${attraction.name} tickets (estimate)`,amountAud:attraction.price.aud,category:'Tickets',dayNumber,planned:true});warnings.add('Ticket estimates use the original family research scenario; they do not recalculate for headcount changes and are not purchases. Verify ages, fees and eligibility.');}
    }else if(call.name==='update_trip_logistics'){
      const before=projectedLogistics(working());
      for(const [section,partial] of Object.entries(call.args)){
        if(!partial)continue;const old=before[section as keyof typeof before] as unknown as Record<string,string|number>;
        const changed=Object.fromEntries(Object.entries(partial).filter(([key,value])=>value!==undefined&&old[key]!==value));if(!Object.keys(changed).length)continue;
        const previous=Object.fromEntries(Object.keys(changed).map(key=>[key,old[key]]));
        add('note',encodeLogistics({[section]:changed} as LogisticsPatch),{kind:'note',data:encodeLogistics({[section]:previous} as LogisticsPatch)});
        for(const [key,value] of Object.entries(changed)){touched.add(`logistics:${section}.${key}`);rows.push(row(`${section} · ${key}`,old[key],value));}
      }
      warnings.add('Shared logistics are planning details, not booking changes. Exact accommodation addresses, host notes and booking references must remain on the device.');
      if(call.args.homeBase)warnings.add('Changing the general home area does not move existing stops or update device-only addresses. Review them separately; no new map location is inferred.');
      if(call.args.rentalCar||call.args.sydneyAirbnb?.parkingNotes||call.args.hotel?.parkingNotes)warnings.add('Check parking clearance against the actual vehicle and roof load. The original RAV4 research was approximately 1.68 m and may not match the current vehicle.');
    }else if(call.name==='add_expense'){
      expense(call.args);
    }else if(call.name==='add_expense_or_note'){
      const a=call.args;if(a.amountAud!==undefined)expense({title:a.title,amountAud:a.amountAud,category:a.category||'Other',dayNumber:a.dayNumber});
      else{const id=childId();add('note',{day:a.dayNumber,target:DAY_NOTE_TARGET,note:a.title},{kind:'note',data:encodeEntryChange(a.dayNumber,{op:'delete',id})});touched.add(`note:${id}`);rows.push(row(`Day ${a.dayNumber} · Note`,'Not recorded',a.title));}
    }else if(call.name==='update_or_remove_expense'){
      const a=call.args,current=visibleExpenses(working()).find(item=>item.id===a.expenseId);if(!current)throw new Error('That expense no longer exists.');
      const day=typeof current.data.day==='number'?current.data.day:1;
      if(a.action==='remove'){requiresConfirmation=true;add('note',encodeEntryChange(day,{op:'delete',id:current.id}),{kind:'note',data:encodeEntryChange(day,{op:'restore',id:current.id})});rows.push(row(`${current.data.description} · Expense`,`A$${current.data.amount}`,'Removed'));}
      else{
        const keys:Record<string,string>={title:'description',amountAud:'amount',dayNumber:'day'},patch=Object.fromEntries(Object.entries(a.updates!).map(([key,value])=>[keys[key]||key,value]));
        const prior=Object.fromEntries(Object.keys(patch).map(key=>[key,current.data[key]??null]));
        for(const [key,value] of Object.entries(patch))rows.push(row(`${current.data.description} · ${key}`,current.data[key],value));
        add('note',encodeEntryChange(day,{op:'update',id:current.id,patch} as Parameters<typeof encodeEntryChange>[1]),{kind:'note',data:encodeEntryChange(day,{op:'update',id:current.id,patch:prior} as Parameters<typeof encodeEntryChange>[1])});
      }touched.add(`expense:${current.id}`);
    }else if(call.name==='manage_checklist'){
      const a=call.args,items=checklistItems(working()),item=a.itemId?items.find(value=>value.id===a.itemId&&value.list===a.listType):items.find(value=>value.list===a.listType&&value.item.toLowerCase()===a.itemText.trim().toLowerCase());
      if(a.action==='add'){
        if(item)throw new Error('That checklist item already exists.');const id=childId(),data:TripEvent['data']={list:a.listType,item:a.itemText.trim(),done:false,itemId:id,action:'add'};
        add('checklist',data,{kind:'checklist',data:{...data,action:'remove'}});touched.add(`checklist:${id}`);rows.push(row(`${a.listType} · Checklist`,'Not listed',a.itemText));
      }else{
        if(!item)throw new Error('That checklist item no longer exists.');const data:TripEvent['data']={list:item.list,item:item.item,done:a.action==='toggle'?!item.done:item.done,itemId:item.id,action:a.action};
        const undo:TripEvent['data']={...data,done:item.done,action:a.action==='remove'?'add':'toggle'};
        add('checklist',data,{kind:'checklist',data:undo});touched.add(`checklist:${item.id}`);rows.push(row(`${item.item} · Checklist`,item.done?'Checked':'Unchecked',a.action==='remove'?'Removed':item.done?'Unchecked':'Checked'));if(a.action==='remove')requiresConfirmation=true;
      }
    }else if(call.name==='post_family_note'){
      const a=call.args;
      if(a.notifyFamily&&!/\b(notify|alert|notification|push)\b/i.test(userMessage))throw new Error('Ask explicitly to notify the family before an alert can be sent.');
      if(a.pinned&&!/\b(pin|pinned)\b/i.test(userMessage))throw new Error('Ask explicitly to pin the family message.');
      if(a.notifyFamily&&notify.length>=5)throw new Error('A coordinated change can request alerts for at most five messages.');
      const id=childId();add('ping',{sender:author.slice(0,60)||'Family',message:a.message,pinned:a.pinned===true},{kind:'note',data:encodeEntryChange(1,{op:'delete',id})});touched.add(`ping:${id}`);rows.push(row(`Family board · ${a.pinned?'Pinned message':'Message'}`,'Not posted',a.message));
      if(a.notifyFamily){
        notify.push(id);rows.push(row('Family alert','Not requested','Send after the change is saved and synced'));
        warnings.add('A connected family room is required. Alerts are best-effort and message text may appear on lock screens.');
      }
    }
  }
  for(const [id,value] of stopChanges)inverse.unshift({kind:'note',data:encodeStopChange(value.day,{op:'undo',id,of:value.last,...(value.first!==value.last?{from:value.first}:{})})});
  if(!changes.length||!rows.length||!inverse.length)throw new Error('There is nothing to change.');
  if(checked.length>1||changes.length>8){requiresConfirmation=true;warnings.add('This proposal contains several changes that will be applied together or not at all.');}
  const batch:AgguBatch={version:1,base:historyFingerprint(events),label:checked.length===1?labels[checked[0]!.name]:`${checked.length} coordinated trip changes`,requestedBy:author.trim().slice(0,60)||'Family',changes,inverse,touched:[...touched],rows,warnings:[...warnings],requiresConfirmation,notify};
  const event:TripEvent={...parent,data:encodeAgguBatch(batch)};
  if(!safeSharedEvent(event))throw new Error('The complete proposal failed validation. No changes were made.');
  return {event,batch};
}

/** Produce a compensating atomic transaction. Conservatively refuse whenever
 * anything was appended after the chosen batch: this prevents a restore from
 * erasing a newer edit even if that edit arrived from another device. */
export function undoAgguBatch(events:TripEvent[],batchId:string,author:string):{event:TripEvent;batch:AgguBatch}{
  const sorted=[...events].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)||(a.id<b.id?-1:a.id>b.id?1:0));
  const original=aiBatchHistory(events).find(item=>item.event.id===batchId);
  if(!original?.accepted)throw new Error('That change was not applied and cannot be undone.');
  if(sorted.at(-1)?.id!==batchId)throw new Error('There are newer trip updates. Review them before restoring this change; nothing was undone.');
  const latest=Date.parse(original.event.createdAt);if(latest>Date.now()+300000)throw new Error('A trip update is dated in the future. Check the device clock.');
  const parent=makeEvent('note',{day:1,target:'__preview__',note:''},latest),changes:TripEvent[]=[],inverse:BatchTemplate[]=[];
  let requiresConfirmation=original.batch.requiresConfirmation;
  const working=()=>[...events,...changes];
  for(const template of original.batch.inverse){
    const before=working(),id=`${parent.id}-${String(changes.length).padStart(2,'0')}`;
    const next:TripEvent={id,kind:template.kind,createdAt:parent.createdAt,data:template.data};
    const stopChange=parseStopChange(next),entryChange=parseEntryChange(next),dayChange=parseDaySummary(next),logisticsChange=parseLogistics(next);
    let redo:BatchTemplate|undefined;
    if(stopChange){
      const stop=allTripStops(before).find(item=>item.id===stopChange.id);if(!stop)throw new Error('A stop required for restore is missing. Nothing was undone.');
      if(stop.core||stopChange.op==='delete')requiresConfirmation=true;
      redo={kind:'note',data:encodeStopChange(stop.day,{op:'undo',id:stop.id,of:id})};
    }else if(entryChange){
      if(entryChange.op==='delete'){requiresConfirmation=true;redo={kind:'note',data:encodeEntryChange(Number(next.data.day),{op:'restore',id:entryChange.id})};}
      else if(entryChange.op==='restore')redo={kind:'note',data:encodeEntryChange(Number(next.data.day),{op:'delete',id:entryChange.id})};
      else{
        const current=visibleExpenses(before).find(item=>item.id===entryChange.id);if(!current)throw new Error('An expense required for restore is missing. Nothing was undone.');
        const patch=Object.fromEntries(Object.keys(entryChange.patch).map(key=>[key,current.data[key]??null]));
        redo={kind:'note',data:encodeEntryChange(Number(next.data.day),{op:'update',id:entryChange.id,patch} as Parameters<typeof encodeEntryChange>[1])};
      }
    }else if(dayChange){
      const day=Number(next.data.day),current=projectedDays(before)[day-1];
      const fields:Record<string,string>={title:current.title,region:current.location,subtitle:current.subtitle||'',notes:current.summaryNotes||'',weatherTip:current.weatherTip||'',driveWarning:current.driveWarning||''};
      const patch=Object.fromEntries(Object.keys(dayChange).map(key=>[key,fields[key]])) as DaySummaryPatch;
      redo={kind:'note',data:encodeDaySummary(day,patch)};
    }else if(logisticsChange){
      const current=projectedLogistics(before),patch:Record<string,Record<string,string|number>>={};
      for(const [section,fields] of Object.entries(logisticsChange)){
        const old=current[section as keyof typeof current] as unknown as Record<string,string|number>;
        patch[section]=Object.fromEntries(Object.keys(fields||{}).map(key=>[key,old[key]]));
      }
      redo={kind:'note',data:encodeLogistics(patch as LogisticsPatch)};
    }else if(next.kind==='checklist'){
      if(next.data.action==='remove')requiresConfirmation=true;
      const item=checklistItems(before).find(value=>value.id===next.data.itemId);
      redo={kind:'checklist',data:{...next.data,done:item?.done??false,action:item?'add':'remove'}};
    }
    if(!redo||!safeSharedEvent(next))throw new Error('That change cannot be restored safely. Nothing was undone.');
    changes.push(next);inverse.unshift(redo);
    // A stop undo is conditional on its precise revision. Do not commit an
    // envelope that would partially apply because a dependency is missing.
    if(stopChange&&allTripStops(working()).find(item=>item.id===stopChange.id)?.revision!==id)throw new Error('A stop changed since the saved change. Nothing was undone.');
  }
  const batch:AgguBatch={version:1,base:historyFingerprint(events),label:`Undo ${original.batch.label}`.slice(0,120),requestedBy:author.trim().slice(0,60)||'Family',
    changes,inverse,touched:original.batch.touched,rows:original.batch.rows.map(item=>({label:item.label,before:item.after,after:item.before||'Not set'})),
    warnings:['This restores planner data only. It does not change reservations or recall alerts.'],requiresConfirmation,notify:[],undoOf:batchId};
  const event:TripEvent={...parent,data:encodeAgguBatch(batch)};
  if(!safeSharedEvent(event))throw new Error('The restore failed validation. Nothing was undone.');
  return {event,batch};
}
