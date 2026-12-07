import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

type Limits={windowMs:number;perClient:number;global:number;parallel:number;maxClients:number};
/** Best-effort per-instance protection only. Vercel scales instances independently:
 * deploy a shared rate limiter or WAF as well; this is not an aggregate guarantee. */
export function createMapLimiter(limits:Limits){
  let windowStart=0,total=0,active=0;const clients=new Map<string,number>();
  return {
    acquire(client:string,now=Date.now()){
      if(now-windowStart>=limits.windowMs||now<windowStart){windowStart=now;total=0;clients.clear();}
      const count=clients.get(client)||0;
      const retryAfter=Math.max(1,Math.ceil((windowStart+limits.windowMs-now)/1000));
      if(active>=limits.parallel||total>=limits.global||count>=limits.perClient||(!clients.has(client)&&clients.size>=limits.maxClients))return {ok:false,retryAfter,release:()=>{}};
      clients.set(client,count+1);total++;active++;
      let released=false;
      return {ok:true,retryAfter:0,release:()=>{if(!released){released=true;active=Math.max(0,active-1);}}};
    },
  };
}
const instanceSalt=randomBytes(16);
const limiter=createMapLimiter({windowMs:10*60_000,perClient:4500,global:12000,parallel:32,maxClients:512});
export function acquireMapRequest(request:Request){
  // Vercel supplies this header. Outside Vercel we cannot trust forwarded IPs,
  // so all traffic shares one conservative bucket rather than accepting spoofed IPs.
  const forwarded=process.env.VERCEL?(request.headers.get('x-vercel-forwarded-for')||'').split(',').at(-1)?.trim():'';
  const ip=forwarded&&isIP(forwarded)?forwarded:'shared';
  const client=createHash('sha256').update(instanceSalt).update(ip).digest('hex');
  return limiter.acquire(client);
}
