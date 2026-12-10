// Temporary contact sheets for human visual review, not app assets.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const data=JSON.parse(await readFile('.photo-work/candidates.json','utf8'));
const groups=['base-3-3','plan2-14-pass','plan2-16-zoo','plan2-06-coffs'];
await mkdir('.photo-work/options',{recursive:true});
for(const group of groups){
  const files=[];
  for(let i=0;i<(data[group]?.candidates||[]).length;i++){
    const candidate=data[group].candidates[i];if(!candidate.url||!/^image\/(jpeg|png|webp)$/.test(candidate.mime))continue;
    const response=await fetch(candidate.url,{headers:{'User-Agent':'TheLongWayFamilyTrip/2.0 (photograph review; https://github.com/Guragamlg/Travelplan)'},signal:AbortSignal.timeout(45000)});
    if(!response.ok)throw new Error(`${group} ${i}: HTTP ${response.status}`);
    const path=`/tmp/photo-${group}-${i}.jpg`,result=spawnSync('convert',['-','-auto-orient','-thumbnail','320x210','-strip','-quality','70',path],{input:Buffer.from(await response.arrayBuffer())});
    if(result.status!==0)throw new Error(`${group} ${i}: convert failed: ${result.error||result.stderr}`);files.push({path,index:i});
  }
  const args=files.flatMap(file=>['-label',String(file.index),file.path]);
  const out=`.photo-work/options/${group}.jpg`;
  const montage=spawnSync('montage',[...args,'-font','DejaVu-Sans','-pointsize','14','-background','#f8f8f0','-fill','#15241c','-geometry','320x210+5+8','-tile','2x',out]);
  if(montage.status!==0)throw new Error(`Montage failed: ${group}`);
  console.log(`${out}: ${files.length} candidates`);
}
