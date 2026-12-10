import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarText, createDayPDF, createPlacePDF, createTripPDF} from '../src/lib/documents';
import {readFile} from 'node:fs/promises';
import {placePhoto} from '../src/lib/place-photos';
import {days,chapters} from '../src/lib/trip';
import {placesForDay} from '../src/lib/trip-events';
import type {TripEvent} from '../src/lib/storage';

const edits:TripEvent[]=[
  {id:'place-unique',kind:'place',createdAt:'2026-12-01T00:00:00Z',data:{day:1,name:'Family detour',note:'Bring water',free:true}},
  {id:'note-unique',kind:'note',createdAt:'2026-12-01T00:00:01Z',data:{day:1,target:'Brisbane Airport (BNE)',note:'Meet near arrivals'}},
];

test('itinerary dates are contiguous and cover all seven chapters',()=>{
  assert.equal(days.length,23);assert.equal(chapters.length,7);
  for(let i=1;i<days.length;i++)assert.equal(Date.parse(days[i].date)-Date.parse(days[i-1].date),86400000);
  assert.equal(days[0].date,'2026-12-14');assert.equal(days[22].date,'2027-01-05');
});

test('edits and added stops appear in the master and place PDFs',()=>{
  const places=placesForDay(days[0],edits);
  assert.equal(places[0].note,'Meet near arrivals');assert.equal(places.at(-1)?.name,'Family detour');
  const pdf=createTripPDF(edits).output();
  for(const item of days)assert.ok(pdf.includes(`DAY ${item.number} | ${item.date}`),`missing day ${item.number}`);
  assert.ok(pdf.includes('Family detour'));assert.ok(pdf.includes('Meet near arrivals'));
  assert.ok(createPlacePDF(days[0],places.at(-1)!).output().includes('Family detour'));
  assert.ok(!pdf.includes('undefined'));
});

test('calendar is all-day, folds UTF-8 lines, includes edits, and escapes newline injection',()=>{
  const day={...days[0],places:placesForDay(days[0],edits),intro:'Long cafés and family time\r\nBEGIN:EVIL'};
  const ics=calendarText(day);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261214'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20261215'));
  assert.ok(ics.includes('BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT12H'));
  assert.equal(ics.split('BEGIN:VALARM').length-1,1);
  assert.ok(ics.includes('Family detour'));
  assert.ok(!ics.includes('\r\nBEGIN:EVIL'));
  assert.ok(ics.includes('\\nBEGIN:EVIL'));
  for(const line of ics.split('\r\n'))assert.ok(Buffer.byteLength(line,'utf8')<=75,`line is too long: ${line}`);
});

test('Sunday rental return is an all-day reminder, without an invented counter appointment',()=>{
  const ics=calendarText(days[20]).replace(/\r\n /g,'');
  assert.match(ics,/DTSTART;VALUE=DATE:20270103/);
  assert.match(ics,/normally closed Sunday/);
  assert.match(ics,/after-hours key drop/);
  assert.equal(ics.split('BEGIN:VEVENT').length-1,1);
  assert.ok(!ics.includes('20261219T000000Z'));
});


test('place, day and master PDF builders embed the selected photos with source and licence',async()=>{
  const photos:Record<string,Uint8Array>={};
  for(const day of days)for(const place of day.places){const photo=placePhoto(day,place)!;photos[photo.localUrl!]=await readFile(`public${photo.localUrl}`);}
  const place=createPlacePDF(days[0],days[0].places[0],photos).output();
  assert.equal((place.match(/\/Subtype \/Image/g)||[]).length,1);assert.match(place,/Kgbo/);assert.match(place,/creativecommons\.org/);assert.match(place,/commons\.wikimedia\.org/);
  const dayWithWildlife=createDayPDF(days[9],[],photos);
  const pageStreams=(dayWithWildlife.internal as unknown as {pages:string[][]}).pages.slice(1).map(page=>page?.join('\n')||'');
  for(const caption of ['Illustrative · koala at Billabong Zoo, not Featherdale Wildlife Park','The Three Sisters in the Blue Mountains']){
    const stream=pageStreams.find(page=>page.includes(caption));assert.ok(stream,`missing ${caption}`);assert.match(stream,/\/I\d+ Do/);assert.match(stream,/creativecommons\.org/);
  }
  const day=createDayPDF(days[0],edits,photos).output();
  assert.equal((day.match(/\/Subtype \/Image/g)||[]).length,3);assert.match(day,/Family detour/);assert.match(day,/PHOTO UNAVAILABLE/);assert.match(day,/not Yamanto Central/);
  const master=createTripPDF([],photos).output();assert.equal((master.match(/\/Subtype \/Image/g)||[]).length,new Set(days.flatMap(day=>day.places.map(place=>placePhoto(day,place)?.sha1))).size);assert.match(master,/Illustrative/);assert.match(master,/not Featherdale Wildlife Park/);
  const remote='https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Family_View.jpg/900px-Family_View.jpg';photos[remote]=photos['/places/base-3-4.jpg'];
  const family:TripEvent={id:'family-photo-extra',kind:'place',createdAt:'2026-12-01T00:00:00Z',data:{day:1,name:'Family photo stop',note:'',photo:remote,photoSource:'https://commons.wikimedia.org/wiki/File:Family_View.jpg',photoCredit:'Creator',photoLicense:'CC BY 4.0',photoHash:'f'.repeat(40)}};
  const populated=createTripPDF([family],photos);
  const masterPages=(populated.internal as unknown as {pages:string[][]}).pages.slice(1).map(page=>page?.join('\n')||'');
  for(const item of days){
    const page=masterPages.find(stream=>stream.includes(`DAY ${item.number} | ${item.date}`));assert.ok(page,`missing day ${item.number}`);
    // Prefix avoids PDF escaping of parentheses or typographic characters later in the name.
    assert.ok(page.includes(item.places[0].name.slice(0,12)),`day ${item.number} title and first stop should not be separated`);
  }
  // A trailing chapter rule must not create a page containing only the two footer texts.
  for(const [index,page] of masterPages.entries())assert.ok((page.match(/\bBT\b/g)||[]).length>2,`page ${index+1} has no content`);
  const missing=createPlacePDF(days[0],days[0].places[0]).output();assert.match(missing,/Photo unavailable in this export/);assert.match(missing,/commons\.wikimedia\.org/);
});
