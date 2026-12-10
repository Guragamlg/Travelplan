'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, LockKeyhole, MapPin, RotateCcw, Send, Sparkles } from 'lucide-react';
import { projectedDays } from '@/lib/trip-dynamic';
import { aiBatchHistory, allTripStops } from '@/lib/trip-events';
import { parseOverride } from '@/lib/aggu-guard';
import { agguContext } from '@/lib/aggu-context';
import { localAggu } from '@/lib/aggu-local';
import { parseAgguTool, toolMatchesUserIntent, type AgguToolCall } from '@/lib/aggu-schema';
import { planAgguBatch, undoAgguBatch } from '@/lib/aggu-planner';
import { PRIVATE_LOGISTICS_LOCAL_NOTICE, omitPrivateLogistics, privateLogisticsRequest, privatePlaceLookup } from '@/lib/logistics-privacy';
import { isAustralianPoint } from '@/lib/australian-coordinates';
import type { AgguBatch } from '@/lib/aggu-batch';
import type { TripEvent } from '@/lib/storage';
import { attractionsByName } from '@/lib/attraction-guide';
import {findPlacePhoto} from '@/lib/place-photo-client';
import type {ResolvedPlacePhoto} from '@/lib/place-photos';
import {PhotoAttribution} from './PlacePhoto';
import type { RadarPlace, RadarType } from '@/lib/radar';
import { Dialog } from './ui';
import { useProfile } from './ProfileContext';
import { useTrip } from './TripContext';
import { useCloud } from './CloudContext';
import { RadarResults } from './NearbyRadar';

type Message={id:number;role:'user'|'assistant';text:string;provider?:string;search?:{places:RadarPlace[];source?:string;type:RadarType}};
type Lookup={index:number;title:string;suggested?:{name:string;lat:number;lon:number;use:boolean};locationMessage?:string;photo?:ResolvedPlacePhoto;usePhoto?:boolean;photoMessage?:string};
type BatchSource={events:TripEvent[];calls:AgguToolCall[];userMessage:string;author:string};
type PendingBatch={event:TripEvent;batch:AgguBatch;source?:BatchSource;lookups:Lookup[];lookupWarning?:string;restore?:boolean};
const profileIds=['guragam','dad','mom','uncle','brother'];
function storageKey(profile:string){return `long-way-aggu-session-${profile}`;}
/** Rebuild against the original review snapshot, retaining its transaction ID.
 * commitBatch still compares that snapshot with the latest synchronous state. */
