import test from 'node:test';
import assert from 'node:assert/strict';
import {planAgguBatch,undoAgguBatch} from '../src/lib/aggu-planner';
import {agguContext} from '../src/lib/aggu-context';
import {localAggu} from '../src/lib/aggu-local';
import {allTripStops,currentDayAlert,stopsForDay,visibleDayNotes,visibleExpenses} from '../src/lib/trip-events';
import {initialLogistics,projectedDays,projectedLogistics} from '../src/lib/trip-dynamic';
import {tripMapBounds,tripMapData} from '../src/lib/trip-map';
import {checklistItems} from '../src/lib/checklists';
import {calendarText,createDayPDF,createPlacePDF,createTripPDF} from '../src/lib/documents';
import {days} from '../src/lib/trip';
import {DAY_NOTE_TARGET,encodeEntryChange,encodeStopChange} from '../src/lib/trip-mutations';
import {findPlacePhoto} from '../src/lib/place-photo-client';
import {privateLogisticsRequest,privateSharedFields,publicReferenceId} from '../src/lib/logistics-privacy';
import {GET as enrich} from '../src/app/api/enrich-place/route';
import {POST as photo} from '../src/app/api/place-photo/route';
import {resetDevelopmentLimits} from '../src/lib/api-security';
import type {TripEvent} from '../src/lib/storage';

test('generated record references survive payment privacy checks but suspicious free-form IDs do not',()=>{
  const parentId='12345678-1234-4123-8123-123456789012';
  const proposal=planAgguBatch({events:[],parentId,author:'Family',userMessage:'Add a stop, an expense and a checklist item',calls:[
    {name:'add_itinerary_stop',args:{dayNumber:2,title:'Picnic spot'}},
    {name:'add_expense',args:{title:'Picnic food',amountAud:20,category:'Food'}},
    {name:'manage_checklist',args:{action:'add',listType:'packing',itemText:'Sun hats'}},
  ]});
  const events=[proposal.event],context=agguContext(allTripStops(events),events,2,'Show the plan');
  assert.equal(context.stops.find(stop=>stop.name==='Picnic spot')?.id,`${parentId}-00`);
  assert.equal(context.expenses[0].id,`${parentId}-01`);assert.equal(context.checklists[0].id,`${parentId}-02`);
  const toggle=planAgguBatch({events,author:'Family',userMessage:'Check the checklist item',calls:[{name:'manage_checklist',args:{action:'toggle',listType:'packing',itemText:'Sun hats',itemId:`${parentId}-02`}}]});
  assert.equal(checklistItems([...events,toggle.event])[0].done,true);
  assert.equal(publicReferenceId('1791234567890-abc123-01'),'1791234567890-abc123-01');
  assert.equal(publicReferenceId('item-1791234567890-abc123'),'item-1791234567890-abc123');
  assert.equal(publicReferenceId('5555555555554444'),'[Private details omitted]');
  assert.equal(privateSharedFields('place',{name:'Public lookout',address:'CVV 123'}),true);
  assert.equal(privateSharedFields('place',{name:'Public lookout',address:'1 Example Road'}),false);
  assert.equal(privateSharedFields('note',encodeStopChange(2,{op:'delete',id:`${parentId}-00`})),false);
  assert.equal(privateSharedFields('note',encodeEntryChange(2,{op:'delete',id:`${parentId}-01`})),false);
  assert.equal(privateSharedFields('note',encodeStopChange(2,{op:'update',id:`${parentId}-00`,patch:{note:'CVV 123'}})),true);
  assert.equal(privateSharedFields('note',encodeEntryChange(2,{op:'update',id:`${parentId}-01`,patch:{notes:'Card number 4111 1111 1111 1111'}})),true);
});

