import { NextResponse } from 'next/server';
import { allowedMapPath, OPENFREEMAP } from '@/lib/map-resource';
import { acquireMapRequest } from '@/lib/map-throttle';
import { enforceRateLimit } from '@/lib/api-security';

export const dynamic='force-dynamic';
export async function GET(request:Request){
  const cap=request.headers.get('x-longway-offline')==='1'?500_000:4_000_000;
  const lease=acquireMapRequest(request);
  if(!lease.ok)return NextResponse.json({error:'Map service is busy. Please try again later.'},{status:429,headers:{'Retry-After':String(lease.retryAfter),'Cache-Control':'no-store'}});
  try{
    const blocked=await enforceRateLimit(request,'map-resource');if(blocked)return blocked;
    const path=new URL(request.url).searchParams.get('path');
    if(!path||!allowedMapPath(path))return NextResponse.json({error:'Unsupported map resource.'},{status:400});
    const upstream=new URL(decodeURIComponent(path),OPENFREEMAP);
    if(upstream.origin!==OPENFREEMAP)throw new Error('Bad host');
    const response=await fetch(upstream,{headers:{'User-Agent':'TheLongWayFamilyTrip/1.0 (+https://the-long-way-family-trip.vercel.app)'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(!response.ok||!response.body)return NextResponse.json({error:'Map resource unavailable.'},{status:502});
    const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>cap){await reader.cancel();return NextResponse.json({error:'Map resource exceeded the size limit.'},{status:413});}chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return new Response(bytes,{headers:{'Content-Type':response.headers.get('content-type')||'application/octet-stream','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});
  }catch{return NextResponse.json({error:'Map resource unavailable.'},{status:503});}
  finally{lease.release();}
}
