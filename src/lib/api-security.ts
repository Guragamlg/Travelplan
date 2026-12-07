import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { validRoomKey } from './room-key';

type Route = 'room'|'push'|'nearby'|'enrich-place'|'fx'|'weather'|'map-resource'|'photon'|'aggu';
type Limit = {windowMs:number;perClient:number;global:number};
// The SQL function is authoritative in production. Keep the development fallback
// in sync, but never present its per-process counters as distributed protection.
const limits:Record<Route,Limit>={
  room:{windowMs:600000,perClient:300,global:3000}, push:{windowMs:600000,perClient:30,global:90},
  nearby:{windowMs:60000,perClient:12,global:30}, 'enrich-place':{windowMs:60000,perClient:12,global:30},
  aggu:{windowMs:60000,perClient:12,global:30},
  fx:{windowMs:60000,perClient:60,global:300}, weather:{windowMs:60000,perClient:60,global:300},
  'map-resource':{windowMs:600000,perClient:4500,global:12000}, photon:{windowMs:1200,perClient:1,global:1},
};
export class ApiInputError extends Error { constructor(public status:number,message:string){super(message);} }
export function apiError(message:string,status:number,headers:HeadersInit={}){
  return Response.json({error:message},{status,headers:{'Cache-Control':'no-store',...Object.fromEntries(new Headers(headers))}});
}
export function publicSupabaseConfig(){
  const base=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!base||!publicKey)return null;
  try{
    const url=new URL(base);
    if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
    return {url,publicKey};
  }catch{return null;}
}
export function supabaseHeaders(publicKey:string){
  const headers=new Headers({'apikey':publicKey,'Content-Type':'application/json','Accept':'application/json'});
  if(!publicKey.startsWith('sb_publishable_'))headers.set('Authorization',`Bearer ${publicKey}`);
  return headers;
}
/** Only Vercel overwrites this header with the client address. Without that
 * trusted platform, use one shared bucket instead of trusting a spoofable IP. */
export function clientIdentity(request:Request){
  const value=process.env.VERCEL?(request.headers.get('x-vercel-forwarded-for')||'').split(',').at(-1)?.trim():'';
  return value&&isIP(value)?value:'shared';
}
type Bucket={hits:number;expires:number};
const local=new Map<string,Bucket>();
const localAgguHits=new Map<string,number[]>();
function localAgguLimit(client:string,now:number){
  const {windowMs,perClient,global}=limits.aggu;
  if(localAgguHits.size>5000)for(const [key,hits] of localAgguHits)if(!hits.some(time=>time>now-windowMs))localAgguHits.delete(key);
  const key=`client:${client}`;
  if(localAgguHits.size>=20000&&!localAgguHits.has(key))return 1;
  const individual=(localAgguHits.get(key)||[]).filter(time=>time>now-windowMs);
  const all=(localAgguHits.get('*')||[]).filter(time=>time>now-windowMs);
  localAgguHits.set(key,individual);localAgguHits.set('*',all);
  if(individual.length>=perClient)return Math.max(1,Math.ceil((individual[0]+windowMs-now)/1000));
  if(all.length>=global)return Math.max(1,Math.ceil((all[0]+windowMs-now)/1000));
  individual.push(now);all.push(now);return 0;
}
function localLimit(route:Route,client:string,now=Date.now()){
  if(route==='aggu')return localAgguLimit(client,now);
  const limit=limits[route];
  if(local.size>20000)for(const [key,bucket] of local)if(bucket.expires<now)local.delete(key);
  const get=(key:string)=>{let bucket=local.get(key);if(!bucket||bucket.expires<=now){bucket={hits:0,expires:now+limit.windowMs};local.set(key,bucket);}return bucket;};
  const clientBucket=`${route}:${client}`;
  if(local.size>=20000&&!local.has(clientBucket))return 1;
  const individual=get(clientBucket);
  if(individual.hits>=limit.perClient)return Math.max(1,Math.ceil((individual.expires-now)/1000));
  const all=get(`${route}:*`);
  if(all.hits>=limit.global)return Math.max(1,Math.ceil((all.expires-now)/1000));
  all.hits++;individual.hits++;return 0;
}
/** Only for isolated unit tests; this does not affect any distributed counters. */
export function resetDevelopmentLimits(){local.clear();localAgguHits.clear();}

