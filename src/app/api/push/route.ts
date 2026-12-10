import { NextResponse } from 'next/server';
import webpush from 'web-push';
import { hashText, EVENT_TABLES, readRoomEvents, roomExists, roomParams, roomRequest } from '@/lib/room-server';
import { configuredVapid, validPushSubscription } from '@/lib/push-server';
import { ApiInputError, apiError, enforceRateLimit, readBoundedJson } from '@/lib/api-security';
import { validRoomKey } from '@/lib/room-key';
import { mergeEvents, validEvent, type TripEvent } from '@/lib/storage';
import { decodeAgguBatch, isAgguBatch, resolveAgguBatches } from '@/lib/aggu-batch';
import { safeSharedEvent } from '@/lib/validate-shared-event';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const result=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function deleteSubscription(key:string,id:string){await roomRequest(key,'aus_trip_push_subscriptions',roomParams(key,{id:`eq.${id}`}),{method:'DELETE',headers:{Prefer:'return=minimal'}});}
export async function POST(request:Request){
  const blocked=await enforceRateLimit(request,'push');if(blocked)return blocked;
  try{
    const body=await readBoundedJson(request,20000) as {key?:unknown;action?:unknown;subscription?:unknown;kind?:unknown;eventId?:unknown};
    if(!body||typeof body!=='object'||!validRoomKey(body.key))return result({error:'Invalid family key.'},400);
    const key=body.key;
    if(!(await roomExists(key)))return result({error:'Connect to a family room first.'},404);
    const vapid=configuredVapid();
    if(body.action==='vapid')return result({publicKey:vapid.publicKey});
    if(body.action==='register'||body.action==='unregister'){
      if(!validPushSubscription(body.subscription))return result({error:'Invalid or unsupported push subscription.'},400);
      const id=hashText(body.subscription.endpoint);
      if(body.action==='unregister'){await deleteSubscription(key,id);return result({message:'Alerts removed from this room.'});}
      const existing=await roomRequest(key,'aus_trip_push_subscriptions',roomParams(key,{select:'id',limit:'51'}));
      const rows:unknown=await existing.json();
      if(!Array.isArray(rows))throw new Error('Invalid response.');
      if(rows.length>=50&&!rows.some(row=>row.id===id))return result({error:'This room already has 50 alert subscriptions.'},400);
      // Replace the same endpoint using only the key-scoped DELETE and INSERT policies.
      await deleteSubscription(key,id);
      await roomRequest(key,'aus_trip_push_subscriptions',new URLSearchParams(),{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify([{room_id:hashText(key),id,payload:{endpoint:body.subscription.endpoint,keys:{p256dh:body.subscription.keys.p256dh,auth:body.subscription.keys.auth}}}])});
      return result({message:'Alerts are enabled for this device.'});
    }
    const test=body.action==='test';let event:TripEvent|null=null;
    if(test){if(!validPushSubscription(body.subscription))return result({error:'Invalid push subscription.'},400);}
    else {
      if(body.action!=='notify'||(typeof body.kind!=='string'||!['ping','place','note'].includes(body.kind))||typeof body.eventId!=='string'||!/^[A-Za-z0-9_-]{5,100}$/.test(body.eventId))return result({error:'Invalid alert.'},400);
      const table=EVENT_TABLES[body.kind as 'ping'|'place'|'note'];
      const response=await roomRequest(key,table,roomParams(key,{select:'payload',id:`eq.${body.eventId}`,limit:'1'}));
      const rows:unknown=await response.json();
      if(!Array.isArray(rows)||!validEvent(rows[0]?.payload)||rows[0].payload.id!==body.eventId||rows[0].payload.kind!==body.kind)return result({error:'Save the update before sending an alert.'},404);
      event=rows[0].payload;
    }
    let alertEvent=event,batchAlert=false,batchCount=0,batchSender='';
    if(event&&isAgguBatch(event)){
      const batch=decodeAgguBatch(event);
      if(!batch||!safeSharedEvent(event))return result({error:'Invalid coordinated update.'},400);
      batchAlert=true;
      const requested=new Set(batch.notify);
      // Read only this key's room: a dependent batch must not alert while its
      // prerequisite is missing. Earlier offline arrivals cannot invalidate a
      // validated batch, but newer mutations may subsequently supersede it.
      const history=mergeEvents([], (await readRoomEvents(key)).filter(validEvent));
      if(!resolveAgguBatches(history,safeSharedEvent).batches.some(item=>item.event.id===event!.id&&item.accepted))return result({error:'Waiting for related family updates before sending this alert.'},409);
      const messages=batch.changes.filter(child=>requested.has(child.id)&&child.kind==='ping');
      batchCount=messages.length;batchSender=messages.length?batch.requestedBy:'';
      alertEvent=messages.length===1?messages[0] as TripEvent:null;
    }
    const testSub=test&&validPushSubscription(body.subscription)?body.subscription:null;
    const params=roomParams(key,{select:'id,payload',limit:'50',...(testSub?{id:`eq.${hashText(testSub.endpoint)}`}:{})});
    const response=await roomRequest(key,'aus_trip_push_subscriptions',params);const rows:unknown=await response.json();if(!Array.isArray(rows))throw new Error('Invalid subscriptions.');
    if(test&&!rows.length)return result({error:'Enable family alerts first.'},400);
    const sender=alertEvent?.kind==='ping'&&typeof alertEvent.data.sender==='string'?alertEvent.data.sender.slice(0,60):batchSender;
    const title=test?'The Long Way · test':sender?`${sender} · The Long Way`:'The Long Way · family update';
    const bodyText=test?'Family alerts are working on this device.':batchAlert&&batchCount===0?'The family updated the trip. Open the guide for details.':batchCount>1?`${batchCount} family messages. Open the guide for details.`:alertEvent?.kind==='ping'?String(alertEvent.data.message).slice(0,180):`Day ${alertEvent?.data.day}: the family updated the plan. Open the guide for details.`;
    const payload=JSON.stringify({title,body:bodyText,path:'/',tag:event?.id||'family-alert-test'});
    let accepted=0,failed=0;
    // A small bound reduces fan-out and prevents arbitrary client-supplied endpoints.
    for(let start=0;start<rows.length;start+=4){
      await Promise.all(rows.slice(start,start+4).map(async row=>{
        if(!validPushSubscription(row?.payload)){failed++;return;}
        try{await webpush.sendNotification(row.payload,payload,{vapidDetails:vapid,TTL:3600,timeout:8000,urgency:'normal'});accepted++;}
        catch(error){failed++;const status=(error as {statusCode?:number}).statusCode;if((status===404||status===410)&&typeof row.id==='string')try{await deleteSubscription(key,row.id);}catch{}}
      }));
    }
    if(rows.length&&accepted===0)return result({error:'The push service did not accept the alert. Try again while online.'},503);
    return result({message:test?'Test sent to the push service; delivery is controlled by your device.':`Alert accepted for ${accepted} device${accepted===1?'':'s'}${failed?`; ${failed} unavailable`:''}.`,accepted,failed});
  }catch(error){if(error instanceof ApiInputError)return apiError(error.message,error.status);return result({error:'Family alerts are temporarily unavailable.'},503);}
}
