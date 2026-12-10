import { NextResponse } from 'next/server';
import { cleanProviderText, enforceRateLimit, readLimitedResponseJson } from '@/lib/api-security';
import { isAustralianPoint } from '@/lib/australian-coordinates';
import { privatePlaceLookup } from '@/lib/logistics-privacy';

export const dynamic='force-dynamic';
function safeUrl(value:unknown,hosts:string[]):string|null{
  if(typeof value!=='string'||value.length>1000)return null;
  try{const url=new URL(value);return url.protocol==='https:'&&hosts.includes(url.hostname)&&!url.username&&!url.password&&!url.port&&!url.hash?url.href:null;}catch{return null;}
}
function plain(value:unknown):string{
  if(typeof value!=='string')return '';
  return value.replace(/<[^>]*>/g,'').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(match,entity:string)=>{
    const named:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
    if(entity[0]!=='#')return named[entity.toLowerCase()]||match;
    const n=entity[1]?.toLowerCase()==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);
    return Number.isFinite(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):'';
  }).replace(/\s+/g,' ').trim();
}
export async function GET(request:Request){
  const blocked=await enforceRateLimit(request,'enrich-place');if(blocked)return blocked;
  const term=new URL(request.url).searchParams.get('q')?.trim()??'';
  if(term.length<2||term.length>100||/[\u0000-\u001f\u007f]/.test(term))return NextResponse.json({error:'Enter a place name between 2 and 100 characters.'},{status:400});
  if(privatePlaceLookup(term))return NextResponse.json({error:'Private or accommodation details cannot be sent to place search.'},{status:400});
  const photonBlocked=await enforceRateLimit(request,'photon');if(photonBlocked)return photonBlocked;
  try{
    const photon=new URL('https://photon.komoot.io/api/');
    photon.search=new URLSearchParams({q:term,limit:'1',bbox:'112,-44,154,-10'}).toString();
    const wiki=new URL('https://en.wikipedia.org/w/api.php');
    wiki.search=new URLSearchParams({action:'query',generator:'search',gsrsearch:term,gsrlimit:'1',prop:'pageimages|description',piprop:'thumbnail|name',pithumbsize:'640',format:'json',formatversion:'2'}).toString();
    const headers={'User-Agent':'TheLongWayFamilyTrip/1.0 (+https://the-long-way-family-trip.vercel.app)'};
    const [geoResult,wikiResult]=await Promise.allSettled([
      fetch(photon,{headers,signal:AbortSignal.timeout(7000),next:{revalidate:3600}}).then(r=>r.ok?readLimitedResponseJson(r):null),
      fetch(wiki,{headers,signal:AbortSignal.timeout(7000),next:{revalidate:3600}}).then(r=>r.ok?readLimitedResponseJson(r):null),
    ]);
    const geo=geoResult.status==='fulfilled'?geoResult.value?.features?.[0]:null;
    const page=wikiResult.status==='fulfilled'?wikiResult.value?.query?.pages?.[0]:null;
    if(!geo&&!page)return NextResponse.json({error:'No matching place was found.'},{status:404});
    let photo:{url:string;credit:string;license:string;source:string}|null=null;
    const thumbnail=safeUrl(page?.thumbnail?.source,['upload.wikimedia.org','thumb.wikimedia.org']);
    if(thumbnail&&typeof page?.pageimage==='string'&&page.pageimage.length<300){
      try{
        const infoUrl=new URL('https://en.wikipedia.org/w/api.php');
        infoUrl.search=new URLSearchParams({action:'query',titles:`File:${page.pageimage}`,prop:'imageinfo',iiprop:'url|extmetadata',format:'json',formatversion:'2'}).toString();
        const response=await fetch(infoUrl,{headers,signal:AbortSignal.timeout(7000),next:{revalidate:3600}});
        const info=response.ok?(await readLimitedResponseJson(response))?.query?.pages?.[0]?.imageinfo?.[0]:null;
        const source=safeUrl(info?.descriptionurl,['commons.wikimedia.org','en.wikipedia.org']);
        const license=cleanProviderText(plain(info?.extmetadata?.LicenseShortName?.value),100);
        const credit=cleanProviderText(plain(info?.extmetadata?.Artist?.value)||'Unknown author',300);
        if(source&&license&&/\/wiki\/File:/i.test(new URL(source).pathname))photo={url:thumbnail,credit,license,source};
      }catch{/* A place can still be added without an attributed photo. */}
    }
    const coordinates=geo?.geometry?.coordinates;
    const longitude=Array.isArray(coordinates)?coordinates[0]:null,latitude=Array.isArray(coordinates)?coordinates[1]:null;
    return NextResponse.json({
      name:cleanProviderText(geo?.properties?.name||page?.title||term,100),
      description:cleanProviderText(page?.description||'',500),
      latitude:isAustralianPoint(latitude,longitude)?latitude:null,
      longitude:isAustralianPoint(latitude,longitude)?longitude:null,
      photo,source:'OpenStreetMap / Photon / Wikipedia',
    });
  }catch{return NextResponse.json({error:'Place lookup is unavailable. You can still add a stop manually.'},{status:503});}
}
