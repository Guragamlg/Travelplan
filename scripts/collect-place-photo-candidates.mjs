// Audit-only Wikimedia Commons metadata collection. No family records, room keys,
// private addresses or search logs leave the repository. Candidates still need
// individual subject and licence review before use.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
const queries=JSON.parse(await readFile('scripts/place-photo-queries.json','utf8'));
const headers={'User-Agent':'TheLongWayFamilyTrip/2.0 (attributed photo research; https://github.com/Guragamlg/Travelplan)'};
const plain=value=>String(value||'').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/\s+/g,' ').trim();
async function request(url){
  for(let attempt=0;attempt<4;attempt++){
    try{
      const response=await fetch(url,{headers,signal:AbortSignal.timeout(30000)});
      if(response.ok)return await response.json();
      if(![429,502,503,504].includes(response.status))throw new Error(`HTTP ${response.status}`);
    }catch(error){if(attempt===3)throw error;}
    await new Promise(resolve=>setTimeout(resolve,1500*(attempt+1)));
  }
  throw new Error('Wikimedia unavailable');
}
async function search(q){
  const url=new URL('https://commons.wikimedia.org/w/api.php');
  url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',gsrnamespace:'6',gsrlimit:'10',gsrsearch:q.query,prop:'imageinfo',iiprop:'url|size|mime|sha1|extmetadata',iiurlwidth:'900'}).toString();
  const data=await request(url);
  const pages=(data.query?.pages||[]).sort((a,b)=>a.index-b.index);
  return pages.map(page=>{
    const i=page.imageinfo?.[0],m=i?.extmetadata||{};
    if(!i)return null;
    return {title:page.title,pageid:page.pageid,description:plain(m.ImageDescription?.value),categories:plain(m.Categories?.value),width:i.width,height:i.height,mime:i.mime,sha1:i.sha1,url:i.thumburl?.split('?')[0],original:i.url?.split('?')[0],source:i.descriptionurl,artist:plain(m.Artist?.value),license:plain(m.LicenseShortName?.value),licenseUrl:m.LicenseUrl?.value||'',restrictions:plain(m.Restrictions?.value)};
  }).filter(Boolean);
}
let previous={};try{previous=JSON.parse(await readFile('.photo-work/candidates.json','utf8'));}catch{}
const output=Object.fromEntries(queries.filter(q=>previous[q.id]?.query===q.query&&!previous[q.id]?.error).map(q=>[q.id,previous[q.id]]));
const pending=queries.filter(q=>!output[q.id]);let cursor=0;
async function worker(){for(;;){const index=cursor++;if(index>=pending.length)return;const q=pending[index];try{output[q.id]={...q,candidates:await search(q)};console.log(`${index+1}/${queries.length}: ${q.id}: ${output[q.id].candidates.length}`);}catch(error){console.error(`${q.id}: ${error}`);output[q.id]={...q,candidates:[],error:String(error)};}await new Promise(resolve=>setTimeout(resolve,200));}}
await Promise.all(Array.from({length:3},worker));
await mkdir('.photo-work',{recursive:true});await writeFile('.photo-work/candidates.json',JSON.stringify(Object.fromEntries(queries.map(q=>[q.id,output[q.id]])),null,2)+'\n');
if(Object.values(output).some(value=>value.error))throw new Error('One or more Commons searches failed.');
