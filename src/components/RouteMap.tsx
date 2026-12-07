'use client';
import dynamic from 'next/dynamic';
import { ArrowUpRight, Compass, Download, Trash2, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { days, mapsUrl } from '@/lib/trip';
import { allTripStops } from '@/lib/trip-events';
import { deleteSavedMap, downloadMapRegion, mapRegions, savedMaps, type SavedMap } from '@/lib/offline-maps';
import { roadStops, roadStopsSource } from '@/lib/road-stops';
import { prepareOffline } from '@/lib/pwa';
import { useProfile } from './ProfileContext';
import { Label } from './ui';
import { useTrip } from './TripContext';
const VectorMap = dynamic(()=>import('./VectorMap'), {ssr:false, loading:()=> <div className="map-loading">Getting the map ready…</div>});
const points = [
  {name:'BRISBANE',x:428,y:65,day:'01–06'}, {name:'GOLD COAST',x:464,y:110,day:'07–09'}, {name:'BYRON BAY',x:465,y:157,day:'10'}, {name:'COFFS HARBOUR',x:418,y:228,day:'10–11'}, {name:'PORT MACQUARIE',x:377,y:294,day:'11'}, {name:'SYDNEY',x:276,y:432,day:'12–18'},
  {name:'PORT STEPHENS',x:334,y:374,day:'19'}, {name:'SOUTH WEST ROCKS',x:373,y:265,day:'20'}, {name:'YAMBA',x:421,y:183,day:'20–21'},
];
function Schematic() {
  return <svg viewBox="0 0 620 500" role="img" aria-label="Schematic map of our trip from Brisbane to Sydney and back" className="schematic-map">
    <defs><pattern id="mapGrid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M 30 0 L 0 0 0 30" fill="none" stroke="currentColor" strokeWidth=".5" opacity=".12"/></pattern></defs>
    <rect width="620" height="500" fill="url(#mapGrid)"/>
    <path d="M 437 -20 C 451 22 454 45 471 77 C 485 108 488 128 483 153 C 470 179 467 204 446 238 C 432 262 419 281 405 311 C 387 353 358 377 345 400 C 329 429 312 458 294 520 L 620 520 L 620 -20 Z" fill="#719a8e" opacity=".1"/>
    <path d="M 437 -20 C 451 22 454 45 471 77 C 485 108 488 128 483 153 C 470 179 467 204 446 238 C 432 262 419 281 405 311 C 387 353 358 377 345 400 C 329 429 312 458 294 520" fill="none" stroke="#8eaa9c" strokeWidth="2" opacity=".55"/>
    <path d="M428 65 C445 74 458 96 464 110 S468 140 465 157 C453 183 434 212 418 228 S391 275 377 294 C353 336 322 401 276 432" fill="none" stroke="#e8b278" strokeWidth="3" strokeLinecap="round"/>
    <path d="M276 432 C300 410 314 393 334 374 S363 313 373 265 C385 235 403 198 421 183 C441 149 424 112 428 65" fill="none" stroke="#9fcec0" strokeWidth="2.5" strokeDasharray="6 7" strokeLinecap="round"/>
    {points.map((point,index)=><g key={point.name}><circle cx={point.x} cy={point.y} r={index===0||index===5?7:5} fill="#f6d1a5" stroke="#274943" strokeWidth="2"/><text x={point.x-13} y={point.y-11} textAnchor="end" fontSize="10" letterSpacing="1.2" fill="currentColor" fontFamily="JetBrains Mono, monospace">{point.name}</text></g>)}
    <text x="67" y="70" fontSize="10" letterSpacing="2" fill="currentColor" opacity=".6" fontFamily="JetBrains Mono, monospace">QUEENSLAND</text><text x="65" y="335" fontSize="10" letterSpacing="2" fill="currentColor" opacity=".6" fontFamily="JetBrains Mono, monospace">NEW SOUTH WALES</text><text x="495" y="330" fontSize="11" letterSpacing="2" fill="currentColor" opacity=".45" fontFamily="Instrument Serif, serif">THE PACIFIC</text>
    <path d="M70 165 H 450" stroke="currentColor" strokeDasharray="2 8" opacity=".18"/><text x="69" y="158" fontSize="9" letterSpacing="1.5" fill="currentColor" opacity=".48" fontFamily="JetBrains Mono, monospace">STATE BORDER · +1 HR SOUTHBOUND</text>
  </svg>;
}
export function RouteMap({onDay}:{onDay:(day:number)=>void}) {
  const [live,setLive]=useState(false),[mapError,setMapError]=useState(false),[day,setDay]=useState<number|null>(null);
  const [saved,setSaved]=useState<SavedMap[]>([]),[selectedMap,setSelectedMap]=useState<SavedMap|null>(null),[regionId,setRegionId]=useState(mapRegions[0].id);
  const [showStops,setShowStops]=useState(true),[busy,setBusy]=useState(false),[progress,setProgress]=useState('');
  const abort=useRef<AbortController|null>(null);const {online,events}=useTrip();
  const tripStops=useMemo(()=>allTripStops(events).filter(stop=>!stop.deleted),[events]);
  const selectedStops=day?tripStops.filter(stop=>stop.day===day):tripStops.filter(stop=>stop.coordinates); const {preferences}=useProfile();
  const styleName=preferences.mapStyle==='auto'?preferences.theme:preferences.mapStyle;
  useEffect(()=>{void savedMaps().then(setSaved).catch(()=>{});return()=>abort.current?.abort();},[]);
  const download=async()=>{
    const region=mapRegions.find(item=>item.id===regionId);if(!region||busy)return;
    const controller=new AbortController();abort.current=controller;setBusy(true);setProgress('Preparing offline guide…');
    try{
      // Fetch the dynamically loaded renderer while online so the shell can reopen it offline.
      await import('./VectorMap');
      if(!await prepareOffline())throw new Error('The offline guide is not ready. Open connection settings and retry first.');
      const item=await downloadMapRegion(region,setProgress,controller.signal);
      const list=await savedMaps();setSaved(list);setSelectedMap(item);setDay(null);
      setProgress(`${item.name} saved · ${(item.bytes/1_000_000).toFixed(1)} MB. Test it in airplane mode before leaving.`);
    }catch(error){setProgress(error instanceof Error?error.message:'The download could not be completed.');}
    finally{setBusy(false);if(abort.current===controller)abort.current=null;}
  };
  const showMap=()=>{if(!online&&!selectedMap&&saved.length)setSelectedMap(saved[0]);setMapError(false);setLive(true);};
  const removeMap=async(item:SavedMap)=>{
    try{await deleteSavedMap(item);setSaved(await savedMaps());if(selectedMap?.cacheName===item.cacheName){setSelectedMap(null);if(!online)setLive(false);}setProgress(`${item.name} removed from this device.`);}
    catch{setProgress('Could not remove the saved map.');}
  };
  return <div className="content-wrap inner-page route-page"><div className="page-heading"><div><Label>BRISBANE → SYDNEY → BRISBANE</Label><h1>The scenic <em>route.</em></h1><p>Down the coast, around the harbour, and a different way back.</p></div><button className="btn btn-outline" onClick={()=>onDay(day || 1)}>Explore days <ArrowUpRight size={16}/></button></div>
    <div className="map-layout"><div className="map-card"><div className="map-toolbar"><div><Label>OUR EAST COAST LOOP</Label><p>{live?(selectedMap?`${selectedMap.name} · saved area`:'Interactive map · online'):'Your offline route overview'}</p></div><div className="map-toggle"><button className={!live?'active':''} onClick={()=>setLive(false)}>Overview</button><button className={live?'active':''} disabled={!online&&!saved.length} onClick={showMap}>Detailed map</button></div></div>
      <div className="map-canvas">{live?<VectorMap day={day} styleName={styleName} region={selectedMap} online={online} showStops={showStops} tripStops={tripStops} onError={()=>setMapError(true)}/>:<Schematic/>}{live&&mapError&&<div className="map-error" role="status">Some detailed map resources are unavailable. Stay within the selected saved area, or switch to the online map. <button onClick={()=>setLive(false)}>Show offline overview</button></div>}{!live&&<div className="map-compass"><Compass size={23}/><span>N</span></div>}</div>
      <div className="map-footer"><div><span className="legend-line south"/> {live?'Planning points & pins':'Original southbound sketch'} <span className="legend-line north"/> {live?'Rest stops':'Original northbound sketch'}</div><span>{live?'Current plan · illustrative, not driving directions.':'Original regional illustration; use detailed map for current pins.'}</span></div>
      {live&&<div className="map-source">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>. Styles: <a href="https://github.com/hyperknot/openfreemap-styles/blob/main/styles/liberty/LICENSE.md" target="_blank" rel="noreferrer">OSM Liberty / Mapbox</a>; <a href="https://github.com/hyperknot/openfreemap-styles/blob/main/styles/dark/LICENSE.md" target="_blank" rel="noreferrer">Dark</a> by MapTiler / OpenMapTiles, derived from CartoDB Basemaps by Stamen and Paul Norman (CC BY 3.0). Always follow signs and current navigation.</div>}
    </div><aside className="map-sidebar"><div className="map-side-card"><Label>FOLLOW ALONG</Label><h2>The road is<br/><em>the destination.</em></h2><p>Choose a day to zoom in. The lines connect planning points and do not follow the actual roads.</p><label className="select-label">JUMP TO A DAY<select value={day || ''} onChange={event=>setDay(event.target.value?Number(event.target.value):null)}><option value="">Full journey / saved area</option>{days.map(d=><option key={d.number} value={d.number}>Day {d.number} · {d.location}</option>)}</select></label><button className="btn btn-primary full-width" onClick={()=>onDay(day || 1)}>Open {day ? `day ${day}` : 'the itinerary'} <ArrowUpRight size={16}/></button><div className="map-current-plan"><strong>{day?`DAY ${day} · CURRENT STOPS`:'SAVED STOP PINS'}</strong><p>{day?`${selectedStops.length} stops on this day`:`${selectedStops.length} stops have saved coordinates`}. Unlocated stops use a general day centre in the detailed map.</p>{selectedStops.slice(0,5).map(stop=><button key={stop.id} onClick={()=>onDay(stop.day)}>{stop.name} <span>DAY {stop.day}{stop.coordinates?' · PIN':''}</span></button>)}{selectedStops.length>5&&<small>And {selectedStops.length-5} more in the itinerary.</small>}</div></div>
      <div className="map-download panel"><Label>TAKE A LITTLE MAP OFFLINE</Label><h3>Save a region.</h3><p>While on Wi-Fi, save each area separately. Regional detail to zoom 12; some labels may be missing. This is not turn-by-turn navigation.</p><label className="select-label">REGION<select value={regionId} onChange={event=>setRegionId(event.target.value)} disabled={busy}>{mapRegions.map(region=><option key={region.id} value={region.id}>{region.name}</option>)}</select></label><div className="map-download-actions"><button className="small-add" disabled={!online||busy} onClick={()=>void download()}><Download size={14}/> {busy?'Saving…':'Download this region'}</button>{busy&&<button className="text-link" onClick={()=>abort.current?.abort()}>Cancel</button>}</div>
        <p className="form-help">Each user-started download is limited to 3,000 tiles and 49 MB, with one request at a time across this browser’s tabs. It may use device storage and can be evicted by the browser.</p>{progress&&<p className="timer-status" role="status">{progress}</p>}
        {saved.length>0&&<div className="saved-map-list"><strong>SAVED ON THIS DEVICE</strong>{saved.map(item=><div key={item.cacheName}><button className="text-link" onClick={()=>{setSelectedMap(item);setDay(null);setMapError(false);setLive(true);}}>View {item.name}</button><button className="map-delete" aria-label={`Delete saved ${item.name} map`} onClick={()=>void removeMap(item)}><Trash2 size={14}/></button></div>)}</div>}
        {selectedMap&&online&&<button className="text-link" onClick={()=>{setSelectedMap(null);setDay(null);setMapError(false);setLive(true);}}>Use online map instead</button>}
      </div>
      <div className="map-tip"><span>+1</span><div><strong>THE BORDER TIME JUMP</strong><p>NSW is one hour ahead of Queensland in December and January. Gain it back heading north.</p></div></div><div className="map-disclaimer"><WifiOff size={17}/><p>Overview and the listed rest stops work offline. Maps outside a downloaded area, Google Maps and directions need a connection.</p></div></aside></div>
    <section className="road-stops panel"><div className="road-stops-heading"><div><Label>THE PRACTICAL BITS · NSW</Label><h2>Room to <em>pause.</em></h2><p>Selected Pacific Highway stops from Transport for NSW’s September 2026 dataset; availability, facilities, direction and access can change. Use current signs, not this list, when driving.</p></div><label><input type="checkbox" checked={showStops} onChange={event=>setShowStops(event.target.checked)}/> Show on detailed map</label></div><p className="road-stops-source">Transport for NSW, NSW Government, NSW Rest Areas, sourced 19 October 2026, <a href="https://opendata.transport.nsw.gov.au/data/dataset/nsw-rest-areas" target="_blank" rel="noreferrer">original source</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>; selected and adapted via <a href={roadStopsSource} target="_blank" rel="noreferrer">publicdata.au, version 2026-09-14</a>. Not an exhaustive list or endorsed by the publisher.</p><details className="road-stops-list"><summary>See {roadStops.length} recorded stops</summary><div>{roadStops.map(stop=><article key={stop.id}><strong>{stop.name}</strong><small>{stop.direction} · NSW</small><a href={mapsUrl(stop.name,stop.coordinates)} target="_blank" rel="noreferrer" aria-label={`Open ${stop.name} in Google Maps`}>Maps <ArrowUpRight size={12}/></a></article>)}</div></details></section>
    <div className="route-stops"><Label>THE ORIGINAL CHAPTERS · REGIONAL GUIDE</Label><h2>One coast. So many <em>stories.</em></h2><div className="route-stop-list">{[{name:'Brisbane',days:'14–19 DEC',desc:'A soft landing & city days',day:1},{name:'Gold Coast',days:'20–22 DEC',desc:'Beach days with the family',day:7},{name:'Coffs Harbour',days:'23–24 DEC',desc:'The first road-trip stop',day:10},{name:'Sydney',days:'25–31 DEC',desc:'Harbour, mountains & NYE',day:12},{name:'The way back',days:'01–05 JAN',desc:'Dunes, coastal towns & home',day:19}].map(stop=><button key={stop.name} onClick={()=>onDay(stop.day)}><span className="route-stop-dot"/><div><strong>{stop.name}</strong><small>{stop.desc}</small></div><span>{stop.days}</span><ArrowUpRight size={16}/></button>)}</div></div>
  </div>;
}
