'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, {type GeoJSONSource, type Map as MapInstance} from 'maplibre-gl';
import { mapsUrl, type Day } from '@/lib/trip';
import { overlayMapData, tripMapBounds, tripMapData, type TripMapData } from '@/lib/trip-map';
import type {TripStop} from '@/lib/trip-events';
import { roadStops } from '@/lib/road-stops';
import { OPENFREEMAP, proxyMapUrl } from '@/lib/map-resource';
import type { SavedMap } from '@/lib/offline-maps';
import {placePhoto,type ResolvedPlacePhoto} from '@/lib/place-photos';
import {PlacePhotoDialog} from './PlacePhoto';

function regionBounds(region:SavedMap):[[number,number],[number,number]]{
  const [west,south,east,north]=region.bounds;return [[west,south],[east,north]];
}
function dayCenter(day:number|null,tripDays:Day[],data:TripMapData):[number,number]|null{
  if(!day)return null;
  const selected=tripDays[day-1];if(!selected)return null;
  const pin=data.stops.features.find(feature=>feature.properties.day===day)?.geometry.coordinates;
  if(pin)return [pin[0],pin[1]];
  return selected.locationUnverified?null:[selected.coordinates[1],selected.coordinates[0]];
}
export default function VectorMap({day,styleName,region,online,showStops,overlays,tripStops,tripDays,onError}:{day:number|null;styleName:'dark'|'light';region:SavedMap|null;online:boolean;showStops:boolean;overlays:{dad:boolean;uncle:boolean;explore:boolean};tripStops:TripStop[];tripDays:Day[];onError:()=>void}){
  const container=useRef<HTMLDivElement>(null),mapRef=useRef<MapInstance|null>(null),errorRef=useRef(onError),stopsRef=useRef(showStops),dayRef=useRef(day),daysRef=useRef(tripDays);
  const data=useMemo(()=>tripMapData(tripStops,tripDays),[tripStops,tripDays]),dataRef=useRef(data),tripStopsRef=useRef(tripStops);
  const overlaysRef=useRef(overlays);overlaysRef.current=overlays;
  const [expanded,setExpanded]=useState<{photo:ResolvedPlacePhoto;name:string}|null>(null);
  errorRef.current=onError;stopsRef.current=showStops;dayRef.current=day;dataRef.current=data;tripStopsRef.current=tripStops;daysRef.current=tripDays;
  useEffect(()=>{
    if(!container.current)return;
    let map:MapInstance;
    try{
      const selected=dayCenter(dayRef.current,daysRef.current,dataRef.current);
      const initialCenter:[number,number]=selected||[152.2,-30.6];
      map=new maplibregl.Map({container:container.current,style:`${OPENFREEMAP}/styles/${styleName==='dark'?'dark':'liberty'}`,
        center:initialCenter,zoom:selected?10:5.5,...(!selected?{bounds:region?regionBounds(region):tripMapBounds(dataRef.current),fitBoundsOptions:{padding:35}}:{}),maxZoom:region?12:16,attributionControl:{compact:true},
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
      const overlayData=overlayMapData();
      for(const [key,color,offset] of [['dad','#e5b779',[-14,0]],['uncle','#68cbb4',[14,0]],['explore','#bd96d7',[0,-14]]] as const){
        const id=`overlay-${key}`;
        map.addSource(id,{type:'geojson',data:overlayData[key]});
        map.addLayer({id,type:'circle',source:id,layout:{visibility:overlaysRef.current[key]?'visible':'none'},paint:{'circle-radius':6,'circle-color':color,'circle-stroke-width':2,'circle-stroke-color':'#ffffff','circle-translate':[...offset]}});
        map.on('click',id,event=>{
          const feature=event.features?.[0];if(!feature||feature.geometry.type!=='Point')return;
          const [lon,lat]=feature.geometry.coordinates;
          const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p'),source=document.createElement('a'),link=document.createElement('a');
          title.textContent=String(feature.properties?.name||'Planning reference');text.textContent=String(feature.properties?.description||'Check details before travel.');
          source.textContent='Research source';source.href=String(feature.properties?.source||'');source.target='_blank';source.rel='noreferrer';
          link.textContent='Open in Maps (online)';link.href=mapsUrl(title.textContent,[lat,lon]);link.target='_blank';link.rel='noreferrer';
          wrap.append(title,text,source,document.createTextNode(' · '),link);new maplibregl.Popup().setLngLat([lon,lat]).setDOMContent(wrap).addTo(map);
        });
        map.on('mouseenter',id,()=>{map.getCanvas().style.cursor='pointer';});map.on('mouseleave',id,()=>{map.getCanvas().style.cursor='';});
      }
      const hitsOverlay=(point:maplibregl.Point)=>{
        const layers=['overlay-dad','overlay-uncle','overlay-explore'].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')!=='none');
        return layers.length>0&&map.queryRenderedFeatures(point,{layers}).length>0;
      };
      map.on('click','road-stops',event=>{
        if(hitsOverlay(event.point))return;
        const stop=roadStops.find(item=>item.id===event.features?.[0]?.properties?.id);if(!stop)return;
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p'),link=document.createElement('a');
        title.textContent=stop.name;text.textContent=`${stop.direction}. Check current signs, access and facilities.`;
        link.textContent='Open directions (online)';link.href=mapsUrl(stop.name,stop.coordinates);link.target='_blank';link.rel='noreferrer';wrap.append(title,text,link);
        new maplibregl.Popup().setLngLat([stop.coordinates[1],stop.coordinates[0]]).setDOMContent(wrap).addTo(map);
      });
      map.on('click','trip-days',event=>{
        // A stop pin at the same point takes precedence over the general day area.
        if(hitsOverlay(event.point)||map.queryRenderedFeatures(event.point,{layers:['trip-pins']}).length)return;
        const feature=event.features?.[0];if(!feature)return;
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p');
        title.textContent=String(feature.properties?.name||'Trip day');text.textContent=`Day ${String(feature.properties?.day||'')}: general area, not a precise stop.`;wrap.append(title,text);
        new maplibregl.Popup().setLngLat(event.lngLat).setDOMContent(wrap).addTo(map);
      });
      map.on('click','trip-pins',event=>{
        if(hitsOverlay(event.point))return;
        // The same venue can be used on several days (e.g. rental pickup and
        // return). Prefer the selected day when overlapping pins are clicked.
        const feature=event.features?.find(item=>Number(item.properties?.day)===dayRef.current)||event.features?.[0];
        if(!feature||feature.geometry.type!=='Point')return;
        const [lon,lat]=feature.geometry.coordinates,name=String(feature.properties?.name||'Trip stop');
        const wrap=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p'),link=document.createElement('a');
        title.textContent=name;text.textContent=`Day ${String(feature.properties?.day||'')}. ${feature.properties?.option?'Optional choice; not a required route. ':''}Map pin is approximate; verify before travel.`;
        wrap.append(title);
        const stop=tripStopsRef.current.find(item=>item.id===String(feature.properties?.id||''));
        const info=stop?placePhoto(daysRef.current[stop.day-1],stop):null;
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
      const center=dayCenter(dayRef.current,daysRef.current,dataRef.current);
      if(center)map.flyTo({center,zoom:Math.min(10,online?16:12),duration:0});
      else map.fitBounds(region?regionBounds(region):tripMapBounds(dataRef.current),{padding:35,duration:0});
    });
    return()=>{if(mapRef.current===map)mapRef.current=null;map.remove();};
  },[styleName,region?.cacheName,online]);
  useEffect(()=>{
    const map=mapRef.current;if(!map)return;
    for(const [id,value] of [['trip-path',data.line],['trip-days',data.days],['trip-pins',data.stops]] as const){const source=map.getSource(id) as GeoJSONSource|undefined;source?.setData(value);}
  },[data]);
  useEffect(()=>{
    const map=mapRef.current;if(!map)return;
    const center=dayCenter(day,daysRef.current,data);
    if(center)map.flyTo({center,zoom:10,duration:500});
    else map.fitBounds(region?regionBounds(region):tripMapBounds(data),{padding:35,duration:500});
  },[day,region,data]);
  useEffect(()=>{const map=mapRef.current;if(map?.getLayer('road-stops'))map.setLayoutProperty('road-stops','visibility',showStops?'visible':'none');},[showStops]);
  useEffect(()=>{const map=mapRef.current;if(!map)return;for(const key of ['dad','uncle','explore'] as const){const id=`overlay-${key}`;if(map.getLayer(id))map.setLayoutProperty(id,'visibility',overlays[key]?'visible':'none');}},[overlays.dad,overlays.uncle,overlays.explore]);
  return <><div ref={container} className="vector-map" role="region" aria-label="Interactive trip map. Colours mark original date groups; lines connect saved points, not driving directions."/>{expanded&&<PlacePhotoDialog photo={expanded.photo} name={expanded.name} onClose={()=>setExpanded(null)}/>}</>;
}
