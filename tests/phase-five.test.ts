import test from 'node:test';
import assert from 'node:assert/strict';
import {days} from '../src/lib/trip';
import {legacyDaysV2} from '../src/lib/trip-legacy-v2';
import {allTripStops,aiBatchHistory} from '../src/lib/trip-events';
import {encodeStopChange,encodeStopNote} from '../src/lib/trip-mutations';
import {encodeLogistics} from '../src/lib/trip-dynamic-schema';
import {projectedLogistics} from '../src/lib/trip-dynamic';
import {encodeAgguBatch,historyFingerprint,makeBatchChildren} from '../src/lib/aggu-batch';
import {undoAgguBatch} from '../src/lib/aggu-planner';
import {encodeOfflineBatches,decodeOfflineUpdate,joinOfflineParts,parseOfflinePart} from '../src/lib/offline-sync';
import {mergeEvents,type TripEvent} from '../src/lib/storage';
import {safeSharedEvent} from '../src/lib/validate-shared-event';
import {placePhoto} from '../src/lib/place-photos';
import {convoyBackups,convoyHubs,convoySafety} from '../src/lib/convoy';
import {overlayMapData} from '../src/lib/trip-map';
import {localAggu} from '../src/lib/aggu-local';
import {agguContext} from '../src/lib/aggu-context';
import {createTripPDF} from '../src/lib/documents';

const event=(id:string,second:number,data:TripEvent['data']):TripEvent=>({id,kind:'note',createdAt:`2026-12-01T00:00:${String(second).padStart(2,'0')}.000Z`,data});

test('Sea World and the Sydney check-in keep their Phase 4 identities and edits after moving',()=>{
  const oldSea=legacyDaysV2[10].places.find(place=>place.id==='plan2-11-seaworld')!;
  const oldCheckIn=legacyDaysV2[5].places.find(place=>place.id==='plan2-06-sydney')!;
  assert.equal(oldSea.name,'Sea World · alternative');assert.equal(oldCheckIn.name,'Sydney Airbnb · night 1 of 3');
  const named=event('legacy-sea-name',1,{day:11,target:oldSea.name,note:'Keep the kids together'});
  const checkIn=event('legacy-sydney-name',2,{day:6,target:oldCheckIn.name,note:'Check the booking details privately'});
  const later=event('new-sea-edit',3,encodeStopNote(14,'plan2-11-seaworld','Meet at the entry'));
  const base=allTripStops([checkIn,named]);
  assert.equal(base.find(stop=>stop.id==='plan2-11-seaworld')?.day,14);
  assert.equal(base.find(stop=>stop.id==='plan2-11-seaworld')?.note,'Keep the kids together');
  assert.equal(base.find(stop=>stop.id==='plan2-06-sydney')?.note,'Check the booking details privately');
  assert.equal(allTripStops([later,checkIn,named]).find(stop=>stop.id==='plan2-11-seaworld')?.note,'Meet at the entry');
  const remove=event('legacy-sea-delete',4,encodeStopChange(11,{op:'delete',id:'plan2-11-seaworld'}));
  const undo=event('legacy-sea-undo',5,encodeStopChange(11,{op:'undo',id:'plan2-11-seaworld',of:remove.id}));
  assert.equal(allTripStops([named,remove]).find(stop=>stop.id==='plan2-11-seaworld')?.deleted,true);
  const restored=allTripStops([undo,remove,named]).find(stop=>stop.id==='plan2-11-seaworld')!;
  assert.equal(restored.deleted,false);assert.equal(restored.note,'Keep the kids together');assert.equal(restored.day,14);
  assert.equal(allTripStops([named]).filter(stop=>/Sea World/i.test(stop.name)).length,1);
});

test('retired Phase 4 stops recover for review and name notes survive an earlier move',()=>{
  const old=legacyDaysV2[6].places.find(place=>place.id==='plan2-07-taronga')!;
  const moved=event('move-old-taronga',1,encodeStopChange(7,{op:'update',id:old.id!,patch:{day:8}}));
  const named=event('note-old-taronga',2,{day:7,target:old.name,note:'Ask about ferry tickets'});
  const stop=allTripStops([named,moved]).find(item=>item.id===old.id)!;
  assert.equal(stop.legacy,true);assert.equal(stop.routeOption,true);assert.equal(stop.day,8);assert.equal(stop.note,'Ask about ferry tickets');
  assert.deepEqual(allTripStops([named,moved]),allTripStops([moved,named]));
  assert.equal(allTripStops([]).some(item=>item.id===old.id),false,'unedited retired stops are not silently re-added');
  const oldKoala=event('move-old-koala',3,encodeStopChange(9,{op:'update',id:'plan2-09-koala',patch:{day:10}}));
  const result=allTripStops([oldKoala]),featherdale=result.find(item=>item.id==='phase5-10-featherdale')!,recovered=result.find(item=>item.id==='plan2-09-koala')!;
  assert.ok(placePhoto(days[9],featherdale));assert.equal(placePhoto(days[9],recovered),null,'a recovered alias may not repeat a photo on the same day');
});

