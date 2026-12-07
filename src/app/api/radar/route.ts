import { NextResponse } from 'next/server';
import { australianCoordinates, cleanProviderText, enforceRateLimit, readLimitedResponseJson } from '@/lib/api-security';
import { approximateSearchLocation, distanceKm, type RadarPlace, type RadarType } from '@/lib/radar';
import { NEARBY_AGENT, OVERPASS_ENDPOINT, photonNearbyUrl } from '@/lib/nearby-providers';

export const dynamic='force-dynamic';
const types:RadarType[]=['fuel','parking','food'];
const text=(value:unknown,max=120)=>cleanProviderText(value,max);
const coordinates=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
export async function GET(request:Request){
  // Radar shares the existing distributed nearby budget; no change to KAIROS.
  const blocked=await enforceRateLimit(request,'nearby');if(blocked)return blocked;
  const location=australianCoordinates(request),url=new URL(request.url),type=url.searchParams.get('type') as RadarType;
  const filter=(url.searchParams.get('q')||'').trim().toLowerCase();
  if(!location||!types.includes(type)||filter.length>80||/[\u0000-\u001f\u007f]/.test(filter))return NextResponse.json({error:'Select an Australian location and a valid search type.'},{status:400});
  const [lat,lon]=location,[areaLat,areaLon]=approximateSearchLocation(lat,lon);
  const selector=type==='food'?'["amenity"~"^(restaurant|cafe|fast_food)$"]':`["amenity"="${type}"]`;
  // The extra kilometre covers the rounded search centre; filter using the
  // app's requested centre below and never send a name/brand filter upstream.
  const overpass=`[out:json][timeout:8];nwr(around:6000,${areaLat},${areaLon})${selector};out center 80;`;
  const matches=(p:RadarPlace)=>!filter||`${p.name} ${p.brand||''} ${p.address||''}`.toLowerCase().includes(filter);
  try{
    const response=await fetch(OVERPASS_ENDPOINT,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8','User-Agent':NEARBY_AGENT},body:overpass,signal:AbortSignal.timeout(6500)});
    if(!response.ok)throw new Error('Nearby service unavailable');
    const body=await readLimitedResponseJson(response);
    if(!Array.isArray(body.elements))throw new Error('Invalid response');
    const places:RadarPlace[]=body.elements.slice(0,80).flatMap((item:{id?:unknown;type?:unknown;lat?:unknown;lon?:unknown;center?:{lat?:unknown;lon?:unknown};tags?:Record<string,unknown>})=>{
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
      // Photon forward search matches names, not categories: searching for the
      // words "petrol station" misses stations named BP or Shell. Reverse search
      // with OSM tag filters finds nearby places regardless of their name.
      const allowed=type==='food'?['restaurant','cafe','fast_food']:[type];
      const photon=photonNearbyUrl(areaLat,areaLon,6,allowed.map(value=>`amenity:${value}`),50);
      const response=await fetch(photon,{headers:{'User-Agent':NEARBY_AGENT},signal:AbortSignal.timeout(7000),next:{revalidate:600}});
      if(!response.ok)throw new Error('Nearby service unavailable');
      const body=await readLimitedResponseJson(response);if(!Array.isArray(body.features))throw new Error('Invalid response');
      const places:RadarPlace[]=body.features.slice(0,50).flatMap((item:{properties?:Record<string,unknown>;geometry?:{coordinates?:unknown}},index:number)=>{
        const p=item?.properties||{},point=item?.geometry?.coordinates;
        if(!Array.isArray(point)||!coordinates(point[0])||!coordinates(point[1])||p.osm_key!=='amenity'||!allowed.includes(String(p.osm_value)))return [];
        const name=text(p.name)||text(p.brand)||(type==='parking'?'Unnamed parking':'');const distance=distanceKm(lat,lon,point[1],point[0]);if(!name||distance>5)return [];
        const street=[text(p.housenumber,20),text(p.street)].filter(Boolean).join(' ');
        const address=[street,text(p.district),text(p.city)].filter(Boolean).join(', ');
        const osmId=typeof p.osm_id==='number'&&Number.isSafeInteger(p.osm_id)&&p.osm_id>0?String(p.osm_id):typeof p.osm_id==='string'&&/^\d{1,20}$/.test(p.osm_id)?p.osm_id:String(index);
        const osmType=typeof p.osm_type==='string'&&/^[NWR]$/i.test(p.osm_type)?p.osm_type.toUpperCase():'item';
        const place:RadarPlace={id:`photon-${osmType}-${osmId}`,name,type,lat:point[1],lon:point[0],distanceKm:distance,...(address?{address}:{})};
        return matches(place)?[place]:[];
      });
      places.sort((a,b)=>a.distanceKm-b.distanceKm||a.name.localeCompare(b.name));
      return NextResponse.json({places:places.slice(0,20),source:'Photon fallback',attribution:'© OpenStreetMap contributors',pricesAvailable:false},{headers:{'Cache-Control':'no-store'}});
    }catch{return NextResponse.json({error:'Nearby search is unavailable. Try again online or open a map.'},{status:503,headers:{'Cache-Control':'no-store'}});}
  }
}
