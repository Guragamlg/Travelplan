'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, LockKeyhole, MapPin, RotateCcw, Send, Sparkles } from 'lucide-react';
import { days } from '@/lib/trip';
import { allTripStops, visibleDayNotes, visibleExpenses } from '@/lib/trip-events';
import { encodeEntryChange, encodeStopChange } from '@/lib/trip-mutations';
import { parseOverride } from '@/lib/aggu-guard';
import { agguContext } from '@/lib/aggu-context';
import { localAggu } from '@/lib/aggu-local';
import { parseAgguTool, toolMatchesUserIntent, type AgguToolCall } from '@/lib/aggu-schema';
import { prepareAgguAction, type ActionPlan } from '@/lib/aggu-actions';
import { safeSharedEvent } from '@/lib/validate-shared-event';
import { attractionsByName } from '@/lib/attraction-guide';
import {findPlacePhoto,photoAlreadyUsed,photoEventFields} from '@/lib/place-photo-client';
import type {ResolvedPlacePhoto} from '@/lib/place-photos';
import {PhotoAttribution} from './PlacePhoto';
import type { RadarPlace, RadarType } from '@/lib/radar';
import { Dialog } from './ui';
import { useProfile } from './ProfileContext';
import { useTrip } from './TripContext';
import { useCloud } from './CloudContext';
import { RadarResults } from './NearbyRadar';

