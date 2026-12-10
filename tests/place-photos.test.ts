import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {days} from '../src/lib/trip';
import {placePhotos} from '../src/data/placePhotos';
import {placePhoto,usedPhotoKeys} from '../src/lib/place-photos';
import {photoIdentityKeys,photoIsExcluded} from '../src/lib/photo-identity';
import {allTripStops} from '../src/lib/trip-events';
import {encodeStopChange} from '../src/lib/trip-mutations';
import {safeSharedEvent} from '../src/lib/validate-shared-event';
import {resetDevelopmentLimits} from '../src/lib/api-security';
import {POST as lookupPhoto} from '../src/app/api/place-photo/route';
import {findPlacePhoto,photoAlreadyUsed,photoEventFields} from '../src/lib/place-photo-client';
import {prepareAgguAction} from '../src/lib/aggu-actions';
import {parseAgguTool} from '../src/lib/aggu-schema';
import {validatePhotoSelection} from '../scripts/photo-selection-validation.mjs';
import {mergeEvents} from '../src/lib/storage';
import type {TripEvent} from '../src/lib/storage';

const createdAt='2026-12-01T00:00:00.000Z';
function added(id:string,fields:Record<string,string|number|boolean>,time=createdAt):TripEvent {
  return {id,kind:'place',createdAt:time,data:{day:3,name:'Family addition',note:'',free:false,...fields}};
}
function image(name:string,hash:string){return {
  photo:`https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/${name}.jpg/900px-${name}.jpg`,
  photoSource:`https://commons.wikimedia.org/wiki/File:${name}.jpg`,photoCredit:'A photographer',photoLicense:'CC BY 4.0',photoHash:hash,
};}