function rebuild(source:BatchSource,event:TripEvent,lookups:Lookup[]){
  const photos:Record<number,ResolvedPlacePhoto>={};
  const calls=source.calls.map((call,index)=>{
    const lookup=lookups.find(item=>item.index===index);
    if(lookup?.photo&&lookup.usePhoto)photos[index]=lookup.photo;
    if(call.name!=='add_itinerary_stop'||!lookup?.suggested)return call;
    const args={...call.args};
    if(lookup.suggested.use)args.coordinates={lat:lookup.suggested.lat,lon:lookup.suggested.lon};else delete args.coordinates;
    const parsed=parseAgguTool('add_itinerary_stop',args);if(!parsed)throw new Error('The suggested map pin is invalid.');return parsed;
  });
  return planAgguBatch({...source,calls,parentId:event.id,now:new Date(event.createdAt),photos});
}
export function AgguAssistant({open,onOpen,onClose,selectedDay,onDay,onSync}:{open:boolean;onOpen:()=>void;onClose:()=>void;selectedDay:number;onDay:(day:number)=>void;onSync:()=>void}){
  const {activeProfileId,activeProfile}=useProfile(),{events,commitBatch,online}=useTrip(),cloud=useCloud();
  const [messages,setMessages]=useState<Message[]>([]),[input,setInput]=useState(''),[busy,setBusy]=useState(false),[applying,setApplying]=useState(false);
  const [override,setOverride]=useState(false),[session,setSession]=useState<string|undefined>();
  const [pendingBatch,setPendingBatch]=useState<PendingBatch|null>(null),[confirmCore,setConfirmCore]=useState(false),[lastBatchUndo,setLastBatchUndo]=useState<{id:string;label:string}|null>(null),[notice,setNotice]=useState('');
  const version=useRef(0),counter=useRef(0),historyCutoff=useRef(0),end=useRef<HTMLDivElement>(null);
  const profile=profileIds.includes(activeProfileId||'')?activeProfileId!:'family',profileKey=activeProfileId||'family';
  const travellerName=(activeProfile?.name||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,60);
  const days=useMemo(()=>projectedDays(events),[events]);
  const projected=useMemo(()=>allTripStops(events),[events]);
  const stops=useMemo(()=>projected.filter(stop=>!stop.deleted),[projected]);
  const roomActive=Boolean(cloud.room&&cloud.room===cloud.boundRoom);
  const lastConflict=useMemo(()=>lastBatchUndo?aiBatchHistory(events).find(item=>item.event.id===lastBatchUndo.id&&!item.accepted):undefined,[events,lastBatchUndo]);
  useEffect(()=>{
    version.current++;historyCutoff.current=0;setMessages([]);setPendingBatch(null);setLastBatchUndo(null);setInput('');setBusy(false);setNotice('');
    try{const saved=JSON.parse(sessionStorage.getItem(storageKey(profileKey))||'{}');setOverride(saved.override===true);setSession(typeof saved.session==='string'?saved.session:undefined);}catch{setOverride(false);setSession(undefined);}
  },[profileKey]);
  useEffect(()=>{if(open)end.current?.scrollIntoView({block:'nearest'});},[messages,pendingBatch,open]);
  const saveSession=(enabled:boolean,token?:string)=>{setOverride(enabled);setSession(token);try{sessionStorage.setItem(storageKey(profileKey),JSON.stringify({override:enabled,session:token}));}catch{/* The current tab still works. */}};
  const say=(role:'assistant'|'user',text:string,provider?:string,search?:Message['search'])=>{const id=++counter.current;setMessages(items=>[...items,{id,role,text,provider,search}]);};
  const prepareBatch=async(calls:AgguToolCall[],userMessage:string,run:number)=>{
    const source:BatchSource={events:[...events],calls,userMessage,author:travellerName||'Family'};
    try{
      // Validate the entire transaction before starting any optional network lookup.
      const initial=planAgguBatch(source);
      const eligible=calls.flatMap((call,index)=>call.name==='add_itinerary_stop'&&!attractionsByName(call.args.title).length&&!privatePlaceLookup(call.args.title,days[call.args.dayNumber-1].location)?[index]:[]);
      const allowed=new Set(eligible.slice(0,4));
      const lookups=(await Promise.all(calls.map(async(call,index):Promise<Lookup|null>=>{
        if(call.name!=='add_itinerary_stop')return null;
        const {args}=call,area=days[args.dayNumber-1].location,candidates=attractionsByName(args.title),attraction=candidates.length===1?candidates[0]:undefined;
        const suggested=args.coordinates?{name:args.title,lat:args.coordinates.lat,lon:args.coordinates.lon,use:true}:undefined;
        if(attraction)return {index,title:args.title,suggested,photoMessage:attraction.photo.type==='attraction'?'The guide’s attributed local photograph will accompany this stop.':'This guide image is representative; this stop will show Photo unavailable rather than reuse it.'};
        if(privatePlaceLookup(args.title,area))return {index,title:args.title,suggested,locationMessage:'Private or accommodation details are not sent to online search. Add exact details privately in Family.'};
        if(!online)return {index,title:args.title,suggested,locationMessage:suggested?undefined:'Offline: add the stop now; a map pin can be added later.',photoMessage:'Offline: this stop will show Photo unavailable.'};
        if(!allowed.has(index))return {index,title:args.title,suggested,locationMessage:suggested?undefined:'Automatic lookups were limited for this proposal; add a map pin later.',photoMessage:'No photo lookup was made for this stop.'};
        const image=findPlacePhoto(args.title,area,projected).catch(()=>null);
        const geo=!suggested&&args.title.length>=2?(async()=>{
          try{
            const term=`${args.title}, ${area}`.slice(0,100);
            if(privatePlaceLookup(term))return null;
            const response=await fetch(`/api/enrich-place?q=${encodeURIComponent(term)}`),result=await response.json();
            return response.ok&&isAustralianPoint(result.latitude,result.longitude)?{name:typeof result.name==='string'?result.name.slice(0,100):args.title,lat:result.latitude as number,lon:result.longitude as number,use:true}:null;
          }catch{return null;}
        })():Promise.resolve(null);
        const [photo,point]=await Promise.all([image,geo]);
        return {index,title:args.title,suggested:suggested||point||undefined,locationMessage:suggested||point?undefined:'No reliable map pin was found. You can still add this stop without one.',
          photo:photo||undefined,usePhoto:false,photoMessage:photo?undefined:'No distinct verified photo was found; this stop will show Photo unavailable.'};
      }))).filter((item):item is Lookup=>item!==null);
      if(run!==version.current)return;
      const planned=rebuild(source,initial.event,lookups);
      setPendingBatch({...planned,source,lookups,...(eligible.length>4?{lookupWarning:'Online suggestions were limited to four new stops in this proposal.'}:{})});
      setConfirmCore(false);setNotice('');
    }catch(error){if(run===version.current)say('assistant',error instanceof Error?error.message:'I couldn’t prepare those changes.');}
  };
  const nearby=async(call:Extract<AgguToolCall,{name:'search_nearby_for_dad'}>,run:number)=>{
    const point=days[selectedDay-1].coordinates,params=new URLSearchParams({lat:String(point[0]),lon:String(point[1]),type:call.args.type,...(call.args.query?{q:call.args.query}:{})});
    if(days[selectedDay-1].locationUnverified){say('assistant','That day’s area was changed without a verified map location. Use a specific stop or your current location for nearby search.');return;}
    if(call.args.query&&privatePlaceLookup(call.args.query,days[selectedDay-1].location)){say('assistant','Private location details were not sent to nearby search. Use Family’s private fields instead.','device-only');return;}
    if(!online){say('assistant','Nearby search needs an internet connection. Your saved trip still works offline.');return;}
    try{const response=await fetch(`/api/radar?${params}`),data=await response.json();if(!response.ok||!Array.isArray(data.places))throw new Error(data.error||'Nearby search is unavailable.');
      if(run===version.current)say('assistant',`Here are ${call.args.type} results around day ${selectedDay} · ${days[selectedDay-1].location}. These are not live prices or verified availability.`,undefined,{places:data.places,source:data.source,type:call.args.type});
    }catch(error){if(run===version.current)say('assistant',error instanceof Error?error.message:'Nearby search is unavailable.');}
  };
  const send=async(raw=input)=>{
    const message=raw.trim();if(!message||busy||applying)return;
    if(privateLogisticsRequest(message,messages.filter(item=>item.role==='user').map(item=>item.text))){
      version.current++;setInput('');setPendingBatch(null);setConfirmCore(false);setNotice('');
      say('user','[Sensitive message not saved]');say('assistant',PRIVATE_LOGISTICS_LOCAL_NOTICE,'device-only');historyCutoff.current=counter.current;return;
    }
    const run=++version.current;setBusy(true);setInput('');setPendingBatch(null);setConfirmCore(false);setNotice('');say('user',message);
    const command=parseOverride(message);let enabled=override,token=session;
    if(command.unlock){enabled=true;saveSession(true,token);}
    const question=command.unlock?command.rest:message;
    let reply='',toolCalls:AgguToolCall[]=[],provider='assistant',reason='',fallback=!online;
    if(!online)reason='This device is offline.';
    if(online)try{
      // An override enabled while offline is explicitly re-issued for the server.
      const sent=enabled&&!token&&!command.unlock?`Agam: ${message}`:message;
      const trip=agguContext(projected,events,selectedDay,question);
      const eligible=messages.filter(item=>item.id>historyCutoff.current);
      const history=eligible.filter((item,index)=>!privateLogisticsRequest(item.text,eligible.slice(Math.max(0,index-3),index).filter(previous=>previous.role==='user').map(previous=>previous.text)))
        .slice(-10).map(item=>({role:item.role,text:omitPrivateLogistics(item.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,800))}));
      const response=await fetch('/api/aggu-ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:sent,profile,travellerName:omitPrivateLogistics(travellerName),selectedDay,...trip,override:enabled,session:token,history})});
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
          const rawCalls=Array.isArray(result.toolCalls)?result.toolCalls:result.toolCall?[result.toolCall]:[];
          const checked=rawCalls.map((item:unknown)=>item&&typeof item==='object'?parseAgguTool((item as {name?:unknown}).name,(item as {args?:unknown}).args):null);
          if(checked.length<=12&&checked.every((call:AgguToolCall|null)=>call&&toolMatchesUserIntent(call,question)))toolCalls=checked as AgguToolCall[];
          else if(rawCalls.length)reply='That suggested change could not be validated. Please describe the exact change and try again.';
        }
      }
    }catch{
      if(run!==version.current)return;
      fallback=true;reason='The hosted assistant could not be reached. Check your connection and try again.';
    }
    if(fallback){
      if(command.unlock&&!question)reply='Override is active for this session. Ask your question, or re-lock the guardrail to return to trip-only mode.';
      else {const local=localAggu(question,profile,selectedDay,stops,enabled,events);reply=local.reply;toolCalls=local.toolCall?[local.toolCall]:[];}
      provider='local guide';if(reason)reply+=` ${reason}`;
    }
    if(run!==version.current)return;
    if(reply)say('assistant',reply,provider);
    if(toolCalls.length){
      const first=toolCalls[0];
      if(toolCalls.length===1&&first.name==='search_nearby_for_dad')await nearby(first,run);
      else await prepareBatch(toolCalls,question,run);
    }
    if(run===version.current)setBusy(false);
  };
  const updateLookups=(lookups:Lookup[])=>{
    if(!pendingBatch?.source)return;
    try{const planned=rebuild(pendingBatch.source,pendingBatch.event,lookups);setPendingBatch({...pendingBatch,...planned,lookups});setNotice('');}
    catch(error){setNotice(error instanceof Error?error.message:'Could not update the review.');}
  };
  const applyBatch=async()=>{
    if(!pendingBatch||applying||(pendingBatch.batch.requiresConfirmation&&!confirmCore)||(pendingBatch.batch.notify.length>0&&!roomActive))return;
    const run=version.current,label=pendingBatch.batch.label,willNotify=pendingBatch.batch.notify.length>0;setApplying(true);
    try{
      const event=await commitBatch(pendingBatch.event);if(run!==version.current)return;
      setLastBatchUndo({id:event.id,label});setPendingBatch(null);
      setNotice(`${label} saved on this device. ${willNotify?'The requested alert will be attempted after family sync.':roomActive?'Family sync will share it and attempt a general family alert.':'Join the family room or share a QR to sync it.'}`);
      say('assistant',`${label} saved as one trip update. Other devices need the latest app version to see it.`,'saved locally');
    }catch(error){if(run===version.current)setNotice(error instanceof Error?error.message:'Could not save those changes.');}
    finally{setApplying(false);}
  };
  const reviewUndo=()=>{
    if(!lastBatchUndo)return;
    try{
      const restore=undoAgguBatch(events,lastBatchUndo.id,travellerName||'Family');
      setPendingBatch({...restore,lookups:[],restore:true});setConfirmCore(false);setNotice('Review the restore before applying it.');
    }catch(error){setNotice(error instanceof Error?error.message:'Could not undo those changes.');}
  };
  // Keep the visible transcript, but do not send open-topic conversation history
  // to a provider after returning to trip-only mode. This is not authentication.
  const relock=()=>{version.current++;historyCutoff.current=counter.current;setBusy(false);saveSession(false);setPendingBatch(null);setNotice('Trip-only mode is back on.');say('assistant','My compass is back on the Australia trip.','trip-only');};
  return <>
    <button className="aggu-launch" onClick={onOpen} aria-label="Open Aggu’s AI"><span><Sparkles size={18}/></span><b>Ask Aggu’s AI</b></button>
    {open&&<Dialog variant="aggu" title="Aggu’s AI" subtitle={`Your family trip co-pilot${activeProfile?.name?` · ${activeProfile.name}`:''}`} onClose={onClose}>
      <div className="aggu-mode"><span className={override?'override':''}><i/> {override?'Override Active':'TRIP-ONLY MODE'}</span>{override&&<button onClick={relock}><LockKeyhole size={13}/> Re-lock Guardrail</button>}</div>
      <div className="aggu-thread" aria-live="polite" aria-label="Assistant conversation">
        {!messages.length&&<div className="aggu-welcome"><div className="aggu-welcome-icon"><Sparkles size={21}/></div><h3>A little help<br/><em>for the long way.</em></h3><p>Ask about our days, make a change or find a useful stop nearby.</p><div className="aggu-prompts"><button onClick={()=>void send(`Show day ${selectedDay}`)}>Show day {selectedDay} <ArrowRight size={13}/></button><button onClick={()=>void send('Find fuel nearby')}>Find fuel nearby <ArrowRight size={13}/></button><button onClick={()=>setInput('Move "" to day ')}>Move a stop <ArrowRight size={13}/></button><button onClick={()=>setInput('Swap day  and day ')}>Swap days <ArrowRight size={13}/></button><button onClick={()=>setInput('Add expense $ for ""')}>Log an expense <ArrowRight size={13}/></button></div></div>}
        {messages.map(message=><div key={message.id} className={`aggu-message ${message.role}`}><div className="aggu-message-meta">{message.role==='user'?'YOU':`AGGU’S AI${message.provider?` · ${message.provider.toUpperCase()}`:''}`}</div><p>{message.text}</p>{message.search&&<RadarResults result={message.search} type={message.search.type}/>}</div>)}
        {busy&&<p className="aggu-thinking" role="status">Checking the map and the details…</p>}
        {pendingBatch&&<div className="aggu-diff"><div className="aggu-diff-heading"><span><Sparkles size={15}/> {pendingBatch.restore?'REVIEW THE RESTORE':pendingBatch.source?.calls.length===1?'REVIEW THE CHANGE':'REVIEW THE CHANGES'}</span><strong>{pendingBatch.batch.label}</strong></div>
          <dl>{pendingBatch.batch.rows.map((row,index)=><div key={`${row.label}-${index}`}><dt>{row.label}</dt><dd>{row.before!==undefined&&<><del>{row.before}</del><ArrowRight size={13}/></>}{row.after}</dd></div>)}</dl>
          {pendingBatch.lookups.map(lookup=><div key={lookup.index} className="aggu-lookup-review">
            {pendingBatch.lookups.length>1&&<strong>{lookup.title}</strong>}
            {lookup.suggested&&<label className="aggu-confirm"><input type="checkbox" disabled={applying} checked={lookup.suggested.use} onChange={event=>updateLookups(pendingBatch.lookups.map(item=>item.index===lookup.index&&item.suggested?{...item,suggested:{...item.suggested,use:event.target.checked}}:item))}/><span>Use suggested map pin for {lookup.suggested.name}. Approximate; verify the match.</span></label>}
            {lookup.locationMessage&&<p className="form-help">{lookup.locationMessage}</p>}
            {lookup.photo&&<div className="suggestion-block"><div className="enrich-preview"><img src={lookup.photo.url} alt={lookup.photo.alt} onError={()=>updateLookups(pendingBatch.lookups.map(item=>item.index===lookup.index?{...item,photo:undefined,usePhoto:false,photoMessage:'The suggested image could not be loaded; this stop will show Photo unavailable.'}:item))}/><small><strong>{lookup.photo.caption}</strong><br/><PhotoAttribution photo={lookup.photo}/></small></div>
              <label className="aggu-confirm"><input type="checkbox" disabled={applying} checked={lookup.usePhoto===true} onChange={event=>updateLookups(pendingBatch.lookups.map(item=>item.index===lookup.index?{...item,usePhoto:event.target.checked}:item))}/><span>This image matches; use it for this stop.{pendingBatch.lookups.length>1?` ${lookup.title}`:''}</span></label></div>}
            {lookup.photoMessage&&<p className="form-help">{lookup.photoMessage}</p>}
          </div>)}
          {pendingBatch.lookupWarning&&<p className="form-help">{pendingBatch.lookupWarning}</p>}
          {pendingBatch.batch.warnings.map((warning,index)=><p className="form-help" key={`${warning}-${index}`}>{warning}</p>)}
          {pendingBatch.batch.requiresConfirmation&&<label className="aggu-confirm core-confirm"><input type="checkbox" disabled={applying} checked={confirmCore} onChange={event=>setConfirmCore(event.target.checked)}/><span>I reviewed the core, destructive or multiple changes and want to apply them together.</span></label>}
          <p className="form-help">The full change saves together or not at all. Other phones need the latest app version. Newer offline edits can supersede individual fields after sync.</p>
          <p className="form-help">When a family room is joined, applying a change queues one general alert after sync. Message text is included only when explicitly requested. Alerts may be delayed or repeated.</p>
          {pendingBatch.batch.notify.length>0&&!roomActive&&<p className="form-help" role="alert">Connect to a family room before applying the requested alert, or cancel and ask to post without a message alert.</p>}
          <div className="aggu-diff-actions"><button className="btn btn-primary" disabled={applying||(pendingBatch.batch.requiresConfirmation&&!confirmCore)||(pendingBatch.batch.notify.length>0&&!roomActive)} onClick={()=>void applyBatch()}><Check size={15}/> {applying?'Saving…':pendingBatch.restore||pendingBatch.source?.calls.length===1?'Apply change':'Apply changes'}</button><button className="btn btn-ghost" disabled={applying} onClick={()=>setPendingBatch(null)}>Cancel</button></div></div>}
        {lastConflict&&<div className="aggu-notice" role="alert">This change is waiting for related updates or could not be validated. See change history on the overview.</div>}
        {notice&&!lastConflict&&<div className="aggu-notice" role="status">{notice}{lastBatchUndo&&!pendingBatch&&<button onClick={reviewUndo}><RotateCcw size={13}/> Undo {lastBatchUndo.label.toLowerCase()}</button>}</div>}
        <div ref={end}/>
      </div>
      <form className="aggu-composer" onSubmit={event=>{event.preventDefault();void send();}}><label className="sr-only" htmlFor="aggu-input">Ask Aggu’s AI</label><textarea id="aggu-input" rows={2} maxLength={1200} value={input} onChange={event=>setInput(event.target.value)} placeholder="Ask about the trip…" onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send();}}}/><button className="aggu-send" type="submit" disabled={!input.trim()||busy||applying} aria-label="Send message"><Send size={17}/></button></form>
      <p className="aggu-privacy">Trip-only is a helpful guardrail, not security. Your question, recent chat and shareable trip details—including stops, summaries, expenses, checklists, family notes and general logistics—go to a configured AI provider. Stop addresses and device-only fields are not sent. Place searches may send a name and general area to Photon, Wikipedia and Wikimedia. Automatic privacy checks can miss secrets: keep private stay details in Family’s device-only fields, not chat or shared notes. Never enter card numbers or security codes. <button onClick={()=>{onClose();onSync();}}>Family sync</button></p>
      <button className="aggu-day-link" onClick={()=>{onClose();onDay(selectedDay);}}><MapPin size={13}/> Open day {selectedDay}</button>
    </Dialog>}
  </>;
}
