import {apiError, ApiInputError, cleanProviderText, enforceRateLimit, readBoundedJson, readLimitedResponseJson} from '@/lib/api-security';
import {photoIsExcluded, photoIdentityKeys} from '@/lib/photo-identity';
import {privatePlaceLookup} from '@/lib/logistics-privacy';

export const runtime='nodejs';
// Cache candidate *lists*, never a selected result: every request applies its own
// exclusion set after the cache lookup. Do not cache private request bodies at CDN.
type Candidate={url:string;source:string;credit:string;license:string;licenseUrl:string;sha1:string;alt:string;caption:string};
const cache=new Map<string,{until:number;items:Candidate[]}>();
const ttl=12*60*60*1000, maxEntries=100;
const generic=new Set(['a','the','and','or','at','of','in','to','for','australia','queensland','south','new','wales','qld','nsw','beach','park','world','city','national','centre','center','station','shopping']);
const words=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean);
const text=(value:unknown,max:number)=>cleanProviderText(typeof value==='string'?value.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/\s+/g,' '):'',max);
function safeUrl(value:unknown,hosts:string[],filePage=false):string{
  if(typeof value!=='string'||value.length>1000)return '';
  try{const url=new URL(value);return url.protocol==='https:'&&hosts.includes(url.hostname)&&!url.username&&!url.password&&!url.port&&!url.hash&&(!filePage||/^\/wiki\/File:/i.test(url.pathname))?url.href:'';}catch{return '';}
}
function matches(place:string,location:string,title:string,description:string){
  const tokens=words(place).filter(word=>!generic.has(word)&&word.length>=3);
  // Reject vague requests such as "the park" instead of guessing a photograph.
  if(!tokens.length)return false;
  const titleWords=new Set(words(title)),allWords=new Set([...titleWords,...words(description)]);
  if(!tokens.every(token=>allWords.has(token))||!tokens.some(token=>titleWords.has(token)))return false;
  const areas=words(location).filter(word=>word.length>=4&&!generic.has(word));
  // Names can be repeated in different cities. When an area was supplied,
  // only suggest a candidate whose own metadata contains that context.
  return !areas.length||areas.some(area=>allWords.has(area));
}
async function candidates(place:string,location:string):Promise<Candidate[]>{
  const key=`${place.toLowerCase()}\n${location.toLowerCase()}`,now=Date.now(),hit=cache.get(key);
  if(hit&&hit.until>now)return hit.items;
  const api=new URL('https://commons.wikimedia.org/w/api.php');
  api.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',gsrnamespace:'6',gsrlimit:'20',gsrsearch:place,prop:'imageinfo',iiprop:'url|size|mime|sha1|extmetadata',iiurlwidth:'900'}).toString();
  const response=await fetch(api,{headers:{'User-Agent':'TheLongWayFamilyTrip/2.0 (place photo suggestions; https://github.com/Guragamlg/Travelplan)'},signal:AbortSignal.timeout(10000),cache:'no-store'});
  if(!response.ok)throw new Error('Wikimedia is unavailable.');
  const json=await readLimitedResponseJson(response,1_500_000),pages=Array.isArray(json?.query?.pages)?json.query.pages:[];
  const result:Candidate[]=[];
  for(const page of pages.sort((a:any,b:any)=>(a.index||0)-(b.index||0))){
    const info=page?.imageinfo?.[0],meta=info?.extmetadata||{};
    const title=text(page?.title,250).replace(/^File:/,'');
    const description=text(meta.ImageDescription?.value,1500),artist=text(meta.Artist?.value,300),credit=text(meta.Attribution?.value,300)||artist,license=text(meta.LicenseShortName?.value,100);
    const url=safeUrl(info?.thumburl||info?.url,['upload.wikimedia.org','thumb.wikimedia.org']);
    const source=safeUrl(info?.descriptionurl,['commons.wikimedia.org','en.wikipedia.org'],true);
    const licenseUrl=safeUrl(meta.LicenseUrl?.value,['creativecommons.org']);
    const sha1=typeof info?.sha1==='string'&&/^[a-f\d]{40}$/i.test(info.sha1)?info.sha1.toLowerCase():'';
    // Never return unknown authors, restrictive or unlicensed files, SVGs, or a
    // search result that doesn't actually identify the requested place.
    if(!url||!source||!artist||/\b(?:unknown|anonymous|uncredited)\b/i.test(artist)||!credit||/\b(?:unknown|anonymous|uncredited)\b/i.test(credit)||!license||!sha1||!/^image\/(jpeg|png|webp)$/i.test(info?.mime||'')||info.width<400||
      !(/^(CC BY(?:-SA)? [234]\.[05](?: [a-z]+)?|CC0|Public domain)$/i.test(license))||
      (license.startsWith('CC BY')&&!licenseUrl)||text(meta.Restrictions?.value,200)||!matches(place,location,title,description))continue;
    const candidate={url,source,credit,license,licenseUrl,sha1,alt:`${title} — suggested photo for ${place}`.slice(0,250),caption:`${title} · verify this match`.slice(0,250)};
    if(photoIdentityKeys(candidate).length)result.push(candidate);
  }
  if(cache.size>=maxEntries)cache.delete(cache.keys().next().value!);
  cache.set(key,{until:now+ttl,items:result});return result;
}
export async function POST(request:Request){
  try{
    const raw=await readBoundedJson(request,100_000);
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new ApiInputError(400,'Provide a place and exclusion list.');
    const body=raw as Record<string,unknown>;
    const place=typeof body.place==='string'?body.place.trim():'';
    const location=typeof body.location==='string'?body.location.trim():'';
    if(place.length<2||place.length>100||location.length>100||/[\u0000-\u001f\u007f]/.test(place+location)||
      !Array.isArray(body.exclude)||body.exclude.length>400||body.exclude.some(key=>typeof key!=='string'||key.length>1100||!(/^(file:|sha1:)/.test(key))))throw new ApiInputError(400,'Invalid place or exclusion list.');
    if(privatePlaceLookup(place,location))throw new ApiInputError(400,'Private or accommodation details cannot be sent to photo search.');
    // Reuse the existing distributed lookup quota; no new database object or KAIROS table.
    const limit=await enforceRateLimit(request,'enrich-place');if(limit)return limit;
    const excluded=new Set(body.exclude as string[]),items=await candidates(place,location);
    const photo=items.find(item=>!photoIsExcluded(item,excluded))||null;
    return Response.json({photo},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    if(error instanceof ApiInputError)return apiError(error.message,error.status);
    return apiError('Photo lookup is unavailable. Add the stop without a photo or try again later.',503);
  }
}