test('current stops and retained legacy photos are attributed, offline and duplicated only by reviewed aliases',async()=>{
  const picks=JSON.parse(await readFile('scripts/place-photo-selection.json','utf8')) as Array<{id:string;aliasOf?:string;sha1:string;source:string;credit:string;license:string;url:string}>;
  validatePhotoSelection(picks);
  assert.equal(picks.length,84);assert.equal(picks.filter(item=>!item.aliasOf).length,75);
  assert.equal(Object.keys(placePhotos).length,picks.length);
  const stops=days.flatMap(day=>day.places.map(place=>({day,place,photo:placePhoto(day,place)})));
  assert.equal(stops.length,53);assert.equal(new Set(stops.map(x=>x.photo?.localUrl)).size,stops.length);
  for(const day of days){
    const seen=new Set<string>();
    for(const place of day.places){
      const photo=placePhoto(day,place);assert.ok(photo,`missing ${place.id}`);
      for(const key of photoIdentityKeys(photo)){assert.ok(!seen.has(key),`duplicate ${key} on day ${day.number}`);seen.add(key);}
    }
  }
  const originalHashes=new Set<string>();
  for(const item of picks){
    const photo=placePhotos[item.id];assert.ok(photo,`missing retained photo ${item.id}`);
    assert.equal(photo.localUrl,`/places/${item.id}.jpg`);assert.ok(photo.caption&&photo.alt&&photo.credit&&photo.license);
    assert.match(photo.source,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    assert.match(photo.license,/^(CC BY(?:-SA)? [234]\.[05]|CC0|Public domain)$/);
    if(photo.license.startsWith('CC'))assert.match(photo.licenseUrl||'',/^https:\/\/creativecommons\.org\//);
    const bytes=await readFile(`public${photo.localUrl}`);assert.ok(bytes.length>2000);assert.deepEqual([...bytes.slice(0,2)],[0xff,0xd8]);
    const digest=createHash('sha256').update(bytes).digest('hex');assert.equal(digest,photo.localSha256);
    if(item.aliasOf){const original=placePhotos[item.aliasOf];assert.ok(original);assert.equal(photo.sha1,original.sha1);assert.equal(photo.localSha256,original.localSha256);}
    else{assert.ok(!originalHashes.has(digest),`duplicate original bytes: ${item.id}`);originalHashes.add(digest);}
  }
  const manifest=await readFile('public/places/manifest.js','utf8');
  const urls=JSON.parse(manifest.slice(manifest.indexOf(' = ')+3).trim().replace(/;$/,''));
  assert.deepEqual(new Set(urls),new Set(Object.values(placePhotos).map(photo=>photo.localUrl)));
  for(const id of ['base-1-2','base-2-0','base-2-1','plan2-06-sydney','plan2-07-airbnb','plan2-08-airbnb','plan2-09-checkout','plan2-09-koala','plan2-10-rest','plan2-12-feast','plan2-22-dinner','plan2-06-coffs']){
    assert.equal(placePhotos[id].illustrative,true,id);assert.match(placePhotos[id].caption,/illustrative/i,id);assert.match(placePhotos[id].caption,/not /i,id);
  }
  assert.match(placePhotos['base-1-2'].caption,/not Yamanto Central/i);
  assert.match(placePhotos['plan2-09-koala'].caption,/not the Koala Hospital/i);
  assert.throws(()=>validatePhotoSelection([...picks,{...picks[0],id:'undocumented-copy'}]),/Undocumented duplicate/);
  const alias=picks.find(item=>item.aliasOf)!;
  assert.throws(()=>validatePhotoSelection([...picks.filter(item=>item.id!==alias.id),{...alias,credit:'Someone else'}]),/Invalid reviewed alias/);
});

test('photo identity works across thumbnail sizes and hashes; missing or renamed stops never use a regional fallback',()=>{
  const item=image('Sunset_Lookout','a'.repeat(40));
  assert.deepEqual(photoIdentityKeys({source:item.photoSource,sha1:item.photoHash}),['file:sunset lookout.jpg',`sha1:${'a'.repeat(40)}`]);
  const keys=new Set(photoIdentityKeys({source:item.photoSource,sha1:item.photoHash}));
  assert.ok(photoIsExcluded({url:item.photo.replace('900px-','320px-')},keys));
  assert.ok(photoIsExcluded({source:'https://commons.wikimedia.org/wiki/File:Different.jpg',sha1:item.photoHash},keys));
  const day=days[0],original=day.places[0];
  assert.equal(placePhoto(day,{...original,name:'A different airport'}),null);
  assert.equal(placePhoto(day,{id:'unrecognised',name:'Unknown',note:'',kind:'sight'}),null);
  const move:TripEvent={id:'move-a-stop',kind:'note',createdAt,data:encodeStopChange(1,{op:'update',id:original.id!,patch:{day:4}})};
  const moved=allTripStops([move]).find(stop=>stop.id===original.id)!;
  assert.equal(placePhoto(days[3],moved)?.localUrl,`/places/${original.id}.jpg`);
  const rename:TripEvent={id:'rename-a-stop',kind:'note',createdAt,data:encodeStopChange(1,{op:'update',id:original.id!,patch:{name:'Another airport'}})};
  assert.equal(placePhoto(day,allTripStops([rename]).find(stop=>stop.id===original.id)!),null);
});

test('unconfirmed, renamed, unsafe and concurrent duplicate family images cannot silently appear',()=>{
  const first=added('event-photo-first',image('Family_Lookout','c'.repeat(40)));
  const second=added('event-photo-second',image('Family_Lookout','c'.repeat(40)),'2026-12-01T00:00:01.000Z');
  const oldFields=image('Unconfirmed','d'.repeat(40));delete (oldFields as Partial<typeof oldFields>).photoHash;
  const unconfirmed=added('event-photo-old',oldFields,'2026-12-01T00:00:02.000Z');
  const built=placePhotos['base-3-4'];const collision=added('event-photo-built',{photo:built.url,photoSource:built.source,photoCredit:built.credit,photoLicense:built.license,photoHash:built.sha1},'2026-12-01T00:00:03.000Z');
  assert.ok(safeSharedEvent(first));assert.ok(safeSharedEvent(second));assert.ok(safeSharedEvent(collision));
  const stops=allTripStops([second,first,unconfirmed,collision]);
  assert.ok(placePhoto(days[2],stops.find(s=>s.id===first.id)!));
  for(const event of [second,unconfirmed,collision])assert.equal(placePhoto(days[2],stops.find(s=>s.id===event.id)!),null,event.id);
  const rename:TripEvent={id:'rename-family',kind:'note',createdAt:'2026-12-01T00:00:04.000Z',data:encodeStopChange(3,{op:'update',id:first.id,patch:{name:'Something else'}})};
  assert.equal(placePhoto(days[2],allTripStops([first,rename]).find(s=>s.id===first.id)!),null);
  const unsafe=added('event-photo-unsafe',{...image('Unsafe','e'.repeat(40)),photoLicenseUrl:'https://evil.example/license'});
  assert.equal(safeSharedEvent(unsafe),false);assert.equal(placePhoto(days[2],allTripStops([unsafe]).find(s=>s.id===unsafe.id)!),null);
  assert.ok(usedPhotoKeys(stops).includes(`sha1:${built.sha1}`));
});

function page(title:string,sha1:string,artist='Creator',description='Sunset View Brisbane'){
  return {title:`File:${title}.jpg`,index:1,imageinfo:[{thumburl:`https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/${title}.jpg/900px-${title}.jpg`,
    descriptionurl:`https://commons.wikimedia.org/wiki/File:${title}.jpg`,mime:'image/jpeg',width:1200,sha1,
    extmetadata:{ImageDescription:{value:description},Artist:{value:artist},LicenseShortName:{value:'CC BY 4.0'},LicenseUrl:{value:'https://creativecommons.org/licenses/by/4.0/'},Restrictions:{value:''}}}]};
}
function request(data:unknown){return new Request('http://localhost/api/place-photo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});}

test('Commons suggestions filter uncredited and wrong-location results and apply exclusions after cache lookup',async()=>{
  resetDevelopmentLimits();const original=globalThis.fetch;let calls=0;
  const unknown=page('Sunset_View_Brisbane_unknown','0'.repeat(40),'Unknown author');unknown.index=0;
  const a=page('Sunset_View_Brisbane_A','a'.repeat(40));a.index=1;
  const b=page('Sunset_View_Brisbane_B','b'.repeat(40));b.index=2;Object.assign(b.imageinfo[0].extmetadata,{Attribution:{value:'Required Credit'}});
  const wrong=page('Sunset_View_Elsewhere','f'.repeat(40),'Creator','Sunset View Sydney');wrong.index=3;
  globalThis.fetch=async(input,init)=>{const url=String(input);if(!url.startsWith('https://commons.wikimedia.org/w/api.php'))return original(input,init);calls++;return Response.json({query:{pages:[unknown,a,b,wrong]}});};
  try{
    const one=await lookupPhoto(request({place:'Sunset View',location:'Brisbane',exclude:[`sha1:${'a'.repeat(40)}`]}));assert.equal(one.status,200);
    const onePhoto=(await one.json()).photo;assert.equal(onePhoto.sha1,'b'.repeat(40));assert.equal(onePhoto.credit,'Required Credit');
    const two=await lookupPhoto(request({place:'Sunset View',location:'Brisbane',exclude:[`sha1:${'b'.repeat(40)}`]}));assert.equal(two.status,200);
    assert.equal((await two.json()).photo.sha1,'a'.repeat(40));assert.equal(calls,1,'candidate lists may cache, but selected results may not');
    const all=await lookupPhoto(request({place:'Sunset View',location:'Brisbane',exclude:[`sha1:${'a'.repeat(40)}`,`sha1:${'b'.repeat(40)}`]}));assert.equal((await all.json()).photo,null);
    const malformed=await lookupPhoto(request({place:'x',exclude:['https://evil.test']}));assert.equal(malformed.status,400);
  }finally{globalThis.fetch=original;}
});

test('client sends baseline exclusions and refuses duplicated or unsafe suggestions',async()=>{
  const original=globalThis.fetch,baseline=placePhotos['base-3-4'];let sent:string[]=[];
  globalThis.fetch=async(_input,init)=>{
    sent=JSON.parse(String(init?.body)).exclude;
    return Response.json({photo:{url:baseline.url,source:baseline.source,credit:baseline.credit,license:baseline.license,licenseUrl:baseline.licenseUrl,sha1:baseline.sha1,alt:'A view',caption:'A view'}});
  };
  try{assert.equal(await findPlacePhoto('Lookout','Brisbane',allTripStops([])),null);assert.ok(sent.includes(`sha1:${baseline.sha1}`));assert.ok(photoAlreadyUsed({...baseline,alt:'View'},allTripStops([])));}
  finally{globalThis.fetch=original;}
});


test('fully detailed Aggu stop and reviewed photo retain licence through 15-field sync and projection',()=>{
  const call=parseAgguTool('add_itinerary_stop',{dayNumber:3,title:'Detailed family lookout',category:'nature',time:'09:45',address:'1 Example Road, Brisbane',
    coordinates:{lat:-27.45,lon:153.05},notes:'Bring water.',estimatedCostAud:12.5});assert.ok(call);
  const photo={url:'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Family_View.jpg/900px-Family_View.jpg',source:'https://commons.wikimedia.org/wiki/File:Family_View.jpg',
    credit:'Example Creator',license:'CC BY-SA 3.0 au',licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/au/',sha1:'f'.repeat(40),alt:'A family view',caption:'A family view · verify this match',illustrative:false};
  const data={...prepareAgguAction(call,[]).data,...photoEventFields(photo)};
  assert.equal(Object.keys(data).length,15);assert.equal(data.free,undefined);
  const event:TripEvent={id:'fully-detailed-aggu-photo',kind:'place',data,createdAt};
  assert.ok(safeSharedEvent(event));const received=mergeEvents([],JSON.parse(JSON.stringify([event])));
  assert.deepEqual(received,[event]);const stop=allTripStops(received).find(item=>item.id===event.id)!;
  assert.equal(stop.free,false);assert.equal(stop.kind,'nature');assert.equal(stop.time,'09:45');assert.equal(stop.address,'1 Example Road, Brisbane');
  assert.deepEqual(stop.coordinates,[-27.45,153.05]);assert.equal(stop.estimatedCostAud,12.5);
  const resolved=placePhoto(days[2],stop);assert.ok(resolved);assert.equal(resolved.licenseUrl,photo.licenseUrl);assert.equal(resolved.sha1,photo.sha1);
  assert.equal(safeSharedEvent({...event,data:{...data,extra:'over the limit'}}),false);
});
