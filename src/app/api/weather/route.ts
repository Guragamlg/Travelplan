import { NextResponse } from 'next/server';
export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get('lat')); const lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -45 || lat > -10 || lon < 110 || lon > 155) return NextResponse.json({ error:'Select a valid Australian location.' }, {status:400});
  try {
    const upstream = new URL('https://api.open-meteo.com/v1/forecast');
    upstream.search = new URLSearchParams({latitude:String(lat),longitude:String(lon),current:'temperature_2m,weather_code',daily:'uv_index_max',timezone:'auto',forecast_days:'1'}).toString();
    const response = await fetch(upstream, { next:{revalidate:900}, signal:AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Weather service unavailable');
    const body = await response.json();
    return NextResponse.json({temperature:body.current?.temperature_2m, code:body.current?.weather_code, uv:body.daily?.uv_index_max?.[0], observedAt:body.current?.time, timezone:body.timezone});
  } catch { return NextResponse.json({error:'Live weather is unavailable. Try again when connected.'},{status:503}); }
}
