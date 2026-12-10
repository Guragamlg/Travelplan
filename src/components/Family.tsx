'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Baby, BellRing, Check, Home, MessageCircle, Plus, Radio, UsersRound } from 'lucide-react';
import { useTrip } from './TripContext';
import { visiblePings } from '@/lib/trip-events';
import { Dialog, Label } from './ui';
import { SharedChecklists } from './SharedChecklists';
import { useProfile } from './ProfileContext';
import { mapsUrl } from '@/lib/trip';
import { initialLogistics, projectedLogistics } from '@/lib/trip-dynamic';

type Member = {id:string; name:string; role:string; status?:string};
const seed: Member[] = [
  {id:'guragam',name:'Guragam',role:'Trip planner'}, {id:'dad',name:'Dad',role:'Chief navigator'},
  {id:'mom',name:'Mom',role:'Memory maker'}, {id:'brother',name:'Little Brother',role:'AS/NZS 1754 child seat'},
  {id:'uncle',name:'Uncle’s Family',role:'Hosting in Deebing Heights'},
];
const quickPings = ['Leaving in 10m','Meet at car','Hungry','On the train','Urgent'];
function PrivateAddress({storageKey,inputId,label,title,area,inputLabel,mapLabel,saveLabel,summary,showMap}:{storageKey:string;inputId:string;label:string;title:string;area:string;inputLabel:string;mapLabel:string;saveLabel:string;summary:string;showMap:boolean}){
  const [address,setAddress]=useState(''),[saved,setSaved]=useState(false),[error,setError]=useState(false);
  useEffect(()=>{try{const value=localStorage.getItem(storageKey)||'';setAddress(value);setSaved(!!value);}catch{setError(true);}},[storageKey]);
  const save=()=>{try{localStorage.setItem(storageKey,address);setSaved(true);setError(false);}catch{setSaved(false);setError(true);}};
  return <div className="private-base panel"><div className="panel-heading"><div><Label>{label}</Label><h3>{title}</h3></div><Home size={19}/></div>
    <p>{summary}</p><p>The exact address stays in this browser, not in family sync, QR, PDFs, Aggu or Maps links. Anyone using this browser can see it. This field does not update automatically when the shared plan changes; check that it is still correct.</p>
    <label className="sr-only" htmlFor={inputId}>{inputLabel}</label><input id={inputId} value={address} onChange={event=>{setAddress(event.target.value);setSaved(false);setError(false);}} maxLength={300} placeholder="Add the address privately"/>
    <button className="small-add" onClick={save}>{saved?<><Check size={14}/> Saved on this device</>:saveLabel}</button>{showMap?<a className="small-add" href={mapsUrl(area)} target="_blank" rel="noreferrer">{mapLabel} <ArrowUpRight size={14}/></a>:<p>Original area link hidden because the shared plan changed. Check the new area separately.</p>}
    {error&&<p className="result-message" role="alert">Could not save the address. Check this browser’s storage permissions.</p>}</div>;
}
function PrivateDetail({storageKey,title,placeholder}:{storageKey:string;title:string;placeholder:string}){
  const [value,setValue]=useState(''),[saved,setSaved]=useState(false),[error,setError]=useState(false);
  useEffect(()=>{try{const current=localStorage.getItem(storageKey)||'';setValue(current);setSaved(!!current);}catch{setError(true);}},[storageKey]);
  const save=()=>{try{localStorage.setItem(storageKey,value);setSaved(true);setError(false);}catch{setError(true);}};
  return <div className="private-base panel"><div className="panel-heading"><div><Label>JUST ON THIS DEVICE</Label><h3>{title}</h3></div><Home size={19}/></div>
    <p>Private to this browser: not included in family sync, QR, PDFs or Aggu. Anyone using this browser can still read it. Check these details when the shared plan changes; they are not updated automatically.</p>
    <label className="sr-only" htmlFor={storageKey}>{title}</label><textarea id={storageKey} rows={3} maxLength={1500} value={value} placeholder={placeholder} onChange={event=>{setValue(event.target.value);setSaved(false);setError(false);}}/>
    <button className="small-add" aria-label={saved?`${title} saved on this device`:`Save ${title} privately`} onClick={save}>{saved?<><Check size={14}/> Saved on this device</>:'Save privately'}</button>
    {error&&<p className="result-message" role="alert">Could not save the details. Check this browser’s storage permissions.</p>}</div>;
}
export function Family({onSync}:{onSync:()=>void}) {
  const {events,addEvent} = useTrip(); const {activeProfile}=useProfile();
  const logistics=useMemo(()=>projectedLogistics(events),[events]);
  const [editor,setEditor] = useState<Member|'new'|null>(null); const [name,setName]=useState(''); const [role,setRole]=useState('');
  const [customPing,setCustomPing]=useState(''),[pingError,setPingError]=useState(''),[memberError,setMemberError]=useState(''); const [minutes,setMinutes]=useState('10'); const [alarm,setAlarm]=useState('');
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null); const audio=useRef<AudioContext|null>(null);
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);void audio.current?.close();},[]);
  const members = useMemo(()=>{
    const map = new Map(seed.map(member=>[member.id,member]));
    events.filter(e=>e.kind==='member').forEach(e=>{const id=String(e.data.memberId),previous=map.get(id);map.set(id,{id,name:String(e.data.name),role:String(e.data.role),status:typeof e.data.status==='string'?e.data.status:previous?.status});});
    return [...map.values()];
  },[events]);
  const pings = visiblePings(events).slice().reverse().sort((a,b)=>Number(b.data.pinned===true)-Number(a.data.pinned===true)).slice(0,8);
  const editMember = (member:Member|'new')=>{setEditor(member);setMemberError('');setName(member==='new'?'':member.name);setRole(member==='new'?'':member.role);};
  const save = ()=>{if(!name.trim())return; const data:Record<string,string>={memberId:editor==='new'?`member-${crypto.randomUUID()}`:(editor as Member).id,name:name.trim().slice(0,60),role:role.trim().slice(0,100)};if(editor!=='new'&&editor?.status)data.status=editor.status;try{addEvent('member',data);setEditor(null);}catch(error){setMemberError(error instanceof Error?error.message:'Could not save member.');}};
  const setStatus=(status:string)=>{const current=members.find(member=>member.id===activeProfile?.id);if(current)try{addEvent('member',{memberId:current.id,name:current.name,role:current.role,status});setMemberError('');}catch(error){setMemberError(error instanceof Error?error.message:'Could not update status.');}};
  const ping = (message:string)=>{try{addEvent('ping',{message:message.slice(0,180),sender:activeProfile?.name||'Family'});setCustomPing('');setPingError('');}catch(error){setPingError(error instanceof Error?error.message:'Could not save the update.');}};
  const startAlarm = async ()=>{
    if(timer.current) clearTimeout(timer.current);
    try { audio.current ||= new AudioContext(); await audio.current.resume(); } catch {setAlarm('Audio is unavailable in this browser.');return;}
    const until=Date.now()+Number(minutes)*60000; setAlarm(`Chime set for ${new Date(until).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}. Keep this app open.`);
    timer.current=setTimeout(()=>{try{const ctx=audio.current;if(!ctx)return; const oscillator=ctx.createOscillator(),gain=ctx.createGain(); oscillator.type='sine';oscillator.frequency.value=660;gain.gain.setValueAtTime(0.2,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+1);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start();oscillator.stop(ctx.currentTime+1);setAlarm('Time’s up!');}catch{setAlarm('Time’s up. Audio may be blocked.');}}, Number(minutes)*60000);
  };
  return <div className="content-wrap inner-page family-page"><div className="page-heading"><div><Label>THE PEOPLE WHO MAKE THE TRIP</Label><h1>Our kind of <em>crew.</em></h1><p>A little family, a lot of love, and room for everyone.</p></div><button className="btn btn-outline" onClick={()=>editMember('new')}><Plus size={16}/> Add a member</button></div>
    <div className="family-layout"><section className="crew-panel panel"><div className="panel-heading"><div><Label>THE TRAVEL PARTY</Label><h2>All together now.</h2></div><UsersRound size={21}/></div><div className="member-grid">{members.map((member,index)=><button className="member-card" key={member.id} onClick={()=>editMember(member)}><div className={`member-avatar avatar-${index%5}`}>{member.id==='brother'?<Baby size={22}/>:member.name.split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase()}</div><div><strong>{member.name}</strong><span>{member.role || 'Family traveller'}{member.status?` · ${member.status}`:''}</span></div><ArrowUpRight size={16}/></button>)}</div><div className="member-status"><label htmlFor="family-status">Your shared status</label><select id="family-status" value={members.find(member=>member.id===activeProfile?.id)?.status||''} onChange={event=>setStatus(event.target.value)}><option value="">No status set</option><option>Ready</option><option>On the move</option><option>Taking a break</option><option>Need help</option></select></div><p className="panel-footnote">The roster and status can be shared. Your profile choice stays on this phone and is not proof of identity.</p>{memberError&&!editor&&<p className="form-help" role="alert">{memberError}</p>}</section>
      <aside className="family-side"><div className="family-quote"><span>✳</span><p>“The best part of the journey is who you share it with.”</p><small>OUR FAMILY, OUR ADVENTURE</small></div>
        <PrivateAddress storageKey="long-way-private-base" inputId="private-address" label="HOME ADDRESS · DEVICE ONLY" title="Family home address" area="Deebing Heights, Queensland" inputLabel="Private home base address" mapLabel="Map the suburb only" saveLabel="Save privately" summary={`Current shared general home area: ${logistics.homeBase.area}.`} showMap={logistics.homeBase.area===initialLogistics.homeBase.area}/>
        <PrivateAddress storageKey="long-way-private-sydney-airbnb-v1" inputId="sydney-private-address" label="SYDNEY ADDRESS · DEVICE ONLY" title="Sydney address" area="Marsden Park–Parramatta corridor, New South Wales" inputLabel="Private Sydney Airbnb address" mapLabel="Map general corridor only" saveLabel="Save Sydney address privately" summary={`Current shared stay: ${logistics.sydneyAirbnb.name} · ${logistics.sydneyAirbnb.checkIn}–${logistics.sydneyAirbnb.checkOut}.`} showMap={logistics.sydneyAirbnb.name===initialLogistics.sydneyAirbnb.name}/>
        <PrivateDetail storageKey="long-way-private-other-stay-addresses-v1" title="Other accommodation addresses" placeholder="Private hotel or other stay addresses…"/>
        <PrivateDetail storageKey="long-way-private-host-notes-v1" title="Accommodation host notes" placeholder="Private host instructions…"/>
        <PrivateDetail storageKey="long-way-private-booking-references-v1" title="Booking references" placeholder="Private flight, car or accommodation references…"/>
      </aside>
    </div>
    <section className="broadcast-section panel"><div className="panel-heading"><div><Label>A LITTLE FAMILY CHECK-IN</Label><h2>Send a quick ping.</h2><p>Pick a message or write your own. Changes start locally; share them to reach another phone.</p></div><MessageCircle size={22}/></div><div className="ping-buttons">{quickPings.map(message=><button key={message} onClick={()=>ping(message)}>{message} <ArrowUpRight size={13}/></button>)}</div><form className="ping-form" onSubmit={event=>{event.preventDefault();if(customPing.trim())ping(customPing.trim());}}><input value={customPing} onChange={event=>setCustomPing(event.target.value)} maxLength={180} placeholder="Write a message for the family…"/><button className="btn btn-primary" disabled={!customPing.trim()}>Add ping <ArrowUpRight size={15}/></button></form>{pingError&&<p className="form-help" role="alert">{pingError}</p>}<p className="form-help">Pings, shared notes and lists can sync and be exported or sent to Aggu. Keep private details in the device-only fields above; automatic checks cannot catch every secret.</p><div className="ping-feed">{pings.length ? pings.map(item=><div key={item.id}><span className="ping-dot"/><strong>{item.data.pinned===true?'PINNED · ':''}{String(item.data.message)}</strong><small>{item.data.sender?`${String(item.data.sender)} · `:''}{new Date(item.createdAt).toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div>):<p>No pings yet. Your first one can be as simple as “Meet at car”.</p>}</div><button className="text-link" onClick={onSync}>Share updates with family <ArrowUpRight size={15}/></button></section>
    <SharedChecklists/>
    <div className="family-tools"><div className="tool-card"><Radio size={21}/><div><Label>NO SIGNAL?</Label><h3>Still find each other.</h3><p>Exchange a QR update, or try a local hotspot connection with manual pairing. Bluetooth mesh requires a native app such as Bridgefy.</p><button className="text-link" onClick={onSync}>Connection options <ArrowUpRight size={14}/></button></div></div><div className="tool-card"><BellRing size={21}/><div><Label>FOREGROUND REMINDER</Label><h3>A little time to spare.</h3><p>A chime while this app stays open. A calendar event can suggest an alert, but check your calendar settings.</p><div className="timer-controls"><select aria-label="Reminder duration" value={minutes} onChange={event=>setMinutes(event.target.value)}><option value="1">1 minute</option><option value="5">5 minutes</option><option value="10">10 minutes</option></select><button className="small-add" onClick={startAlarm}>Set chime</button></div>{alarm&&<p className="timer-status" role="status">{alarm}</p>}</div></div></div>
    {editor && <Dialog title={editor==='new'?'Add a family member':'Edit family member'} subtitle="The roster can grow whenever your plans do." onClose={()=>setEditor(null)}><div className="form-stack"><label>Name<input value={name} onChange={event=>setName(event.target.value)} maxLength={60} placeholder="Name"/></label><label>Role or note<input value={role} onChange={event=>setRole(event.target.value)} maxLength={100} placeholder="e.g. joining us in Sydney"/></label>{memberError&&<p className="form-help" role="alert">{memberError}</p>}<button className="btn btn-primary" disabled={!name.trim()} onClick={save}><Check size={16}/> Save member</button></div></Dialog>}
  </div>;
}
