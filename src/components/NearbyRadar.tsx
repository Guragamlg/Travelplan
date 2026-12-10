'use client';
import { useMemo, useState } from 'react';
import { ArrowUpRight, LocateFixed, MapPin, Search } from 'lucide-react';
import { mapsUrl } from '@/lib/trip';
import { projectedDays } from '@/lib/trip-dynamic';
import { privatePlaceLookup } from '@/lib/logistics-privacy';
import { isAustralianPoint } from '@/lib/australian-coordinates';
import { approximateSearchLocation, type RadarPlace, type RadarType } from '@/lib/radar';
import { useTrip } from './TripContext';

type Result={places:RadarPlace[];source?:string;attribution?:string};
export function RadarResults({result,type}:{result:Result;type:RadarType}){
  return <div className="radar-results">{result.places.length?result.places.map(place=><article className="radar-result" key={place.id}>
    <div><strong>{place.name}</strong><p>{[place.brand&&place.brand!==place.name?place.brand:'',`~${place.distanceKm.toFixed(1)} km`,place.address].filter(Boolean).join(' · ')}</p>
      {type==='parking'&&<small>OSM tags: {place.charge||'rate unknown'} · {place.height?`height ${place.height}`:'clearance unknown'} · {place.fee?`fee: ${place.fee}`:'fee status unknown'}</small>}
      {type==='fuel'&&<small>91 and 95 RON prices unavailable here · check the actual vehicle’s fuel label and current pump prices.</small>}
      {type==='food'&&<small>{place.dietary?.length?`OSM suggests ${place.dietary.join(' / ')}; verify directly.`:'Dietary details, prices and opening hours not verified.'}</small>}
    </div><a href={mapsUrl(place.name,[place.lat,place.lon])} target="_blank" rel="noreferrer" aria-label={`Open ${place.name} in Maps`}><ArrowUpRight size={16}/></a>
  </article>):<p className="form-help">No matches in the returned nearby places. Data may be incomplete; try another area or check a map.</p>}
  <p className="radar-attribution">{result.source||'OpenStreetMap'} · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Community data may be incomplete or out of date; check directly.</p></div>;
}
export function NearbyRadar({day,allowed=['fuel','parking'],initialType='fuel'}:{day:number;allowed?:RadarType[];initialType?:RadarType}){
  const {online,events}=useTrip();const days=useMemo(()=>projectedDays(events),[events]);const [type,setType]=useState<RadarType>(initialType);const [selectedDay,setSelectedDay]=useState(day);
  const [location,setLocation]=useState<[number,number]|null>(null),[query,setQuery]=useState('');
  const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[result,setResult]=useState<Result|null>(null);
  const selected=days[selectedDay-1];
  const useLocation=()=>{
    if(!navigator.geolocation){setStatus('Location is not supported on this device. Choose a trip day instead.');return;}
    setStatus('Asking this device for its location…');
    navigator.geolocation.getCurrentPosition(position=>{
      const {latitude,longitude}=position.coords;
      if(!isAustralianPoint(latitude,longitude)){setStatus('Current-location search is available within Australia. Choose a trip day instead.');return;}
      setLocation(approximateSearchLocation(latitude,longitude));setResult(null);setStatus('Approximate location selected. Search to send this rounded area to the nearby service.');
    },()=>setStatus('Location was not available. Choose a trip day instead.'),{enableHighAccuracy:false,timeout:10000,maximumAge:120000});
  };
  const search=async()=>{
    if(!location&&selected.locationUnverified){setStatus('The changed day area has no verified location. Use your current location instead.');setResult(null);return;}
    if(query.trim()&&privatePlaceLookup(query)){setStatus('Private address or accommodation details are not sent to nearby search.');setResult(null);return;}
    const [lat,lon]=location||selected.coordinates;setBusy(true);setStatus('Looking nearby…');setResult(null);
    try{
      const params=new URLSearchParams({type,lat:String(lat),lon:String(lon),...(query.trim()?{q:query.trim()}:{} )});
      const response=await fetch(`/api/radar?${params}`);const body=await response.json();
      if(!response.ok)throw new Error(body.error||'Nearby search is unavailable.');
      if(!Array.isArray(body.places))throw new Error('Nearby search is unavailable.');
      setResult({places:body.places,source:body.source,attribution:body.attribution});setStatus('');
    }catch(error){setStatus(error instanceof Error?error.message:'Nearby search is unavailable.');}
    finally{setBusy(false);}
  };
  return <div className="radar">
    {allowed.length>1&&<div className="radar-tabs" aria-label="Nearby search type">{allowed.map(item=><button key={item} className={item===type?'active':''} aria-pressed={item===type} onClick={()=>{setType(item);setResult(null);setStatus('');}}>{item==='fuel'?'Fuel':item==='parking'?'Parking':'Food'}</button>)}</div>}
    <div className="radar-location"><label>SEARCH AROUND<select aria-label="Search around trip day" value={selectedDay} onChange={event=>{setSelectedDay(Number(event.target.value));setLocation(null);setResult(null);setStatus('');}}>{days.map(item=><option value={item.number} key={item.number}>Day {item.number} · {item.location}</option>)}</select></label><button type="button" className={`radar-locate ${location?'active':''}`} onClick={useLocation}><LocateFixed size={15}/> {location?'Current location selected':'Use my location'}</button></div>
    <div className="radar-search"><div><Search size={15}/><input aria-label={`Filter nearby ${type}`} value={query} maxLength={80} onChange={event=>setQuery(event.target.value)} placeholder="Name or brand, optional" onKeyDown={event=>{if(event.key==='Enter')void search();}}/></div><button type="button" className="btn btn-primary" onClick={()=>void search()} disabled={!online||busy}>{busy?'Searching…':'Search nearby'}</button></div>
    <p className="radar-context"><MapPin size={13}/><span>{location?'Your approximate location':`Day ${selectedDay} · ${selected.location}`} · up to 5 km. The search area is rounded to about 1 km and sent to <a href="https://overpass.private.coffee/" target="_blank" rel="noreferrer">Private.coffee</a> and, if needed, <a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">Photon</a> on search.</span></p>
    {status&&<p className="form-help radar-status" role="status">{status}</p>}{!online&&<p className="form-help">Nearby search needs a connection. Saved itinerary and notes remain available offline.</p>}
    {result&&<RadarResults result={result} type={type}/>}
    {type==='fuel'&&<p className="radar-provider">Live pump prices are not connected. Compare <a href="https://petrolspy.com.au/" target="_blank" rel="noreferrer">Petrol Spy <ArrowUpRight size={11}/></a> or <a href="https://www.fuelcheck.nsw.gov.au/" target="_blank" rel="noreferrer">NSW FuelCheck <ArrowUpRight size={11}/></a> before filling up.</p>}
    {type==='parking'&&<p className="radar-provider">Rates, availability and SUV clearance are not verified. Check signs and the operator before entering.</p>}
  </div>;
}
