import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {roadStops} from '../src/lib/road-stops';

// Transcribed verification subset of Transport for NSW's NSW Rest Areas (CC BY 4.0),
// sourced 19 October 2026, via publicdata.au version 2026-09-14. See RouteMap for
// attribution and the version link. This is not a claim that facilities are open now.
test('the selected NSW rest-stop names, coordinates and directions match the cited snapshot',async()=>{
  const csv=await readFile('tests/fixtures/nsw-rest-areas-2026-09-14.csv','utf8');
  const rows=csv.trim().split('\n').slice(1).map(line=>line.split(','));
  assert.equal(rows.length,29);assert.equal(roadStops.length,rows.length);
  const recorded=(value:string)=>value==='Both Directions'?'Both directions recorded':value==='Westbound'?'Westbound recorded':value||'Direction not recorded';
  for(const [id,name,latitude,longitude,direction,vehicle,status] of rows){
    const item=roadStops.find(stop=>stop.id===id);assert.ok(item,`missing ${id}`);
    assert.equal(item.name,name.replace(/\s+/g,' '));assert.deepEqual(item.coordinates,[Number(latitude),Number(longitude)]);
    assert.equal(item.direction,recorded(direction));assert.match(vehicle,/LIGHT|Light/);assert.ok(status==='Open'||status==='');
  }
});
