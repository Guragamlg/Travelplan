import { NextResponse } from 'next/server';
import { australianCoordinates, cleanProviderText, enforceRateLimit, readLimitedResponseJson } from '@/lib/api-security';
import { distanceKm, type RadarPlace, type RadarType } from '@/lib/radar';

export const dynamic='force-dynamic';
const agent='TheLongWayFamilyTrip/1.0 (+https://the-long-way-family-trip.vercel.app)';
const types:RadarType[]=['fuel','parking','food'];
const text=(value:unknown,max=120)=>cleanProviderText(value,max);
const coordinates=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
export async function GET(request:Request){
  // Radar shares the existing distributed nearby budget; no change to KAIROS.
  const blocked=await enforceRateLimit(request,'nearby');if(blocked)return blocked;
  const location=australianCoordinates(request),url=new URL(request.url),type=url.searchParams.get('type') as RadarType;
  const filter=(url.searchParams.get('q')||'').trim().toLowerCase();
  if(!location||!types.includes(type)||filter.length>80||/[\u0000-\u001f\u007f]/.test(filter))return NextResponse.json({error:'Select an Australian location and a valid search type.'},{status:400});
  const [lat,lon]=location;
  const selector=type==='food'?'["amenity"~"^(restaurant|cafe|fast_food)$"]':`["amenity"="${type}"]`;
  const overpass=`[out:json][timeout:8];nwr(around:4000,${lat},${lon})${selector};out center 45;`;
  const matches=(p:RadarPlace)=>!filter||`${p.name} ${p.brand||''} ${p.address||''}`.toLowerCase().includes(filter);
  try{
    const response=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8','User-Agent':agent},body:overpass,signal:AbortSignal.timeout(6500)});
    if(!response.ok)throw new Error('Nearby service unavailable');
    const body=await readLimitedResponseJson(response);
    if(!Array.isArray(body.elements))throw new Error('Invalid response');
    const places:RadarPlace[]=body.elements.slice(0,45).flatMap((item:{id?:unknown;type?:unknown;lat?:unknown;lon?:unknown;center?:{lat?:unknown;lon?:unknown};tags?:Record<string,unknown>})=>{
      const tags=item?.tags||{},latitude=item.lat??item.center?.lat,longitude=item.lon??item.center?.lon;
      if(!coordinates(latitude)||!coordinates(longitude))return [];
      const distance=distanceKm(lat,lon,latitude,longitude);if(distance>5)return [];
      const name=text(tags.name)||text(tags.brand)||(type==='parking'?'Unnamed parking':'');if(!name)return [];
      const address=[text(tags['addr:housenumber'],20),text(tags['addr:street'],100),text(tags['addr:suburb'],80)].filter(Boolean).join(' ');
      const dietary=[tags['diet:halal']==='yes'?'halal':'',tags['diet:vegetarian']==='yes'?'vegetarian':''].filter(Boolean);
      const p:RadarPlace={id:`osm-${text(item.type,12)}-${String(item.id).replace(/[^0-9]/g,'').slice(0,20)}`,name,type,lat:latitude,lon:longitude,distanceKm:distance,
        ...(text(tags.brand)?{brand:text(tags.brand)}:{}),...(address?{address}:{}),...(text(tags.charge)?{charge:text(tags.charge)}:{}),
        ...(text(tags.maxheight,40)?{height:text(tags.maxheight,40)}:{}),...(text(tags.fee,30)?{fee:text(tags.fee,30)}:{}),...(dietary.length?{dietary}:{})};
      return matches(p)?[p]:[];
    });
    places.sort((a,b)=>a.distanceKm-b.distanceKm||a.name.localeCompare(b.name));
    return NextResponse.json({places:places.slice(0,20),source:'OpenStreetMap',attribution:'© OpenStreetMap contributors',pricesAvailable:false},{headers:{'Cache-Control':'no-store'}});
  }catch{
    const photonBlocked=await enforceRateLimit(request,'photon');if(photonBlocked)return photonBlocked;
    try{
      const span=0.04,lonSpan=span/Math.cos(lat*Math.PI/180);
      const photon=new URL('https://photon.komoot.io/api/');
      photon.search=new URLSearchParams({q:type==='fuel'?'petrol station':type==='parking'?'parking':'restaurant',lat:String(lat),lon:String(lon),bbox:[lon-lonSpan,lat-span,lon+lonSpan,lat+span].map(n=>n.toFixed(4)).join(','),limit:'25'}).toString();
      const response=await fetch(photon,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(7000),next:{revalidate:600}});
      if(!response.ok)throw new Error('Nearby service unavailable');
      const body=await readLimitedResponseJson(response);if(!Array.isArray(body.features))throw new Error('Invalid response');
      const allowed=type==='food'?['restaurant','cafe','fast_food']:[type];
      const places:RadarPlace[]=body.features.slice(0,25).flatMap((item:{properties?:Record<string,unknown>;geometry?:{coordinates?:unknown}},index:number)=>{
        const p=item.properties||{},point=item.geometry?.coordinates;if(!Array.isArray(point)||!coordinates(point[0])||!coordinates(point[1])||!allowed.includes(String(p.osm_value)))return [];
        const name=text(p.name)||text(p.brand)||(type==='parking'?'Unnamed parking':'');const distance=distanceKm(lat,lon,point[1],point[0]);if(!name||distance>5)return [];
        const address=[text(p.street),text(p.district),text(p.city)].filter(Boolean).join(', ');
        const place:RadarPlace={id:`photon-${text(p.osm_id,24)||index}`,name,type,lat:point[1],lon:point[0],distanceKm:distance,...(address?{address}:{})};
        return matches(place)?[place]:[];
      });
      places.sort((a,b)=>a.distanceKm-b.distanceKm||a.name.localeCompare(b.name));
      return NextResponse.json({places:places.slice(0,20),source:'Photon fallback',attribution:'© OpenStreetMap contributors',pricesAvailable:false},{headers:{'Cache-Control':'no-store'}});
    }catch{return NextResponse.json({error:'Nearby search is unavailable. Try again online or open a map.'},{status:503,headers:{'Cache-Control':'no-store'}});}
  }
}
