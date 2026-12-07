'use client';
import { useEffect, useRef } from 'react';
import maplibregl, {type Map as MapInstance} from 'maplibre-gl';
import { days, mapsUrl } from '@/lib/trip';
import { roadStops, roadStopsSource } from '@/lib/road-stops';
import { OPENFREEMAP, proxyMapUrl } from '@/lib/map-resource';
import type { SavedMap } from '@/lib/offline-maps';

const south=[[152.746,-27.674],[153.0251,-27.4698],[153.43,-28.002],[153.61,-28.64],[153.115,-30.296],[152.908,-31.433],[151.2093,-33.8688]];
const north=[[151.2093,-33.8688],[152.146,-32.721],[152.51,-32.18],[153.04,-30.89],[153.36,-29.437],[152.746,-27.674]];
const fullBounds:[[number,number],[number,number]]=[[150.7,-34.2],[153.8,-27.3]];
function regionBounds(region:SavedMap):[[number,number],[number,number]]{
  const [west,south,east,north]=region.bounds;return [[west,south],[east,north]];
}
export default function VectorMap({day,styleName,region,online,showStops,onError}:{day:number|null;styleName:'dark'|'light';region:SavedMap|null;online:boolean;showStops:boolean;onError:()=>void}){
  const container=useRef<HTMLDivElement>(null),mapRef=useRef<MapInstance|null>(null),errorRef=useRef(onError),stopsRef=useRef(showStops);
  errorRef.current=onError;stopsRef.current=showStops;
  useEffect(()=>{
    if(!container.current)return;
    let map:MapInstance;
    try{
      const selected=day?days[day-1]:null;
      const initialCenter:[number,number]=selected?[selected.coordinates[1],selected.coordinates[0]]:[152.2,-30.6];
      map=new maplibregl.Map({container:container.current,style:`${OPENFREEMAP}/styles/${styleName==='dark'?'dark':'liberty'}`,
        center:initialCenter,zoom:selected?10:5.5,...(!selected?{bounds:region?regionBounds(region):fullBounds,fitBoundsOptions:{padding:35}}:{}),maxZoom:region?12:16,attributionControl:{compact:true},
        // Tile fetches can run in a blob-backed worker, where relative URLs have no
        // usable base. Resolve the same-origin proxy URL before handing it to MapLibre.
        transformRequest:(url)=>({url:url.startsWith(OPENFREEMAP+'/')?new URL(proxyMapUrl(url,region?.cacheName),window.location.origin).href:url}),
      });
    }catch{errorRef.current();return;}
    mapRef.current=map;map.addControl(new maplibregl.NavigationControl({showCompass:true}),'top-left');
    map.on('error',()=>errorRef.current());
    map.on('load',()=>{
      const line=(id:string,coordinates:number[][],color:string,dashed=false)=>{
        map.addSource(id,{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates}}});
        map.addLayer({id,type:'line',source:id,paint:{'line-color':color,'line-width':3,'line-opacity':.8,...(dashed?{'line-dasharray':[2,2]}:{})}});
      };
      line('southbound-sketch',south,'#e79e67');line('northbound-sketch',north,'#539e96',true);
      map.addSource('trip-days',{type:'geojson',data:{type:'FeatureCollection',features:days.filter((item,index,all)=>all.findIndex(x=>x.location===item.location)===index).map(item=>({type:'Feature',properties:{name:item.location,day:item.number},geometry:{type:'Point',coordinates:[item.coordinates[1],item.coordinates[0]]}}))}});
      map.addLayer({id:'trip-days',type:'circle',source:'trip-days',paint:{'circle-radius':6,'circle-color':'#e79e67','circle-stroke-width':2,'circle-stroke-color':'#ffffff'}});
      map.addSource('road-stops',{type:'geojson',data:{type:'FeatureCollection',features:roadStops.map(stop=>({type:'Feature',properties:{id:stop.id},geometry:{type:'Point',coordinates:[stop.coordinates[1],stop.coordinates[0]]}}))}});
      map.addLayer({id:'road-stops',type:'circle',source:'road-stops',layout:{visibility:stopsRef.current?'visible':'none'},paint:{'circle-radius':5,'circle-color':'#2c806e','circle-stroke-width':2,'circle-stroke-color':'#ffffff'}});
      map.on('click','road-stops',event=>{
        const stop=roadStops.find(item=>item.id===event.features?.[0]?.properties?.id);if(!stop)return;
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p'),link=document.createElement('a');
        title.textContent=stop.name;text.textContent=`${stop.direction}. Check current signs, access and facilities.`;
        link.textContent='Open directions (online)';link.href=mapsUrl(stop.name,stop.coordinates);link.target='_blank';link.rel='noreferrer';wrap.append(title,text,link);
        new maplibregl.Popup().setLngLat([stop.coordinates[1],stop.coordinates[0]]).setDOMContent(wrap).addTo(map);
      });
      map.on('mouseenter','road-stops',()=>{map.getCanvas().style.cursor='pointer';});
      map.on('mouseleave','road-stops',()=>{map.getCanvas().style.cursor='';});
      map.on('click','trip-days',event=>{
        const feature=event.features?.[0];if(!feature)return;
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p');
        title.textContent=String(feature.properties?.name||'Trip stop');text.textContent=`Day ${String(feature.properties?.day||'')}. Planning point, not a route.`;wrap.append(title,text);
        new maplibregl.Popup().setLngLat(event.lngLat).setDOMContent(wrap).addTo(map);
      });
      if(day){const selected=days[day-1];map.flyTo({center:[selected.coordinates[1],selected.coordinates[0]],zoom:Math.min(10,online?16:12),duration:0});}
      else map.fitBounds(region?regionBounds(region):fullBounds,{padding:35,duration:0});
    });
    return()=>{if(mapRef.current===map)mapRef.current=null;map.remove();};
  },[styleName,region?.cacheName,online]);
  useEffect(()=>{
    const map=mapRef.current;if(!map)return;
    if(day){const selected=days[day-1];if(selected)map.flyTo({center:[selected.coordinates[1],selected.coordinates[0]],zoom:10,duration:500});}
    else map.fitBounds(region?regionBounds(region):fullBounds,{padding:35,duration:500});
  },[day,region]);
  useEffect(()=>{const map=mapRef.current;if(map?.getLayer('road-stops'))map.setLayoutProperty('road-stops','visibility',showStops?'visible':'none');},[showStops]);
  return <div ref={container} className="vector-map" role="region" aria-label="Interactive trip map. The lines are illustrative, not driving directions."/>;
}
