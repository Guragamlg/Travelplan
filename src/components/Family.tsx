'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Baby, BellRing, Check, Home, MessageCircle, Plus, Radio, UsersRound } from 'lucide-react';
import { useTrip } from './TripContext';
import { Dialog, Label } from './ui';

type Member = {id:string; name:string; role:string};
const seed: Member[] = [
  {id:'guragam',name:'Guragam',role:'Trip planner'}, {id:'dad',name:'Dad',role:'Chief navigator'},
  {id:'mom',name:'Mom',role:'Memory maker'}, {id:'brother',name:'Little Brother',role:'AS/NZS 1754 child seat'},
  {id:'uncle',name:'Uncle’s Family',role:'Joining from the Gold Coast'},
];
const quickPings = ['Leaving in 10m','Meet at car','Hungry','On the train','Bathroom stop'];
export function Family({onSync}:{onSync:()=>void}) {
  const {events,addEvent} = useTrip();
  const [editor,setEditor] = useState<Member|'new'|null>(null); const [name,setName]=useState(''); const [role,setRole]=useState('');
  const [address,setAddress]=useState(''); const [addressSaved,setAddressSaved]=useState(false); const [addressError,setAddressError]=useState(false);
  const [customPing,setCustomPing]=useState(''); const [minutes,setMinutes]=useState('10'); const [alarm,setAlarm]=useState('');
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null); const audio=useRef<AudioContext|null>(null);
  useEffect(()=>{ try{setAddress(localStorage.getItem('long-way-private-base')||'');}catch{} return ()=>{if(timer.current)clearTimeout(timer.current); void audio.current?.close();}; },[]);
  const members = useMemo(()=>{
    const map = new Map(seed.map(member=>[member.id,member]));
    events.filter(e=>e.kind==='member').forEach(e=>map.set(String(e.data.memberId),{id:String(e.data.memberId),name:String(e.data.name),role:String(e.data.role)}));
    return [...map.values()];
  },[events]);
  const pings = events.filter(event=>event.kind==='ping').slice(-8).reverse();
  const editMember = (member:Member|'new')=>{setEditor(member);setName(member==='new'?'':member.name);setRole(member==='new'?'':member.role);};
  const save = ()=>{if(!name.trim())return; addEvent('member',{memberId:editor==='new'?`member-${Date.now()}`:(editor as Member).id,name:name.trim().slice(0,60),role:role.trim().slice(0,100)});setEditor(null);};
  const ping = (message:string)=>{addEvent('ping',{message:message.slice(0,180),sender:'Family'});setCustomPing('');};
  const startAlarm = async ()=>{
    if(timer.current) clearTimeout(timer.current);
    try { audio.current ||= new AudioContext(); await audio.current.resume(); } catch {setAlarm('Audio is unavailable in this browser.');return;}
    const until=Date.now()+Number(minutes)*60000; setAlarm(`Chime set for ${new Date(until).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}. Keep this app open.`);
    timer.current=setTimeout(()=>{try{const ctx=audio.current;if(!ctx)return; const oscillator=ctx.createOscillator(),gain=ctx.createGain(); oscillator.type='sine';oscillator.frequency.value=660;gain.gain.setValueAtTime(0.2,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+1);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start();oscillator.stop(ctx.currentTime+1);setAlarm('Time’s up!');}catch{setAlarm('Time’s up. Audio may be blocked.');}}, Number(minutes)*60000);
  };
  return <div className="content-wrap inner-page family-page"><div className="page-heading"><div><Label>THE PEOPLE WHO MAKE THE TRIP</Label><h1>Our kind of <em>crew.</em></h1><p>A little family, a lot of love, and room for everyone.</p></div><button className="btn btn-outline" onClick={()=>editMember('new')}><Plus size={16}/> Add a member</button></div>
    <div className="family-layout"><section className="crew-panel panel"><div className="panel-heading"><div><Label>THE TRAVEL PARTY</Label><h2>All together now.</h2></div><UsersRound size={21}/></div><div className="member-grid">{members.map((member,index)=><button className="member-card" key={member.id} onClick={()=>editMember(member)}><div className={`member-avatar avatar-${index%5}`}>{member.id==='brother'?<Baby size={22}/>:member.name.split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase()}</div><div><strong>{member.name}</strong><span>{member.role || 'Family traveller'}</span></div><ArrowUpRight size={16}/></button>)}</div><p className="panel-footnote">Names and changes are stored on this phone until you choose to share them.</p></section>
      <aside className="family-side"><div className="family-quote"><span>✳</span><p>“The best part of the journey is who you share it with.”</p><small>OUR FAMILY, OUR ADVENTURE</small></div><div className="private-base panel"><div className="panel-heading"><div><Label>HOME BASE</Label><h3>Deebing Heights, QLD</h3></div><Home size={19}/></div><p>The exact address stays in this browser, not in QR or cloud updates. Anyone using this browser can see it.</p><label className="sr-only" htmlFor="private-address">Private home base address</label><input id="private-address" value={address} onChange={event=>{setAddress(event.target.value);setAddressSaved(false);setAddressError(false);}} maxLength={300} placeholder="Add the address privately"/><button className="small-add" onClick={()=>{try{localStorage.setItem('long-way-private-base',address);setAddressSaved(true);setAddressError(false);}catch{setAddressSaved(false);setAddressError(true);}}}>{addressSaved?<><Check size={14}/> Saved on this device</>:'Save privately'}</button>{addressError&&<p className="result-message" role="alert">Could not save the address. Check this browser’s storage permissions.</p>}</div></aside>
    </div>
    <section className="broadcast-section panel"><div className="panel-heading"><div><Label>A LITTLE FAMILY CHECK-IN</Label><h2>Send a quick ping.</h2><p>Pick a message or write your own. Changes start locally; share them to reach another phone.</p></div><MessageCircle size={22}/></div><div className="ping-buttons">{quickPings.map(message=><button key={message} onClick={()=>ping(message)}>{message} <ArrowUpRight size={13}/></button>)}</div><form className="ping-form" onSubmit={event=>{event.preventDefault();if(customPing.trim())ping(customPing.trim());}}><input value={customPing} onChange={event=>setCustomPing(event.target.value)} maxLength={180} placeholder="Write a message for the family…"/><button className="btn btn-primary" disabled={!customPing.trim()}>Add ping <ArrowUpRight size={15}/></button></form><div className="ping-feed">{pings.length ? pings.map(item=><div key={item.id}><span className="ping-dot"/><strong>{String(item.data.message)}</strong><small>{new Date(item.createdAt).toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div>):<p>No pings yet. Your first one can be as simple as “Meet at car”.</p>}</div><button className="text-link" onClick={onSync}>Share updates with family <ArrowUpRight size={15}/></button></section>
    <div className="family-tools"><div className="tool-card"><Radio size={21}/><div><Label>NO SIGNAL?</Label><h3>Still find each other.</h3><p>Exchange a QR update, or try a local hotspot connection with manual pairing. Bluetooth mesh requires a native app such as Bridgefy.</p><button className="text-link" onClick={onSync}>Connection options <ArrowUpRight size={14}/></button></div></div><div className="tool-card"><BellRing size={21}/><div><Label>FOREGROUND REMINDER</Label><h3>A little time to spare.</h3><p>A chime while this app stays open. A calendar event can suggest an alert, but check your calendar settings.</p><div className="timer-controls"><select aria-label="Reminder duration" value={minutes} onChange={event=>setMinutes(event.target.value)}><option value="1">1 minute</option><option value="5">5 minutes</option><option value="10">10 minutes</option></select><button className="small-add" onClick={startAlarm}>Set chime</button></div>{alarm&&<p className="timer-status" role="status">{alarm}</p>}</div></div></div>
    {editor && <Dialog title={editor==='new'?'Add a family member':'Edit family member'} subtitle="The roster can grow whenever your plans do." onClose={()=>setEditor(null)}><div className="form-stack"><label>Name<input value={name} onChange={event=>setName(event.target.value)} maxLength={60} placeholder="Name"/></label><label>Role or note<input value={role} onChange={event=>setRole(event.target.value)} maxLength={100} placeholder="e.g. joining us in Sydney"/></label><button className="btn btn-primary" disabled={!name.trim()} onClick={save}><Check size={16}/> Save member</button></div></Dialog>}
  </div>;
}
