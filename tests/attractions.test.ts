import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {attractions,deals} from '../src/data/attractions';
import {attractionPhotos} from '../src/data/attractionPhotos';
import {placePhotos} from '../src/data/placePhotos';
import {attractionById,attractionByName,attractionEventData,attractionPhoto,attractionsForStop,attractionsInQuestion,linkedAttractionStops,ticketResearchForQuestion} from '../src/lib/attraction-guide';
import {allTripStops,visibleExpenses} from '../src/lib/trip-events';
import {encodeStopChange} from '../src/lib/trip-mutations';
import {tripMapData} from '../src/lib/trip-map';
import {days} from '../src/lib/trip';
import {legacyDaysV2} from '../src/lib/trip-legacy-v2';
import {placePhoto,usedPhotoKeys} from '../src/lib/place-photos';
import {photoAlreadyUsed} from '../src/lib/place-photo-client';
import {safeSharedEvent} from '../src/lib/validate-shared-event';
import {mergeEvents,type TripEvent} from '../src/lib/storage';
import {encodeOfflineBatches,decodeOfflineUpdate,parseOfflinePart,joinOfflineParts} from '../src/lib/offline-sync';
import {createTripPDF} from '../src/lib/documents';
import {parseAgguTool} from '../src/lib/aggu-schema';
import {prepareAgguAction} from '../src/lib/aggu-actions';
import {localAggu} from '../src/lib/aggu-local';

const at=(id:string)=>{const item=attractionById(id);assert.ok(item,id);return item;};
const event=(id:string,data:TripEvent['data'],createdAt='2026-12-01T00:00:00.000Z'):TripEvent=>({id,kind:'place',createdAt,data});

test('the catalogue links real baseline identities, attributed images and HTTPS sources without changing the plan',async()=>{
  assert.equal(attractions.length,25);assert.equal(new Set(attractions.map(item=>item.id)).size,attractions.length);
  assert.equal(days.flatMap(day=>day.places).length,53);
  const base=new Set([...days,...legacyDaysV2].flatMap(day=>day.places.map(place=>place.id)));
  for(const item of attractions){
    assert.ok(item.id&&item.name&&item.price.label&&item.price.basis&&item.ages&&item.timing&&item.tip);
    assert.ok(item.suggestedDay>=1&&item.suggestedDay<=23);assert.ok(item.sources.length);
    if(item.coordinates){assert.ok(item.coordinates[0]>=-45&&item.coordinates[0]<=-10);assert.ok(item.coordinates[1]>=110&&item.coordinates[1]<=155);}
    for(const source of item.sources)assert.equal(new URL(source.url).protocol,'https:');
    for(const id of item.stopIds)assert.ok(base.has(id),`${item.name} has unknown stop ${id}`);
    const photo=attractionPhoto(item);assert.ok(photo,`missing catalogue image for ${item.name}`);
    assert.ok(photo.credit&&photo.license&&photo.caption&&photo.alt);
    assert.match(photo.source,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    if(photo.illustrative)assert.match(photo.caption,/illustrative/i);
  }
  const baselineHashes=new Set(Object.values(placePhotos).map(photo=>photo.sha1));
  const hashes=new Set<string>();
  for(const photo of Object.values(attractionPhotos)){
    assert.ok(!baselineHashes.has(photo.sha1));assert.ok(!hashes.has(photo.sha1));hashes.add(photo.sha1);
    const bytes=await readFile(`public${photo.localUrl}`);
    assert.deepEqual([...bytes.slice(0,2)],[0xff,0xd8]);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),photo.localSha256);
    assert.ok(usedPhotoKeys([]).includes(`sha1:${photo.sha1}`));
    assert.ok(photoAlreadyUsed(photo,allTripStops([])));
  }
  assert.equal(hashes.size,6);
  const manifest=await readFile('public/attractions/manifest.js','utf8');
  const urls=JSON.parse(manifest.slice(manifest.indexOf(' = ')+3).trim().replace(/;$/,''));
  assert.deepEqual(new Set(urls),new Set(Object.values(attractionPhotos).map(photo=>photo.localUrl)));
  const sw=await readFile('public/sw.js','utf8'),pwa=await readFile('src/lib/pwa.ts','utf8');
  assert.match(sw,/long-way-shell-v16/);assert.match(pwa,/long-way-shell-v16/);
  assert.match(sw,/\/attractions\/manifest\.js/);assert.match(sw,/\.\.\.ATTRACTION_PHOTOS/);
});

