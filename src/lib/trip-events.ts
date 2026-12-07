import type { TripEvent } from './storage';
import { days, type Day, type Place, type PlaceKind } from './trip';
import { CORE_STOP_IDS, DAY_NOTE_TARGET, STOP_NOTE_PREFIX, parseEntryChange, parseStopChange } from './trip-mutations';

export type TripStop = Place & { id:string; day:number; order:number; deleted:boolean; core:boolean; revision:string };
const kinds:PlaceKind[]=['nature','sight','food','activity','logistics'];
function ordered(events:TripEvent[]){return [...events].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)||(a.id<b.id?-1:a.id>b.id?1:0));}

/** A deterministic projection of the original plan and the immutable room history.
 * Deletion/undo are compensating events, never physical deletes in the shared room. */
export function allTripStops(events:TripEvent[], baseline:Day[]=days):TripStop[] {
  const stops:TripStop[]=baseline.flatMap(day=>day.places.map((place,index)=>{
    const id=`base-${day.number}-${index}`;
    return {...place,id,day:day.number,order:index,deleted:false,core:CORE_STOP_IDS.has(id),revision:id};
  }));
  const byId=new Map(stops.map(stop=>[stop.id,stop]));
  const sorted=ordered(events);
  for(const event of sorted){
    if(event.kind!=='place')continue;
    const {name,note,free,lat,lon,photo,photoSource,photoCredit,photoLicense,category,time,address,estimatedCostAud}=event.data;
    const coordinates: [number,number] | undefined = typeof lat==='number' && typeof lon==='number' && lat>=-90 && lat<=90 && lon>=-180 && lon<=180 ? [lat,lon] : undefined;
    const safePhoto=typeof photo==='string'&&(photo.startsWith('https://upload.wikimedia.org/')||photo.startsWith('https://thumb.wikimedia.org/'));
    const safeSource=typeof photoSource==='string'&&(photoSource.startsWith('https://commons.wikimedia.org/wiki/File:')||photoSource.startsWith('https://en.wikipedia.org/wiki/File:'));
    const attributed=safePhoto&&safeSource&&typeof photoCredit==='string'&&!!photoCredit.trim()&&typeof photoLicense==='string'&&!!photoLicense.trim();
    const day=Number(event.data.day), id=event.id;
    const stop:TripStop={id,day,order:1000+stops.length,deleted:false,core:false,revision:id,name:String(name),note:String(note),
      kind:typeof category==='string'&&kinds.includes(category as PlaceKind)?category as PlaceKind:'sight',free:free===true,coordinates,
      ...(typeof time==='string'?{time}:{}),...(typeof address==='string'?{address}:{}),
      ...(typeof estimatedCostAud==='number'?{estimatedCostAud}:{}),
      photoUrl:attributed?photo as string:undefined,photoSource:attributed?photoSource as string:undefined,
      photoCredit:attributed?photoCredit as string:undefined,photoLicense:attributed?photoLicense as string:undefined};
    if(!byId.has(id)){stops.push(stop);byId.set(id,stop);}
  }
  const beforeChange=new Map<string,TripStop>();
  for(const event of sorted){
    if(event.kind!=='note')continue;
    const change=parseStopChange(event);
    if(change){
      const stop=byId.get(change.id);if(!stop)continue;
      if(change.op==='undo'){
        const prior=beforeChange.get(change.of);
        // Undo is a conditional compensation: it must never erase a newer edit.
        if(prior&&prior.id===stop.id&&stop.revision===change.of){
          const restored={...prior,revision:event.id};const index=stops.indexOf(stop);stops[index]=restored;byId.set(stop.id,restored);
        }
        continue;
      }
      beforeChange.set(event.id,{...stop});
      if(change.op==='delete')stop.deleted=true;
      else if(change.op==='restore')stop.deleted=false;
      else {
        const patch=change.patch;
        if(patch.day!==undefined&&patch.day!==stop.day){stop.day=patch.day;stop.order=1000+stops.length;}
        if(patch.name!==undefined)stop.name=patch.name;
        if(patch.note!==undefined)stop.note=patch.note;
        if(patch.kind!==undefined)stop.kind=patch.kind;
        if(patch.time!==undefined)stop.time=patch.time;
        if(patch.address!==undefined)stop.address=patch.address;
        if(patch.estimatedCostAud!==undefined)stop.estimatedCostAud=patch.estimatedCostAud??undefined;
        if(patch.lat===null&&patch.lon===null)stop.coordinates=undefined;
        else if(typeof patch.lat==='number'&&typeof patch.lon==='number')stop.coordinates=[patch.lat,patch.lon];
      }
      stop.revision=event.id;continue;
    }
    if(typeof event.data.target==='string'&&event.data.target.startsWith(STOP_NOTE_PREFIX)){
      const stop=byId.get(event.data.target.slice(STOP_NOTE_PREFIX.length));
      if(stop){stop.note=String(event.data.note);stop.revision=event.id;}
      continue;
    }
    // Existing notes are keyed by name/day. Ignore reserved operation targets.
    if(typeof event.data.target==='string'&&!event.data.target.startsWith('__')){
      for(const stop of stops)if(stop.day===event.data.day&&stop.name===event.data.target){stop.note=String(event.data.note);stop.revision=event.id;}
    }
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
    .sort((a,b)=>a.time&&b.time?a.time.localeCompare(b.time)||a.order-b.order:a.time?-1:b.time?1:a.order-b.order);
}
export function placesForDay(day:Day,events:TripEvent[]):TripStop[]{
  const baseline=days.map(item=>item.number===day.number?day:item);
  return stopsForDay(allTripStops(events,baseline),day.number);
}
function entryVisibility(events:TripEvent[]){
  const deleted=new Map<string,boolean>();
  for(const event of ordered(events)){const change=parseEntryChange(event);if(change)deleted.set(change.id,change.op==='delete');}
  return deleted;
}
export function visibleExpenses(events:TripEvent[]):TripEvent[]{
  const deleted=entryVisibility(events);return ordered(events).filter(event=>event.kind==='expense'&&!deleted.get(event.id));
}
export function visibleDayNotes(events:TripEvent[],day:number):TripEvent[]{
  const deleted=entryVisibility(events);return ordered(events).filter(event=>event.kind==='note'&&event.data.target===DAY_NOTE_TARGET&&event.data.day===day&&!deleted.get(event.id));
}

/** Original bookings do not change when a planning anchor is moved or removed. */
export function currentDayAlert(day:Day,places:ReadonlyArray<{id:string}>):string|undefined {
  const hasReturn=places.some(place=>place.id==='base-6-0');
  if(day.number===6&&!hasReturn)return 'The original rental-return stop was moved or removed from this day. The actual booking is not changed by editing the planner; confirm it directly with Hertz.';
  if(day.number!==6&&hasReturn)return [day.alert,'The rental-return stop was moved in the planner only. Confirm the actual booking and branch hours directly with Hertz.'].filter(Boolean).join(' ');
  return day.alert;
}
