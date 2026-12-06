'use client';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { bindCloudRoom, loadCloudRoomBinding, validEvent, type TripEvent } from '@/lib/storage';
import { useTrip } from './TripContext';

type Cloud = {
  configured:boolean; email:string|null; room:string|null; boundRoom:string|null; status:string; bindingReady:boolean; bindingError:string|null;
  signIn:(email:string)=>Promise<string>; signOut:()=>Promise<void>; createRoom:()=>Promise<string>;
  joinRoom:(code:string)=>Promise<void>; rotateInvite:()=>Promise<string>; leaveRoom:()=>void; reconnectRoom:()=>Promise<void>;
};
const Context = createContext<Cloud|null>(null);
const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const ROOM_KEY='long-way-room', BINDING_KEY='long-way-bound-room';
let client:SupabaseClient|null=null;
function getClient(){if(!url||!key)return null;client ||= createClient(url,key);return client;}
function makeInvite(){const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
export function CloudProvider({children}:{children:React.ReactNode}) {
  const {events,importEvents,online,storageReady}=useTrip();
  const [session,setSession]=useState<Session|null>(null);
  const [room,setRoom]=useState<string|null>(null);
  // A device's local event history is bound to one room. Disconnecting does not erase that binding:
  // this prevents private events from a previous room leaking into a newly joined room.
  const [boundRoom,setBoundRoom]=useState<string|null>(null);
  const [status,setStatus]=useState('Not configured');
  const [bindingReady,setBindingReady]=useState(false), [bindingError,setBindingError]=useState<string|null>(null);
  const eventsRef=useRef(events), importRef=useRef(importEvents), bindingRef=useRef<string|null>(null);
  eventsRef.current=events; importRef.current=importEvents;
  useEffect(()=>{
    const supabase=getClient();if(!supabase)return;
    let active=true;
    const restoreBinding=async()=>{
      try {
        const binding=await loadCloudRoomBinding();
        if (!active) return;
        // If site data is cleared while a tab still has old events in memory, never let
        // that live tab bind those events to a new room; require it to close/reload.
        if (bindingRef.current && binding!==bindingRef.current) throw new Error('The room binding changed while the app was open.');
        bindingRef.current=binding;
        const saved=localStorage.getItem(ROOM_KEY)?.toLowerCase() || null;
        setBoundRoom(binding);
        setRoom(binding && saved===binding ? binding : null);
        setBindingError(null);
      } catch {
        if(active){setRoom(null);setBindingError('Safe local storage is unavailable or the saved room bindings disagree. Cloud sync is disabled.');}
      } finally { if(active)setBindingReady(true); }
    };
    void restoreBinding();
    const storageChanged=(event:StorageEvent)=>{if(event.key===ROOM_KEY || event.key===BINDING_KEY || event.key===null)void restoreBinding();};
    window.addEventListener('storage',storageChanged);
    void supabase.auth.getSession().then(({data})=>{if(active)setSession(data.session);});
    const {data}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next));
    return()=>{active=false;window.removeEventListener('storage',storageChanged);data.subscription.unsubscribe();};
  },[]);
  useEffect(()=>{
    const supabase=getClient();
    if(!supabase){setStatus('Not configured');return;}
    if(!bindingReady){setStatus('Checking local storage…');return;}
    if(bindingError){setStatus('Local storage unavailable');return;}
    if(!session){setStatus('Sign in to connect');return;}
    if(!room || room!==boundRoom){setStatus('No family room connected');return;}
    if(!online){setStatus('Offline · updates queued');return;}
    if(!storageReady)return;
    let active=true, subscribed=false;
    setStatus('Connecting…');
    const channel=supabase.channel(`longway-${room}`).on('postgres_changes',
      {event:'INSERT',schema:'public',table:'longway_events',filter:`room_id=eq.${room}`},
      payload=>{if(!active)return;const event=payload.new.payload;if(validEvent(event))importRef.current([event]);});
    const reconcile=async()=>{
      try {
        const incoming:TripEvent[]=[];
        const pageSize=500;
        for(let from=0;active;from+=pageSize){
          const {data,error}=await supabase.from('longway_events').select('payload').eq('room_id',room)
            .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,from+pageSize-1);
          if(error)throw error;
          const rows=data||[];
          incoming.push(...rows.map((row:{payload:unknown})=>row.payload).filter(validEvent));
          if(rows.length<pageSize)break;
        }
        if(!active)return;
        if(incoming.length)importRef.current(incoming);
        const rows=eventsRef.current.map(event=>({room_id:room,id:event.id,payload:event}));
        // Chunk writes so a long offline history doesn't exceed the API's request size.
        for(let from=0;active && from<rows.length;from+=250){
          const {error}=await supabase.from('longway_events').upsert(rows.slice(from,from+250),{onConflict:'room_id,id',ignoreDuplicates:true});
          if(error)throw error;
        }
        if(active)setStatus(subscribed?'Live family sync':'Updates synced · live reconnecting');
      } catch { if(active)setStatus('Cloud unavailable · updates queued'); }
    };
    // Subscribe before reading the snapshot, closing the gap in which an insert could be missed.
    channel.subscribe(state=>{
      if(!active)return;
      if(state==='SUBSCRIBED'){subscribed=true;void reconcile();}
      else if(state==='CHANNEL_ERROR'||state==='TIMED_OUT'||state==='CLOSED'){subscribed=false;setStatus('Live connection unavailable · checking updates');void reconcile();}
    });
    // Reconcile after transient outages and missed realtime messages.
    const timer=setInterval(()=>{if(active)void reconcile();},60000);
    return()=>{active=false;clearInterval(timer);void supabase.removeChannel(channel);};
  },[session,room,boundRoom,online,storageReady,bindingReady,bindingError]);
  useEffect(()=>{
    const supabase=getClient();if(!supabase||!session||!room||room!==boundRoom||!online||!storageReady||!bindingReady||bindingError||!events.length)return;
    let active=true;
    const timeout=setTimeout(()=>{
      const rows=events.map(event=>({room_id:room,id:event.id,payload:event}));
      void (async()=>{for(let from=0;active && from<rows.length;from+=250){const {error}=await supabase.from('longway_events').upsert(rows.slice(from,from+250),{onConflict:'room_id,id',ignoreDuplicates:true});if(error){if(active)setStatus('Cloud unavailable · updates queued');break;}}})();
    },500);
    return()=>{active=false;clearTimeout(timeout);};
  },[events,session,room,boundRoom,online,storageReady,bindingReady,bindingError]);
  const signIn=useCallback(async(email:string)=>{const supabase=getClient();if(!supabase)throw new Error('A dedicated Supabase project has not been configured.');const {error}=await supabase.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin}});if(error)throw error;return 'Check your email for the sign-in link.';},[]);
  const bindRoom=useCallback(async(id:string)=>{
    if(!bindingReady || bindingError)throw new Error('Safe local storage is required before connecting.');
    if(boundRoom && boundRoom.toLowerCase()!==id.toLowerCase())throw new Error('This device is already bound to another family room.');
    // Atomic across tabs and stored with the event history, not just the UI preference.
    await bindCloudRoom(id);
    try { localStorage.setItem(ROOM_KEY,id.toLowerCase()); }
    catch { throw new Error('Local storage is required to connect a family room safely.'); }
    bindingRef.current=id.toLowerCase();setBoundRoom(id.toLowerCase());setRoom(id.toLowerCase());
  },[boundRoom,bindingReady,bindingError]);
  const disconnect=useCallback(()=>{setRoom(null);try{localStorage.removeItem(ROOM_KEY);}catch{}},[]);
  const reconnectRoom=useCallback(async()=>{if(boundRoom)await bindRoom(boundRoom);},[boundRoom,bindRoom]);
  const createRoom=useCallback(async()=>{
    const supabase=getClient();if(!supabase)throw new Error('Cloud sync is not configured.');
    if(!bindingReady || bindingError)throw new Error('Safe local storage is required before connecting.');
    if(boundRoom)throw new Error('Reconnect this device to its existing room instead.');
    const code=makeInvite();
    const {data,error}=await supabase.rpc('longway_create_room',{p_invite_code:code});if(error)throw error;
    await bindRoom(String(data));return code;
  },[bindRoom,boundRoom,bindingReady,bindingError]);
  const joinRoom=useCallback(async(code:string)=>{
    const supabase=getClient();if(!supabase)throw new Error('Cloud sync is not configured.');
    if(!bindingReady || bindingError)throw new Error('Safe local storage is required before connecting.');
    if(boundRoom)throw new Error('Reconnect this device to its existing room instead.');
    const {data,error}=await supabase.rpc('longway_join_room',{p_invite_code:code.trim()});if(error)throw error;
    await bindRoom(String(data));
  },[bindRoom,boundRoom,bindingReady,bindingError]);
  const rotateInvite=useCallback(async()=>{
    const supabase=getClient();
    if(!supabase || !session || !room || room!==boundRoom || !bindingReady || bindingError)throw new Error('Connect to your family room first.');
    const code=makeInvite();
    const {error}=await supabase.rpc('longway_rotate_invite',{p_room_id:room,p_invite_code:code});if(error)throw error;
    return code;
  },[session,room,boundRoom,bindingReady,bindingError]);
  const signOut=useCallback(async()=>{disconnect();await getClient()?.auth.signOut();},[disconnect]);
  const value=useMemo(()=>({configured:!!url&&!!key,email:session?.user.email||null,room,boundRoom,status,bindingReady,bindingError,signIn,signOut,createRoom,joinRoom,rotateInvite,leaveRoom:disconnect,reconnectRoom}),[session,room,boundRoom,status,bindingReady,bindingError,signIn,signOut,createRoom,joinRoom,rotateInvite,disconnect,reconnectRoom]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useCloud(){const value=useContext(Context);if(!value)throw new Error('Missing CloudProvider');return value;}
