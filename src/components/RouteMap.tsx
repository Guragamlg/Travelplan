'use client';
import dynamic from 'next/dynamic';
import { ArrowUpRight, Compass, Download, Trash2, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { chapters, mapsUrl } from '@/lib/trip';
import { projectedDays } from '@/lib/trip-dynamic';
import { allTripStops } from '@/lib/trip-events';
import { privateStopMap } from '@/lib/logistics-privacy';
import { tripLoops } from '@/lib/trip-map';
import { deleteSavedMap, downloadMapRegion, mapRegions, savedMaps, type SavedMap } from '@/lib/offline-maps';
import { roadStops, roadStopsSource } from '@/lib/road-stops';
import { prepareOffline } from '@/lib/pwa';
import { useProfile } from './ProfileContext';
import { Label } from './ui';
import { useTrip } from './TripContext';
const VectorMap = dynamic(()=>import('./VectorMap'), {ssr:false, loading:()=> <div className="map-loading">Getting the map ready…</div>});
const points = [
  {name:'SUNSHINE COAST',x:425,y:24}, {name:'BRISBANE / IPSWICH',x:428,y:75},
  {name:'GOLD COAST / ISLANDS',x:464,y:115}, {name:'BYRON BAY',x:465,y:158},
  {name:'COFFS HARBOUR',x:418,y:228}, {name:'PORT MACQUARIE',x:377,y:294},
  {name:'PORT STEPHENS',x:334,y:374}, {name:'SYDNEY',x:276,y:432},
];
function Schematic() {
  return <svg viewBox="0 0 620 500" role="img" aria-label="Original trip schematic, not updated with edits or suitable for driving directions" className="schematic-map">
    <defs><pattern id="mapGrid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M 30 0 L 0 0 0 30" fill="none" stroke="currentColor" strokeWidth=".5" opacity=".12"/></pattern></defs>
    <rect width="620" height="500" fill="url(#mapGrid)"/>
    <path d="M 437 -20 C 451 22 454 45 471 77 C 485 108 488 128 483 153 C 470 179 467 204 446 238 C 432 262 419 281 405 311 C 387 353 358 377 345 400 C 329 429 312 458 294 520 L 620 520 L 620 -20 Z" fill="#719a8e" opacity=".1"/>
    <path d="M 437 -20 C 451 22 454 45 471 77 C 485 108 488 128 483 153 C 470 179 467 204 446 238 C 432 262 419 281 405 311 C 387 353 358 377 345 400 C 329 429 312 458 294 520" fill="none" stroke="#8eaa9c" strokeWidth="2" opacity=".55"/>
    <path d="M428 75 C399 55 372 73 380 96 C386 113 416 111 428 75" fill="none" stroke="#48ad9b" strokeWidth="3" strokeLinecap="round"/>
    <path d="M428 75 C444 91 456 119 465 158 C452 187 434 213 418 228 S391 275 377 294 C353 336 322 401 276 432 C301 412 319 392 334 374 S366 315 382 278 C402 237 430 199 453 164 C464 139 440 92 428 75" fill="none" stroke="#e6b459" strokeWidth="3" strokeLinecap="round"/>
    <path d="M428 75 C398 52 406 19 425 24 C447 27 449 59 474 86 C492 105 486 126 464 115 C444 111 431 93 428 75" fill="none" stroke="#f28f7f" strokeWidth="3" strokeLinecap="round"/>
    {points.map((point,index)=><g key={point.name}><circle cx={point.x} cy={point.y} r={index===1||index===7?7:5} fill="#f6d1a5" stroke="#274943" strokeWidth="2"/><text x={point.x-13} y={point.y-10} textAnchor="end" fontSize="10" letterSpacing="1.2" fill="currentColor" fontFamily="JetBrains Mono, monospace">{point.name}</text></g>)}
    <text x="67" y="70" fontSize="10" letterSpacing="2" fill="currentColor" opacity=".6" fontFamily="JetBrains Mono, monospace">QUEENSLAND</text><text x="65" y="335" fontSize="10" letterSpacing="2" fill="currentColor" opacity=".6" fontFamily="JetBrains Mono, monospace">NEW SOUTH WALES</text><text x="495" y="330" fontSize="11" letterSpacing="2" fill="currentColor" opacity=".45" fontFamily="Instrument Serif, serif">THE PACIFIC</text>
    <path d="M70 165 H 450" stroke="currentColor" strokeDasharray="2 8" opacity=".18"/><text x="69" y="158" fontSize="9" letterSpacing="1.5" fill="currentColor" opacity=".48" fontFamily="JetBrains Mono, monospace">STATE BORDER · +1 HR SOUTHBOUND</text>
  </svg>;
}
export function RouteMap({onDay,initialDay=null}:{onDay:(day:number)=>void;initialDay?:number|null}) {
  const [live,setLive]=useState(false),[mapError,setMapError]=useState(false),[day,setDay]=useState<number|null>(initialDay);
  const [saved,setSaved]=useState<SavedMap[]>([]),[selectedMap,setSelectedMap]=useState<SavedMap|null>(null),[regionId,setRegionId]=useState(mapRegions[0].id);
  const [showStops,setShowStops]=useState(true),[busy,setBusy]=useState(false),[progress,setProgress]=useState('');
  const [dadLayer,setDadLayer]=useState(false),[evLayer,setEvLayer]=useState(true),[exploreLayer,setExploreLayer]=useState(false);
  const abort=useRef<AbortController|null>(null);const {online,events}=useTrip();
  const tripStops=useMemo(()=>allTripStops(events).filter(stop=>!stop.deleted),[events]);
  const days=useMemo(()=>projectedDays(events),[events]);
  const selectedStops=day?tripStops.filter(stop=>stop.day===day):tripStops.filter(stop=>stop.coordinates&&!privateStopMap(stop.name)); const {preferences}=useProfile();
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
  return <div className="content-wrap inner-page route-page"><div className="page-heading"><div><Label>OUR FAMILY JOURNEY</Label><h1>The scenic <em>route.</em></h1><p>The overview illustrates the original trip. See current stops and changed day areas below.</p></div><button className="btn btn-outline" onClick={()=>onDay(day || 1)}>Explore days <ArrowUpRight size={16}/></button></div>
    <div className="map-layout"><div className="map-card"><div className="map-toolbar"><div><Label>{live?'CURRENT SAVED POINTS':'ORIGINAL ROUTE SKETCH'}</Label><p>{live?(selectedMap?`${selectedMap.name} · saved area`:'Interactive map · online'):'Offline illustration · not updated with edits'}</p></div><div className="map-toggle"><button className={!live?'active':''} onClick={()=>setLive(false)}>Overview</button><button className={live?'active':''} disabled={!online&&!saved.length} onClick={showMap}>Detailed map</button></div></div>
      <div className="map-canvas">{live?<VectorMap day={day} styleName={styleName} region={selectedMap} online={online} showStops={showStops} overlays={{dad:dadLayer,uncle:evLayer,explore:exploreLayer}} tripStops={tripStops} tripDays={days} onError={()=>setMapError(true)}/>:<Schematic/>}{live&&mapError&&<div className="map-error" role="status">Some map resources are unavailable. Saved maps cover only their selected area; online map tiles are limited to the original Brisbane–Sydney corridor. <button onClick={()=>setLive(false)}>Show original overview</button></div>}{!live&&<div className="map-compass"><Compass size={23}/><span>N</span></div>}</div>
      {live&&<div className="map-layer-controls" aria-label="Map layers">
        <label><input type="checkbox" checked={dadLayer} onChange={e=>setDadLayer(e.target.checked)}/> Dad · fuel &amp; parking</label>
        <label><input type="checkbox" checked={evLayer} onChange={e=>setEvLayer(e.target.checked)}/> Uncle · chargers</label>
        <label><input type="checkbox" checked={exploreLayer} onChange={e=>setExploreLayer(e.target.checked)}/> Explore · ideas</label>
      </div>}
      <div className="map-footer"><div className="loop-legend">{tripLoops.map(loop=><span key={loop.id}><i className={`legend-line ${loop.id}`}/><b>{loop.label}</b> · {loop.dates}</span>)}</div><span>{live?'Colours mark original date groups, not current geography. Lines link saved points, sometimes across days; they do not imply a home return. Optional choices are pins only.':'Original schematic only; it does not update. Use the detailed map for current pins.'} Lines do not follow roads.</span></div>
      {live&&<div className="map-source">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>. Styles: <a href="https://github.com/hyperknot/openfreemap-styles/blob/main/styles/liberty/LICENSE.md" target="_blank" rel="noreferrer">OSM Liberty / Mapbox</a>; <a href="https://github.com/hyperknot/openfreemap-styles/blob/main/styles/dark/LICENSE.md" target="_blank" rel="noreferrer">Dark</a> by MapTiler / OpenMapTiles, derived from CartoDB Basemaps by Stamen and Paul Norman (CC BY 3.0). Always follow signs and current navigation.</div>}
    </div><aside className="map-sidebar"><div className="map-side-card"><Label>FOLLOW ALONG</Label><h2>The road is<br/><em>the destination.</em></h2><p>Choose a day to zoom in. Colours mark original date groups, not a verified route. Lines connect approximate saved points; alternatives are separate pins. Detailed tiles cover the original Brisbane–Sydney corridor only.</p><label className="select-label">JUMP TO A DAY<select value={day || ''} onChange={event=>setDay(event.target.value?Number(event.target.value):null)}><option value="">Full journey / saved area</option>{days.map(d=><option key={d.number} value={d.number}>Day {d.number} · {d.location}</option>)}</select></label><button className="btn btn-primary full-width" onClick={()=>onDay(day || 1)}>Open {day ? `day ${day}` : 'the itinerary'} <ArrowUpRight size={16}/></button><div className="map-current-plan"><strong>{day?`DAY ${day} · CURRENT STOPS`:'SAVED STOP PINS'}</strong><p>{day?`${selectedStops.length} stops on this day`:`${selectedStops.length} stops have saved coordinates`}. Stops without coordinates and private accommodation have no pin; changed day areas are not mapped until verified.</p>{selectedStops.slice(0,5).map(stop=><button key={stop.id} onClick={()=>onDay(stop.day)}>{stop.name} <span>DAY {stop.day}{stop.coordinates&&!privateStopMap(stop.name)?' · PIN':''}</span></button>)}{selectedStops.length>5&&<small>And {selectedStops.length-5} more in the itinerary.</small>}</div></div>
      <div className="map-download panel"><Label>TAKE A LITTLE MAP OFFLINE</Label><h3>Save a region.</h3><p>While on Wi-Fi, save each area separately. Regional detail to zoom 12; some labels may be missing. This is not turn-by-turn navigation.</p><label className="select-label">REGION<select value={regionId} onChange={event=>setRegionId(event.target.value)} disabled={busy}>{mapRegions.map(region=><option key={region.id} value={region.id}>{region.name}</option>)}</select></label><div className="map-download-actions"><button className="small-add" disabled={!online||busy} onClick={()=>void download()}><Download size={14}/> {busy?'Saving…':'Download this region'}</button>{busy&&<button className="text-link" onClick={()=>abort.current?.abort()}>Cancel</button>}</div>
        <p className="form-help">Each user-started download is limited to 3,000 tiles and 49 MB, with one request at a time across this browser’s tabs. It may use device storage and can be evicted by the browser.</p>{progress&&<p className="timer-status" role="status">{progress}</p>}
        {saved.length>0&&<div className="saved-map-list"><strong>SAVED ON THIS DEVICE</strong>{saved.map(item=><div key={item.cacheName}><button className="text-link" onClick={()=>{setSelectedMap(item);setDay(null);setMapError(false);setLive(true);}}>View {item.name}</button><button className="map-delete" aria-label={`Delete saved ${item.name} map`} onClick={()=>void removeMap(item)}><Trash2 size={14}/></button></div>)}</div>}
        {selectedMap&&online&&<button className="text-link" onClick={()=>{setSelectedMap(null);setDay(null);setMapError(false);setLive(true);}}>Use online map instead</button>}
      </div>
      <div className="map-tip"><span>+1</span><div><strong>THE BORDER TIME JUMP</strong><p>NSW is one hour ahead of Queensland in December and January. Gain it back heading north.</p></div></div><div className="map-disclaimer"><WifiOff size={17}/><p>Overview and the listed rest stops work offline. Maps outside a downloaded area, Google Maps and directions need a connection.</p></div></aside></div>
    <section className="road-stops panel"><div className="road-stops-heading"><div><Label>THE PRACTICAL BITS · NSW</Label><h2>Room to <em>pause.</em></h2><p>Selected Pacific Highway stops from Transport for NSW’s September 2026 dataset; availability, facilities, direction and access can change. Use current signs, not this list, when driving.</p></div><label><input type="checkbox" checked={showStops} onChange={event=>setShowStops(event.target.checked)}/> Show on detailed map</label></div><p className="road-stops-source">Transport for NSW, NSW Government, NSW Rest Areas, sourced 19 October 2026, <a href="https://opendata.transport.nsw.gov.au/data/dataset/nsw-rest-areas" target="_blank" rel="noreferrer">original source</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>; selected and adapted via <a href={roadStopsSource} target="_blank" rel="noreferrer">publicdata.au, version 2026-09-14</a>. Not an exhaustive list or endorsed by the publisher.</p><details className="road-stops-list"><summary>See {roadStops.length} recorded stops</summary><div>{roadStops.map(stop=><article key={stop.id}><strong>{stop.name}</strong><small>{stop.direction} · NSW</small><a href={mapsUrl(stop.name,stop.coordinates)} target="_blank" rel="noreferrer" aria-label={`Open ${stop.name} in Google Maps`}>Maps <ArrowUpRight size={12}/></a></article>)}</div></details></section>
    <div className="route-stops"><Label>THE SEVEN ORIGINAL CHAPTERS · CURRENT DAY AREAS</Label><h2>One coast. So many <em>stories.</em></h2><div className="route-stop-list">{chapters.map(chapter=>{
      const chapterDays=days.filter(item=>item.chapter===chapter.id),first=chapterDays[0]?.number||1,changed=chapterDays.filter(item=>item.locationUnverified);
      return <button key={chapter.id} onClick={()=>onDay(changed[0]?.number||first)}><span className="route-stop-dot"/><div><strong>{changed.length?changed.map(item=>`Day ${item.number} · ${item.location}`).join(' | '):chapter.location}</strong><small>{changed.length?'Changed areas · ':''}{chapter.title} · original chapter</small></div><span>{chapter.dates}</span><ArrowUpRight size={16}/></button>;
    })}</div></div>
  </div>;
}