type Message={id:number;role:'user'|'assistant';text:string;provider?:string;search?:{places:RadarPlace[];source?:string;type:RadarType}};
type Pending={call:AgguToolCall;plan:ActionPlan;suggested?:{name:string;lat:number;lon:number;use:boolean};locationMessage?:string;photo?:ResolvedPlacePhoto;usePhoto?:boolean;photoMessage?:string};
type Undo={kind:'place'|'stop-change'|'expense'|'day-note';targetId:string;eventId:string;day:number;label:string};
const profileIds=['guragam','dad','mom','uncle','brother'];
function storageKey(profile:string){return `long-way-aggu-session-${profile}`;}
function safeData(kind:'place'|'note'|'expense',data:Record<string,string|number|boolean>){
  return safeSharedEvent({id:'preview-event',kind,data,createdAt:new Date().toISOString()});
}
export function AgguAssistant({open,onOpen,onClose,selectedDay,onDay,onSync}:{open:boolean;onOpen:()=>void;onClose:()=>void;selectedDay:number;onDay:(day:number)=>void;onSync:()=>void}){
  const {activeProfileId,activeProfile}=useProfile(),{events,addEvent,online}=useTrip(),cloud=useCloud();
  const [messages,setMessages]=useState<Message[]>([]),[input,setInput]=useState(''),[busy,setBusy]=useState(false);
  const [override,setOverride]=useState(false),[session,setSession]=useState<string|undefined>();
  const [pending,setPending]=useState<Pending|null>(null),[confirmCore,setConfirmCore]=useState(false),[lastUndo,setLastUndo]=useState<Undo|null>(null),[notice,setNotice]=useState('');
  const version=useRef(0),counter=useRef(0),historyCutoff=useRef(0),end=useRef<HTMLDivElement>(null);
  const profile=profileIds.includes(activeProfileId||'')?activeProfileId!:'family',profileKey=activeProfileId||'family';
  const travellerName=(activeProfile?.name||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,60);
  const projected=useMemo(()=>allTripStops(events),[events]);
  const stops=useMemo(()=>projected.filter(stop=>!stop.deleted),[projected]);
  useEffect(()=>{
    version.current++;historyCutoff.current=0;setMessages([]);setPending(null);setLastUndo(null);setInput('');setBusy(false);setNotice('');
    try{const saved=JSON.parse(sessionStorage.getItem(storageKey(profileKey))||'{}');setOverride(saved.override===true);setSession(typeof saved.session==='string'?saved.session:undefined);}catch{setOverride(false);setSession(undefined);}
  },[profileKey]);
  useEffect(()=>{if(open)end.current?.scrollIntoView({block:'nearest'});},[messages,pending,open]);
  const saveSession=(enabled:boolean,token?:string)=>{setOverride(enabled);setSession(token);try{sessionStorage.setItem(storageKey(profileKey),JSON.stringify({override:enabled,session:token}));}catch{/* The current tab still works. */}};
  const say=(role:'assistant'|'user',text:string,provider?:string,search?:Message['search'])=>setMessages(items=>[...items,{id:++counter.current,role,text,provider,search}]);
  const prepare=async(call:AgguToolCall,run:number)=>{
    let candidate=call,locationMessage:string|undefined,suggested:Pending['suggested'];
    const candidates=call.name==='add_itinerary_stop'?attractionsByName(call.args.title):[];
    const attraction=candidates.length===1?candidates[0]:undefined;
    const image=call.name==='add_itinerary_stop'&&!candidates.length&&online?findPlacePhoto(call.args.title,days[call.args.dayNumber-1].location,projected).catch(()=>null):null;
    if(call.name==='add_itinerary_stop'&&!call.args.coordinates&&!candidates.length){
      locationMessage=online?'No reliable map pin was found. You can still add this stop without one.':'Offline: add the stop now; a map pin can be added later.';
      if(online&&call.args.title.length>=2)try{
        const term=`${call.args.title}, ${days[call.args.dayNumber-1].location}`.slice(0,100);
        const response=await fetch(`/api/enrich-place?q=${encodeURIComponent(term)}`);const geo=await response.json();
        if(response.ok&&typeof geo.latitude==='number'&&Number.isFinite(geo.latitude)&&geo.latitude>=-45&&geo.latitude<=-10&&typeof geo.longitude==='number'&&Number.isFinite(geo.longitude)&&geo.longitude>=110&&geo.longitude<=155){
          const checked=parseAgguTool('add_itinerary_stop',{...call.args,coordinates:{lat:geo.latitude,lon:geo.longitude}});
          if(checked){candidate=checked;suggested={name:typeof geo.name==='string'?geo.name.slice(0,100):call.args.title,lat:geo.latitude,lon:geo.longitude,use:true};locationMessage=undefined;}
        }
      }catch{/* A missing online lookup never prevents an offline-first edit. */}
    }
    const photo=image?await image:null;
    const photoMessage=attraction?(attraction.photo.type==='attraction'?'The guide’s attributed local photograph will accompany this optional stop.':'The guide uses a representative from another stop; the added stop will show Photo unavailable rather than reuse it.'):
      call.name==='add_itinerary_stop'&&!photo?(online?'No distinct verified photo was found; this stop will show Photo unavailable.':'Offline: this stop will show Photo unavailable.') : undefined;
    if(run!==version.current)return;
    try{setPending({call:candidate,plan:prepareAgguAction(candidate,events),suggested,locationMessage,photo:photo||undefined,usePhoto:false,photoMessage});setConfirmCore(false);setNotice('');}
    catch(error){say('assistant',error instanceof Error?error.message:'I couldn’t prepare that change.');}
  };
  const nearby=async(call:Extract<AgguToolCall,{name:'search_nearby_for_dad'}>,run:number)=>{
    const point=days[selectedDay-1].coordinates,params=new URLSearchParams({lat:String(point[0]),lon:String(point[1]),type:call.args.type,...(call.args.query?{q:call.args.query}:{})});
    if(!online){say('assistant','Nearby search needs an internet connection. Your saved trip still works offline.');return;}
    try{const response=await fetch(`/api/radar?${params}`),data=await response.json();if(!response.ok||!Array.isArray(data.places))throw new Error(data.error||'Nearby search is unavailable.');
      if(run===version.current)say('assistant',`Here are ${call.args.type} results around day ${selectedDay} · ${days[selectedDay-1].location}. These are not live prices or verified availability.`,undefined,{places:data.places,source:data.source,type:call.args.type});
    }catch(error){if(run===version.current)say('assistant',error instanceof Error?error.message:'Nearby search is unavailable.');}
  };
  const send=async(raw=input)=>{
    const message=raw.trim();if(!message||busy)return;
    const run=++version.current;setBusy(true);setInput('');setPending(null);setConfirmCore(false);setNotice('');say('user',message);
    const command=parseOverride(message);let enabled=override,token=session;
    if(command.unlock){enabled=true;saveSession(true,token);}
    const question=command.unlock?command.rest:message;
    let reply='',toolCall:AgguToolCall|null=null,provider='assistant',reason='',fallback=!online;
    if(!online)reason='This device is offline.';
    if(online)try{
      // An override enabled while offline is explicitly re-issued for the server.
      const sent=enabled&&!token&&!command.unlock?`Agam: ${message}`:message;
      const trip=agguContext(projected,events,selectedDay,question);
      const response=await fetch('/api/aggu-ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:sent,profile,travellerName,selectedDay,...trip,override:enabled,session:token,history:messages.filter(item=>item.id>historyCutoff.current).slice(-10).map(item=>({role:item.role,text:item.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,800)}))})});
      let result:Record<string,any>;try{result=await response.json();}catch{throw new Error('Invalid assistant response');}
      if(run!==version.current)return;
      if(!response.ok){
        const error=typeof result?.error==='string'?result.error:'The assistant request could not be processed.';
        if(response.status===429||response.status>=500){
          fallback=true;const retry=response.headers.get('Retry-After');reason=response.status===429&&retry&&/^\d+$/.test(retry)?`The assistant request limit was reached. Try again in ${retry} seconds.`:error;
        }else{reply=error;provider='request error';}
      }else{
        if(result.override===true){enabled=true;token=typeof result.session==='string'?result.session:token;saveSession(true,token);}
        else if(enabled&&result.override===false){enabled=false;saveSession(false);}
        if(result.unavailable){fallback=true;reason=typeof result.reason==='string'?result.reason:'Hosted AI is temporarily unavailable.';}
        else{
          reply=typeof result.reply==='string'?result.reply:'The assistant returned an empty response. Please try again.';
          provider=typeof result.provider==='string'?result.provider:'assistant';
          const checked=result.toolCall?parseAgguTool(result.toolCall.name,result.toolCall.args):null;
          if(checked&&toolMatchesUserIntent(checked,question))toolCall=checked;
          else if(result.toolCall)reply='That suggested change could not be validated. Please describe the exact change and try again.';
        }
      }
    }catch{
      if(run!==version.current)return;
      fallback=true;reason='The hosted assistant could not be reached. Check your connection and try again.';
    }
    if(fallback){
      if(command.unlock&&!question)reply='Override is active for this session. Ask your question, or re-lock the guardrail to return to trip-only mode.';
      else {const local=localAggu(question,profile,selectedDay,stops,enabled,events);reply=local.reply;toolCall=local.toolCall||null;}
      provider='local guide';if(reason)reply+=` ${reason}`;
    }
    if(run!==version.current)return;
    if(reply)say('assistant',reply,provider);
    if(toolCall){
      if(toolCall.name==='search_nearby_for_dad')await nearby(toolCall,run);
      else await prepare(toolCall,run);
    }
    if(run===version.current)setBusy(false);
  };
  const toggleSuggestion=(checked:boolean)=>{
    if(!pending||pending.call.name!=='add_itinerary_stop'||!pending.suggested)return;
    const args={...pending.call.args};if(checked)args.coordinates={lat:pending.suggested.lat,lon:pending.suggested.lon};else delete args.coordinates;
    const call=parseAgguTool('add_itinerary_stop',args);if(!call)return;
    try{setPending({...pending,call,plan:prepareAgguAction(call,events),suggested:{...pending.suggested,use:checked}});}catch(error){setNotice(error instanceof Error?error.message:'Could not update preview.');}
  };
  const apply=()=>{
    if(!pending||(pending.plan.core&&!confirmCore))return;
    const plan=pending.plan;
    try{
      if(plan.targetId){const current=allTripStops(events).find(stop=>stop.id===plan.targetId);if(!current||current.deleted||current.revision!==plan.expectedRevision)throw new Error('This stop changed while you were reviewing it. Ask again to see the latest version.');}
      const kind=plan.kind==='place'?'place':plan.kind==='expense'?'expense':'note';
      const data={...plan.data};
      if(kind==='place'&&pending.usePhoto&&pending.photo){
        if(photoAlreadyUsed(pending.photo,allTripStops(events)))throw new Error('This photo is now used by another stop. Cancel and search again, or add the stop without it.');
        Object.assign(data,photoEventFields(pending.photo));
      }
      if(!safeData(kind,data))throw new Error('That change cannot be shared safely. Shorten or revise the details.');
      const expectedStop=plan.targetId&&plan.expectedRevision?{id:plan.targetId,revision:plan.expectedRevision}:undefined;
      const uniqueAttractionId=kind==='place'&&typeof data.attractionId==='string'?data.attractionId:undefined;
      const event=addEvent(kind,data,plan.expectedRevision,expectedStop,uniqueAttractionId),targetId=plan.targetId||event.id;
      setLastUndo({kind:plan.kind,targetId,eventId:event.id,day:plan.day,label:plan.title});
      setPending(null);setNotice(`${plan.title} saved on this device. ${cloud.room?'Family sync will share it when connected.':'Join the family room or share a QR to sync it.'}`);
      say('assistant',`${plan.title} saved. The itinerary, map and export use the updated plan.`,'saved locally');
    }catch(error){setNotice(error instanceof Error?error.message:'Could not save that change.');}
  };
  const undo=()=>{
    if(!lastUndo)return;
    try{
      if(lastUndo.kind==='place'||lastUndo.kind==='stop-change'){
        const current=allTripStops(events).find(stop=>stop.id===lastUndo.targetId);
        if(!current||current.revision!==lastUndo.eventId)throw new Error('A newer change exists. Undo was not applied; review the current stop first.');
        const change=lastUndo.kind==='place'?{op:'delete' as const,id:lastUndo.targetId}:{op:'undo' as const,id:lastUndo.targetId,of:lastUndo.eventId};
        addEvent('note',encodeStopChange(lastUndo.day,change),lastUndo.eventId,{id:lastUndo.targetId,revision:lastUndo.eventId,allowDeleted:lastUndo.kind==='stop-change'});
      }else{
        const visible=lastUndo.kind==='expense'?visibleExpenses(events):visibleDayNotes(events,lastUndo.day);
        if(!visible.some(event=>event.id===lastUndo.targetId))throw new Error('This entry has already changed. Nothing was undone.');
        addEvent('note',encodeEntryChange(lastUndo.day,{op:'delete',id:lastUndo.targetId}),lastUndo.eventId);
      }
      setNotice(`${lastUndo.label} undone on this device. The compensating update will sync with the family room.`);say('assistant',`${lastUndo.label} undone.`,'saved locally');setLastUndo(null);
    }catch(error){setNotice(error instanceof Error?error.message:'Could not undo that change.');}
  };
  // Keep the visible transcript, but do not send open-topic conversation history
  // to a provider after returning to trip-only mode. This is not authentication.
  const relock=()=>{version.current++;historyCutoff.current=counter.current;setBusy(false);saveSession(false);setPending(null);setNotice('Trip-only mode is back on.');say('assistant','My compass is back on the Australia trip.','trip-only');};
  return <>
    <button className="aggu-launch" onClick={onOpen} aria-label="Open Aggu’s AI"><span><Sparkles size={18}/></span><b>Ask Aggu’s AI</b></button>
    {open&&<Dialog variant="aggu" title="Aggu’s AI" subtitle={`Your family trip co-pilot${activeProfile?.name?` · ${activeProfile.name}`:''}`} onClose={onClose}>
      <div className="aggu-mode"><span className={override?'override':''}><i/> {override?'Override Active':'TRIP-ONLY MODE'}</span>{override&&<button onClick={relock}><LockKeyhole size={13}/> Re-lock Guardrail</button>}</div>
      <div className="aggu-thread" aria-live="polite" aria-label="Assistant conversation">
        {!messages.length&&<div className="aggu-welcome"><div className="aggu-welcome-icon"><Sparkles size={21}/></div><h3>A little help<br/><em>for the long way.</em></h3><p>Ask about our days, make a change or find a useful stop nearby.</p><div className="aggu-prompts"><button onClick={()=>void send(`Show day ${selectedDay}`)}>Show day {selectedDay} <ArrowRight size={13}/></button><button onClick={()=>void send('Find fuel nearby')}>Find fuel nearby <ArrowRight size={13}/></button></div></div>}
        {messages.map(message=><div key={message.id} className={`aggu-message ${message.role}`}><div className="aggu-message-meta">{message.role==='user'?'YOU':`AGGU’S AI${message.provider?` · ${message.provider.toUpperCase()}`:''}`}</div><p>{message.text}</p>{message.search&&<RadarResults result={message.search} type={message.search.type}/>}</div>)}
        {busy&&<p className="aggu-thinking" role="status">Checking the map and the details…</p>}
        {pending&&<div className="aggu-diff"><div className="aggu-diff-heading"><span><Sparkles size={15}/> REVIEW THE CHANGE</span><strong>{pending.plan.title}</strong></div><dl>{pending.plan.rows.map((row,index)=><div key={`${row.label}-${index}`}><dt>{row.label}</dt><dd>{row.before!==undefined&&<><del>{row.before}</del><ArrowRight size={13}/></>}{row.after}</dd></div>)}</dl>
          {pending.suggested&&<label className="aggu-confirm"><input type="checkbox" checked={pending.suggested.use} onChange={event=>toggleSuggestion(event.target.checked)}/><span>Use suggested map pin for {pending.suggested.name}. Approximate; verify the match.</span></label>}
          {pending.locationMessage&&<p className="form-help">{pending.locationMessage}</p>}
          {pending.photo&&<div className="suggestion-block"><div className="enrich-preview"><img src={pending.photo.url} alt={pending.photo.alt} onError={()=>setPending(current=>current?{...current,photo:undefined,usePhoto:false,photoMessage:'The suggested image could not be loaded; this stop will show Photo unavailable.'}:current)}/><small><strong>{pending.photo.caption}</strong><br/><PhotoAttribution photo={pending.photo}/></small></div><label className="aggu-confirm"><input type="checkbox" checked={pending.usePhoto===true} onChange={event=>setPending(current=>current?{...current,usePhoto:event.target.checked}:current)}/><span>This image matches; use it for this stop.</span></label></div>}
          {pending.photoMessage&&<p className="form-help">{pending.photoMessage}</p>}
          {pending.plan.core&&<label className="aggu-confirm core-confirm"><input type="checkbox" checked={confirmCore} onChange={event=>setConfirmCore(event.target.checked)}/><span>I understand this is a core arrival, rental or departure anchor and still want to remove it.</span></label>}
          <p className="form-help">Changes are shared with the family room and included in trip exports. Review before saving.</p><div className="aggu-diff-actions"><button className="btn btn-primary" disabled={pending.plan.core&&!confirmCore} onClick={apply}><Check size={15}/> Apply change</button><button className="btn btn-ghost" onClick={()=>setPending(null)}>Cancel</button></div></div>}
        {notice&&<div className="aggu-notice" role="status">{notice}{lastUndo&&<button onClick={undo}><RotateCcw size={13}/> Undo {lastUndo.label.toLowerCase()}</button>}</div>}
        <div ref={end}/>
      </div>
      <form className="aggu-composer" onSubmit={event=>{event.preventDefault();void send();}}><label className="sr-only" htmlFor="aggu-input">Ask Aggu’s AI</label><textarea id="aggu-input" rows={2} maxLength={1200} value={input} onChange={event=>setInput(event.target.value)} placeholder="Ask about the trip…" onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send();}}}/><button className="aggu-send" type="submit" disabled={!input.trim()||busy} aria-label="Send message"><Send size={17}/></button></form>
      <p className="aggu-privacy">Trip-only is a helpful guardrail, not security. Your question, recent chat, current stops and shareable stop notes, day notes and expenses go to a configured AI provider. When preparing an added stop, its name and general day area may also be sent to Wikimedia Commons for a photo suggestion. Device-only notes and the room key are not sent. Don’t share secrets. <button onClick={()=>{onClose();onSync();}}>Family sync</button></p>
      <button className="aggu-day-link" onClick={()=>{onClose();onDay(selectedDay);}}><MapPin size={13}/> Open day {selectedDay}</button>
    </Dialog>}
  </>;
}
