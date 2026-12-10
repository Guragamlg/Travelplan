import type { TripEvent } from './storage';
import { days, type Day, type Place, type PlaceKind } from './trip';
import { legacyDays } from './trip-legacy-v1';
import { legacyDaysV2 } from './trip-legacy-v2';
import { placePhotos } from '../data/placePhotos';
import { attractionPhotos } from '../data/attractionPhotos';
import { photoIdentityKeys } from './photo-identity';
import { attractionById, attractionPhoto } from './attraction-guide';
import { safeSharedEvent } from './validate-shared-event';
import { resolveAgguBatches } from './aggu-batch';
import { CORE_STOP_IDS, DAY_NOTE_TARGET, STOP_NOTE_PREFIX, parseEntryChange, parseStopChange } from './trip-mutations';

export type TripStop = Place & { id:string; day:number; order:number; deleted:boolean; core:boolean; revision:string; legacy?:boolean };
const kinds:PlaceKind[]=['nature','sight','food','activity','logistics'];
/** The raw history stays intact for sync; every view consumes this validated,
 * all-or-nothing projection of AI batches. */
export function effectiveTripEvents(events:TripEvent[]){return resolveAgguBatches(events,safeSharedEvent).events;}
export function aiBatchHistory(events:TripEvent[]){return resolveAgguBatches(events,safeSharedEvent).batches;}
// Expansion already orders parent transactions and their children. Sorting the
// children again could interleave a same-timestamp event inside a transaction.
function ordered(events:TripEvent[]){return effectiveTripEvents(events);}

/** A coordinated restore is a newer compensating mutation. Restore only the
 * fields its original change affected, so an intervening offline edit to an
 * unrelated field is not lost. Legacy standalone undo remains conditional. */
function restoreChangedStopFields(current:TripStop,before:TripStop,after:TripStop,revision:string):TripStop {
  const restored={...current},target=restored as unknown as Record<string,unknown>;
  const old=before as unknown as Record<string,unknown>,changed=after as unknown as Record<string,unknown>;
  for(const key of new Set([...Object.keys(old),...Object.keys(changed)])){
    if(key==='id'||key==='revision'||JSON.stringify(old[key])===JSON.stringify(changed[key]))continue;
    if(Object.prototype.hasOwnProperty.call(old,key))target[key]=old[key];else delete target[key];
  }
  // A separately edited name/address means the old pin and photo no longer
  // prove a match for this combination of location fields.
  if((current.name!==after.name||current.address!==after.address)&&(restored.name!==current.name||restored.address!==current.address)){
    restored.coordinates=undefined;restored.coordinatesApproximate=false;restored.photoInvalidated=true;
    restored.photoUrl=undefined;restored.photoSource=undefined;restored.photoCredit=undefined;restored.photoLicense=undefined;
    restored.photoAlt=undefined;restored.photoCaption=undefined;restored.photoHash=undefined;restored.photoLicenseUrl=undefined;
  }
  restored.revision=revision;return restored;
}

/** A deterministic projection of the current plan and immutable room history.
 * Old IDs are never reassigned to different places. An edited old stop without a
 * direct successor is recovered for review, rather than silently misapplying or
 * dropping its history. Deletion/undo remain compensating events. */
