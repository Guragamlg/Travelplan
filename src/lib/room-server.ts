import { createHash } from 'node:crypto';
import { validRoomKey } from './room-key';
import { publicSupabaseConfig, supabaseHeaders } from './api-security';
import type { EventKind, TripEvent } from './storage';

export const EVENT_TABLES = {
  place:'aus_trip_itinerary',note:'aus_trip_itinerary',member:'aus_trip_members',
  ping:'aus_trip_messages',expense:'aus_trip_expenses',checklist:'aus_trip_checklists',
} as const satisfies Record<EventKind,string>;
export const ROOM_MARKER_ID='longway-room-marker-v1';
export const hashText=(value:string)=>createHash('sha256').update(value,'utf8').digest('hex');
class RoomRequestError extends Error { constructor(public status:number){super('Family sync is temporarily unavailable. Updates remain on this device.');} }
export type TableName = typeof EVENT_TABLES[EventKind] | 'aus_trip_push_subscriptions';

// RLS requires both the family key and an independent server-only secret.
// Neither a service role key nor a KAIROS credential is necessary.
export async function roomRequest(key:string,table:TableName,params:URLSearchParams,options:RequestInit={}){
  if(!validRoomKey(key))throw new Error('Invalid family key.');
  const config=publicSupabaseConfig(),secret=process.env.TRIP_SERVER_SECRET;
  if(!config||!validRoomKey(secret))throw new Error('Family sync is not configured.');
  const {url:parsed,publicKey}=config;
  const headers=new Headers(options.headers), required=supabaseHeaders(publicKey);
  required.forEach((value,name)=>headers.set(name,value));
  if(publicKey.startsWith('sb_publishable_'))headers.delete('Authorization');
  headers.set('x-aus-trip-server-key',secret);
  headers.set('x-aus-trip-key',key);headers.set('Accept','application/json');
  if(options.body)headers.set('Content-Type','application/json');
  const url=new URL(`/rest/v1/${table}`,parsed);url.search=params.toString();
  const response=await fetch(url,{...options,headers,cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!response.ok){
    const error=await response.json().catch(()=>null);
    if(error?.message==='aus_trip_capacity_reached')throw new Error('Family room is full. Updates remain on this device; ask the administrator for help.');
    throw new RoomRequestError(response.status);
  }
  return response;
}
export function roomParams(key:string,additional:Record<string,string>={}){
  return new URLSearchParams({room_id:`eq.${hashText(key)}`,...additional});
}
// An administrator, not a browser, creates the marker for an approved key's
// fingerprint. The query is key-scoped and still passes the server-secret RLS
// policy, so room verification does not require a project-wide service role.
export async function roomExists(key:string){
  const response=await roomRequest(key,'aus_trip_itinerary',roomParams(key,{select:'id',id:`eq.${ROOM_MARKER_ID}`,limit:'1'}));
  const rows:unknown=await response.json();return Array.isArray(rows)&&rows.length===1;
}
export async function readRoomEvents(key:string){
  const tables=[...new Set(Object.values(EVENT_TABLES))];
  const batches=await Promise.all(tables.map(async table=>{
    const items:unknown[]=[];
    for(let offset=0;offset<=1000;offset+=500){
      const response=await roomRequest(key,table,roomParams(key,{select:'payload',order:'created_at.asc,id.asc',limit:'500',offset:String(offset)}));
      const rows:unknown=await response.json();if(!Array.isArray(rows))throw new Error('Invalid family sync response.');
      if(offset===1000&&rows.length)throw new Error('Room history is too large to sync safely; export it before continuing.');
      items.push(...rows.map(row=>row?.payload).filter((event:unknown)=>!(event&&typeof event==='object'&&'id' in event&&(event.id===ROOM_MARKER_ID||('kind' in event&&event.kind==='base_day')))));
      if(rows.length<500)break;
    }
    return items;
  }));
  return batches.flat();
}
export async function writeRoomEvents(key:string,events:TripEvent[]){
  const inserted:string[]=[];
  for(const table of [...new Set(events.map(event=>EVENT_TABLES[event.kind]))]){
    const rows=events.filter(event=>EVENT_TABLES[event.kind]===table).map(event=>({room_id:hashText(key),id:event.id,payload:event}));
    const response=await roomRequest(key,table,new URLSearchParams({on_conflict:'room_id,id',select:'id'}),{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify(rows),
    });
    const result:unknown=await response.json();if(!Array.isArray(result))throw new Error('Invalid family sync response.');
    inserted.push(...result.map(row=>row.id).filter((id:unknown):id is string=>typeof id==='string'));
  }
  return inserted;
}
