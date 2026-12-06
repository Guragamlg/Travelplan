import { NextResponse } from 'next/server';

type NearbyPlace = {id:number; name:string; type:string; address:string; lat?:number; lon?:number; dietary:string[]};
type Tags = Record<string,string>;
const dietary = (tags:Tags) => [tags['diet:halal'] === 'yes' ? 'halal' : '', tags['diet:vegetarian'] === 'yes' ? 'vegetarian' : ''].filter(Boolean);

export async function GET(request: Request) {
  const url = new URL(request.url), lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -45 || lat > -10 || lon < 110 || lon > 155) return NextResponse.json({error:'Select a valid Australian location.'},{status:400});
  const query = `[out:json][timeout:8];(nwr(around:1600,${lat},${lon})["amenity"~"^(restaurant|cafe|fast_food)$"];nwr(around:1600,${lat},${lon})["shop"="supermarket"];);out center 25;`;
  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', {method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:query,signal:AbortSignal.timeout(4000)});
    if (!response.ok) throw new Error('Nearby service unavailable');
    const body = await response.json();
    const places:NearbyPlace[] = (body.elements ?? []).filter((item:{tags?:{name?:string}}) => item.tags?.name).slice(0,18).map((item:{id:number;lat?:number;lon?:number;center?:{lat:number;lon:number};tags:Tags}) => ({ id:item.id, name:item.tags.name, type:item.tags.cuisine || item.tags.shop || item.tags.amenity, address:[item.tags['addr:street'],item.tags['addr:suburb']].filter(Boolean).join(', '), lat:item.lat ?? item.center?.lat, lon:item.lon ?? item.center?.lon, dietary:dietary(item.tags) }));
    return NextResponse.json({places, attribution:'© OpenStreetMap contributors'});
  } catch {
    // Overpass can be busy. A single bounded Nominatim search gives a smaller
    // restaurant-only list instead of leaving the family with no suggestions.
    try {
      const latSpan=0.017, lonSpan=latSpan / Math.cos(lat * Math.PI / 180);
      const nom = new URL('https://nominatim.openstreetmap.org/search');
      nom.search = new URLSearchParams({q:'restaurant',format:'jsonv2',countrycodes:'au',bounded:'1',limit:'18',extratags:'1',viewbox:[lon-lonSpan,lat+latSpan,lon+lonSpan,lat-latSpan].map(n=>n.toFixed(4)).join(',')}).toString();
      const response = await fetch(nom, {headers:{'User-Agent':'TheLongWayFamilyTrip/1.0 (travel planner)'},signal:AbortSignal.timeout(7000),next:{revalidate:600}});
      if (!response.ok) throw new Error('Nearby service unavailable');
      const body:unknown = await response.json();
      if (!Array.isArray(body)) throw new Error('Invalid nearby response');
      const places:NearbyPlace[] = body.flatMap((item:{place_id?:number;name?:string;display_name?:string;lat?:string;lon?:string;type?:string;extratags?:Tags},index:number) => {
        const latitude=Number(item.lat), longitude=Number(item.lon);
        if (!item.name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
        const tags=item.extratags || {};
        return [{id:Number(item.place_id) || index,name:item.name,type:tags.cuisine || item.type || 'restaurant',address:String(item.display_name || '').split(', ').slice(1,4).join(', '),lat:latitude,lon:longitude,dietary:dietary(tags)}];
      });
      return NextResponse.json({places, attribution:'© OpenStreetMap contributors', source:'Nominatim fallback'});
    } catch {
      return NextResponse.json({error:'Nearby places are unavailable. Connect to the internet and try again.'},{status:503});
    }
  }
}
