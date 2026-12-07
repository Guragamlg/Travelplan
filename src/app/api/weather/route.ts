import { NextResponse } from 'next/server';
import { australianCoordinates, enforceRateLimit, readLimitedResponseJson } from '@/lib/api-security';
export const dynamic='force-dynamic';
export async function GET(request: Request) {
  const blocked=await enforceRateLimit(request,'weather');if(blocked)return blocked;
  const location=australianCoordinates(request);
  if(!location)return NextResponse.json({error:'Select a valid Australian location.'},{status:400});
  const [lat,lon]=location;
  try {
    const upstream = new URL('https://api.open-meteo.com/v1/forecast');
    upstream.search = new URLSearchParams({latitude:String(lat),longitude:String(lon),current:'temperature_2m,weather_code',daily:'uv_index_max',timezone:'auto',forecast_days:'1'}).toString();
    const response = await fetch(upstream, { next:{revalidate:900}, signal:AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Weather service unavailable');
    const body = await readLimitedResponseJson(response);
    return NextResponse.json({temperature:body.current?.temperature_2m, code:body.current?.weather_code, uv:body.daily?.uv_index_max?.[0], observedAt:body.current?.time, timezone:body.timezone});
  } catch { return NextResponse.json({error:'Live weather is unavailable. Try again when connected.'},{status:503}); }
}
