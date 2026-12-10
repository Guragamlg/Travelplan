import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {days,chapters,COFFS_OVERNIGHT_NOTE} from '../src/lib/trip';
import {legacyDays} from '../src/lib/trip-legacy-v1';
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
    1:[/5:30 pm/,/Uncle/],2:[/no rental car/i],3:[/RAV4 Hybrid/,/Lone Pine/,/Coot-tha/,/Streets Beach/],
    4:[/50¢/,/Queen Street/,/Enchanted Garden/],5:[/Shorncliffe/,/Ipswich Nature Centre/,/full tank/i],
    6:[/5 am AEST/,/~920 km/,/~10.5 hours/,/~1.5 hours/,/Ballina \/ Woodburn/,/Big Banana/,/Heatherbrae \/ Nabiac/,/night 1 of 3/],
    7:[/Circular Quay/,/Opera House/,/Harbour Bridge/,/Manly ferry/,/Taronga Zoo/,/Darling Harbour/,/night 2 of 3/],
    8:[/Scenic World/,/Three Sisters/,/Bondi/,/4-Attraction Merlin Pass/,/Luna Park/,/Mrs Macquarie/,/night 3 of 3/],
    9:[/8 am AEDT/,/Port Stephens/,/Koala Hospital/,/Coffs Jetty/,/Cape Byron/,/not guaranteed/,/overnight/i],
    10:[/Orion Lagoon/,/Groceries/],11:[/Movie World OR Sea World/,/Surfers Paradise/,/RACQ/,/2-for-1/],
    12:[/Burleigh OR Kirra OR South Bank/,/feast/i,/closures/i],13:[/Pacific Fair OR Harbour Town/,/Wet’n’Wild OR Broadbeach/],
    14:[/Dreamworld/,/WhiteWater World/,/SkyPoint/,/pass/i],15:[/Tangalooma/,/North Stradbroke/,/SeaLink/,/50¢/],
    16:[/Australia Zoo/,/Glass House Mountains/,/Mooloolaba/],17:[/Currumbin/,/Burleigh Point/,/Australian Outback Spectacular/],
    18:[/South Bank/,/Surfers Paradise/,/8:30 pm/,/7:45 pm/,/midnight/],19:[/Gallery Walk/,/Curtis Falls/,/Glow Worm Caves/,/Springbrook/,/15%/],
    20:[/Chemist Warehouse/,/Coles/,/Brisbane DFO/,/Last full rental day/i],21:[/2027-01-03/,/normally closed Sunday/,/after-hours key drop/,/Monday handover/],
    22:[/zero-driving/i,/baggage weight/,/Farewell dinner/],23:[/UAE/,/Brisbane Airport/],
  };
  for(const [number,patterns] of Object.entries(expectations))for(const pattern of patterns)assert.match(text(Number(number)),pattern,`day ${number}: ${pattern}`);
  assert.equal(days[5].places.filter(place=>/break [123]/.test(place.name)).length,3);
  assert.equal(all.find(place=>place.id==='base-6-0')?.name,'Hertz Ipswich Downtown');
  assert.equal(days[20].places[0].id,'base-6-0');
  assert.equal(days[8].state,'NSW → QLD');assert.equal(days[5].state,'QLD → NSW');
  const reused=all.filter(place=>place.id?.startsWith('base-'));
  const safeReuses=new Set(['base-1-0','base-1-1','base-1-2','base-2-0','base-2-1','base-3-0','base-3-3','base-3-4','base-3-5','base-4-0','base-4-3','base-4-4','base-4-6','base-5-0','base-6-0','base-23-0']);
  assert.ok(reused.every(place=>safeReuses.has(place.id!)));
});