export function allTripStops(events:TripEvent[], baseline:Day[]=days):TripStop[] {
  const stops:TripStop[]=baseline.flatMap(day=>day.places.map((place,index)=>{
    const id=place.id || `base-${day.number}-${index}`;
    return {...place,id,day:day.number,order:index,deleted:false,core:CORE_STOP_IDS.has(id),revision:id};
  }));
  const byId=new Map(stops.map(stop=>[stop.id,stop]));
  const resolved=resolveAgguBatches(events,safeSharedEvent),sorted=resolved.events;
  const batchUndoChildren=new Set(resolved.batches.filter(item=>item.accepted&&item.batch.undoOf).flatMap(item=>item.batch.changes.map(child=>child.id)));
  const legacy=[...legacyDaysV2.flatMap(day=>day.places.map((place,index)=>({place,day:day.number,id:place.id||`base-${day.number}-${index}`}))),
    ...legacyDays.flatMap(day=>day.places.map((place,index)=>({place,day:day.number,id:`base-${day.number}-${index}`})))];
  const familyIds=new Set<string>();
  const referenced=new Set<string>();
  for(const event of sorted){
    if(event.kind!=='note')continue;
    const change=parseStopChange(event);
    if(change)referenced.add(change.id);
    const target=event.data.target;
    if(typeof target!=='string')continue;
    if(target.startsWith(STOP_NOTE_PREFIX))referenced.add(target.slice(STOP_NOTE_PREFIX.length));
    else if(!target.startsWith('__'))for(const old of legacy)if(old.day===event.data.day&&old.place.name===target)referenced.add(old.id);
  }
  for(const old of legacy){
    if(!referenced.has(old.id)||byId.has(old.id))continue;
    const stop:TripStop={...old.place,id:old.id,day:old.day,order:2000+stops.length,deleted:false,core:CORE_STOP_IDS.has(old.id),revision:old.id,legacy:true,routeOption:true};
    stops.push(stop);byId.set(stop.id,stop);
  }
  const beforeChange=new Map<string,TripStop>(),afterChange=new Map<string,TripStop>();
  for(const event of sorted){
    if(event.kind==='place'){
      const {name,note,free,lat,lon,optionLat,optionLon,photo,photoSource,photoCredit,photoLicense,photoAlt,photoCaption,photoHash,photoLicenseUrl,category,time,address,estimatedCostAud,attractionId,order,coordinatesApproximate,completed,scheduled}=event.data;
      const optional=typeof attractionId==='string'&&/^[a-z0-9-]{1,80}$/.test(attractionId);
      // The named option fields are ignored by pre-guide clients, preventing
      // them from drawing an optional idea into the mandatory planning line.
      // Ordinary lat/lon still support previously recorded attraction events.
      const hasOptionPoint=optional&&(optionLat!==undefined||optionLon!==undefined);
      const latitude=hasOptionPoint?optionLat:lat,longitude=hasOptionPoint?optionLon:lon;
      const coordinates: [number,number] | undefined = typeof latitude==='number' && typeof longitude==='number' && latitude>=-90 && latitude<=90 && longitude>=-180 && longitude<=180 ? [latitude,longitude] : undefined;
      // Older auto-enriched photos were not explicitly confirmed and may match a
      // different place. Keep the underlying event, but do not display that image.
      // New suggestions carry their original SHA-1 after a human has reviewed them.
      const imageFields={photo,photoSource,photoCredit,photoLicense,photoHash,
        ...(photoAlt!==undefined?{photoAlt}:{}),...(photoCaption!==undefined?{photoCaption}:{}),...(photoLicenseUrl!==undefined?{photoLicenseUrl}:{})};
      const attributed=typeof photoHash==='string'&&safeSharedEvent({id:'photo-check',kind:'place',createdAt:event.createdAt,
        data:{day:event.data.day,name:'Photo check',note:'',...imageFields}});
      const day=Number(event.data.day), id=event.id;
      const stop:TripStop={id,day,order:typeof order==='number'?order:1000+stops.length,deleted:false,core:false,revision:id,name:String(name),note:String(note),
        kind:typeof category==='string'&&kinds.includes(category as PlaceKind)?category as PlaceKind:'sight',free:free===true,coordinates,
        ...(coordinatesApproximate===true?{coordinatesApproximate:true}:{}),...(typeof completed==='boolean'?{completed}:{}),
        // Existing guide ideas remain optional. An explicitly scheduled attraction
        // may join the route, while its separate option pin remains old-client safe.
        ...(optional?{attractionId:attractionId as string,routeOption:scheduled!==true,scheduled:scheduled===true}:{}),
        ...(typeof time==='string'?{time}:{}),...(typeof address==='string'?{address}:{}),
        ...(typeof estimatedCostAud==='number'?{estimatedCostAud}:{}),
        photoUrl:attributed?photo as string:undefined,photoSource:attributed?photoSource as string:undefined,
        photoCredit:attributed?photoCredit as string:undefined,photoLicense:attributed?photoLicense as string:undefined,
        photoAlt:attributed&&typeof photoAlt==='string'?photoAlt:undefined,photoCaption:attributed&&typeof photoCaption==='string'?photoCaption:undefined,
        photoHash:attributed&&typeof photoHash==='string'?photoHash:undefined,photoLicenseUrl:attributed&&typeof photoLicenseUrl==='string'?photoLicenseUrl:undefined};
      if(!byId.has(id)){stops.push(stop);byId.set(id,stop);familyIds.add(id);}
      continue;
    }
    if(event.kind!=='note')continue;
    const change=parseStopChange(event);
    if(change){
      const stop=byId.get(change.id);if(!stop)continue;
      if(change.op==='undo'){
        const prior=beforeChange.get(change.from||change.of),after=afterChange.get(change.of);
        // Reviewed batch restores replay as field-level LWW compensations; an
        // earlier offline edit must not cause only part of the restore to run.
        // Old standalone undos keep their original revision guard.
        const coordinated=batchUndoChildren.has(event.id);
        if(prior&&prior.id===stop.id&&((coordinated&&after?.id===stop.id)||(!coordinated&&stop.revision===change.of))){
          beforeChange.set(event.id,{...stop});
          const restored=coordinated?restoreChangedStopFields(stop,prior,after!,event.id):{...prior,revision:event.id};
          afterChange.set(event.id,{...restored});
          const index=stops.indexOf(stop);stops[index]=restored;byId.set(stop.id,restored);
        }
        continue;
      }
      beforeChange.set(event.id,{...stop});
      if(change.op==='delete')stop.deleted=true;
      else if(change.op==='restore')stop.deleted=false;
      else {
        const patch=change.patch;
        if(patch.day!==undefined&&patch.day!==stop.day){stop.day=patch.day;stop.order=1000+stops.length;}
        const locationChanged=(patch.name!==undefined&&patch.name!==stop.name)||(patch.address!==undefined&&patch.address!==stop.address);
        if(patch.name!==undefined)stop.name=patch.name;
        if(locationChanged){
          // The resolver can otherwise find a bundled image by unchanged ID and
          // name even after an address edit; suppress all sources until re-review.
          stop.photoInvalidated=true;
          if(patch.lat===undefined&&patch.lon===undefined){stop.coordinates=undefined;stop.coordinatesApproximate=false;}
          stop.photoUrl=undefined;stop.photoSource=undefined;stop.photoCredit=undefined;stop.photoLicense=undefined;
          stop.photoAlt=undefined;stop.photoCaption=undefined;stop.photoHash=undefined;stop.photoLicenseUrl=undefined;
        }
        if(patch.note!==undefined)stop.note=patch.note;
        if(patch.kind!==undefined)stop.kind=patch.kind;
        if(patch.time!==undefined)stop.time=patch.time;
        if(patch.address!==undefined)stop.address=patch.address;
        if(patch.estimatedCostAud!==undefined)stop.estimatedCostAud=patch.estimatedCostAud??undefined;
        if(patch.order!==undefined)stop.order=patch.order;
        if(patch.completed!==undefined)stop.completed=patch.completed;
        if(patch.coordinatesApproximate!==undefined)stop.coordinatesApproximate=patch.coordinatesApproximate;
        if(patch.lat===null&&patch.lon===null)stop.coordinates=undefined;
        else if(typeof patch.lat==='number'&&typeof patch.lon==='number')stop.coordinates=[patch.lat,patch.lon];
      }
      stop.revision=event.id;afterChange.set(event.id,{...stop});continue;
    }
    if(typeof event.data.target==='string'&&event.data.target.startsWith(STOP_NOTE_PREFIX)){
      const stop=byId.get(event.data.target.slice(STOP_NOTE_PREFIX.length));
      if(stop){stop.note=String(event.data.note);stop.revision=event.id;}
      continue;
    }
    // Legacy name/day notes are associated with their original stop identities.
    // Never attach one to a different new stop that happens to occupy its slot.
    if(typeof event.data.target==='string'&&!event.data.target.startsWith('__')){
      const target=event.data.target;
      const oldIds=new Set(legacy.filter(item=>item.day===event.data.day&&item.place.name===target).map(item=>item.id));
      for(const stop of stops){
        const oldMatch=oldIds.has(stop.id);
        const familyMatch=familyIds.has(stop.id)&&stop.day===event.data.day&&stop.name===target;
        const currentMatch=!oldIds.size&&stop.day===event.data.day&&stop.name===target;
        if(oldMatch||familyMatch||currentMatch){stop.note=String(event.data.note);stop.revision=event.id;}
      }
    }
  }
  // Concurrent offline edits can choose the same Wikimedia file. Resolve that
  // deterministically after sync: baseline sources are reserved; then the first
  // family event keeps the image and later duplicates display 'unavailable'.
  const used=new Set([...Object.values(placePhotos),...Object.values(attractionPhotos)].flatMap(photoIdentityKeys));
  for(const stop of stops){
    if(placePhotos[stop.id]||!stop.photoUrl)continue;
    const keys=photoIdentityKeys({url:stop.photoUrl,source:stop.photoSource,sha1:stop.photoHash});
    if(!keys.length||keys.some(key=>used.has(key))){
      stop.photoUrl=undefined;stop.photoSource=undefined;stop.photoCredit=undefined;stop.photoLicense=undefined;
      stop.photoAlt=undefined;stop.photoCaption=undefined;stop.photoHash=undefined;stop.photoLicenseUrl=undefined;
    }else for(const key of keys)used.add(key);
  }
  // Concurrent scheduling on disconnected devices can create two entries for
  // one catalogue attraction. Keep both entries, but never repeat its photo on
  // the same day. The earlier deterministic event keeps the image.
  const catalogueImages=new Map<number,Set<string>>();
  for(const stop of stops){
    if(stop.deleted||stop.photoInvalidated||!stop.attractionId)continue;
    const attraction=attractionById(stop.attractionId);
    if(!attraction||attraction.photo.type!=='attraction'||stop.name!==attraction.name)continue;
    const photo=attractionPhoto(attraction);if(!photo)continue;
    const keys=photoIdentityKeys(photo),seen=catalogueImages.get(stop.day)||new Set<string>();
    if(keys.some(key=>seen.has(key)))stop.photoInvalidated=true;
    else for(const key of keys)seen.add(key);
    catalogueImages.set(stop.day,seen);
  }
  // A recovered legacy stop may use the same reviewed original as its Phase 5
  // successor. Keep both records, but suppress the later image on that day.
  const seenByDay=new Map<number,Set<string>>();
  for(const stop of stops){
    if(stop.deleted||stop.photoInvalidated)continue;
    const built=placePhotos[stop.id];
    const photo=built&&built.stopName===stop.name?built:null;
    if(!photo)continue;
    const seen=seenByDay.get(stop.day)||new Set<string>(),keys=photoIdentityKeys(photo);
    if(keys.some(key=>seen.has(key)))stop.photoInvalidated=true;
    else for(const key of keys)seen.add(key);
    seenByDay.set(stop.day,seen);
  }
  return stops;
}
/** Check against the latest observed history immediately before writing. This
 * cannot prevent simultaneous edits on two disconnected devices. */