test('day and general logistics changes project across maps, provider context, calendar and PDFs',()=>{
  const plan=planAgguBatch({events:[],userMessage:'Update the day and update the trip logistics',author:'Family',calls:[
    {name:'update_day_summary',args:{dayNumber:4,title:'A new family day',region:'Northern Beaches',subtitle:'A slower morning',notes:'Pack sunhats',weatherTip:'Watch the sun'}},
    {name:'update_trip_logistics',args:{rentalCar:{vehicle:'Family van',returnTime:'Confirm Monday'},familyHeadcount:{adults:5}}},
  ]});
  const events=[plan.event],projected=projectedDays(events),day=projected[3];
  assert.equal(day.title,'A new family day');assert.equal(day.location,'Northern Beaches');assert.equal(day.locationUnverified,true);
  assert.equal(day.date,days[3].date);assert.equal(projectedLogistics(events).rentalCar.vehicle,'Family van');
  const map=tripMapData(allTripStops(events),projected);
  assert.equal(map.days.features.some(item=>item.properties.day===4),false,'old day centre is not relabelled as a new location');
  assert.ok(map.stops.features.some(item=>item.properties.day===4),'actual saved stop pins remain available');
  const ctx=agguContext(allTripStops(events),events,4,'Show day 4');
  assert.equal(ctx.daySummaries[3].title,'A new family day');assert.equal(ctx.logistics.rentalCar.vehicle,'Family van');
  const localDay=localAggu('Show day 4','dad',4,allTripStops(events),false,events).reply;
  assert.match(localDay,/A slower morning/);assert.match(localDay,/Pack sunhats/);assert.match(localDay,/local time zone have not been verified/);
  const localRental=localAggu('Tell me about the rental','dad',4,allTripStops(events),false,events).reply;
  assert.match(localRental,/Family van/);assert.match(localRental,/Confirm Monday/);assert.match(localRental,/Original research/);
  const calendar=calendarText({...day,places:stopsForDay(allTripStops(events),4)}).replace(/\r\n /g,'');
  assert.match(calendar,/A new family day/);assert.match(calendar,/Northern Beaches/);assert.match(calendar,/Pack sunhats/);assert.match(calendar,/Location and time zone unverified/);
  const dayPdf=createDayPDF(days[3],events).output(),master=createTripPDF(events).output();
  for(const text of ['A new family day','Northern Beaches','Pack sunhats','Location and time zone unverified']){assert.ok(dayPdf.includes(text),text);assert.ok(master.includes(text),text);}
  assert.ok(master.includes('Family van'));assert.ok(master.includes('Confirm Monday'));
  const undo=undoAgguBatch(events,plan.event.id,'Family'),reverted=projectedDays([...events,undo.event]);
  assert.equal(reverted[3].location,days[3].location);assert.equal(reverted[3].locationUnverified,false);
  assert.equal(projectedLogistics([...events,undo.event]).rentalCar.vehicle,projectedLogistics([]).rentalCar.vehicle);
});

test('planned tickets stay separate from real spending in provider context and PDF',()=>{
  const plan=planAgguBatch({events:[],userMessage:'Schedule Astra Lumina and include the ticket budget',author:'Family',calls:[
    {name:'add_attraction_to_day',args:{catalogId:'astra-lumina',dayNumber:11,includeTicketBudget:true}},
  ]});
  const expenses=visibleExpenses([plan.event]);assert.equal(expenses.length,1);assert.equal(expenses[0].data.planned,true);
  assert.match(plan.batch.warnings.join(' '),/original family research scenario/i);assert.match(plan.batch.warnings.join(' '),/do not recalculate/i);
  const ctx=agguContext(allTripStops([plan.event]),[plan.event],11,'Show costs');assert.equal(ctx.expenses[0].planned,true);
  const pdf=createTripPDF([plan.event]).output();assert.ok(pdf.includes('Ticket budget estimates')&&pdf.includes('not purchases'));assert.ok(!pdf.includes('Recorded shared spending:'));
});

