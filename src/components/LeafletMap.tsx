'use client';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';
import { days } from '@/lib/trip';
const south: LatLngExpression[] = [[-27.674,152.746],[-27.4698,153.0251],[-28.002,153.43],[-28.64,153.61],[-30.296,153.115],[-31.433,152.908],[-33.8688,151.2093]];
const north: LatLngExpression[] = [[-33.8688,151.2093],[-32.721,152.146],[-32.18,152.51],[-30.89,153.04],[-29.437,153.36],[-27.674,152.746]];
function MoveMap({day}:{day:number|null}) {
  const map=useMap();
  useEffect(()=>{ if(day) map.flyTo(days[day-1].coordinates, 10, {duration:0.7}); else map.fitBounds([[-34.2,150.7],[-27.3,153.8]],{padding:[20,20]}); },[day,map]);
  return null;
}
export default function LeafletMap({day,onTileError}:{day:number|null;onTileError:()=>void}) {
  return <MapContainer center={[-30.6,152.2]} zoom={6} scrollWheelZoom={false} className="leaflet-map" aria-label="Interactive road trip map">
    <TileLayer eventHandlers={{tileerror:onTileError}} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
    <Polyline positions={south} pathOptions={{color:'#e59158',weight:4,opacity:.85}}/>
    <Polyline positions={north} pathOptions={{color:'#3b7773',weight:4,opacity:.85,dashArray:'7 8'}}/>
    {days.filter((item,index,all)=>all.findIndex(x=>x.location===item.location)===index).map(item=><CircleMarker key={item.number} center={item.coordinates} radius={day===item.number?9:5} pathOptions={{color:'#fff',weight:2,fillColor:day===item.number?'#e59158':'#245d59',fillOpacity:1}}><Tooltip>{item.location} · day {item.number}</Tooltip></CircleMarker>)}
    <MoveMap day={day}/>
  </MapContainer>;
}
