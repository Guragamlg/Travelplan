'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, {type GeoJSONSource, type Map as MapInstance} from 'maplibre-gl';
import { days, mapsUrl } from '@/lib/trip';
import { tripMapData } from '@/lib/trip-map';
import type {TripStop} from '@/lib/trip-events';
import { roadStops } from '@/lib/road-stops';
import { OPENFREEMAP, proxyMapUrl } from '@/lib/map-resource';
import type { SavedMap } from '@/lib/offline-maps';
import {placePhoto,type ResolvedPlacePhoto} from '@/lib/place-photos';
import {PlacePhotoDialog} from './PlacePhoto';

const fullBounds:[[number,number],[number,number]]=[[150.1,-34.3],[154,-26.3]];
function regionBounds(region:SavedMap):[[number,number],[number,number]]{
  const [west,south,east,north]=region.bounds;return [[west,south],[east,north]];
}
export default function VectorMap({day,styleName,region,online,showStops,tripStops,onError}:{day:number|null;styleName:'dark'|'light';region:SavedMap|null;online:boolean;showStops:boolean;tripStops:TripStop[];onError:()=>void}){
  const container=useRef<HTMLDivElement>(null),mapRef=useRef<MapInstance|null>(null),errorRef=useRef(onError),stopsRef=useRef(showStops),dayRef=useRef(day);
  const data=useMemo(()=>tripMapData(tripStops),[tripStops]),dataRef=useRef(data),tripStopsRef=useRef(tripStops);
  const [expanded,setExpanded]=useState<{photo:ResolvedPlacePhoto;name:string}|null>(null);
  errorRef.current=onError;stopsRef.current=showStops;dayRef.current=day;dataRef.current=data;tripStopsRef.current=tripStops;
  useEffect(()=>{
    if(!container.current)return;
    let map:MapInstance;
    try{
      const selected=dayRef.current?days[dayRef.current-1]:null;
      const initialCenter:[number,number]=selected?[selected.coordinates[1],selected.coordinates[0]]:[152.2,-30.6];
      map=new maplibregl.Map({container:container.current,style:`${OPENFREEMAP}/styles/${styleName==='dark'?'dark':'liberty'}`,
        center:initialCenter,zoom:selected?10:5.5,...(!selected?{bounds:region?regionBounds(region):fullBounds,fitBoundsOptions:{padding:35}}:{}),maxZoom:region?12:16,attributionControl:{compact:true},
        transformRequest:(url)=>({url:url.startsWith(OPENFREEMAP+'/')?new URL(proxyMapUrl(url,region?.cacheName),window.location.origin).href:url}),
      });
    }catch{errorRef.current();return;}
    mapRef.current=map;map.addControl(new maplibregl.NavigationControl({showCompass:true}),'top-left');
    map.on('error',()=>errorRef.current());
    map.on('load',()=>{
      map.addSource('trip-path',{type:'geojson',data:dataRef.current.line});
      const loopColor:['match',['get',string],string,string,string,string,string,string,string]=['match',['get','loop'],'brisbane','#48ad9b','sydney','#e6b459','coast','#f28f7f','#9aa9a0'];
      map.addLayer({id:'trip-path',type:'line',source:'trip-path',paint:{'line-color':loopColor,'line-width':3,'line-opacity':.85,'line-dasharray':[2,1]}});
      map.addSource('trip-days',{type:'geojson',data:dataRef.current.days});
      map.addLayer({id:'trip-days',type:'circle',source:'trip-days',paint:{'circle-radius':5,'circle-color':loopColor,'circle-stroke-width':2,'circle-stroke-color':'#ffffff'}});
      map.addSource('trip-pins',{type:'geojson',data:dataRef.current.stops});
      map.addLayer({id:'trip-pins',type:'circle',source:'trip-pins',paint:{'circle-radius':7,'circle-color':loopColor,'circle-opacity':['case',['get','option'],0.65,1],'circle-stroke-width':2,'circle-stroke-color':'#ffffff'}});
      map.addSource('road-stops',{type:'geojson',data:{type:'FeatureCollection',features:roadStops.map(stop=>({type:'Feature',properties:{id:stop.id},geometry:{type:'Point',coordinates:[stop.coordinates[1],stop.coordinates[0]]}}))}});
      map.addLayer({id:'road-stops',type:'circle',source:'road-stops',layout:{visibility:stopsRef.current?'visible':'none'},paint:{'circle-radius':5,'circle-color':'#4d80a3','circle-stroke-width':2,'circle-stroke-color':'#ffffff'}});
      map.on('click','road-stops',event=>{
        const stop=roadStops.find(item=>item.id===event.features?.[0]?.properties?.id);if(!stop)return;
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p'),link=document.createElement('a');
        title.textContent=stop.name;text.textContent=`${stop.direction}. Check current signs, access and facilities.`;
        link.textContent='Open directions (online)';link.href=mapsUrl(stop.name,stop.coordinates);link.target='_blank';link.rel='noreferrer';wrap.append(title,text,link);
        new maplibregl.Popup().setLngLat([stop.coordinates[1],stop.coordinates[0]]).setDOMContent(wrap).addTo(map);
      });
      map.on('click','trip-days',event=>{
        // A stop pin at the same point takes precedence over the general day area.
        if(map.queryRenderedFeatures(event.point,{layers:['trip-pins']}).length)return;
        const feature=event.features?.[0];if(!feature)return;
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p');
        title.textContent=String(feature.properties?.name||'Trip day');text.textContent=`Day ${String(feature.properties?.day||'')}: general area, not a precise stop.`;wrap.append(title,text);
        new maplibregl.Popup().setLngLat(event.lngLat).setDOMContent(wrap).addTo(map);
      });
      map.on('click','trip-pins',event=>{
        // The same venue can be used on several days (e.g. rental pickup and
        // return). Prefer the selected day when overlapping pins are clicked.
        const feature=event.features?.find(item=>Number(item.properties?.day)===dayRef.current)||event.features?.[0];
        if(!feature||feature.geometry.type!=='Point')return;
        const [lon,lat]=feature.geometry.coordinates,name=String(feature.properties?.name||'Trip stop');
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p'),link=document.createElement('a');
        title.textContent=name;text.textContent=`Day ${String(feature.properties?.day||'')}. ${feature.properties?.option?'Optional choice; not a required route. ':''}Map pin is approximate; verify before travel.`;
        wrap.append(title);
        const stop=tripStopsRef.current.find(item=>item.id===String(feature.properties?.id||''));
        const info=stop?placePhoto(days[stop.day-1],stop):null;
        if(info){
          const button=document.createElement('button'),img=document.createElement('img'),caption=document.createElement('p'),credit=document.createElement('small'),source=document.createElement('a');
          button.className='map-stop-image';button.type='button';button.setAttribute('aria-label',`Expand photo: ${name}`);
          img.src=info.localUrl||info.url;img.alt=info.alt;if(info.focus)img.style.objectPosition=info.focus;
          img.addEventListener('error',()=>{button.replaceChildren(document.createTextNode('Photo unavailable'));button.disabled=true;});
          button.append(img);button.addEventListener('click',()=>setExpanded({photo:info,name}));
          caption.className='map-photo-caption';caption.textContent=info.caption;
          source.href=info.source;source.target='_blank';source.rel='noreferrer';source.textContent=info.credit;
          credit.append('Photo: ',source,` · ${info.license} · Wikimedia · resized; thumbnail cropped`);
          if(info.licenseUrl){const licence=document.createElement('a');licence.href=info.licenseUrl;licence.target='_blank';licence.rel='noreferrer';licence.textContent=' Licence';credit.append(licence);}
          wrap.append(button,caption,credit);
        }else{const missing=document.createElement('p');missing.className='map-photo-missing';missing.textContent='Photo unavailable';wrap.append(missing);}
        link.textContent='Open in Maps (online)';link.href=mapsUrl(name,[lat,lon]);link.target='_blank';link.rel='noreferrer';wrap.append(text,link);
        new maplibregl.Popup().setLngLat([lon,lat]).setDOMContent(wrap).addTo(map);
      });
      for(const layer of ['road-stops','trip-days','trip-pins']){
        map.on('mouseenter',layer,()=>{map.getCanvas().style.cursor='pointer';});map.on('mouseleave',layer,()=>{map.getCanvas().style.cursor='';});
      }
      const current=dayRef.current;if(current){const selected=days[current-1];map.flyTo({center:[selected.coordinates[1],selected.coordinates[0]],zoom:Math.min(10,online?16:12),duration:0});}
      else map.fitBounds(region?regionBounds(region):fullBounds,{padding:35,duration:0});
    });
    return()=>{if(mapRef.current===map)mapRef.current=null;map.remove();};
  },[styleName,region?.cacheName,online]);
  useEffect(()=>{
    const map=mapRef.current;if(!map)return;
    for(const [id,value] of [['trip-path',data.line],['trip-days',data.days],['trip-pins',data.stops]] as const){const source=map.getSource(id) as GeoJSONSource|undefined;source?.setData(value);}
  },[data]);
  useEffect(()=>{
    const map=mapRef.current;if(!map)return;
    if(day){const selected=days[day-1];if(selected){const pin=dataRef.current.stops.features.find(feature=>feature.properties.day===day)?.geometry.coordinates;map.flyTo({center:pin?[pin[0],pin[1]]:[selected.coordinates[1],selected.coordinates[0]],zoom:10,duration:500});}}
    else map.fitBounds(region?regionBounds(region):fullBounds,{padding:35,duration:500});
  },[day,region]);
  useEffect(()=>{const map=mapRef.current;if(map?.getLayer('road-stops'))map.setLayoutProperty('road-stops','visibility',showStops?'visible':'none');},[showStops]);
  return <><div ref={container} className="vector-map" role="region" aria-label="Interactive trip map with three coloured planning loops. Optional choices are pins; lines are not driving directions."/>{expanded&&<PlacePhotoDialog photo={expanded.photo} name={expanded.name} onClose={()=>setExpanded(null)}/>}</>;
}
