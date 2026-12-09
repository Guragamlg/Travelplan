import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarText, createPlacePDF, createTripPDF} from '../src/lib/documents';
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
