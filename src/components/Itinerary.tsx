'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarPlus, Check, CloudSun, Download, ExternalLink, MapPin, Pencil, Plus, Search, SlidersHorizontal, Ticket, UtensilsCrossed, X } from 'lucide-react';
import { chapters, COFFS_OVERNIGHT_NOTE, mapsUrl } from '@/lib/trip';
import { projectedDays } from '@/lib/trip-dynamic';
import { isAustralianPoint } from '@/lib/australian-coordinates';
import { mayContainPrivateLogistics, privatePlaceLookup, privateStopMap } from '@/lib/logistics-privacy';
import { downloadCalendar, downloadDayPDF, downloadPlacePDF, downloadTripPDF } from '@/lib/documents';
import { allTripStops, currentDayAlert, stopsForDay, visibleDayNotes, type TripStop } from '@/lib/trip-events';
import { DAY_NOTE_TARGET, encodeEntryChange, encodeStopNote } from '@/lib/trip-mutations';
import { dayPhoto, placePhoto, type ResolvedPlacePhoto } from '@/lib/place-photos';
import {findPlacePhoto,photoAlreadyUsed,photoEventFields} from '@/lib/place-photo-client';
import {attractionsForStop} from '@/lib/attraction-guide';
import {PlacePhoto,PhotoAttribution} from './PlacePhoto';
import { useTrip } from './TripContext';
import { Dialog, formatShortDate, Label, Photo } from './ui';
import { RentalChecklist } from './RentalChecklist';
import { CoPilot } from './CoPilot';
import { ConvoyHubs,ConvoyStatus } from './Convoy';

type Nearby = {id:number; name:string; type:string; address:string; dietary:string[]; lat?:number; lon?:number};
type Enriched = {latitude:number|null; longitude:number|null};