test('ticket research keeps consequential age, closure, membership and pass caveats',()=>{
  assert.equal(at('sydney-action').price.aud,undefined);
  assert.match(at('sydney-action').price.label,/from A\$74/);
  assert.match(at('sydney-action').ages,/not verified/i);assert.doesNotMatch(at('sydney-action').ages,/3 and under are free/i);
  assert.equal(at('jamberoo').price.aud,5*84+74+4.95);assert.match(at('jamberoo').ages,/3 and under are free/);
  assert.equal(at('australia-zoo').price.aud,233.95+3*77.45);
  assert.equal(at('lone-pine').price.aud,193+2*63+50);
  assert.equal(at('currumbin').price.aud,4*70+3*50);assert.match(at('currumbin').ages,/3–17/);
  assert.equal(at('astra-lumina').price.aud,4*45+3*5);assert.match(at('astra-lumina').timing,/CLOSED 24–26 Dec/i);
  assert.equal(at('tangalooma').price.aud,5*109+2*79);assert.equal(at('stradbroke').price.aud,5*23+13.5+6);
  assert.equal(at('taronga').price.aud,117.6+3*51.3);assert.match(at('taronga').ages,/under 4/i);
  assert.equal(at('scenic-world').price.aud,5*64+2*38.4);
  assert.match(at('dreamworld').price.basis,/SkyPoint is excluded/);
  assert.match(deals.find(deal=>deal.id==='nrma')!.finePrint,/A\$55 over 12 months/);
  assert.match(deals.find(deal=>deal.id==='village')!.finePrint,/Locals Lite.*blacked out 19 Dec–26 Jan/);
  assert.match(deals.find(deal=>deal.id==='summer-pass')!.finePrint,/non-refundable/);
  assert.match(deals.find(deal=>deal.id==='racq')!.finePrint,/retail purchases, not automatically to admission/);
  assert.match(deals.find(deal=>deal.id==='compare')!.finePrint,/product-specific/);
});

