import { NextResponse } from 'next/server';
import { australianCoordinates, cleanProviderText, enforceRateLimit, readLimitedResponseJson } from '@/lib/api-security';

export const dynamic='force-dynamic';
type NearbyPlace={id:number;name:string;type:string;address:string;lat?:number;lon?:number;dietary:string[]};
type Tags=Record<string,string>;
const dietary=(tags:Tags)=>[tags['diet:halal']==='yes'?'halal':'',tags['diet:vegetarian']==='yes'?'vegetarian':''].filter(Boolean);
const agent='TheLongWayFamilyTrip/1.0 (+https://the-long-way-family-trip.vercel.app)';

export async function GET(request:Request){
  const blocked=await enforceRateLimit(request,'nearby');if(blocked)return blocked;
  const location=australianCoordinates(request);
  if(!location)return NextResponse.json({error:'Select a valid Australian location.'},{status:400});
  const [lat,lon]=location;
  const query=`[out:json][timeout:8];(nwr(around:1600,${lat},${lon})["amenity"~"^(restaurant|cafe|fast_food)$"];nwr(around:1600,${lat},${lon})["shop"="supermarket"];);out center 25;`;
  try{
    const response=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8','User-Agent':agent},body:query,signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw new Error('Nearby service unavailable');
    const body=await readLimitedResponseJson(response);
    if(!Array.isArray(body.elements))throw new Error('Invalid nearby response');
    const places:NearbyPlace[]=body.elements.slice(0,25).flatMap((item:{id:number;lat?:number;lon?:number;center?:{lat:number;lon:number};tags?:Tags})=>{
      const tags=item?.tags||{},name=cleanProviderText(tags.name,150);if(!name)return [];
      const latitude=item.lat??item.center?.lat,longitude=item.lon??item.center?.lon;
      return [{id:Number(item.id)||0,name,type:cleanProviderText(tags.cuisine||tags.shop||tags.amenity,100),address:[cleanProviderText(tags['addr:street'],100),cleanProviderText(tags['addr:suburb'],100)].filter(Boolean).join(', '),lat:typeof latitude==='number'&&Number.isFinite(latitude)?latitude:undefined,lon:typeof longitude==='number'&&Number.isFinite(longitude)?longitude:undefined,dietary:dietary(tags)}];
    }).slice(0,18);
    return NextResponse.json({places,attribution:'© OpenStreetMap contributors'});
  }catch{
    // A small, user-initiated Photon query is a fallback when Overpass is down.
    // Its shared limiter also applies to place enrichment, across all instances.
    const photonBlocked=await enforceRateLimit(request,'photon');if(photonBlocked)return photonBlocked;
    try{
      const latSpan=0.017,lonSpan=latSpan/Math.cos(lat*Math.PI/180);
      const photon=new URL('https://photon.komoot.io/api/');
      photon.search=new URLSearchParams({q:'restaurant',lat:String(lat),lon:String(lon),bbox:[lon-lonSpan,lat-latSpan,lon+lonSpan,lat+latSpan].map(n=>n.toFixed(4)).join(','),limit:'18'}).toString();
      const response=await fetch(photon,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(7000),next:{revalidate:600}});
      if(!response.ok)throw new Error('Nearby service unavailable');
      const body=await readLimitedResponseJson(response);
      if(!Array.isArray(body.features))throw new Error('Invalid nearby response');
      const places:NearbyPlace[]=body.features.slice(0,18).flatMap((item:{properties?:Record<string,unknown>;geometry?:{coordinates?:unknown}},index:number)=>{
        const properties=item?.properties||{},coordinates=item?.geometry?.coordinates;
        const name=cleanProviderText(properties.name,150);
        if(!name||!Array.isArray(coordinates)||coordinates.length<2)return [];
        const [longitude,latitude]=coordinates;
        if(typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude-lat)>latSpan||Math.abs(longitude-lon)>lonSpan)return [];
        const address=[properties.street,properties.district,properties.city].map(value=>cleanProviderText(value,100)).filter(Boolean).join(', ');
        return [{id:Number(properties.osm_id)||index,name,type:cleanProviderText(properties.osm_value,100)||'restaurant',address,lat:latitude,lon:longitude,dietary:[]}];
      });
      return NextResponse.json({places,attribution:'© OpenStreetMap contributors',source:'Photon fallback'});
    }catch{return NextResponse.json({error:'Nearby places are unavailable. Connect to the internet and try again.'},{status:503});}
  }
}