export function Itinerary({selected, onSelect, initialFree = false, onAttraction}:{selected:number; onSelect:(number:number)=>void; initialFree?:boolean; onAttraction:(id:string)=>void}) {
  const {events, addEvent, online} = useTrip();
  const days=useMemo(()=>projectedDays(events),[events]);
  const day=days[selected-1]||days[0];
  const [chapter, setChapter] = useState(0);
  const [freeOnly, setFreeOnly] = useState(initialFree);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<TripStop | 'new' | null>(null);
  const [name, setName] = useState(''); const [note, setNote] = useState('');
  const lookupVersion=useRef(0), currentName=useRef(name); currentName.current=name;
  useEffect(()=>()=>{lookupVersion.current++;},[]);
  const [lookup, setLookup] = useState(''); const [looking, setLooking] = useState(false);
  const [enriched, setEnriched] = useState<Enriched|null>(null); const [freeNew, setFreeNew] = useState(false);
  const [suggestion,setSuggestion]=useState<ResolvedPlacePhoto|null>(null),[useSuggestion,setUseSuggestion]=useState(false);
  const [exporting,setExporting]=useState(false),[exportStatus,setExportStatus]=useState('');
  const [copilot,setCopilot]=useState(false);
  const [nearbyOpen, setNearbyOpen] = useState(false); const [nearby, setNearby] = useState<Nearby[]>([]); const [nearbyStatus, setNearbyStatus] = useState('');
  const [weather, setWeather] = useState<{temperature?:number;uv?:number;code?:number;observedAt?:string}|null>(null); const [weatherError, setWeatherError] = useState(false);
  const projectedStops=useMemo(()=>allTripStops(events),[events]);
  const allPlaces = useMemo(() => stopsForDay(projectedStops,day.number), [day.number, projectedStops]);
  const sharedNotes=useMemo(()=>visibleDayNotes(events,day.number),[events,day.number]);
  const overnightNote=sharedNotes.find(item=>item.data.note===COFFS_OVERNIGHT_NOTE||item.data.note==='Optional Coffs Harbour overnight: stop if traffic or fatigue makes the return unsafe. Book accommodation, adjust the next day and continue only when rested.');
  const dayAlert=currentDayAlert(day,allPlaces);
  const timeZone=day.locationUnverified?'Location and time zone unverified':day.state==='QLD'?'AEST':day.state==='NSW'?'AEDT':day.state==='QLD → NSW'?'AEST → AEDT':'AEDT → AEST';
  const visiblePlaces = allPlaces.filter(place => !freeOnly || place.free);
  const visibleDays = days.filter(item => {
    const places=stopsForDay(projectedStops,item.number);
    return (chapter === 0 || item.chapter === chapter) && (!query || `${item.title} ${item.location} ${places.map(place=>place.name).join(' ')}`.toLowerCase().includes(query.toLowerCase())) && (!freeOnly || places.some(place=>place.free));
  });
  useEffect(() => {
    let active = true;
    setWeather(null); setWeatherError(false);
    if (!online || day.locationUnverified) { setWeatherError(true); return; }
    fetch(`/api/weather?lat=${day.coordinates[0]}&lon=${day.coordinates[1]}`).then(response => {if (!response.ok) throw new Error(); return response.json();}).then(data => {if(active) setWeather(data);}).catch(()=>{if(active)setWeatherError(true);});
    return () => {active=false;};
  }, [day, online]);
  const openEditor = (place:TripStop|'new') => {lookupVersion.current++; setLooking(false); setName(place === 'new' ? '' : place.name); setNote(place === 'new' ? '' : place.note); setLookup(''); setEnriched(null);setSuggestion(null);setUseSuggestion(false); setFreeNew(false); setEditing(place);};
  const runExport=async(action:()=>Promise<void>)=>{setExporting(true);setExportStatus('Preparing the PDF and its available photos…');try{await action();setExportStatus('PDF downloaded. Any unavailable photos are labelled in the document.');}catch{setExportStatus('Could not create the PDF. Please try again.');}finally{setExporting(false);}};
  const saveEdit = () => {
    if (!name.trim()) return;
    if(mayContainPrivateLogistics(name)||mayContainPrivateLogistics(note)){setLookup('Keep exact addresses, host notes and booking references in Family’s private fields, not shared stops.');return;}
    if (editing === 'new') {
      const data:Record<string,string|number|boolean>={day:day.number,name:name.trim().slice(0,100),note:note.trim().slice(0,500) || 'Family-added stop.',free:freeNew};
      if (enriched && isAustralianPoint(enriched.latitude,enriched.longitude) && typeof enriched.longitude==='number') { data.lat=enriched.latitude; data.lon=enriched.longitude; }
      if(useSuggestion&&suggestion){
        if(photoAlreadyUsed(suggestion,projectedStops)){setLookup('That photo is already used by another stop. Look up a different photo or save without one.');return;}
        Object.assign(data,photoEventFields(suggestion));
      }
      try{addEvent('place',data);}catch(error){setLookup(error instanceof Error?error.message:'Could not save the stop.');return;}
    }
    else if (editing) {try{addEvent('note',encodeStopNote(day.number,editing.id,note.trim()),editing.revision,{id:editing.id,revision:editing.revision});}catch(error){setLookup(error instanceof Error?error.message:'Could not save the note.');return;}}
    setEditing(null);
  };
  const enrich = async () => {
    if (name.trim().length < 2) {setLookup('Enter a place name first.'); return;}
    if(privatePlaceLookup(name,day.location)){setLookup('Private or accommodation details are not sent to online search. Save exact details in Family instead.');return;}
    const requested=name.trim(), version=++lookupVersion.current;
    setLooking(true);setLookup('');setSuggestion(null);setUseSuggestion(false);
    const geo=fetch(`/api/enrich-place?q=${encodeURIComponent(requested)}`).then(async response=>{
      const result=await response.json();if(!response.ok)throw new Error(result.error||'Place lookup unavailable.');return result;
    });
    const image=findPlacePhoto(requested,day.location,projectedStops);
    const [geoResult,photoResult]=await Promise.allSettled([geo,image]);
    if(version!==lookupVersion.current||currentName.current.trim()!==requested)return;
    if(geoResult.status==='fulfilled'){
      const result=geoResult.value;
      if(result.description)setNote(String(result.description).slice(0,500));
      setEnriched({latitude:result.latitude,longitude:result.longitude});
    }else setEnriched(null);
    const photo=photoResult.status==='fulfilled'?photoResult.value:null;
    setSuggestion(photo);
    setLookup(`${geoResult.status==='fulfilled'?`Found ${geoResult.value.name}. Check the details and pin before saving.`:'Place details unavailable; you can still add the stop.'} ${photo?'Review the suggested image below; it is optional.':'No verified photo suggestion is available. The stop will show Photo unavailable.'}`);
    setLooking(false);
  };
  const findNearby = async () => {
    setNearbyOpen(true); setNearby([]);
    if(day.locationUnverified){setNearbyStatus('The day’s area was changed without a verified location. Use a specific stop or your current location for nearby search.');return;}
    setNearbyStatus('Looking for nearby places…');
    try {
      const response = await fetch(`/api/nearby?lat=${day.coordinates[0]}&lon=${day.coordinates[1]}`); const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load nearby places.');
      setNearby(data.places); setNearbyStatus(data.places.length ? '' : 'No matches in nearby results. Data may be incomplete; try a map.');
    } catch (error) {setNearbyStatus(error instanceof Error ? error.message : 'Nearby search unavailable.');}
  };
  return <div className="content-wrap inner-page itinerary-page">
    <div className="page-heading"><div><Label>THE WHOLE ADVENTURE <span className="label-dash">—</span> 14 DEC ’26 TO 05 JAN ’27</Label><h1>Day by <em>day.</em></h1><p>Twenty-three days, a thousand little moments. Here’s the plan.</p></div><button className="btn btn-outline" disabled={exporting} onClick={()=>void runExport(()=>downloadTripPDF(events))}><Download size={16}/> {exporting?'Preparing PDF…':'Master trip PDF'}</button></div>
    {exportStatus&&<p className="form-help" role="status">{exportStatus}</p>}
    <div className="chapter-picker" aria-label="Filter by chapter">
      <button className={chapter===0?'selected':''} onClick={()=>setChapter(0)}>All days <span>23</span></button>
      {chapters.map(c=><button key={c.id} className={chapter===c.id?'selected':''} onClick={()=>setChapter(c.id)}>{c.title}</button>)}
    </div>
    <div className="itinerary-layout">
      <aside className="day-index">
        <div className="index-tools"><div className="search-box"><Search size={15}/><input aria-label="Search itinerary" placeholder="Find a day or place" value={query} onChange={event=>setQuery(event.target.value)}/>{query && <button onClick={()=>setQuery('')} aria-label="Clear search"><X size={14}/></button>}</div><button className={`filter-button ${freeOnly?'active':''}`} title="Show free stops only" aria-pressed={freeOnly} onClick={()=>setFreeOnly(!freeOnly)}><SlidersHorizontal size={16}/></button></div>
        {freeOnly && <div className="filter-caption"><Check size={13}/> Free stops only <button onClick={()=>setFreeOnly(false)}>Clear</button></div>}
        <div className="day-list">{visibleDays.map(item=><button key={item.number} className={`day-index-item ${selected===item.number?'active':''}`} onClick={()=>onSelect(item.number)}><span className="index-number">{String(item.number).padStart(2,'0')}</span><span className="index-copy"><strong>{item.title}</strong><small>{formatShortDate(item.date)} · {item.location.split(' → ')[0]}</small></span><ArrowUpRight size={15}/></button>)}{!visibleDays.length && <p className="empty-state">No days match. Try another search or filter.</p>}</div>
      </aside>
      <div className="day-detail">
        <div className="day-photo"><Photo name={day.image} alt={dayPhoto(day).alt} loading="eager"/><div className="day-photo-shade"/><div className="day-photo-content"><span>CHAPTER 0{day.chapter} <span className="tiny-separator">/</span> DAY {String(day.number).padStart(2,'0')}</span><h2>{day.title}</h2><p><MapPin size={15}/> {day.location}</p></div><span className="day-photo-date">{formatShortDate(day.date).toUpperCase()}</span><span className="day-photo-credit">{day.locationUnverified?'Original plan image · ':''}{dayPhoto(day).caption}</span></div>
        <div className="day-meta"><div><CalendarPlus size={15}/><span>{day.weekday}, {formatShortDate(day.date)} {day.date.slice(0,4)}</span></div><div><MapPin size={15}/><span>{day.locationUnverified?timeZone:`${day.state} · ${timeZone}`}</span></div><div><CloudSun size={15}/><span>{weather?.temperature !== undefined ? `${Math.round(weather.temperature)}°C now${weather.uv !== undefined ? ` · UV ${Math.round(weather.uv)}` : ''}` : weatherError ? 'Weather unavailable' : 'Checking weather'}</span></div></div>
        <div className="day-main"><div className="day-intro"><div><Label>THE PLAN <span className="label-dash">—</span> {day.locationUnverified?'REVIEW CHANGED AREA':day.pace.toUpperCase()}</Label><h3>{day.subtitle||(day.locationUnverified?'The original day outline needs review for the changed area.':day.intro)}</h3>{day.summaryNotes&&<p>{day.summaryNotes}</p>}{day.weatherTip&&<p><strong>Weather:</strong> {day.weatherTip}</p>}{day.driveWarning&&<p><strong>Driving:</strong> {day.driveWarning}</p>}<p>Photos identify the image shown; some stops use a regional or wildlife view. Calendar exports suggest a 12-hour alert; check your calendar settings. Hours and tickets can change.</p></div><button className="round-button" onClick={()=>downloadCalendar({...day,places:allPlaces},sharedNotes.map(item=>String(item.data.note)))} title="Download calendar reminder" aria-label="Download calendar reminder"><CalendarPlus size={19}/></button></div>
          {dayAlert && <div className="alert-box"><span>!</span><div><strong>{day.locationUnverified?'ORIGINAL PLAN · REVIEW':'GOOD TO KNOW'}</strong><p>{dayAlert}</p>{day.number===18&&<a className="small-add" href="https://www.brisbane.qld.gov.au/events-arts-and-culture/what-s-on-in-brisbane/new-years-eve-fireworks" target="_blank" rel="noreferrer">Check Brisbane City Council <ArrowUpRight size={12}/></a>}</div></div>}
          {([6,11].includes(day.number)||overnightNote)&&<div className="overnight-option"><div><Label>FLEXIBLE BACKUP</Label><strong>Coffs Harbour overnight</strong><p>{[6,11].includes(day.number)?'Add a shared note if you decide to break the drive. This may shift the next day.':'This shared note is from an earlier route; review or remove it.'}</p></div>{overnightNote?<button className="small-add" onClick={()=>addEvent('note',encodeEntryChange(day.number,{op:'delete',id:overnightNote.id}))}><Check size={14}/> Added · remove note</button>:<button className="small-add" onClick={()=>addEvent('note',{day:day.number,target:DAY_NOTE_TARGET,note:COFFS_OVERNIGHT_NOTE})}><Plus size={14}/> Add Coffs Harbour Overnight</button>}</div>}
          {[6,11].includes(day.number)&&<ConvoyStatus compact/>}
          {[6,10,11].includes(day.number)&&<ConvoyHubs day={day.number}/>}
          <RentalChecklist day={day.number}/><div className="stops-heading"><div><Label>ON TODAY’S LIST</Label><h4>{visiblePlaces.length} {visiblePlaces.length===1?'stop':'stops'} to explore</h4></div><button className="small-add" onClick={()=>openEditor('new')}><Plus size={15}/> Add a stop</button></div>
          <div className="stops-list">{visiblePlaces.map((place,index)=>{const photo=placePhoto(day,place),guide=attractionsForStop(place);return <article className="stop-item" key={place.id}><div className="stop-marker"><span>{String(index+1).padStart(2,'0')}</span></div><div className="stop-copy"><div className="stop-title"><h5>{place.time?`${place.time} · `:''}{place.name}</h5>{place.free && <span className="free-badge">FREE</span>}{place.routeOption&&<span className="option-badge">OPTIONAL</span>}</div><p>{place.note}</p>{place.legacy&&<p className="legacy-review">Recovered from the previous itinerary because the family edited it. Review its day and location before travelling.</p>}{(place.address||place.estimatedCostAud!==undefined)&&<p className="stop-extra">{[place.address,place.estimatedCostAud!==undefined?`Est. A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' · ')}</p>}<small className="hours-unverified">Hours &amp; availability not checked · confirm before travel</small><div className="stop-actions">{privateStopMap(place.name)?<span className="form-help">Private location not sent to Maps</span>:<a href={mapsUrl(place.name,place.coordinates)} target="_blank" rel="noreferrer"><MapPin size={13}/> Maps <ExternalLink size={11}/></a>}<button disabled={exporting} onClick={()=>void runExport(()=>downloadPlacePDF(day,place))}><Download size={13}/> Place PDF</button><button onClick={()=>openEditor(place)}><Pencil size={12}/> Edit note</button>{guide.map(item=><button key={item.id} onClick={()=>onAttraction(item.id)} aria-label={`View ${item.name} ticket details`}><Ticket size={13}/> {guide.length>1?item.name:'Tickets & tips'}</button>)}</div>{photo&&<p className="attribution-line"><PhotoAttribution photo={photo}/></p>}</div><PlacePhoto day={day} place={place}/></article>;})}{!visiblePlaces.length && <p className="empty-state">{freeOnly?'No free stops are marked for this day. Turn off the filter to see everything.':'No stops are currently planned for this day.'}</p>}</div>
          {sharedNotes.length>0&&<section className="shared-day-notes"><Label>NOTES FROM THE FAMILY</Label><h4>Worth remembering.</h4>{sharedNotes.map(item=><p key={item.id}>{String(item.data.note)}</p>)}</section>}
          <div className="day-actions"><button className="btn btn-outline" disabled={exporting} onClick={()=>void runExport(()=>downloadDayPDF(day,events))}><Download size={16}/> Day PDF</button><button className="btn btn-outline" onClick={()=>setCopilot(true)}><MapPin size={16}/> Co-pilot mode</button><button className="btn btn-outline" onClick={findNearby}><UtensilsCrossed size={16}/> Hungry right now?</button><button className="btn btn-ghost" onClick={()=>downloadCalendar({...day,places:allPlaces},sharedNotes.map(item=>String(item.data.note)))}><CalendarPlus size={16}/> Calendar reminder</button></div>
          <div className="day-pager"><button disabled={day.number===1} onClick={()=>onSelect(day.number-1)}><ArrowLeft size={16}/> Previous day</button><span>{String(day.number).padStart(2,'0')} / 23</span><button disabled={day.number===23} onClick={()=>onSelect(day.number+1)}>Next day <ArrowRight size={16}/></button></div>
        </div>
      </div>
    </div>
    {copilot&&<CoPilot day={day} places={allPlaces} onClose={()=>setCopilot(false)}/>}
    {editing && <Dialog title={editing==='new'?'Add a little detour':'Edit this note'} subtitle="Saved on this phone first; share changes using offline QR or configured family sync." onClose={()=>setEditing(null)}><div className="form-stack"><label>Place name<input value={name} onChange={event=>{lookupVersion.current++;setLooking(false);setName(event.target.value);setEnriched(null);setSuggestion(null);setUseSuggestion(false);setLookup('');}} maxLength={100} disabled={editing!=='new'} placeholder="e.g. a favourite lookout"/></label>{editing==='new' && <button className="btn btn-outline align-start" onClick={enrich} disabled={looking || !online}><Search size={15}/>{looking?'Looking…':'Find place online'}</button>}{editing==='new'&&<p className="form-help">Online lookup sends the place name to Photon/OpenStreetMap and the place name and general day area to Wikimedia Commons. Check all results before saving.</p>}{editing==='new'&&<label className="check-label"><input type="checkbox" checked={freeNew} onChange={event=>setFreeNew(event.target.checked)}/> Free to visit</label>}<label>Notes<textarea value={note} onChange={event=>setNote(event.target.value)} maxLength={500} rows={4} placeholder="Add a tip, time, or meeting point"/></label>{lookup && <p className="form-help">{lookup}</p>}{suggestion&&<div className="suggestion-block"><div className="enrich-preview"><img src={suggestion.url} alt={suggestion.alt} onError={()=>{setSuggestion(null);setUseSuggestion(false);setLookup('The suggested image could not be loaded. Save without a photo or try again later.');}}/><small><strong>{suggestion.caption}</strong><br/><PhotoAttribution photo={suggestion}/></small></div><label className="check-label"><input type="checkbox" checked={useSuggestion} onChange={event=>setUseSuggestion(event.target.checked)}/> This image matches; use it for this stop</label></div>}<button className="btn btn-primary" disabled={!name.trim()} onClick={saveEdit}><Check size={16}/> Save {editing==='new'?'stop':'note'}</button></div></Dialog>}
    {nearbyOpen && <Dialog title="Hungry right now?" subtitle={`Around ${day.location}. Results need an internet connection.`} onClose={()=>setNearbyOpen(false)}><div className="nearby-list">{nearbyStatus && <p className="form-help">{nearbyStatus}</p>}{nearby.map(place=><div className="nearby-item" key={place.id}><div><strong>{place.name}</strong><p>{[place.type,place.address,...(place.dietary||[])].filter(Boolean).join(' · ')}</p></div><a href={mapsUrl(place.name,typeof place.lat==='number' && typeof place.lon==='number' ? [place.lat,place.lon] : undefined)} target="_blank" rel="noreferrer" aria-label={`Open ${place.name} in Google Maps`}><ArrowUpRight size={17}/></a></div>)}<p className="form-help">OpenStreetMap contributors. Verify dietary suitability, prices and hours directly.</p></div></Dialog>}
  </div>;
}
