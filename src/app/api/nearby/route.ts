import { NextResponse } from 'next/server';
import { australianCoordinates, cleanProviderText, enforceRateLimit, readLimitedResponseJson } from '@/lib/api-security';
import { approximateSearchLocation, distanceKm } from '@/lib/radar';
import { NEARBY_AGENT, OVERPASS_ENDPOINT, photonNearbyUrl } from '@/lib/nearby-providers';

export const dynamic='force-dynamic';
type NearbyPlace={id:number;name:string;type:string;address:string;lat?:number;lon?:number;dietary:string[]};
type Tags=Record<string,string>;
const dietary=(tags:Tags)=>[tags['diet:halal']==='yes'?'halal':'',tags['diet:vegetarian']==='yes'?'vegetarian':''].filter(Boolean);

export async function GET(request:Request){
  const blocked=await enforceRateLimit(request,'nearby');if(blocked)return blocked;
  const location=australianCoordinates(request);
  if(!location)return NextResponse.json({error:'Select a valid Australian location.'},{status:400});
  const [lat,lon]=location,[areaLat,areaLon]=approximateSearchLocation(lat,lon);
  const query=`[out:json][timeout:8];(nwr(around:2500,${areaLat},${areaLon})["amenity"~"^(restaurant|cafe|fast_food)$"];nwr(around:2500,${areaLat},${areaLon})["shop"="supermarket"];);out center 50;`;
  try{
    const response=await fetch(OVERPASS_ENDPOINT,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8','User-Agent':NEARBY_AGENT},body:query,signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw new Error('Nearby service unavailable');
    const body=await readLimitedResponseJson(response);
    if(!Array.isArray(body.elements))throw new Error('Invalid nearby response');
    const places:NearbyPlace[]=body.elements.slice(0,50).flatMap((item:{id:number;lat?:number;lon?:number;center?:{lat:number;lon:number};tags?:Tags})=>{
      const tags=item?.tags||{},name=cleanProviderText(tags.name,150);if(!name)return [];
      const latitude=item.lat??item.center?.lat,longitude=item.lon??item.center?.lon;
      if(typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||distanceKm(lat,lon,latitude,longitude)>1.6)return [];
      return [{id:Number(item.id)||0,name,type:cleanProviderText(tags.cuisine||tags.shop||tags.amenity,100),address:[cleanProviderText(tags['addr:street'],100),cleanProviderText(tags['addr:suburb'],100)].filter(Boolean).join(', '),lat:latitude,lon:longitude,dietary:dietary(tags)}];
    });
    places.sort((a,b)=>distanceKm(lat,lon,a.lat!,a.lon!)-distanceKm(lat,lon,b.lat!,b.lon!));
    return NextResponse.json({places:places.slice(0,18),attribution:'© OpenStreetMap contributors'});
  }catch{
    // A small, user-initiated Photon query is a fallback when Overpass is down.
    // Its shared limiter also applies to place enrichment, across all instances.
    const photonBlocked=await enforceRateLimit(request,'photon');if(photonBlocked)return photonBlocked;
    try{
      const photon=photonNearbyUrl(areaLat,areaLon,2.5,['amenity:restaurant','amenity:cafe','amenity:fast_food','shop:supermarket'],50);
      const response=await fetch(photon,{headers:{'User-Agent':NEARBY_AGENT},signal:AbortSignal.timeout(7000),next:{revalidate:600}});
      if(!response.ok)throw new Error('Nearby service unavailable');
      const body=await readLimitedResponseJson(response);
      if(!Array.isArray(body.features))throw new Error('Invalid nearby response');
      const places:NearbyPlace[]=body.features.slice(0,50).flatMap((item:{properties?:Record<string,unknown>;geometry?:{coordinates?:unknown}},index:number)=>{
        const properties=item?.properties||{},coordinates=item?.geometry?.coordinates;
        const name=cleanProviderText(properties.name,150),kind=String(properties.osm_value);
        const allowed=(properties.osm_key==='amenity'&&['restaurant','cafe','fast_food'].includes(kind))||(properties.osm_key==='shop'&&kind==='supermarket');
        if(!allowed||!name||!Array.isArray(coordinates)||coordinates.length<2)return [];
        const [longitude,latitude]=coordinates;
        if(typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||distanceKm(lat,lon,latitude,longitude)>1.6)return [];
        const address=[properties.street,properties.district,properties.city].map(value=>cleanProviderText(value,100)).filter(Boolean).join(', ');
        return [{id:Number(properties.osm_id)||index,name,type:kind,address,lat:latitude,lon:longitude,dietary:[]}];
      });
      places.sort((a,b)=>distanceKm(lat,lon,a.lat!,a.lon!)-distanceKm(lat,lon,b.lat!,b.lon!));
      return NextResponse.json({places:places.slice(0,18),attribution:'© OpenStreetMap contributors',source:'Photon fallback'});
    }catch{return NextResponse.json({error:'Nearby places are unavailable. Connect to the internet and try again.'},{status:503});}
  }
}
