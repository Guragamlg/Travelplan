import { NextResponse } from 'next/server';
import { readRoomEvents, ROOM_MARKER_ID, roomExists, writeRoomEvents } from '@/lib/room-server';
import { validRoomKey } from '@/lib/room-key';
import { ApiInputError, apiError, enforceRateLimit, familyKeyStatus, readBoundedJson } from '@/lib/api-security';
import { safeSharedEvent } from '@/lib/validate-shared-event';

export const dynamic='force-dynamic';
const result=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
  // Limit every request before parsing; the family capability never appears in a URL.
  const blocked=await enforceRateLimit(request,'room');if(blocked)return blocked;
  try{
    const body=await readBoundedJson(request,800_000) as {key?:unknown;action?:unknown;events?:unknown};
    if(!body||typeof body!=='object'||!validRoomKey(body.key))return result({error:'Use the full generated family key.'},400);
    const key=body.key,access=familyKeyStatus(key);
    if(access==='missing')return result({error:'Family sync is not configured.'},503);
    if(access!=='ok')return body.action==='probe'?result({exists:false}):result({error:'Family key not found. Ask the family for the exact key.'},404);
    if(body.action==='probe')return result({exists:await roomExists(key)});
    if(body.action!=='read'&&body.action!=='write')return result({error:'Unknown action.'},400);
    if(!(await roomExists(key)))return result({error:'Family key not found. Ask the family for the exact key.'},404);
    if(body.action==='read')return result({events:await readRoomEvents(key)});
    if(!Array.isArray(body.events)||body.events.length>100||!body.events.every(safeSharedEvent)||body.events.some(event=>event.id===ROOM_MARKER_ID))return result({error:'Invalid or oversized update.'},400);
    return result({inserted:await writeRoomEvents(key,body.events)});
  }catch(error){
    if(error instanceof ApiInputError)return apiError(error.message,error.status);
    const message=error instanceof Error&&(error.message.startsWith('Room history is too large')||error.message.startsWith('Family room is full'))?error.message:'Family sync is temporarily unavailable. Updates remain on this device.';
    return result({error:message},503);
  }
}