test('private-looking legacy free text and all stop addresses are scrubbed before AI context and exports',()=>{
  const events:TripEvent[]=[
    {id:'legacy-place-private',kind:'place',createdAt:'2026-12-01T00:00:01Z',data:{day:2,name:'Family lookout',note:'Booking reference SECRETNOTE',address:'123 Hidden Road',lat:-27.5,lon:153}},
    {id:'legacy-note-private',kind:'note',createdAt:'2026-12-01T00:00:02Z',data:{day:2,target:DAY_NOTE_TARGET,note:'Hotel address 123 Hidden Road'}},
    {id:'legacy-ping-private',kind:'ping',createdAt:'2026-12-01T00:00:03Z',data:{message:'Host notes SECRETPING',sender:'Family'}},
    {id:'legacy-check-private',kind:'checklist',createdAt:'2026-12-01T00:00:04Z',data:{list:'general',item:'Booking reference SECRETCHECK',done:false}},
    {id:'legacy-spend-private',kind:'expense',createdAt:'2026-12-01T00:00:05Z',data:{description:'Booking reference SECRETEXPENSE',amount:12,category:'Other'}},
    {id:'legacy-stay-private',kind:'place',createdAt:'2026-12-01T00:00:06Z',data:{day:2,name:'Sydney Airbnb',note:'A place to rest',address:'987 Hidden Road',lat:-33.9,lon:151.1}},
  ];
  const projected=allTripStops(events),ctx=JSON.stringify(agguContext(projected,events,2,'Show day 2'));
  for(const secret of ['SECRETNOTE','SECRETPING','SECRETCHECK','SECRETEXPENSE','123 Hidden Road','987 Hidden Road'])assert.ok(!ctx.includes(secret),secret);
  const map=tripMapData(projected,projectedDays(events));
  assert.ok(!map.stops.features.some(feature=>feature.properties.id==='legacy-stay-private'),'recognisable private lodging never becomes a map pin');
  assert.ok(map.stops.features.some(feature=>feature.properties.id==='legacy-place-private'),'a public-named stop may still use its saved pin');
  const notes=visibleDayNotes(events,2).map(item=>String(item.data.note));
  const ics=calendarText({...projectedDays(events)[1],places:stopsForDay(projected,2)},notes);
  const master=createTripPDF(events).output(),day=createDayPDF(days[1],events).output();
  for(const text of [ics,master,day])for(const secret of ['SECRETNOTE','123 Hidden Road','987 Hidden Road'])assert.ok(!text.includes(secret),secret);
  const stay=projected.find(stop=>stop.id==='legacy-stay-private')!,place=createPlacePDF(days[1],stay).output();
  assert.ok(!place.includes('987 Hidden Road'));assert.ok(!place.includes('-33.9'));assert.match(place,/Private accommodation locations are not included/);
  const publicPlace=createPlacePDF(days[1],projected.find(stop=>stop.id==='legacy-place-private')!).output();
  assert.ok(!publicPlace.includes('123 Hidden Road'),'all address fields are conservatively omitted, even on public-named stops');
  assert.match(publicPlace,/google\.com\/maps\/search/,'a public-named stop retains its map link');
});

