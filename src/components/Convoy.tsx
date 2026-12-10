'use client';
import {useEffect,useState} from 'react';
import {ArrowUpRight, BatteryCharging, CarFront, Fuel, MapPin} from 'lucide-react';
import {chargingApps,convoyBackups,convoyHubs,convoySafety} from '@/lib/convoy';
import {projectedLogistics} from '@/lib/trip-dynamic';
import {useTrip} from './TripContext';
import {mapsUrl} from '@/lib/trip';
import {Label} from './ui';

const STATUS_KEY='long-way-convoy-status-v1';
type Readiness='unchecked'|'ready'|'stop';
type Status={dad:Readiness;uncle:Readiness};
const empty:Status={dad:'unchecked',uncle:'unchecked'};
const valid=(value:unknown):value is Readiness=>value==='ready'||value==='stop'||value==='unchecked';
const readStatus=():Status=>{const value=JSON.parse(localStorage.getItem(STATUS_KEY)||'{}');return {dad:valid(value?.dad)?value.dad:'unchecked',uncle:valid(value?.uncle)?value.uncle:'unchecked'};};

/** A personal planning reminder, not a live tracker or family-room update. */
export function ConvoyStatus({compact=false}:{compact?:boolean}){
  const [status,setStatus]=useState<Status>(empty),[message,setMessage]=useState('');
  const {events}=useTrip(),logistics=projectedLogistics(events);
  const travellers=logistics.familyHeadcount.adults+logistics.familyHeadcount.teens+logistics.familyHeadcount.kids;
  useEffect(()=>{
    const sync=()=>{try{setStatus(readStatus());}catch{setMessage('Device status is unavailable.');}};
    const changed=(event:StorageEvent)=>{if(event.key===STATUS_KEY||event.key===null)sync();};
    sync();window.addEventListener('storage',changed);window.addEventListener('focus',sync);
    return()=>{window.removeEventListener('storage',changed);window.removeEventListener('focus',sync);};
  },[]);
  const update=(car:keyof Status,value:Readiness)=>{
    let next={...status,[car]:value};
    try{next={...readStatus(),[car]:value};localStorage.setItem(STATUS_KEY,JSON.stringify(next));setMessage('Saved on this device only.');}
    catch{setMessage('Could not save on this device.');}
    setStatus(next);
  };
  return <section className={`convoy-panel ${compact?'convoy-compact':''}`} aria-label="Two-car convoy status">
    <div className="convoy-heading"><div><Label>THE TWO-CAR CONVOY</Label><h2>Different energy. <em>Same road.</em></h2><p>{travellers} travellers · Sydney stay {logistics.sydneyAirbnb.checkIn}–{logistics.sydneyAirbnb.checkOut}</p></div><div className="convoy-icon"><CarFront size={20}/><BatteryCharging size={20}/></div></div>
    <div className="convoy-cars">
      <article><div className="convoy-car-label"><Fuel size={17}/><span>Dad · rental</span></div><h3>{logistics.rentalCar.vehicle}</h3><p>Pickup {logistics.rentalCar.pickupTime} · return {logistics.rentalCar.returnTime}. Original RAV4 research: 55 L indicative; check the actual vehicle, grade and terms.</p><label>Personal readiness<select aria-label="Dad vehicle readiness" value={status.dad} onChange={e=>update('dad',e.target.value as Readiness)}><option value="unchecked">Not checked</option><option value="ready">Ready for next leg</option><option value="stop">Need a fuel / rest stop</option></select></label></article>
      <article><div className="convoy-car-label ev"><BatteryCharging size={17}/><span>Uncle · electric</span></div><h3>EV</h3><p>Confirm model, usable highway range, CCS2 DC and Type 2 AC before planning. The Sydney road days are 19 and 24 December in the original plan.</p><label>Personal readiness<select aria-label="Uncle vehicle readiness" value={status.uncle} onChange={e=>update('uncle',e.target.value as Readiness)}><option value="unchecked">Not checked</option><option value="ready">Ready for next leg</option><option value="stop">Need a charge / rest stop</option></select></label></article>
    </div>
    <p className="convoy-footnote">These are manual reminders on this device, not live vehicle readings or shared tracking. Use Family pings to coordinate. {message&&<span role="status">{message}</span>}</p>
    <p className="convoy-caution">{convoySafety}</p>
  </section>;
}

