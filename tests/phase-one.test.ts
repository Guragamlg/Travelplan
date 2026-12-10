import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {days,chapters,COFFS_OVERNIGHT_NOTE} from '../src/lib/trip';
import {legacyDays} from '../src/lib/trip-legacy-v1';
import {legacyDaysV2} from '../src/lib/trip-legacy-v2';
import {allTripStops,stopsForDay,visibleDayNotes} from '../src/lib/trip-events';
import {DAY_NOTE_TARGET,encodeEntryChange,encodeStopChange,encodeStopNote} from '../src/lib/trip-mutations';
import {tripLoops,tripMapData} from '../src/lib/trip-map';
import {localAggu} from '../src/lib/aggu-local';
import {agguContext} from '../src/lib/aggu-context';
import {calendarText,createTripPDF} from '../src/lib/documents';
import type {TripEvent} from '../src/lib/storage';

const event=(id:string,data:TripEvent['data'],second:number):TripEvent=>({id,kind:'note',data,createdAt:`2026-12-01T00:00:${String(second).padStart(2,'0')}.000Z`});
const text=(n:number)=>JSON.stringify(days[n-1]);

test('the unified 23-day plan has the agreed dates, choices, safety notes and durable unique IDs',()=>{
  assert.equal(days.length,23);assert.equal(chapters.length,7);
  assert.deepEqual(days.map(day=>day.number),Array.from({length:23},(_,i)=>i+1));
  for(let i=1;i<days.length;i++)assert.equal(Date.parse(days[i].date)-Date.parse(days[i-1].date),86400000);
  assert.equal(days[0].date,'2026-12-14');assert.equal(days[22].date,'2027-01-05');
  const all=days.flatMap(day=>day.places);const ids=all.map(place=>place.id);
  assert.ok(ids.every(id=>id&&/^[A-Za-z0-9_-]{5,83}$/.test(id)));assert.equal(new Set(ids).size,ids.length);
  const expectations:Record<number,RegExp[]>={
    1:[/5:30 pm/,/Uncle/],2:[/no rental car/i],3:[/RAV4 Hybrid/,/Lone Pine/,/Coot-tha/],
    4:[/50¢/,/QAGOMA/,/Streets Beach/],5:[/Springfield/,/Orion Lagoon/,/full tank/i,/EV/],
    6:[/5 am convoy/,/920 km/,/360 km/,/Ballina/,/Coffs Harbour/,/Thrumster/,/Heatherbrae/,/five nights/],
    7:[/Circular Quay/,/Opera House/,/Harbour Bridge/,/night 2 of 5/],
    8:[/Darling Harbour/,/Merlin Pass/,/night 3 of 5/],9:[/Scenic World/,/Three Sisters/,/Leura/,/night 4 of 5/],
    10:[/Featherdale/,/Blue Mountains/,/Marsden Park/,/friend/i,/night 5 of 5/],
    11:[/24 December/,/double demerits/,/Thrumster/,/Coffs Harbour/,/overnight/i],
    12:[/Christmas/,/home/i,/feast/i,/closures/i],13:[/Movie World/,/Wet’n’Wild/,/alternatives/i],
    14:[/Sea World/,/Surfers Paradise/],15:[/Dreamworld/,/WhiteWater World/,/seasonal/i],
    16:[/Tangalooma/,/North Stradbroke/,/SeaLink/,/Do not assume the island bus is 50¢/],
    17:[/Australia Zoo/],18:[/South Bank/,/8:30 pm/,/7:45 pm/,/midnight/],
    19:[/Currumbin/,/Burleigh Point/,/New Year/],20:[/Brisbane DFO/,/Skygate/],
    21:[/2027-01-03/,/normally closed Sunday/,/after-hours key drop/,/Monday handover/],
    22:[/zero-driving/i,/baggage weight/,/Farewell dinner/],23:[/UAE/,/Brisbane Airport/],
  };
  for(const [number,patterns] of Object.entries(expectations))for(const pattern of patterns)assert.match(text(Number(number)),pattern,`day ${number}: ${pattern}`);
  assert.equal(days[5].places.filter(place=>/break [123]/.test(place.name)).length,3);
  assert.equal(all.find(place=>place.id==='base-6-0')?.name,'Hertz Ipswich Downtown');
  assert.equal(days[20].places[0].id,'base-6-0');
  assert.equal(days[10].state,'NSW → QLD');assert.equal(days[5].state,'QLD → NSW');
  // A durable ID can move, but never silently identify a different stop. The
  // two renamed IDs below remain the same check-in and Sea World attraction.
  const previous=legacyDaysV2.flatMap(day=>day.places);
  for(const place of all){const old=previous.find(item=>item.id===place.id);if(old&&!['plan2-06-sydney','plan2-11-seaworld'].includes(place.id!))assert.equal(place.name,old.name,place.id);}
  assert.equal(all.find(place=>place.id==='plan2-06-sydney')?.name,'Sydney Airbnb · check-in');
  assert.equal(all.find(place=>place.id==='plan2-11-seaworld')?.name,'Sea World Gold Coast');
});