test('optional attraction events sync intact, remain optional map pins and export their own credited local image',async()=>{
  const item=at('sydney-action'),data=attractionEventData(item,8,'Optional water-park alternative; confirm the calendar.');
  const added=event('family-attraction-001',data);assert.ok(safeSharedEvent(added));assert.ok(Object.keys(data).length<=15);
  assert.equal(data.lat,undefined);assert.equal(data.lon,undefined);
  assert.deepEqual([data.optionLat,data.optionLon],item.coordinates,'optional pins use fields ignored by pre-guide map projections');
  assert.equal(attractionEventData(item,8,'Check the calendar.').note,'Optional idea: Check the calendar.');
  assert.equal(attractionEventData(item,8,'').note,'Optional idea.');
  assert.equal(String(attractionEventData(item,8,'x'.repeat(600)).note).length,500);
  for(const invalid of [
    {...data,optionLat:91}, {...data,optionLon:-181}, {...data,optionLat:'-33'},
    {...data,optionLon:undefined}, {...data,attractionId:undefined}, {...data,lat:-33}
  ])assert.equal(safeSharedEvent(event('invalid-option',invalid as TripEvent['data'])),false);
  const pages=encodeOfflineBatches([added]).pages;
  const decoded=pages.length===1?decodeOfflineUpdate(pages[0].code):joinOfflineParts(pages.map(page=>parseOfflinePart(page.code)!));
  assert.deepEqual(decoded,[added]);
  const events=mergeEvents([],decoded),stops=allTripStops(events),stop=stops.find(place=>place.id===added.id)!;
  assert.equal(stop.attractionId,item.id);assert.equal(stop.day,8);assert.equal(stop.routeOption,true);assert.deepEqual(stop.coordinates,item.coordinates);
  assert.equal(linkedAttractionStops(item,stops).length,1);assert.equal(attractionsForStop(stop)[0].id,item.id);
  const map=tripMapData(stops),baselineMap=tripMapData(allTripStops([]));
  assert.deepEqual(map.line,baselineMap.line,'optional pin must not change the connected route');
  assert.equal(map.stops.features.find(feature=>feature.properties.id===added.id)?.properties.option,true);
  const clearPin:TripEvent={id:'clear-option-pin',kind:'note',createdAt:'2026-12-01T00:00:01.000Z',data:encodeStopChange(8,{op:'update',id:added.id,patch:{lat:null,lon:null}})};
  assert.equal(allTripStops([added,clearPin]).find(place=>place.id===added.id)?.coordinates,undefined,'a later explicit edit can remove the pin');
  const previousShape=event('previous-option-shape',{day:8,name:item.name,note:'Optional.',attractionId:item.id,lat:item.coordinates![0],lon:item.coordinates![1]});
  assert.deepEqual(allTripStops([previousShape]).find(place=>place.id===previousShape.id)?.coordinates,item.coordinates,'older attraction events with normal coordinates still project');
  const malformed=event('incomplete-option-pin',{...previousShape.data,optionLat:-33});
  assert.equal(allTripStops([malformed]).find(place=>place.id===malformed.id)?.coordinates,undefined,'a malformed QR cannot combine partial optional and ordinary coordinates');
  assert.equal(visibleExpenses(events).length,0,'a quote is never recorded as spending');
  const photo=placePhoto(days[7],stop)!;assert.equal(photo.localUrl,attractionPhotos['sydney-action-park'].localUrl);
  const bytes=new Uint8Array(await readFile(`public${photo.localUrl}`));
  const pdf=createTripPDF(events,{[photo.localUrl!]:bytes}).output();
  assert.match(pdf,/Sydney Action Park/);assert.match(pdf,/Mary and Andrew/);assert.match(pdf,/Tower_1/);assert.match(pdf,/CC BY 4\.0/);
  const rename:TripEvent={id:'renamed-attraction',kind:'note',createdAt:'2026-12-01T00:00:01.000Z',data:encodeStopChange(8,{op:'update',id:added.id,patch:{name:'Different water park'}})};
  assert.equal(placePhoto(days[7],allTripStops([added,rename]).find(place=>place.id===added.id)!),null,'a rename cannot silently keep an unrelated image');
  const remove:TripEvent={id:'removed-attraction',kind:'note',createdAt:'2026-12-01T00:00:02.000Z',data:encodeStopChange(8,{op:'delete',id:added.id})};
  assert.equal(linkedAttractionStops(item,allTripStops([added,remove])).length,0);
  assert.deepEqual(mergeEvents([added],[rename,remove]).find(e=>e.id===added.id),added,'compensating removal does not erase family history');
});

test('stable baseline links follow moves and existing or simultaneous family entries remain visible for review',()=>{
  const dream=at('dreamworld'),baseline=allTripStops([]),match=linkedAttractionStops(dream,baseline);
  assert.equal(match.length,1);assert.equal(match[0].id,'plan2-14-dreamworld');
  assert.equal(linkedAttractionStops(at('whitewater-world'),baseline)[0].id,match[0].id);
  const move:TripEvent={id:'move-dreamworld',kind:'note',createdAt:'2026-12-01T00:00:01.000Z',data:encodeStopChange(14,{op:'update',id:match[0].id,patch:{day:15}})};
  assert.equal(linkedAttractionStops(dream,allTripStops([move]))[0].day,15);
  assert.equal(attractionByName('Movie World')?.id,'movie-world');
  assert.equal(linkedAttractionStops(at('big-banana'),baseline).length,0,'the Coffs BP break is not the Big Banana attraction');
  assert.equal(linkedAttractionStops(at('sea-world'),baseline)[0].day,14);
  assert.equal(attractionByName('Dreamworld & WhiteWater World'),undefined,'ambiguous shared alias must not guess an addition');
  const item=at('cockatoo-island'),a=event('offline-phone-one',attractionEventData(item,7,'One family note.')),
    b=event('offline-phone-two',attractionEventData(item,8,'Another family note.'),'2026-12-01T00:00:01.000Z');
  const merged=mergeEvents([a],[b]);assert.equal(merged.length,2);
  assert.deepEqual(linkedAttractionStops(item,allTripStops(merged)).map(stop=>stop.day),[7,8], 'concurrent offline choices remain visible rather than silently losing either event');
  const generic=event('manually-added-place',{day:7,name:'Cockatoo Island',note:'Manual choice.'});
  assert.equal(linkedAttractionStops(item,allTripStops([generic]))[0].id,generic.id);
});