/** PostgreSQL is authoritative across all production instances. Missing or
 * unavailable production configuration fails closed; local development uses a
 * documented in-memory fallback so the offline guide can still be exercised. */
export async function enforceRateLimit(request:Request,route:Route):Promise<Response|null>{
  const secret=process.env.TRIP_SERVER_SECRET,config=publicSupabaseConfig();
  const instanceRetry=localLimit(route,clientIdentity(request));
  if(instanceRetry)return apiError('Too many requests. Please try again shortly.',429,{'Retry-After':String(instanceRetry)});
  let retry=0;
  if(validRoomKey(secret)&&config){
    try{
      const client=createHmac('sha256',secret).update(`long-way-client-v1:${clientIdentity(request)}`).digest('hex');
      const url=new URL(route==='aggu'?'/rest/v1/rpc/aus_trip_consume_aggu_limit':'/rest/v1/rpc/aus_trip_consume_limit',config.url);
      const payload=route==='aggu'?{p_secret:secret,p_client:client}:{p_secret:secret,p_route:route,p_client:client};
      const response=await fetch(url,{method:'POST',headers:supabaseHeaders(config.publicKey),body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw new Error('Rate limit unavailable');
      const value:unknown=await response.json();
      if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>600)throw new Error('Invalid rate limit response');
      retry=value;
    }catch{return apiError('Service temporarily unavailable. Please try again.',503);}
  }else{
    if(process.env.VERCEL_ENV==='production'||process.env.TRIP_REQUIRE_DISTRIBUTED_LIMIT==='1')return apiError('Service temporarily unavailable. Please try again.',503);
    // No distributed limiter in development: the per-instance check above is the fallback.
  }
  return retry?apiError('Too many requests. Please try again shortly.',429,{'Retry-After':String(retry)}):null;
}

/** Stream and cap actual bytes, including chunked bodies and UTF-8, before JSON.parse. */
export async function readBoundedJson(request:Request,maxBytes:number):Promise<unknown>{
  const contentType=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if(contentType!=='application/json')throw new ApiInputError(415,'Use a JSON request.');
  const length=request.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw new ApiInputError(413,'Request too large.');
  if(!request.body)throw new ApiInputError(400,'Invalid JSON request.');
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw new ApiInputError(413,'Request too large.');}chunks.push(value);}
    const bytes=new Uint8Array(total);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch(error){if(error instanceof ApiInputError)throw error;throw new ApiInputError(400,'Invalid JSON request.');}
  finally{reader.releaseLock();}
}
export function australianCoordinates(request:Request):[number,number]|null{
  const query=new URL(request.url).searchParams;
  const values=[query.get('lat'),query.get('lon')];
  if(values.some(value=>value===null||value.length>18||!/^[-+]?\d{1,3}(?:\.\d{1,12})?$/.test(value)))return null;
  const [lat,lon]=values.map(Number);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-45&&lat<=-10&&lon>=110&&lon<=155?[lat,lon]:null;
}

/** Bound upstream JSON too, so an unexpected provider response cannot exhaust a function. */
export async function readLimitedResponseJson(response:Response,maxBytes=512_000):Promise<any>{
  const length=response.headers.get('content-length');
  if(length&&Number(length)>maxBytes)throw new Error('Provider response too large.');
  if(!response.body)throw new Error('Empty provider response.');
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw new Error('Provider response too large.');}chunks.push(value);}
    const bytes=new Uint8Array(total);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }finally{reader.releaseLock();}
}
export function cleanProviderText(value:unknown,max:number){
  return typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim().slice(0,max):'';
}