test('legacy indexed edits are recovered rather than attached to unrelated new stops',()=>{
  const movie=event('old-note-movie',encodeStopNote(7,'base-7-0','A family note about the old park day'),1);
  const named=event('old-note-named',{day:8,target:'Currumbin Wildlife Sanctuary',note:'Grandma loves the birds'},2);
  const moved=event('old-move-place',encodeStopChange(8,{op:'update',id:'base-8-2',patch:{day:9,note:'Old creek note'}}),3);
  const returnNote=event('old-return-note',encodeStopNote(6,'base-6-0','Keep this return reminder'),4);
  const stops=allTripStops([movie,named,moved,returnNote]);
  const oldMovie=stops.find(stop=>stop.id==='base-7-0');assert.equal(oldMovie?.legacy,true);assert.equal(oldMovie?.day,7);assert.equal(oldMovie?.note,'A family note about the old park day');
  assert.equal(stops.find(stop=>stop.id==='plan2-11-movieworld')?.note,days[12].places.find(place=>place.id==='plan2-11-movieworld')?.note);
  assert.equal(stops.find(stop=>stop.id==='base-8-1')?.note,'Grandma loves the birds');
  assert.equal(stops.find(stop=>stop.id==='base-8-1')?.legacy,true);
  assert.equal(stops.find(stop=>stop.id==='base-8-2')?.day,9);
  const rental=stops.find(stop=>stop.id==='base-6-0');assert.equal(rental?.day,21);assert.equal(rental?.core,true);assert.equal(rental?.note,'Keep this return reminder');
  assert.equal(allTripStops([]).some(stop=>stop.legacy),false);
  assert.ok(!stops.find(stop=>stop.id==='plan2-07-quay')?.note.includes('old park day'));
  const pdf=createTripPDF([movie,named]).output();assert.match(pdf,/PREVIOUS PLAN - REVIEW/);assert.match(pdf,/A family note about the old park day/);
  assert.match(agguContext(stops,[movie],7,'day 7').stops.find(stop=>stop.id==='base-7-0')?.name||'',/Previous plan: review/);
  assert.match(localAggu('day 7','dad',7,stops,false,[movie]).reply,/Previous plan: review/);
  assert.equal(legacyDays[6].places[0].name,'Warner Bros. Movie World');
});

test('legacy delete, restore and conditional undo remain deterministic',()=>{
  const edit=event('old-edit-one',encodeStopChange(7,{op:'update',id:'base-7-0',patch:{note:'Edited'}}),1);
  const remove=event('old-remove-one',encodeStopChange(7,{op:'delete',id:'base-7-0'}),2);
  const undo=event('old-undo-one',encodeStopChange(7,{op:'undo',id:'base-7-0',of:remove.id}),3);
  const current=allTripStops([undo,remove,edit]).find(stop=>stop.id==='base-7-0');
  assert.equal(current?.deleted,false);assert.equal(current?.note,'Edited');assert.equal(current?.revision,undo.id);
  assert.deepEqual(allTripStops([undo,remove,edit]),allTripStops([edit,remove,undo]));
});

