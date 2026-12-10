'use client';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { bindCloudRoom, loadCloudRoomBinding, mergeEvents, validEvent, type TripEvent } from '@/lib/storage';
import { decodeAgguBatch, isAgguBatch } from '@/lib/aggu-batch';
import { safeSharedEvent } from '@/lib/validate-shared-event';
import { normalizeRoomKey, roomBroadcastTopic, roomFingerprint, validRoomKey } from '@/lib/room-key';
import { useTrip } from './TripContext';

type Cloud = {
  configured:boolean; room:string|null; boundRoom:string|null; status:string; bindingReady:boolean; bindingError:string|null;
  joinRoom:(key:string)=>Promise<void>; shareKey:()=>string; leaveRoom:()=>void;
  sendPushRequest:(action:'vapid'|'register'|'unregister'|'test',subscription?:PushSubscriptionJSON)=>Promise<{message?:string;publicKey?:string}>;
};
const Context=createContext<Cloud|null>(null);
const url=process.env.NEXT_PUBLIC_SUPABASE_URL, publicKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET_KEY='long-way-room-key-v2', OUTBOX='long-way-push-outbox-v1';
let client:SupabaseClient|null=null;
function getClient(){if(!url||!publicKey)return null;client ||= createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});return client;}
async function roomCall(key:string,action:string,extra:Record<string,unknown>={}){
  const response=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,action,...extra}),cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'Family sync is unavailable.');
  return data;
}
type Pending={room:string;id:string};
function readOutbox():Pending[]{try{const data=JSON.parse(localStorage.getItem(OUTBOX)||'[]');return Array.isArray(data)?data.filter(x=>x&&typeof x.room==='string'&&typeof x.id==='string').slice(-100):[];}catch{return [];}}
function writeOutbox(data:Pending[]){try{localStorage.setItem(OUTBOX,JSON.stringify(data.slice(-100)));}catch{}}

