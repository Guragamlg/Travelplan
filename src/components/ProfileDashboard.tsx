'use client';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, CarFront, Check, CloudSun, Compass, Download, Fuel, Heart, MapPin, MessageCircle, Navigation, NotebookPen, Radio, Route, ShieldCheck, Sparkles, UsersRound, UtensilsCrossed } from 'lucide-react';
import { allTripStops, visibleExpenses, visiblePings } from '@/lib/trip-events';
import { projectedDays, projectedLogistics } from '@/lib/trip-dynamic';
import { downloadTripPDF } from '@/lib/documents';
import { useProfile } from './ProfileContext';
import { useTrip } from './TripContext';
import { useCloud } from './CloudContext';
import { useCurrency } from './CurrencyContext';
import { NearbyRadar } from './NearbyRadar';
import { FuelPriceTracker } from './FuelPriceTracker';
import { ChangeHistory } from './ChangeHistory';
import { ChargingCommand } from './Convoy';
import { Label } from './ui';

type Props={selectedDay:number;onDay:(day?:number)=>void;onRoute:()=>void;onGuide:()=>void;onSync:()=>void;onAI:()=>void;onFamily:()=>void;onBudget:()=>void};
function PrivateNotes(){
  const [text,setText]=useState(''),[status,setStatus]=useState('');
  useEffect(()=>{try{setText(localStorage.getItem('long-way-private-notes-mom-v1')||'');}catch{setStatus('Local storage is unavailable.');}},[]);
  const save=()=>{try{localStorage.setItem('long-way-private-notes-mom-v1',text);setStatus('Saved on this device only.');}catch{setStatus('Could not save here. Check storage permissions.');}};
  return <article className="profile-widget private-notes"><div className="widget-top"><Label>JUST ON THIS DEVICE</Label><NotebookPen size={19}/></div><h3>Mom’s little notes.</h3><p>Keep personal reminders here; they won’t be uploaded to the family room or included in exports.</p><label className="sr-only" htmlFor="mom-private-notes">Mom’s device-only notes</label><textarea id="mom-private-notes" maxLength={4000} rows={4} value={text} onChange={event=>{setText(event.target.value);setStatus('');}} placeholder="Things to remember, ideas, little moments…"/><div className="private-note-actions"><button className="small-add" onClick={save}><Check size={14}/> Save on this device</button><span role="status">{status}</span></div><small>Device-only is not password protection; anyone using this browser can switch profiles and read these notes.</small></article>;
}
function HeatCheck({day}:{day:number}){
  const [weather,setWeather]=useState<{temperature?:number;uv?:number;observedAt?:string;timezone?:string}|null>(null),[message,setMessage]=useState('');
  const {online,events}=useTrip();const selected=useMemo(()=>projectedDays(events)[day-1],[events,day]);
  useEffect(()=>{
    let active=true;setWeather(null);
    if(!online){setMessage('Current conditions unavailable offline.');return;}
    if(selected.locationUnverified){setMessage('The changed day area has no verified weather location. Check a local forecast.');return;}
    setMessage('Checking current conditions…');
    fetch(`/api/weather?lat=${selected.coordinates[0]}&lon=${selected.coordinates[1]}`).then(response=>{if(!response.ok)throw new Error();return response.json();}).then(data=>{if(active){setWeather(data);setMessage('');}}).catch(()=>{if(active)setMessage('Current conditions are unavailable.');});
    return()=>{active=false;};
  },[online,selected]);
  return <article className="profile-widget heat-widget"><div className="widget-top"><Label>THE SUMMER CHECK-IN</Label><CloudSun size={20}/></div><h3>A little sun sense.</h3><p>Current conditions near {selected.location}, not a forecast for the trip date.</p>{weather?<div className="heat-reading"><strong>{typeof weather.temperature==='number'?`${Math.round(weather.temperature)}°`:'—'}</strong><span>NOW<br/><b>UV today: {typeof weather.uv==='number'?weather.uv.toFixed(1):'unavailable'}</b></span></div>:<p className="widget-status" role="status">{message}</p>}<p>Water, shade, hats and SPF 50+ help in Australian summer. Check the UV and weather before heading out.</p><a className="widget-link" href="https://www.sunsmart.com.au/" target="_blank" rel="noreferrer">SUNSMART ADVICE <ArrowUpRight size={13}/></a><small>Weather: Open-Meteo{weather?.observedAt?` · observed ${weather.observedAt.replace('T',' ')} ${weather.timezone||''}`:''}.</small></article>;
}
function SharedSummary({stops,total,onDay,onBudget}:{stops:number;total:string;onDay:()=>void;onBudget:()=>void}){
  return <div className="profile-summary" aria-label="Current shared trip summary"><div><span>THE PLAN RIGHT NOW</span><strong>{stops} stops</strong><button onClick={onDay}>Explore days <ArrowRight size={13}/></button></div><div><span>RECORDED SPENDING</span><strong>{total}</strong><button onClick={onBudget}>Open budget <ArrowRight size={13}/></button></div><div><span>MADE FOR</span><strong>23 days together</strong><small>Updated from shared trip events</small></div></div>;
}
export function ProfileDashboard({selectedDay,onDay,onRoute,onGuide,onSync,onAI,onFamily,onBudget}:Props){
  const {activeProfileId,activeProfile}=useProfile(),{events,online,offlineReady}=useTrip(),cloud=useCloud(),{format}=useCurrency();
  const stops=useMemo(()=>allTripStops(events).filter(stop=>!stop.deleted),[events]);
  const expenses=useMemo(()=>visibleExpenses(events),[events]);const total=expenses.filter(event=>event.data.planned!==true).reduce((sum,event)=>sum+Number(event.data.amount),0);
  const logistics=useMemo(()=>projectedLogistics(events),[events]);
  const pickup=stops.find(stop=>stop.id==='base-3-0'),rentalReturn=stops.find(stop=>stop.id==='base-6-0'),arrival=stops.find(stop=>stop.id==='base-1-0'),departure=stops.find(stop=>stop.id==='base-23-0');
  const pings=visiblePings(events).slice(-3).reverse();
  const [exportBusy,setExportBusy]=useState(false),[exportMessage,setExportMessage]=useState('');
  const exportTrip=async()=>{setExportBusy(true);setExportMessage('Preparing the PDF and photos…');try{await downloadTripPDF(events);setExportMessage('PDF downloaded.');}catch{setExportMessage('Could not create the PDF. Please try again.');}finally{setExportBusy(false);}};
  const profile=activeProfileId||'family';
  return <section className="profile-section" aria-labelledby="profile-heading">
    <div className="profile-section-heading"><div><Label>{profile==='dad'?'DAD’S DRIVER COMMAND CENTER':'YOUR LITTLE CORNER OF THE TRIP'}</Label><h2 id="profile-heading">Made for <em>{activeProfile?.name||'your family'}.</em></h2><p>A few useful things, right where you need them.</p></div><div className="profile-heading-mark"><Sparkles size={19}/></div></div>
    <SharedSummary stops={stops.length} total={format(total)} onDay={()=>onDay(selectedDay)} onBudget={onBudget}/>
    <article className="profile-widget shared-logistics"><div className="widget-top"><Label>SHARED LOGISTICS · CURRENT PLAN</Label><UsersRound size={20}/></div>
      <p>{logistics.familyHeadcount.adults} adults · {logistics.familyHeadcount.teens} teens · {logistics.familyHeadcount.kids} children · {logistics.familyHeadcount.cars} cars</p>
      <p><strong>General home area:</strong> {logistics.homeBase.area}</p>
      <p><strong>Flights:</strong> {logistics.flights.arrivalInfo} · {logistics.flights.departureInfo}</p>
      <p><strong>Vehicle:</strong> {logistics.rentalCar.vehicle} · pickup {logistics.rentalCar.pickupBranch}, {logistics.rentalCar.pickupTime} · return {logistics.rentalCar.returnBranch}, {logistics.rentalCar.returnTime}</p>
      <p><strong>Sydney stay:</strong> {logistics.sydneyAirbnb.name} · {logistics.sydneyAirbnb.checkIn}–{logistics.sydneyAirbnb.checkOut}{logistics.hotel.name?` · Hotel: ${logistics.hotel.name}`:''}</p>
      <small>Planning details only; confirm real bookings. Changing the home area does not move stops or device-only addresses. Private addresses and references stay in Family on this device.</small><button className="widget-action" onClick={onFamily}>Open family details <ArrowRight size={14}/></button></article>
    {profile==='dad'&&<div className="profile-grid dad-grid">
      <article className="profile-widget radar-widget"><div className="widget-top"><Label>THE DRIVER’S RADAR</Label><Fuel size={20}/></div><h3>Fuel &amp; parking, <em>closer.</em></h3><p>Find nearby places, then check the important details before you go.</p><NearbyRadar day={selectedDay}/><FuelPriceTracker/></article>
      <article className="profile-widget rental-widget"><div className="widget-top"><Label>THE WHEELS · TRIP PLAN</Label><CarFront size={20}/></div><h3>The rental, <em>ready.</em></h3>
        <p>Current shared vehicle: {logistics.rentalCar.vehicle}. The original five-seat RAV4 plan travels with Uncle’s EV; confirm the actual vehicles and passenger seating.</p>
        <div className="rental-timeline"><div><span>PICKUP</span><strong>{logistics.rentalCar.pickupTime}</strong><small>{logistics.rentalCar.pickupBranch}</small></div><div><span>RETURN</span><strong>{logistics.rentalCar.returnTime}</strong><small>{logistics.rentalCar.returnBranch}</small></div></div>
        <p>Original Hertz Ipswich Downtown research: 501 Warwick Road, Yamanto is normally closed Sunday. One listing gives weekdays 8–4 and Saturday 8–11; confirm actual hours and an authorised after-hours key drop, airport return or Monday handover, including fees.</p>
        <p><strong>Original RAV4 fuel research:</strong> 55 L tank; about 4.5–4.8 L/100 km in laboratory-style combined figures, depending on the vehicle. A 1,000+ km range is theoretical, not a real-world guarantee. The 2026 RAV4 specifies 95 RON or higher; older fleet cars vary. Check the actual fuel-door label and manual on 16 December.</p>
        <p><strong>Original RAV4 parking research:</strong> approximately 1.68 m high, depending on version. Check the actual vehicle and accessories against posted clearance before entering.</p>
        <p className="widget-status">Planner: pickup {pickup?`day ${pickup.day}`:'removed'} · return {rentalReturn?`day ${rentalReturn.day}`:'removed'}. Editing the plan does not change the reservation.</p>
        <p><strong>Roadside:</strong> use the number on your rental agreement; Hertz Australia lists 1800 996 010 for roadside assistance. Confirm the applicable cover.</p>
        <a className="widget-link" href="https://business.hertz.com.au/pages/support" target="_blank" rel="noreferrer">HERTZ ROADSIDE <ArrowUpRight size={13}/></a><a className="widget-link" href="https://www.hertz.com/rentacar/location/nearby/WAZC60" target="_blank" rel="noreferrer">CHECK THE BRANCH <ArrowUpRight size={13}/></a><a className="widget-link" href="https://www.toyota.com.au/-/media/toyota/main-site/vehicle-hubs/rav4/files/20260512_gto009809_rav4_spec_table.pdf" target="_blank" rel="noreferrer">2026 TOYOTA SPECS <ArrowUpRight size={13}/></a>{pickup&&<button className="widget-action" onClick={()=>onDay(pickup.day)}>Pickup stop · day {pickup.day} <ArrowRight size={14}/></button>}{rentalReturn&&<button className="widget-action" onClick={()=>onDay(rentalReturn.day)}>Return stop · day {rentalReturn.day} <ArrowRight size={14}/></button>}</article>
      <article className="profile-widget road-widget"><div className="widget-top"><Label>THE ROAD RULES</Label><ShieldCheck size={20}/></div><h3>Drive the long way, <em>safely.</em></h3><ul><li>NSW is one hour ahead of Queensland during this trip; the hour returns northbound.</li><li>NSW double demerits for specified offences run 24 Dec 2026–3 Jan 2027. The 24 Dec northbound convoy is within that period.</li><li>Queensland applies double points year-round to specified repeat offences within 12 months.</li><li>Check child-seat rules, rest breaks and current road signs.</li></ul><a className="widget-link" href="https://www.transport.nsw.gov.au/roadsafety/topics-tips/demerit-points" target="_blank" rel="noreferrer">NSW ROAD SAFETY <ArrowUpRight size={13}/></a><a className="widget-link" href="https://www.qld.gov.au/transport/safety/fines/demerit/double" target="_blank" rel="noreferrer">QLD DOUBLE DEMERITS <ArrowUpRight size={13}/></a><button className="widget-action" onClick={onGuide}>Open field guide <ArrowRight size={14}/></button></article>
    </div>}
    {profile==='guragam'&&<div className="profile-grid planner-grid">
      <article className="profile-widget planner-feature"><div className="widget-top"><Label>THE TRIP PLANNER</Label><Compass size={20}/></div><h3>The whole plan, <em>in your hands.</em></h3><p>{stops.length} current stops across 23 days. Changes are saved on this device first and shared when your family room is connected.</p><div className="widget-buttons"><button className="btn btn-primary" onClick={()=>onDay(selectedDay)}>Open day {selectedDay} <ArrowRight size={15}/></button><button className="btn btn-outline" onClick={onAI}><Sparkles size={15}/> Ask Aggu’s AI</button></div></article>
      <article className="profile-widget"><div className="widget-top"><Label>READY FOR THE ROAD</Label><Route size={20}/></div><h3>Map &amp; offline.</h3><p>{offlineReady?'The guide is saved for offline use on this device.':'Offline guide not yet confirmed on this device.'} Detailed maps must be downloaded by region.</p><button className="widget-action" onClick={onRoute}>Manage offline maps <ArrowRight size={14}/></button><button className="widget-action" disabled={exportBusy} onClick={()=>void exportTrip()}><Download size={14}/> {exportBusy?'Preparing PDF…':'Export current trip PDF'}</button>{exportMessage&&<small role="status">{exportMessage}</small>}</article>
      <article className="profile-widget"><div className="widget-top"><Label>KEEP EVERYONE IN STEP</Label><Radio size={20}/></div><h3>Family sync.</h3><p>{online?cloud.status:'Offline · updates remain queued'}.</p><p>One family room, local-first updates, and an offline QR backup when the internet disappears.</p><button className="widget-action" onClick={onSync}>Connection settings <ArrowRight size={14}/></button></article>
    </div>}
    {profile==='mom'&&<div className="profile-grid mom-grid">
      <article className="profile-widget radar-widget"><div className="widget-top"><Label>GOOD FOOD, GOOD COMPANY</Label><UtensilsCrossed size={20}/></div><h3>Something <em>delicious.</em></h3><p>Look around a trip day or use your current location. Confirm halal or vegetarian suitability with the venue.</p><NearbyRadar day={selectedDay} allowed={['food']} initialType="food"/></article>
      <HeatCheck day={selectedDay}/>
      <article className="profile-widget souvenir-widget"><div className="widget-top"><Label>LITTLE THINGS TO BRING HOME</Label><Heart size={20}/></div><h3>Gifts with a story.</h3><p>Tim Tams, local honey, artwork or a small Aussie-made keepsake. Check baggage, customs and ingredient rules before buying.</p><div className="souvenir-links"><a href="https://www.coles.com.au/product/arnott's-tim-tam-chocolate-biscuits-original-200g-329607" target="_blank" rel="noreferrer">Tim Tams at Coles <ArrowUpRight size={13}/></a><a href="https://www.chemistwarehouse.com.au/buy/41820/lucas-papaw-ointment-25g" target="_blank" rel="noreferrer">Lucas’ Papaw Ointment <ArrowUpRight size={13}/></a></div><small>Prices and stock change by store; check before buying.</small></article>
      <PrivateNotes/>
    </div>}
    {profile==='uncle'&&<div className="profile-grid uncle-grid">
      <ChargingCommand/>
      <article className="profile-widget airport-widget"><div className="widget-top"><Label>THE WARM WELCOME</Label><MapPin size={20}/></div><h3>Airport pickup.</h3><div className="airport-time"><strong>ARRIVAL</strong><span>{logistics.flights.arrivalInfo}</span></div><p>Shared arrival: {logistics.flights.arrivalInfo}. Shared departure: {logistics.flights.departureInfo}. Confirm the flight, terminal and meeting point with the family.</p><p className="widget-status">Arrival stop in the planner: {arrival?`day ${arrival.day}`:'removed'}. Changes here do not alter the flight.</p>{arrival&&<button className="widget-action" onClick={()=>onDay(arrival.day)}>See arrival stop · day {arrival.day} <ArrowRight size={14}/></button>}{departure&&<button className="widget-action" onClick={()=>onDay(departure.day)}>See departure stop · day {departure.day} <ArrowRight size={14}/></button>}</article>
      <article className="profile-widget convoy-widget"><div className="widget-top"><Label>IN THE SAME CONVOY</Label><Navigation size={20}/></div><h3>Keep the crew close.</h3><p>Agree on the meeting point and rest stops before setting off. Don’t use a phone while driving.</p>{pings.length?<div className="convoy-pings">{pings.map(ping=><p key={ping.id}><MessageCircle size={13}/><span>{String(ping.data.message)}</span></p>)}</div>:<p className="widget-status">No family pings yet.</p>}<button className="widget-action" onClick={onFamily}>Open family updates <ArrowRight size={14}/></button></article>
      <article className="profile-widget"><div className="widget-top"><Label>ALL TOGETHER NOW</Label><UsersRound size={20}/></div><h3>The group highlights.</h3><p>Gold Coast days, the Sydney chapter and the last family goodbye—find the moments we share.</p><button className="widget-action" onClick={()=>onDay(14)}>Gold Coast · day 14 <ArrowRight size={14}/></button><button className="widget-action" onClick={()=>onDay(7)}>Sydney · day 7 <ArrowRight size={14}/></button></article>
    </div>}
    {!['dad','guragam','mom','uncle'].includes(profile)&&<div className="profile-grid"><article className="profile-widget"><div className="widget-top"><Label>YOUR FAMILY FIELD GUIDE</Label><BookOpen size={20}/></div><h3>Come along for the ride.</h3><p>Explore the days, share a family update or ask Aggu’s AI for a little help.</p><div className="widget-buttons"><button className="btn btn-primary" onClick={()=>onDay(selectedDay)}>Explore the days <ArrowRight size={15}/></button><button className="btn btn-outline" onClick={onAI}>Ask Aggu’s AI</button></div></article></div>}
    <div className="profile-grid"><ChangeHistory author={activeProfile?.name||'Family'}/></div>
    <p className="profile-disclaimer">This view follows the selected device profile. Profiles are labels, not accounts or access controls.</p>
  </section>;
}
