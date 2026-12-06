import { NextResponse } from 'next/server';
export async function GET(request: Request) {
  const url = new URL(request.url), lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -45 || lat > -10 || lon < 110 || lon > 155) return NextResponse.json({error:'Select a valid Australian location.'},{status:400});
  const query = `[out:json][timeout:15];(nwr(around:1600,${lat},${lon})["amenity"~"^(restaurant|cafe|fast_food)$"];nwr(around:1600,${lat},${lon})["shop"="supermarket"];);out center 25;`;
  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', {method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:query,signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw new Error('Nearby service unavailable');
    const body = await response.json();
    const places = (body.elements ?? []).filter((item:{tags?:{name?:string}}) => item.tags?.name).slice(0,18).map((item:{id:number;lat?:number;lon?:number;center?:{lat:number;lon:number};tags:Record<string,string>}) => ({ id:item.id, name:item.tags.name, type:item.tags.cuisine || item.tags.shop || item.tags.amenity, address:[item.tags['addr:street'],item.tags['addr:suburb']].filter(Boolean).join(', '), lat:item.lat ?? item.center?.lat, lon:item.lon ?? item.center?.lon, dietary:[item.tags['diet:halal'] === 'yes' ? 'halal' : '', item.tags['diet:vegetarian'] === 'yes' ? 'vegetarian' : ''].filter(Boolean) }));
    return NextResponse.json({places, attribution:'© OpenStreetMap contributors'});
  } catch { return NextResponse.json({error:'Nearby places are unavailable. Connect to the internet and try again.'},{status:503}); }
}