test('an old atomic batch referencing a now-retired stop still replays, syncs, and can be undone',()=>{
  const parent:TripEvent={id:'legacy-batch-stop',kind:'note',createdAt:'2026-12-01T00:00:10.000Z',data:{}};
  const childData=encodeStopChange(9,{op:'update',id:'plan2-09-koala',patch:{note:'Visit only if time allows'}});
  const changes=makeBatchChildren(parent,[{kind:'note',data:childData}]);
  parent.data=encodeAgguBatch({version:1,base:historyFingerprint([]),label:'Old koala plan',requestedBy:'Family',changes,
    inverse:[{kind:'note',data:encodeStopChange(9,{op:'undo',id:'plan2-09-koala',of:changes[0].id})}],
    touched:['stop:plan2-09-koala'],rows:[{label:'Koala',after:'Visit only if time allows'}],warnings:[],requiresConfirmation:false,notify:[]});
  assert.equal(safeSharedEvent(parent),true);
  const pages=encodeOfflineBatches([parent]).pages;
  const decoded=pages.length===1?decodeOfflineUpdate(pages[0].code):joinOfflineParts(pages.map(page=>parseOfflinePart(page.code)!));
  const events=mergeEvents([],decoded);assert.equal(aiBatchHistory(events)[0].accepted,true);
  const recovered=allTripStops(events).find(item=>item.id==='plan2-09-koala')!;
  assert.equal(recovered.legacy,true);assert.equal(recovered.note,'Visit only if time allows');
  const undo=undoAgguBatch(events,parent.id,'Family');
  assert.ok(aiBatchHistory([...events,undo.event]).every(item=>item.accepted));
  assert.equal(allTripStops([...events,undo.event]).find(item=>item.id==='plan2-09-koala')?.note,legacyDaysV2[8].places.find(item=>item.id==='plan2-09-koala')?.note);
});

test('shared logistics overrides remain authoritative in context and PDF over new defaults',()=>{
  assert.equal(projectedLogistics([]).sydneyAirbnb.checkOut,'24 December 2026');
  const update=event('shared-stay-change',4,encodeLogistics({sydneyAirbnb:{checkIn:'20 December 2026',checkOut:'25 December 2026'},familyHeadcount:{adults:5},rentalCar:{vehicle:'Family van'}}));
  const logistics=projectedLogistics([update]);assert.equal(logistics.sydneyAirbnb.checkIn,'20 December 2026');assert.equal(logistics.sydneyAirbnb.checkOut,'25 December 2026');assert.equal(logistics.familyHeadcount.adults,5);
  const context=agguContext(allTripStops([update]),[update],6,'stay');assert.equal(context.logistics.sydneyAirbnb?.checkOut,'25 December 2026');
  const pdf=createTripPDF([update]).output();assert.match(pdf,/20 December 2026/);assert.match(pdf,/25 December 2026/);assert.match(pdf,/Family van/);assert.match(pdf,/Original convoy research/);
});

test('EV and fuel layers are independent, public, sourced and honest about backups',()=>{
  const layers=overlayMapData();assert.equal(convoyHubs.length,5);
  assert.equal(layers.dad.features.length,6);assert.equal(layers.uncle.features.length,7);assert.ok(layers.explore.features.length>=20);
  for(const feature of [...layers.dad.features,...layers.uncle.features,...layers.explore.features]){
    assert.equal(new URL(feature.properties.source).protocol,'https:');
    assert.ok(feature.geometry.coordinates[0]>110&&feature.geometry.coordinates[0]<155);
    assert.ok(feature.geometry.coordinates[1]<-10&&feature.geometry.coordinates[1]>-45);
    assert.doesNotMatch(JSON.stringify(feature),/private address|booking reference/i);
  }
  assert.ok(convoyHubs.some(hub=>hub.id==='thrumster'&&hub.days.includes(6)&&hub.days.includes(11)));
  assert.ok(convoyBackups.some(site=>site.id==='taree-tesla'&&!('coordinates' in site)),'do not invent a pin for the inconsistent Taree listing');
  assert.match(convoySafety,/360 km/);assert.match(convoySafety,/not guaranteed/);assert.match(convoySafety,/overnight/i);
  const answer=localAggu('Where can we charge the EV on day 6?','uncle',6,allTripStops([])).reply;
  assert.match(answer,/Thrumster/);assert.match(answer,/Taree/);assert.match(answer,/not guaranteed/);assert.match(answer,/tesla\.com/i);
});

test('local EV answers require an explicit transport context and never shadow ordinary dated plans',()=>{
  const stops=allTripStops([]);
  const unrelated=localAggu('Explain this credit card charge','dad',1,stops).reply;
  assert.match(unrelated,/hosted AI is unavailable/i);assert.doesNotMatch(unrelated,/EV model|Thrumster/i);
  const phone=localAggu('How do I charge my phone?','dad',1,stops).reply;
  assert.match(phone,/hosted AI is unavailable/i);assert.doesNotMatch(phone,/EV model/);
  const day=localAggu('What are we doing on 21 December and is there a charge?','dad',1,stops).reply;
  assert.match(day,/Day 8[\s\S]*Darling Harbour/);assert.doesNotMatch(day,/EV model and usable range/);
  const explicitDay=localAggu('Show day 6 with the EV charging plan','uncle',1,stops).reply;
  assert.match(explicitDay,/Day 6[\s\S]*Two cars, one long road/);
  const ev=localAggu('Where can we charge the EV on day 6?','uncle',1,stops).reply;
  assert.match(ev,/Thrumster/);assert.match(ev,/not guaranteed/);assert.match(ev,/Separate backups/);
  const elsewhere=localAggu('EV charging options on day 7','uncle',1,stops).reply;
  assert.match(elsewhere,/No paired hub is recorded for this day/);assert.doesNotMatch(elsewhere,/Research leads[^:]*: \\./);
  assert.match(localAggu('Show day 25 for the EV','uncle',1,stops).reply,/outside this itinerary/i);
});
