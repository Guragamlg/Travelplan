import { NextResponse } from 'next/server';
import { enforceRateLimit, readLimitedResponseJson } from '@/lib/api-security';
export const dynamic='force-dynamic';

// Community-maintained, daily indicative rates. The project publishes the dataset
// under CC0 and recommends a mirror if its primary CDN is unavailable.
const sources=[
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/aud.json',
  'https://latest.currency-api.pages.dev/v1/currencies/aud.json',
];

export async function GET(request:Request) {
  const blocked=await enforceRateLimit(request,'fx');if(blocked)return blocked;
  for(const url of sources){
    try {
      const response=await fetch(url,{next:{revalidate:3600},signal:AbortSignal.timeout(4000)});
      if(!response.ok)continue;
      const body=await readLimitedResponseJson(response);
      const date=body.date,rate=body.aud?.aed;
      if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
        !Number.isFinite(Date.parse(`${date}T00:00:00Z`))||new Date(`${date}T00:00:00Z`).toISOString().slice(0,10)!==date||
        typeof rate!=='number'||!Number.isFinite(rate)||rate<=0||rate>=100)continue;
      return NextResponse.json({rate,date,source:'Fawaz Ahmed exchange-api',fallback:false,note:'Daily indicative rate; bank and card rates may differ.'});
    } catch { /* Try the independent mirror. */ }
  }
  return NextResponse.json({error:'Daily exchange rate unavailable.'},{status:503});
}