export function assertStopRevision(events:TripEvent[],id:string,revision:string,allowDeleted=false):void {
  const stop=allTripStops(events).find(item=>item.id===id);
  if(!stop||(!allowDeleted&&stop.deleted)||stop.revision!==revision)throw new Error('This stop changed while you were editing. Close and reopen it to review the latest version.');
}
export function stopsForDay(stops:TripStop[],day:number):TripStop[]{
  return stops.filter(stop=>stop.day===day&&!stop.deleted)
    .sort((a,b)=>a.order-b.order||(a.time&&b.time?a.time.localeCompare(b.time):0)||(a.id<b.id?-1:a.id>b.id?1:0));
}
export function placesForDay(day:Day,events:TripEvent[]):TripStop[]{
  const baseline=days.map(item=>item.number===day.number?day:item);
  return stopsForDay(allTripStops(events,baseline),day.number);
}
function entryVisibility(events:TripEvent[]){
  const deleted=new Map<string,boolean>();
  for(const event of ordered(events)){const change=parseEntryChange(event);if(change&&change.op!=='update')deleted.set(change.id,change.op==='delete');}
  return deleted;
}
export function visibleExpenses(events:TripEvent[]):TripEvent[]{
  const sorted=ordered(events), deleted=entryVisibility(events), expenses=new Map<string,TripEvent>();
  for(const event of sorted){
    if(event.kind==='expense')expenses.set(event.id,{...event,data:{...event.data}});
    const change=parseEntryChange(event);
    if(change?.op!=='update')continue;
    const target=expenses.get(change.id);if(!target)continue;
    for(const [key,value] of Object.entries(change.patch)){
      if(value===null)delete target.data[key];else if(value!==undefined)target.data[key]=value;
    }
  }
  return [...expenses.values()].filter(event=>!deleted.get(event.id));
}
export function visiblePings(events:TripEvent[]):TripEvent[]{
  const deleted=entryVisibility(events);return ordered(events).filter(event=>event.kind==='ping'&&!deleted.get(event.id));
}
export function visibleDayNotes(events:TripEvent[],day:number):TripEvent[]{
  const deleted=entryVisibility(events);return ordered(events).filter(event=>event.kind==='note'&&event.data.target===DAY_NOTE_TARGET&&event.data.day===day&&!deleted.get(event.id));
}

/** Original bookings do not change when a planning anchor is moved or removed. */
export function currentDayAlert(day:Day,places:ReadonlyArray<{id?:string}>):string|undefined {
  const hasReturn=places.some(place=>place.id==='base-6-0');
  if(day.number===21&&!hasReturn)return [day.alert,'The original rental-return stop was moved or removed from this day. Editing the planner does not change the booking; confirm it directly with Hertz.'].filter(Boolean).join(' ');
  if(day.number!==21&&hasReturn)return [day.alert,'The rental-return stop was moved in the planner only. Confirm the actual booking and branch hours directly with Hertz.'].filter(Boolean).join(' ');
  return day.alert;
}