export function CloudProvider({children}:{children:React.ReactNode}) {
  const {events,importEvents,online,storageReady}=useTrip();
  const [roomKey,setRoomKey]=useState<string|null>(null),[room,setRoom]=useState<string|null>(null),[boundRoom,setBoundRoom]=useState<string|null>(null);
  const [bindingReady,setBindingReady]=useState(false),[bindingError,setBindingError]=useState<string|null>(null),[status,setStatus]=useState('Not configured');
  const eventsRef=useRef(events),importRef=useRef(importEvents),bindingRef=useRef<string|null>(null),kickRef=useRef<(()=>void)|null>(null),connectedRef=useRef<{key:string;room:string}|null>(null);
  eventsRef.current=events;importRef.current=importEvents;connectedRef.current=roomKey&&room?{key:roomKey,room}:null;

  useEffect(()=>{
    let active=true;
    const restore=async()=>{
      try {
        const binding=await loadCloudRoomBinding();if(!active)return;
        if(bindingRef.current&&binding!==bindingRef.current)throw new Error('The room binding changed while this tab was open.');
        const candidate=localStorage.getItem(SECRET_KEY), key=validRoomKey(candidate)?candidate:null;
        const match=key&&binding ? (await roomFingerprint(key))===binding : false;
        if(!active)return;
        bindingRef.current=binding;setBoundRoom(binding);setRoom(match?binding:null);setRoomKey(match?key:null);setBindingError(null);
      }catch{if(active){setRoom(null);setRoomKey(null);setBindingError('Safe local storage is unavailable or room bindings disagree. Cloud sync is disabled.');}}
      finally{if(active)setBindingReady(true);}
    };
    void restore();
    const changed=(event:StorageEvent)=>{if(event.key===SECRET_KEY||event.key==='long-way-bound-room'||event.key==='long-way-room'||event.key===null)void restore();};
    window.addEventListener('storage',changed);return()=>{active=false;window.removeEventListener('storage',changed);};
  },[]);

  // A local creation is the only source of push outbox entries. Importing a cloud or
  // offline QR event never resends someone else's notification.
  useEffect(()=>{
    const created=(event:Event)=>{
      const value=(event as CustomEvent).detail, current=connectedRef.current;
      if(!current||!validEvent(value)||!['ping','place','note'].includes(value.kind))return;
      // Only explicitly requested, fully validated batch alerts are queued.
      // Ordinary batch edits and imports never create a family notification.
      if(isAgguBatch(value)&&(!safeSharedEvent(value)||!decodeAgguBatch(value)?.notify.length))return;
      const enqueue=()=>{const pending=readOutbox();if(!pending.some(item=>item.room===current.room&&item.id===value.id))writeOutbox([...pending,{room:current.room,id:value.id}]);};
      // Serialize producers with the sender so two tabs cannot overwrite each
      // other's localStorage outbox updates. Push remains best-effort on older browsers.
      if(navigator.locks?.request)void navigator.locks.request(`long-way-push-${current.room}`,enqueue).then(()=>kickRef.current?.()).catch(()=>{});
      else{enqueue();kickRef.current?.();}
    };
    window.addEventListener('longway:created',created);return()=>window.removeEventListener('longway:created',created);
  },[]);

  useEffect(()=>{
    const supabase=getClient();
    if(!supabase){setStatus('Not configured');return;}
    if(!bindingReady){setStatus('Checking local storage…');return;}
    if(bindingError){setStatus('Local storage unavailable');return;}
    if(!room||!roomKey||room!==boundRoom){setStatus('No family room connected');return;}
    if(!online){setStatus('Offline · updates queued');return;}
    if(!storageReady){setStatus('Loading saved updates…');return;}
    let active=true,subscribed=false,inFlight=false,again=false;let channel:RealtimeChannel|null=null;
    setStatus('Connecting…');
    const reconcile=async()=>{
      if(!active)return;if(inFlight){again=true;return;}inFlight=true;
      try {
        const incoming=await roomCall(roomKey,'read');if(!active)return;
        if(!Array.isArray(incoming.events))throw new Error('Invalid family sync response.');
        const validated=incoming.events.filter(validEvent) as TripEvent[];
        if(validated.length)importRef.current(validated);
        // Incorporate the just-read history immediately; React may not have
        // rendered the imported events before the outbox is evaluated.
        const combined=mergeEvents(eventsRef.current,validated);
        const remote=new Set(validated.map(item=>item.id));
        const missing=combined.filter(event=>!remote.has(event.id));let inserted=0;
        for(let from=0;active&&from<missing.length;from+=100){
          const result=await roomCall(roomKey,'write',{events:missing.slice(from,from+100)});
          inserted+=Array.isArray(result.inserted)?result.inserted.length:0;
        }
        if(!active)return;
        if(inserted&&channel&&subscribed)void channel.send({type:'broadcast',event:'dirty',payload:{v:1}});
        // Notifications are attempted only after the corresponding immutable event is stored.
        const deliver=async()=>{
          const pending=readOutbox().filter(item=>item.room===room);
          for(const item of pending){
            if(!active)break;
            const event=combined.find(value=>value.id===item.id);if(!event)continue;
            if(isAgguBatch(event)&&(!safeSharedEvent(event)||!decodeAgguBatch(event)?.notify.length)){
              // Do not retry stale or malformed entries from older builds.
              writeOutbox(readOutbox().filter(x=>!(x.room===room&&x.id===item.id)));continue;
            }
            try{
              const response=await fetch('/api/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:roomKey,action:'notify',eventId:event.id,kind:event.kind})});
              if(response.ok)writeOutbox(readOutbox().filter(x=>!(x.room===room&&x.id===item.id)));
            }catch{/* Retry when connectivity returns. */}
          }
        };
        // The outbox is shared by same-origin tabs. Where Web Locks is available,
        // only one tab sends it at a time. A lost response can still cause a retry;
        // notification tags reduce duplicates but do not guarantee exactly-once delivery.
        if(navigator.locks?.request)await navigator.locks.request(`long-way-push-${room}`,{ifAvailable:true},lock=>lock?deliver():undefined);
        else await deliver();
        if(active)setStatus(subscribed?'Live family sync':'Updates synced · live reconnecting');
      }catch(error){if(active)setStatus(error instanceof Error&&(error.message.startsWith('Room history')||error.message.startsWith('Family room is full'))?error.message:'Cloud unavailable · updates queued');}
      finally{inFlight=false;if(active&&again){again=false;void reconcile();}}
    };
    const kick=()=>{if(active)void reconcile();};kickRef.current=kick;
    void (async()=>{
      try{
        const topic=await roomBroadcastTopic(roomKey);if(!active)return;
        // The topic is independently derived from the secret key; only a content-free
        // invalidation hint is broadcast. Actual reads and writes always pass RLS.
        channel=supabase.channel(`aus-trip-${topic}`,{config:{broadcast:{self:false}}})
          .on('broadcast',{event:'dirty'},()=>kick());
        channel.subscribe(state=>{if(!active)return;if(state==='SUBSCRIBED'){subscribed=true;kick();}else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state)){subscribed=false;kick();}});
      }catch{ /* Polling remains available if Realtime cannot connect. */ }
    })();
    kick();const interval=setInterval(kick,30000);
    const focused=()=>{if(document.visibilityState==='visible')kick();};window.addEventListener('focus',focused);document.addEventListener('visibilitychange',focused);
    return()=>{active=false;if(kickRef.current===kick)kickRef.current=null;clearInterval(interval);window.removeEventListener('focus',focused);document.removeEventListener('visibilitychange',focused);if(channel)void supabase.removeChannel(channel);};
  },[room,roomKey,boundRoom,online,storageReady,bindingReady,bindingError]);
  useEffect(()=>{if(events.length)kickRef.current?.();},[events]);

  const bindKey=useCallback(async(key:string)=>{
    if(!bindingReady||bindingError)throw new Error('Safe local storage is required before connecting.');
    const fingerprint=await roomFingerprint(key);
    if(boundRoom&&boundRoom!==fingerprint)throw new Error('This device is bound to a different family room. Back up updates and clear site data before changing rooms.');
    await bindCloudRoom(fingerprint);
    try{localStorage.setItem(SECRET_KEY,key);}catch{throw new Error('Local storage is required to connect safely.');}
    bindingRef.current=fingerprint;setBoundRoom(fingerprint);setRoom(fingerprint);setRoomKey(key);
  },[bindingReady,bindingError,boundRoom]);
  const join=useCallback(async(input:string)=>{
    if(!url||!publicKey)throw new Error('Family sync is not configured.');
    const key=normalizeRoomKey(input);if(!validRoomKey(key))throw new Error('Enter the full 64-character family key.');
    const fingerprint=await roomFingerprint(key);
    if(boundRoom&&boundRoom!==fingerprint)throw new Error('This device is bound to a different family room. Back up updates and clear site data before changing rooms.');
    const probe=await roomCall(key,'probe');if(!probe.exists)throw new Error('Family key not found. Ask the family for the exact key.');
    await bindKey(key);
  },[bindKey,boundRoom]);
  const disconnect=useCallback(()=>{setRoom(null);setRoomKey(null);try{localStorage.removeItem(SECRET_KEY);}catch{}},[]);
  const share=useCallback(()=>{if(!roomKey)throw new Error('Connect to the family room first.');return roomKey;},[roomKey]);
  const sendPushRequest=useCallback(async(action:'vapid'|'register'|'unregister'|'test',subscription?:PushSubscriptionJSON)=>{
    if(!roomKey||!room||room!==boundRoom)throw new Error('Connect to the family room first.');
    const response=await fetch('/api/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:roomKey,action,subscription})});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'Family alerts are unavailable.');
    return {message:typeof data.message==='string'?data.message:undefined,publicKey:typeof data.publicKey==='string'?data.publicKey:undefined};
  },[roomKey,room,boundRoom]);
  const value=useMemo(()=>({configured:!!url&&!!publicKey,room,boundRoom,status,bindingReady,bindingError,joinRoom:join,shareKey:share,leaveRoom:disconnect,sendPushRequest}),[room,boundRoom,status,bindingReady,bindingError,join,share,disconnect,sendPushRequest]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useCloud(){const value=useContext(Context);if(!value)throw new Error('Missing CloudProvider');return value;}