test('legacy indexed edits are recovered rather than attached to unrelated new stops',()=>{
  const movie=event('old-note-movie',encodeStopNote(7,'base-7-0','A family note about the old park day'),1);
  const named=event('old-note-named',{day:8,target:'Currumbin Wildlife Sanctuary',note:'Grandma loves the birds'},2);
  const moved=event('old-move-place',encodeStopChange(8,{op:'update',id:'base-8-2',patch:{day:9,note:'Old creek note'}}),3);
  const returnNote=event('old-return-note',encodeStopNote(6,'base-6-0','Keep this return reminder'),4);
  const stops=allTripStops([movie,named,moved,returnNote]);
  const oldMovie=stops.find(stop=>stop.id==='base-7-0');assert.equal(oldMovie?.legacy,true);assert.equal(oldMovie?.day,7);assert.equal(oldMovie?.note,'A family note about the old park day');
  assert.equal(stops.find(stop=>stop.id==='plan2-11-movieworld')?.note,days[10].places[0].note);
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
  const note=event('coffs-note-one',{day:9,target:DAY_NOTE_TARGET,note:COFFS_OVERNIGHT_NOTE},1);
  const remove=event('coffs-remove-one',encodeEntryChange(9,{op:'delete',id:note.id}),2);
  assert.equal(visibleDayNotes([note],9).length,1);assert.equal(visibleDayNotes([note,remove],9).length,0);
  assert.match(createTripPDF([note]).output(),/Optional Coffs Harbour overnight/);
  assert.ok(calendarText(days[8],[COFFS_OVERNIGHT_NOTE]).replace(/\r\n /g,'').includes('Optional Coffs Harbour overnight'));
  assert.equal(agguContext(allTripStops([note]),[note],9,'day 9').notes[0].text,COFFS_OVERNIGHT_NOTE);
});

test('map has three separate coloured loop groups and optional places are pins only',()=>{
  const stops=allTripStops([]),map=tripMapData(stops);
  assert.deepEqual(tripLoops.map(loop=>[loop.firstDay,loop.lastDay]),[[3,5],[6,9],[10,21]]);
  assert.deepEqual(new Set(map.line.features.map(feature=>feature.properties.loop)),new Set(['brisbane','sydney','coast']));
  for(const id of ['plan2-06-ballina','plan2-06-coffs','plan2-06-heatherbrae','plan2-08-mountains','plan2-15-straddie','plan2-16-zoo'])assert.ok(map.stops.features.some(feature=>feature.properties.id===id),id);
  // Geographically distinct alternatives each need the right pin and Maps link,
  // not one combined stop whose coordinates silently point at only one option.
  for(const [first,second] of [['plan2-07-manly','plan2-07-taronga'],['plan2-09-dunes','plan2-09-koala'],['plan2-11-movieworld','plan2-11-seaworld'],['plan2-12-beach','plan2-12-kirra'],['plan2-12-kirra','plan2-12-southbank'],['plan2-13-shopping','plan2-13-harbourtown'],['plan2-13-water','plan2-13-broadbeach']]){
    const a=map.stops.features.find(feature=>feature.properties.id===first),b=map.stops.features.find(feature=>feature.properties.id===second);
    assert.ok(a&&b,`${first} and ${second} have their own pins`);assert.notDeepEqual(a.geometry.coordinates,b.geometry.coordinates);
    assert.equal(a.properties.option,true);assert.equal(b.properties.option,true);
    assert.ok(!a.properties.name.includes(' OR ')&&!b.properties.name.includes(' OR '));
  }
  const optional=map.stops.features.find(feature=>feature.properties.id==='plan2-08-mountains')!;assert.equal(optional.properties.option,true);
  assert.ok(!map.line.features.some(feature=>feature.geometry.coordinates.some(point=>point[0]===optional.geometry.coordinates[0]&&point[1]===optional.geometry.coordinates[1])));
  assert.ok(map.line.features.some(feature=>feature.properties.loop==='sydney'&&feature.geometry.coordinates.length>5));
  assert.ok(stopsForDay(stops,6).length>=5);
});

test('offline Aggu rental, fuel and road-rule answers contain no old return booking',()=>{
  const stops=allTripStops([]);
  const rental=localAggu('tell me about the rental','dad',1,stops).reply;
  assert.match(rental,/16 December/);assert.match(rental,/Sunday 3 January/);assert.match(rental,/normally closed Sunday/);assert.doesNotMatch(rental,/19 December at 10/);
  const fuel=localAggu('petrol grade','dad',1,stops).reply;assert.match(fuel,/91 and 95/);assert.match(fuel,/fuel-door label/);
  const road=localAggu('demerit points','dad',1,stops).reply;assert.match(road,/19–22 December/);assert.match(road,/year-round/);
});

test('current SQL seeds are generated from exactly the same 23 public days',async()=>{
  for(const file of ['supabase/aus_trip_itinerary_seed.sql','supabase/aus_trip_itinerary_refresh_v3.sql']){
    const sql=await readFile(file,'utf8');const payloads=[...sql.matchAll(/\$day\$(.*?)\$day\$::jsonb/g)].map(match=>JSON.parse(match[1]));
    assert.deepEqual(payloads,days);assert.match(sql,/on conflict \(room_id,id\) do update/i);assert.match(sql,/payload->>'kind'='base_day'/);
    assert.doesNotMatch(sql,/private-sydney|private-base/i);
  }
});