test('private requests and lookup candidates are blocked before browser and upstream calls',async()=>{
  assert.equal(privateLogisticsRequest('The address is 123 Hidden Road'),true);
  assert.equal(privateLogisticsRequest('The address is secret',['What about the Airbnb?']),true);
  assert.equal(privateSharedFields('ping',{message:'Host notes SECRET',sender:'Family'}),true);
  assert.equal(privateSharedFields('place',{name:'Sydney Airbnb',lat:-33.9,lon:151.1}),true);
  assert.equal(privateSharedFields('place',{name:'Public Museum',address:'1 Public Road'}),false);
  assert.throws(()=>planAgguBatch({events:[],calls:[{name:'post_family_note',args:{message:'Booking reference SECRET'}}],userMessage:'Post a family note',author:'Family'}),/private|booking/i);
  assert.throws(()=>planAgguBatch({events:[],calls:[{name:'add_itinerary_stop',args:{dayNumber:7,title:'Sydney Airbnb',coordinates:{lat:-33.9,lon:151.1}}}],userMessage:'Add a Sydney Airbnb stop',author:'Family'}),/accommodation/i);
  const oldFetch=globalThis.fetch;let requests=0;globalThis.fetch=async()=>{requests++;throw new Error('Should not call upstream');};resetDevelopmentLimits();
  try{
    await assert.rejects(()=>findPlacePhoto('Sydney Airbnb','Sydney',[]),/private|accommodation/i);
    assert.equal(requests,0);
    const geo=await enrich(new Request('https://trip.example/api/enrich-place?q='+encodeURIComponent('Hotel 123 Hidden Road')));assert.equal(geo.status,400);
    const image=await photo(new Request('https://trip.example/api/place-photo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({place:'Sydney Airbnb',location:'Sydney',exclude:[]})}));assert.equal(image.status,400);
    assert.equal(requests,0,'no upstream lookup is made');
  }finally{globalThis.fetch=oldFetch;}
});

test('reviewed images and detailed public pins are stored inside a single atomic envelope',()=>{
  const picture={url:'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Atomic_View.jpg/900px-Atomic_View.jpg',source:'https://commons.wikimedia.org/wiki/File:Atomic_View.jpg',credit:'Example photographer',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',sha1:'a'.repeat(40),alt:'Atomic view',caption:'Atomic view; verify',illustrative:false};
  const options={events:[],userMessage:'Add Atomic lookout to day 3',author:'Family',calls:[{name:'add_itinerary_stop' as const,args:{dayNumber:3,title:'Atomic lookout',category:'nature' as const,time:'09:45',address:'1 Public Road',notes:'Bring water',estimatedCostAud:12.5,coordinates:{lat:-27.45,lon:153.05}}}],photos:{0:picture}};
  const plan=planAgguBatch(options);assert.equal(plan.event.kind,'note');assert.equal(plan.batch.changes.length,1);
  const child=plan.batch.changes[0];assert.equal(child.data.photoLicenseUrl,picture.licenseUrl);assert.ok(Object.keys(child.data).length>15);
  const stop=allTripStops([plan.event]).find(item=>item.name==='Atomic lookout')!;assert.equal(stop.photoCredit,picture.credit);assert.deepEqual(stop.coordinates,[-27.45,153.05]);
  assert.ok(plan.batch.rows.some(row=>row.label.includes('Estimated cost')));assert.ok(plan.batch.rows.some(row=>row.label.includes('Map pin')));
  assert.throws(()=>planAgguBatch({...options,events:[plan.event]}),/photo is already used/i);
  const undo=undoAgguBatch([plan.event],plan.event.id,'Family');assert.equal(allTripStops([plan.event,undo.event]).find(item=>item.id===child.id)?.deleted,true);
});

test('the general home area is shared without guessing a map pin or exposing private details',()=>{
  const plan=planAgguBatch({events:[],userMessage:'Update the general home area',author:'Family',calls:[
    {name:'update_trip_logistics',args:{homeBase:{area:'Newcastle, NSW'}}},
  ]});
  assert.equal(projectedLogistics([plan.event]).homeBase.area,'Newcastle, NSW');
  assert.match(plan.batch.warnings.join(' '),/does not move existing stops|does not move stops/i);
  const context=agguContext(allTripStops([plan.event]),[plan.event],2,'Show the home area');
  assert.equal(context.logistics.homeBase.area,'Newcastle, NSW');
  const pdf=createTripPDF([plan.event]).output();assert.match(pdf,/General home area: Newcastle/);
  const undo=undoAgguBatch([plan.event],plan.event.id,'Family');
  assert.equal(projectedLogistics([plan.event,undo.event]).homeBase.area,initialLogistics.homeBase.area);
  assert.throws(()=>planAgguBatch({events:[],userMessage:'Update the home area',author:'Family',calls:[
    {name:'update_trip_logistics',args:{homeBase:{area:'123 Hidden Road'}}},
  ]}),/invalid|private|address/i);
});

test('map lines only use saved pins and fit changed pins without assuming the original home',()=>{
  const baseline=allTripStops([]),selected=baseline.filter(item=>item.id==='base-3-0'||item.id==='base-3-3');
  assert.equal(selected.length,2);
  const map=tripMapData(selected,projectedDays([]));
  assert.equal(map.line.features.length,1);
  const points=map.line.features[0].geometry.coordinates;
  assert.deepEqual(points,stopsForDay(selected,3).map(item=>[item.coordinates![1],item.coordinates![0]]));
  assert.ok(!points.some(([lon,lat])=>lon===152.746&&lat===-27.674),'no synthetic trip from the old home area');
  const perth:TripEvent={id:'changed-map-area',kind:'place',createdAt:'2026-12-01T00:00:01Z',data:{day:3,name:'Public park',note:'',lat:-31.95,lon:115.86}};
  const changed=tripMapData(allTripStops([perth]),projectedDays([perth]));
  assert.ok(tripMapBounds(changed)[0][0]<=115.86,'the current full view includes distant saved pins');
});

test('moving core rental and airport anchors is confirmed, projected, exported and reversible',()=>{
  const anchors:[string,number,number][]=[['base-3-0',3,4],['base-6-0',21,20],['base-1-0',1,2],['base-23-0',23,22]];
  const plan=planAgguBatch({events:[],userMessage:'Move the rental and airport stops',author:'Family',calls:anchors.map(([stopId,,targetDayNumber])=>({name:'move_stop_to_day' as const,args:{stopId,targetDayNumber}}))});
  assert.equal(plan.batch.requiresConfirmation,true);assert.match(plan.batch.warnings.join(' '),/core/i);
  const stops=allTripStops([plan.event]);
  for(const [id,,day] of anchors)assert.equal(stops.find(item=>item.id===id)?.day,day,id);
  const movedDay=projectedDays([plan.event])[19],originalReturnDay=projectedDays([plan.event])[20];
  assert.match(currentDayAlert(movedDay,stopsForDay(stops,20))||'',/moved in the planner only/i);
  assert.match(calendarText({...movedDay,places:stopsForDay(stops,20)}).replace(/\r\n /g,''),/moved in the planner only/i);
  assert.match(calendarText({...originalReturnDay,places:stopsForDay(stops,21)}).replace(/\r\n /g,''),/original rental-return stop was moved or removed/i);
  assert.match(createTripPDF([plan.event]).output(),/original rental-return stop was moved or removed/i);
  const undo=undoAgguBatch([plan.event],plan.event.id,'Family');
  const reverted=allTripStops([plan.event,undo.event]);for(const [id,day] of anchors)assert.equal(reverted.find(item=>item.id===id)?.day,day,id);
});

test('master PDF exports current shared checklists and omits private-looking legacy text',()=>{
  const add=planAgguBatch({events:[],userMessage:'Add a packing item',author:'Family',calls:[{name:'manage_checklist',args:{action:'add',listType:'packing',itemText:'Wide-brim hats'}}]});
  const item=checklistItems([add.event]).find(entry=>entry.item==='Wide-brim hats')!;
  const toggle=planAgguBatch({events:[add.event],userMessage:'Check the packing item',author:'Family',calls:[{name:'manage_checklist',args:{action:'toggle',listType:'packing',itemText:item.item,itemId:item.id}}]});
  const legacy:TripEvent={id:'shared-private-legacy-check',kind:'checklist',createdAt:'2026-12-01T00:00:00Z',data:{list:'general',item:'Booking reference SECRETINCHECKLIST',done:false}};
  // Legacy history must precede both batch fingerprints; use it as a separate
  // privacy fixture so it does not intentionally conflict with the batches.
  const checked=createTripPDF([add.event,toggle.event]).output();
  assert.match(checked,/SHARED CHECKLISTS/);assert.match(checked,/\[x\] Wide-brim hats/);
  const redacted=createTripPDF([legacy]).output();assert.ok(!redacted.includes('SECRETINCHECKLIST'));assert.match(redacted,/Private details omitted/);
  const undo=undoAgguBatch([add.event,toggle.event],toggle.event.id,'Family');
  assert.match(createTripPDF([add.event,toggle.event,undo.event]).output(),/\[ \] Wide-brim hats/);
});
