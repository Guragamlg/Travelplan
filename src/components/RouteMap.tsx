'use client';
import dynamic from 'next/dynamic';
import { ArrowUpRight, Compass, ExternalLink, Map as MapIcon, MapPin, Navigation, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { days } from '@/lib/trip';
import { Label } from './ui';
import { useTrip } from './TripContext';
const LeafletMap = dynamic(()=>import('./LeafletMap'), {ssr:false, loading:()=> <div className="map-loading">Getting the map ready…</div>});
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
  const [live,setLive] = useState(false); const [mapError,setMapError] = useState(false); const [day,setDay] = useState<number|null>(null); const {online}=useTrip();
  useEffect(()=>{if(!online){setLive(false);setMapError(false);}},[online]);
  return <div className="content-wrap inner-page route-page"><div className="page-heading"><div><Label>BRISBANE → SYDNEY → BRISBANE</Label><h1>The scenic <em>route.</em></h1><p>Down the coast, around the harbour, and a different way back.</p></div><button className="btn btn-outline" onClick={()=>onDay(day || 1)}>Explore days <ArrowUpRight size={16}/></button></div>
    <div className="map-layout"><div className="map-card"><div className="map-toolbar"><div><Label>OUR EAST COAST LOOP</Label><p>{live?'Interactive map · online tiles':'Your offline route overview'}</p></div><div className="map-toggle"><button className={!live?'active':''} onClick={()=>setLive(false)}>Overview</button><button className={live?'active':''} disabled={!online} title={!online?'Connect to load detailed map tiles':undefined} onClick={()=>{setMapError(false);setLive(true);}}>Live map</button></div></div>
      <div className="map-canvas">{live ? <LeafletMap day={day} onTileError={()=>setMapError(true)}/> : <Schematic/>}{live && mapError&&<div className="map-error" role="status">Detailed map tiles could not be loaded. <button onClick={()=>setLive(false)}>Show offline overview</button></div>}<div className="map-compass"><Compass size={23}/><span>N</span></div></div>
      <div className="map-footer"><div><span className="legend-line south"/> Southbound <span className="legend-line north"/> Northbound</div><span>{live?'Map tiles require internet.':'Schematic only · not for navigation.'}</span></div>
    </div><aside className="map-sidebar"><div className="map-side-card"><Label>FOLLOW ALONG</Label><h2>The road is<br/><em>the destination.</em></h2><p>Choose a day to zoom in on the live map, or use the offline overview to keep your bearings.</p><label className="select-label">JUMP TO A DAY<select value={day || ''} onChange={event=>setDay(event.target.value?Number(event.target.value):null)}><option value="">Full journey</option>{days.map(d=><option key={d.number} value={d.number}>Day {d.number} · {d.location}</option>)}</select></label><button className="btn btn-primary full-width" onClick={()=>onDay(day || 1)}>Open {day ? `day ${day}` : 'the itinerary'} <ArrowUpRight size={16}/></button></div><div className="map-tip"><span>+1</span><div><strong>THE BORDER TIME JUMP</strong><p>NSW is one hour ahead of Queensland in December and January. Gain it back heading north.</p></div></div><div className="map-disclaimer"><WifiOff size={17}/><p>The route overview and coordinates work offline. Detailed street maps and Google Maps need a connection or separately downloaded maps.</p></div></aside></div>
    <div className="route-stops"><Label>THE BIG PICTURE</Label><h2>One coast. So many <em>stories.</em></h2><div className="route-stop-list">{[{name:'Brisbane',days:'14–19 DEC',desc:'A soft landing & city days',day:1},{name:'Gold Coast',days:'20–22 DEC',desc:'Beach days with the family',day:7},{name:'Coffs Harbour',days:'23–24 DEC',desc:'The first road-trip stop',day:10},{name:'Sydney',days:'25–31 DEC',desc:'Harbour, mountains & NYE',day:12},{name:'The way back',days:'01–05 JAN',desc:'Dunes, coastal towns & home',day:19}].map(stop=><button key={stop.name} onClick={()=>onDay(stop.day)}><span className="route-stop-dot"/><div><strong>{stop.name}</strong><small>{stop.desc}</small></div><span>{stop.days}</span><ArrowUpRight size={16}/></button>)}</div></div>
  </div>;
}
