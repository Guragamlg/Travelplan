// Both providers are best-effort public services. Only use them for explicit,
// bounded user searches; the routes share distributed request limits.
export const OVERPASS_ENDPOINT='https://overpass.private.coffee/api/interpreter';
export const NEARBY_AGENT='TheLongWayFamilyTrip/1.0 (+https://the-long-way-family-trip.vercel.app)';

export function photonNearbyUrl(lat:number,lon:number,radius:number,tags:string[],limit:number){
  const url=new URL('https://photon.komoot.io/reverse');
  url.search=new URLSearchParams({lat:String(lat),lon:String(lon),radius:String(radius),limit:String(limit)}).toString();
  for(const tag of tags)url.searchParams.append('osm_tag',tag);
  return url;
}