test('Aggu sees relevant static research, refuses duplicate proposals and can prepare an optional linked addition',()=>{
  assert.equal(attractionsInQuestion('How much is Currumbin for us?')[0].id,'currumbin');
  const snapshot=ticketResearchForQuestion('What does Dreamworld cost?');assert.ok(snapshot&&'attractions' in snapshot);
  assert.match(snapshot.notice,/10 December 2026/);assert.match(snapshot.notice,/not live/i);assert.match(snapshot.attractions![0].basis,/SkyPoint is excluded/);
  assert.equal(ticketResearchForQuestion('What is the weather?'),undefined);
  const answer=localAggu('How much is Currumbin?', 'guragam',17,allTripStops([]));
  assert.match(answer.reply,/A\$430/);assert.match(answer.reply,/3–17/);assert.match(answer.reply,/10 December 2026/);assert.match(answer.reply,/not a live quote/i);assert.equal(answer.toolCall,undefined);
  const duplicate=parseAgguTool('add_itinerary_stop',{dayNumber:14,title:'Dreamworld'});assert.ok(duplicate);
  assert.throws(()=>prepareAgguAction(duplicate,[]),/already on day 15/i);
  const sharedAlias=parseAgguTool('add_itinerary_stop',{dayNumber:14,title:'Dreamworld & WhiteWater World'});assert.ok(sharedAlias);
  assert.throws(()=>prepareAgguAction(sharedAlias,[]),/already on day 15/i,'an ambiguous catalogue alias must not bypass duplicate checks');
  const removed:TripEvent={id:'remove-dreamworld',kind:'note',createdAt:'2026-12-01T00:00:02.000Z',data:encodeStopChange(14,{op:'delete',id:'plan2-14-dreamworld'})};
  assert.throws(()=>prepareAgguAction(sharedAlias,[removed]),/matches more than one attraction/i,'a shared alias must be disambiguated even after the original stop is removed');
  const add=parseAgguTool('add_itinerary_stop',{dayNumber:8,title:'Sydney Action Park',time:'10:00',address:'Prospect, NSW',estimatedCostAud:50,notes:'Verify total.'});assert.ok(add);
  const plan=prepareAgguAction(add,[]);assert.equal(plan.data.attractionId,'sydney-action');assert.ok(Object.keys(plan.data).length<=15);
  assert.match(String(plan.data.note),/^Optional idea: Verify total/);assert.equal(plan.data.lat,undefined);assert.equal(plan.data.lon,undefined);
  assert.deepEqual([plan.data.optionLat,plan.data.optionLon],at('sydney-action').coordinates);
  assert.ok(safeSharedEvent(event('aggu-catalogue-event',plan.data)));assert.match(plan.rows.find(row=>row.label==='Planning status')!.after,/Optional/);
  assert.equal(allTripStops([event('aggu-catalogue-event',plan.data)]).find(s=>s.id==='aggu-catalogue-event')!.routeOption,true);
  assert.equal(safeSharedEvent(event('unsafe-attraction',{...plan.data,attractionId:'../bad'})),false);
});