test('one-click Coffs note is shareable, compensatable and included in calendar/PDF/Aggu',()=>{
  const note=event('coffs-note-one',{day:11,target:DAY_NOTE_TARGET,note:COFFS_OVERNIGHT_NOTE},1);
  const remove=event('coffs-remove-one',encodeEntryChange(11,{op:'delete',id:note.id}),2);
  assert.equal(visibleDayNotes([note],11).length,1);assert.equal(visibleDayNotes([note,remove],11).length,0);
  assert.match(createTripPDF([note]).output(),/Optional Coffs Harbour overnight/);
  assert.ok(calendarText(days[10],[COFFS_OVERNIGHT_NOTE]).replace(/\r\n /g,'').includes('Optional Coffs Harbour overnight'));
  assert.equal(agguContext(allTripStops([note]),[note],11,'day 11').notes[0].text,COFFS_OVERNIGHT_NOTE);
});

test('map has three separate coloured loop groups and optional places are pins only',()=>{
  const stops=allTripStops([]),map=tripMapData(stops);
  assert.deepEqual(tripLoops.map(loop=>[loop.firstDay,loop.lastDay]),[[3,5],[6,11],[12,21]]);
  assert.deepEqual(new Set(map.line.features.map(feature=>feature.properties.loop)),new Set(['brisbane','sydney','coast']));
  for(const id of ['plan2-06-ballina','plan2-06-coffs','plan2-06-heatherbrae','plan2-08-mountains','plan2-15-straddie','plan2-16-zoo'])assert.ok(map.stops.features.some(feature=>feature.properties.id===id),id);
  for(const [first,second] of [['phase5-10-featherdale','phase5-10-mountains'],['plan2-11-movieworld','plan2-13-water'],['plan2-15-straddie','plan2-15-moreton']]){
    const a=map.stops.features.find(feature=>feature.properties.id===first),b=map.stops.features.find(feature=>feature.properties.id===second);
    assert.ok(a&&b,`${first} and ${second} have their own pins`);assert.notDeepEqual(a.geometry.coordinates,b.geometry.coordinates);
    assert.equal(a.properties.option,true);assert.equal(b.properties.option,true);
  }
  const optional=map.stops.features.find(feature=>feature.properties.id==='plan2-15-moreton')!;
  assert.ok(!map.line.features.some(feature=>feature.geometry.coordinates.some(point=>point[0]===optional.geometry.coordinates[0]&&point[1]===optional.geometry.coordinates[1])));
  assert.ok(map.line.features.some(feature=>feature.properties.loop==='sydney'&&feature.geometry.coordinates.length>5));
  assert.ok(stopsForDay(stops,6).length>=5);
});

test('offline Aggu rental, fuel and road-rule answers contain no old return booking',()=>{
  const stops=allTripStops([]);
  const rental=localAggu('tell me about the rental','dad',1,stops).reply;
  assert.match(rental,/16 December/);assert.match(rental,/Sunday 3 January/);assert.match(rental,/normally closed Sunday/);assert.doesNotMatch(rental,/19 December at 10/);
  const fuel=localAggu('petrol grade','dad',1,stops).reply;assert.match(fuel,/91 and 95/);assert.match(fuel,/fuel-door label/);
  const road=localAggu('demerit points','dad',1,stops).reply;assert.match(road,/24 December northbound drive is within that period/);assert.match(road,/year-round/);
});

test('current SQL seed and guarded refresh contain exactly the 23 public days',async()=>{
  for(const file of ['supabase/aus_trip_itinerary_seed.sql','supabase/aus_trip_itinerary_refresh_v4.sql']){
    const sql=await readFile(file,'utf8');const payloads=[...sql.matchAll(/\$day\$(.*?)\$day\$::jsonb/g)].map(match=>JSON.parse(match[1]));
    assert.deepEqual(payloads,days);assert.match(sql,/payload->>'kind'='base_day'/);
    assert.match(sql,/REPLACE_WITH_FAMILY_KEY_SHA256/);assert.doesNotMatch(sql,/private-sydney|private-base/i);
  }
  const historical=await readFile('supabase/aus_trip_itinerary_refresh_v3.sql','utf8');
  assert.deepEqual([...historical.matchAll(/\$day\$(.*?)\$day\$::jsonb/g)].map(match=>JSON.parse(match[1])),legacyDaysV2);
});
