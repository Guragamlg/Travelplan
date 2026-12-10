// Re-check the selected original files and any specified attribution text.
// Only public Commons filenames leave the runner; no family records are read.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
const picks=JSON.parse(await readFile('scripts/place-photo-selection.json','utf8'));
const plain=value=>String(value||'').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/\s+/g,' ').trim();
const findings=[];let checked=0;
for(let i=0;i<picks.length;i+=10){
  const group=picks.slice(i,i+10);const url=new URL('https://commons.wikimedia.org/w/api.php');
  url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',prop:'imageinfo',iiprop:'sha1|extmetadata',titles:group.map(p=>p.title).join('|')}).toString();
  let data;
  for(let attempt=0;attempt<4;attempt++)try{const response=await fetch(url,{headers:{'User-Agent':'TheLongWayFamilyTrip/2.0 (photo attribution verification; https://github.com/Guragamlg/Travelplan)'},signal:AbortSignal.timeout(30000)});if(!response.ok)throw new Error(`HTTP ${response.status}`);data=await response.json();break;}catch(error){if(attempt===3)throw error;await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));}
  const pages=data?.query?.pages||[];
  for(const pick of group){
    const page=pages.find(p=>p.title.replace(/_/g,' ')===pick.title.replace(/_/g,' ')),info=page?.imageinfo?.[0],m=info?.extmetadata||{};
    if(!info){findings.push({id:pick.id,error:'Missing original metadata'});continue;}
    checked++;
    const result={id:pick.id,title:pick.title,expectedCredit:pick.credit,artist:plain(m.Artist?.value),specifiedAttribution:plain(m.Attribution?.value),
      expectedLicense:pick.license,license:plain(m.LicenseShortName?.value),licenseUrl:plain(m.LicenseUrl?.value),restrictions:plain(m.Restrictions?.value),sha1Matches:info.sha1===pick.sha1};
    if(result.specifiedAttribution||result.expectedCredit!==result.artist||result.expectedLicense!==result.license||result.restrictions||!result.sha1Matches)findings.push(result);
  }
}
await mkdir('.photo-work/options',{recursive:true});
await writeFile('.photo-work/options/license-review.json',JSON.stringify({checked,total:picks.length,findings},null,2)+'\n');
console.log(`Checked ${checked}/${picks.length} originals; ${findings.length} fields need review.`);
