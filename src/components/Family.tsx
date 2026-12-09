'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Baby, BellRing, Check, Home, MessageCircle, Plus, Radio, UsersRound } from 'lucide-react';
import { useTrip } from './TripContext';
import { Dialog, Label } from './ui';
import { useProfile } from './ProfileContext';
import { mapsUrl } from '@/lib/trip';

type Member = {id:string; name:string; role:string; status?:string};
const seed: Member[] = [
  {id:'guragam',name:'Guragam',role:'Trip planner'}, {id:'dad',name:'Dad',role:'Chief navigator'},
  {id:'mom',name:'Mom',role:'Memory maker'}, {id:'brother',name:'Little Brother',role:'AS/NZS 1754 child seat'},
  {id:'uncle',name:'Uncle’s Family',role:'Hosting in Deebing Heights'},
];
const quickPings = ['Leaving in 10m','Meet at car','Hungry','On the train','Urgent'];
function PrivateAddress({storageKey,inputId,label,title,area,inputLabel,mapLabel,saveLabel}:{storageKey:string;inputId:string;label:string;title:string;area:string;inputLabel:string;mapLabel:string;saveLabel:string}){
  const [address,setAddress]=useState(''),[saved,setSaved]=useState(false),[error,setError]=useState(false);
  useEffect(()=>{try{const value=localStorage.getItem(storageKey)||'';setAddress(value);setSaved(!!value);}catch{setError(true);}},[storageKey]);
  const save=()=>{try{localStorage.setItem(storageKey,address);setSaved(true);setError(false);}catch{setSaved(false);setError(true);}};
  return <div className="private-base panel"><div className="panel-heading"><div><Label>{label}</Label><h3>{title}</h3></div><Home size={19}/></div>
    <p>The exact address stays in this browser, not in family sync, QR, PDFs, Aggu or Maps links. Anyone using this browser can see it; the link maps the area only.</p>
    <label className="sr-only" htmlFor={inputId}>{inputLabel}</label><input id={inputId} value={address} onChange={event=>{setAddress(event.target.value);setSaved(false);setError(false);}} maxLength={300} placeholder="Add the address privately"/>
    <button className="small-add" onClick={save}>{saved?<><Check size={14}/> Saved on this device</>:saveLabel}</button><a className="small-add" href={mapsUrl(area)} target="_blank" rel="noreferrer">{mapLabel} <ArrowUpRight size={14}/></a>
    {error&&<p className="result-message" role="alert">Could not save the address. Check this browser’s storage permissions.</p>}</div>;
}
export function Family({onSync}:{onSync:()=>void}) {
  const {events,addEvent} = useTrip(); const {activeProfile}=useProfile();
  const [editor,setEditor] = useState<Member|'new'|null>(null); const [name,setName]=useState(''); const [role,setRole]=useState('');
  const [customPing,setCustomPing]=useState(''); const [minutes,setMinutes]=useState('10'); const [alarm,setAlarm]=useState('');
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null); const audio=useRef<AudioContext|null>(null);
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);void audio.current?.close();},[]);
  const members = useMemo(()=>{
    const map = new Map(seed.map(member=>[member.id,member]));
    events.filter(e=>e.kind==='member').forEach(e=>{const id=String(e.data.memberId),previous=map.get(id);map.set(id,{id,name:String(e.data.name),role:String(e.data.role),status:typeof e.data.status==='string'?e.data.status:previous?.status});});
    return [...map.values()];
  },[events]);
  const pings = events.filter(event=>event.kind==='ping').slice(-8).reverse();
  const editMember = (member:Member|'new')=>{setEditor(member);setName(member==='new'?'':member.name);setRole(member==='new'?'':member.role);};
  const save = ()=>{if(!name.trim())return; const data:Record<string,string>={memberId:editor==='new'?`member-${crypto.randomUUID()}`:(editor as Member).id,name:name.trim().slice(0,60),role:role.trim().slice(0,100)};if(editor!=='new'&&editor?.status)data.status=editor.status;addEvent('member',data);setEditor(null);};
  const setStatus=(status:string)=>{const current=members.find(member=>member.id===activeProfile?.id);if(current)addEvent('member',{memberId:current.id,name:current.name,role:current.role,status});};
  const ping = (message:string)=>{addEvent('ping',{message:message.slice(0,180),sender:activeProfile?.name||'Family'});setCustomPing('');};
  const startAlarm = async ()=>{
    if(timer.current) clearTimeout(timer.current);
    try { audio.current ||= new AudioContext(); await audio.current.resume(); } catch {setAlarm('Audio is unavailable in this browser.');return;}
    const until=Date.now()+Number(minutes)*60000; setAlarm(`Chime set for ${new Date(until).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}. Keep this app open.`);
    timer.current=setTimeout(()=>{try{const ctx=audio.current;if(!ctx)return; const oscillator=ctx.createOscillator(),gain=ctx.createGain(); oscillator.type='sine';oscillator.frequency.value=660;gain.gain.setValueAtTime(0.2,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+1);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start();oscillator.stop(ctx.currentTime+1);setAlarm('Time’s up!');}catch{setAlarm('Time’s up. Audio may be blocked.');}}, Number(minutes)*60000);
  };
  return <div className="content-wrap inner-page family-page"><div className="page-heading"><div><Label>THE PEOPLE WHO MAKE THE TRIP</Label><h1>Our kind of <em>crew.</em></h1><p>A little family, a lot of love, and room for everyone.</p></div><button className="btn btn-outline" onClick={()=>editMember('new')}><Plus size={16}/> Add a member</button></div>
    <div className="family-layout"><section className="crew-panel panel"><div className="panel-heading"><div><Label>THE TRAVEL PARTY</Label><h2>All together now.</h2></div><UsersRound size={21}/></div><div className="member-grid">{members.map((member,index)=><button className="member-card" key={member.id} onClick={()=>editMember(member)}><div className={`member-avatar avatar-${index%5}`}>{member.id==='brother'?<Baby size={22}/>:member.name.split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase()}</div><div><strong>{member.name}</strong><span>{member.role || 'Family traveller'}{member.status?` · ${member.status}`:''}</span></div><ArrowUpRight size={16}/></button>)}</div><div className="member-status"><label htmlFor="family-status">Your shared status</label><select id="family-status" value={members.find(member=>member.id===activeProfile?.id)?.status||''} onChange={event=>setStatus(event.target.value)}><option value="">No status set</option><option>Ready</option><option>On the move</option><option>Taking a break</option><option>Need help</option></select></div><p className="panel-footnote">The roster and status can be shared. Your profile choice stays on this phone and is not proof of identity.</p></section>
      <aside className="family-side"><div className="family-quote"><span>✳</span><p>“The best part of the journey is who you share it with.”</p><small>OUR FAMILY, OUR ADVENTURE</small></div>
        <PrivateAddress storageKey="long-way-private-base" inputId="private-address" label="HOME BASE" title="Deebing Heights, QLD" area="Deebing Heights, Queensland" inputLabel="Private home base address" mapLabel="Map the suburb only" saveLabel="Save privately"/>
        <PrivateAddress storageKey="long-way-private-sydney-airbnb-v1" inputId="sydney-private-address" label="SYDNEY · 19–22 DEC" title="Sydney Airbnb" area="Sydney, New South Wales" inputLabel="Private Sydney Airbnb address" mapLabel="Map Sydney only" saveLabel="Save Sydney address privately"/>
      </aside>
    </div>
    <section className="broadcast-section panel"><div className="panel-heading"><div><Label>A LITTLE FAMILY CHECK-IN</Label><h2>Send a quick ping.</h2><p>Pick a message or write your own. Changes start locally; share them to reach another phone.</p></div><MessageCircle size={22}/></div><div className="ping-buttons">{quickPings.map(message=><button key={message} onClick={()=>ping(message)}>{message} <ArrowUpRight size={13}/></button>)}</div><form className="ping-form" onSubmit={event=>{event.preventDefault();if(customPing.trim())ping(customPing.trim());}}><input value={customPing} onChange={event=>setCustomPing(event.target.value)} maxLength={180} placeholder="Write a message for the family…"/><button className="btn btn-primary" disabled={!customPing.trim()}>Add ping <ArrowUpRight size={15}/></button></form><div className="ping-feed">{pings.length ? pings.map(item=><div key={item.id}><span className="ping-dot"/><strong>{String(item.data.message)}</strong><small>{item.data.sender?`${String(item.data.sender)} · `:''}{new Date(item.createdAt).toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div>):<p>No pings yet. Your first one can be as simple as “Meet at car”.</p>}</div><button className="text-link" onClick={onSync}>Share updates with family <ArrowUpRight size={15}/></button></section>
    <div className="family-tools"><div className="tool-card"><Radio size={21}/><div><Label>NO SIGNAL?</Label><h3>Still find each other.</h3><p>Exchange a QR update, or try a local hotspot connection with manual pairing. Bluetooth mesh requires a native app such as Bridgefy.</p><button className="text-link" onClick={onSync}>Connection options <ArrowUpRight size={14}/></button></div></div><div className="tool-card"><BellRing size={21}/><div><Label>FOREGROUND REMINDER</Label><h3>A little time to spare.</h3><p>A chime while this app stays open. A calendar event can suggest an alert, but check your calendar settings.</p><div className="timer-controls"><select aria-label="Reminder duration" value={minutes} onChange={event=>setMinutes(event.target.value)}><option value="1">1 minute</option><option value="5">5 minutes</option><option value="10">10 minutes</option></select><button className="small-add" onClick={startAlarm}>Set chime</button></div>{alarm&&<p className="timer-status" role="status">{alarm}</p>}</div></div></div>
    {editor && <Dialog title={editor==='new'?'Add a family member':'Edit family member'} subtitle="The roster can grow whenever your plans do." onClose={()=>setEditor(null)}><div className="form-stack"><label>Name<input value={name} onChange={event=>setName(event.target.value)} maxLength={60} placeholder="Name"/></label><label>Role or note<input value={role} onChange={event=>setRole(event.target.value)} maxLength={100} placeholder="e.g. joining us in Sydney"/></label><button className="btn btn-primary" disabled={!name.trim()} onClick={save}><Check size={16}/> Save member</button></div></Dialog>}
  </div>;
}