export function ConvoyHubs({day}:{day:number}){
  let hubs=convoyHubs.filter(hub=>hub.days.includes(day));
  if(day===11)hubs=[...hubs].reverse();
  if(!hubs.length)return null;
  return <section className="convoy-hubs" aria-label={`Fuel and charging hubs for day ${day}`}>
    <div><Label>FUEL &amp; CHARGING · PLANNING RESEARCH</Label><h3>Pause together, check separately.</h3><p>Research for the original route, not live availability or guaranteed co-locations. Pins are approximate; verify each site before leaving.</p></div>
    <div className="convoy-hub-list">{hubs.map(hub=><article key={hub.id}>
      <div className="convoy-hub-title"><strong>{hub.name}</strong><a href={mapsUrl(hub.name,hub.coordinates)} target="_blank" rel="noreferrer"><MapPin size={13}/> Map</a></div>
      <p><Fuel size={14}/><span><b>{hub.fuel.name}</b> · {hub.fuel.address}<br/>{hub.fuel.note} <a href={hub.fuel.source} target="_blank" rel="noreferrer">Fuel source ↗</a></span></p>
      <p><BatteryCharging size={14}/><span><b>{hub.charging.name}</b> · {hub.charging.address}<br/>{hub.charging.connector} · {hub.charging.power}. {hub.charging.note} <a href={hub.charging.source} target="_blank" rel="noreferrer">Charger source ↗</a></span></p>
      <small>{hub.coLocation}</small>
    </article>)}</div>
    {[6,11].includes(day)&&<div className="convoy-backups"><strong>Separate charging backups · verify detours and compatibility</strong>{convoyBackups.map(site=><p key={site.id}>{site.name} · {site.address}. {site.note} <a href={site.source} target="_blank" rel="noreferrer">Operator / listing ↗</a></p>)}</div>}
  </section>;
}

const CHECK_KEY='long-way-ev-checklist-v1';
const tasks=[
  'Confirm the actual EV model, highway range, charge port and roadside cover.',
  'Check CCS2 DC and Type 2 AC compatibility; pack the supplied Type 2 cable if required.',
  'Set up charging apps, payment and a backup contactless card before departure.',
  'Check live status, alternatives, road conditions and holiday queues for every leg.',
  'Keep a safe charge reserve and agree where both cars will meet.',
];
const readChecklist=():number[]=>{const value=JSON.parse(localStorage.getItem(CHECK_KEY)||'[]');return Array.isArray(value)?value.filter((n):n is number=>Number.isInteger(n)&&n>=0&&n<tasks.length):[];};
export function ChargingCommand(){
  const [done,setDone]=useState<number[]>([]),[message,setMessage]=useState('');
  useEffect(()=>{
    const sync=()=>{try{setDone(readChecklist());}catch{setMessage('Device checklist unavailable.');}};
    const changed=(event:StorageEvent)=>{if(event.key===CHECK_KEY||event.key===null)sync();};
    sync();window.addEventListener('storage',changed);window.addEventListener('focus',sync);
    return()=>{window.removeEventListener('storage',changed);window.removeEventListener('focus',sync);};
  },[]);
  const toggle=(index:number)=>{
    let next=done.includes(index)?done.filter(n=>n!==index):[...done,index];
    try{const current=readChecklist();next=current.includes(index)?current.filter(n=>n!==index):[...current,index];localStorage.setItem(CHECK_KEY,JSON.stringify(next));setMessage('Saved on this device only.');}
    catch{setMessage('Could not save on this device.');}
    setDone(next);
  };
  return <article className="profile-widget charging-command"><div className="widget-top"><Label>UNCLE’S CHARGING COMMAND</Label><BatteryCharging size={20}/></div><h3>Charge with a <em>backup plan.</em></h3>
    <p>The EV make, battery and usable highway range are not confirmed. CCS2 DC and Type 2 AC are planning assumptions until checked on the actual car.</p>
    <p>{convoySafety} Charging speed varies with the car, battery, state of charge, weather, shared power and queues. Higher percentages often charge more slowly.</p>
    <div className="ev-checks">{tasks.map((task,index)=><label key={task}><input type="checkbox" checked={done.includes(index)} onChange={()=>toggle(index)}/><span>{task}</span></label>)}</div><small>Checklist stays on this device. <span role="status">{message}</span></small>
    <p><strong>Separate backup sites:</strong> {convoyBackups.map((site,index)=><span key={site.id}>{index?' · ':''}<a className="convoy-inline-link" href={site.source} target="_blank" rel="noreferrer">{site.name}</a></span>)}. Check each vehicle and site; these are not the paired fuel stops.</p>
    <div className="ev-apps">{chargingApps.map(app=><a key={app.name} href={app.url} target="_blank" rel="noreferrer" title={app.note}>{app.name} <ArrowUpRight size={12}/></a>)}</div>
    <p><strong>Out of charge or breakdown?</strong> Contact the EV’s roadside provider, tell them it is electric, and ask for manufacturer-approved recovery (usually a flatbed). Don’t touch high-voltage cables. Check cover and tow limits; call 000 for immediate danger.</p>
    <a className="widget-link" href="https://www.mynrma.com.au/open-road/advice-and-how-to/towing-an-ev" target="_blank" rel="noreferrer">NRMA EV TOWING ADVICE <ArrowUpRight size={13}/></a>
  </article>;
}
