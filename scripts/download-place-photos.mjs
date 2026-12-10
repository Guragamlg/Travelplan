// Download reviewed, openly licensed Commons thumbnails for offline use.
// Local JPEGs are resized/converted copies; preserve creator, source and licence.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {validatePhotoSelection} from './photo-selection-validation.mjs';
const picks=JSON.parse(await readFile('scripts/place-photo-selection.json','utf8'));
validatePhotoSelection(picks);
const headers={'User-Agent':'TheLongWayFamilyTrip/2.0 (licensed offline photo verification; https://github.com/Guragamlg/Travelplan)'};
await mkdir('public/places',{recursive:true});await mkdir('src/data',{recursive:true});
const records={};let cursor=0;
let previous={};
try{const old=await readFile('src/data/placePhotos.ts','utf8');const match=old.match(/export const placePhotos:[^=]+ = ([\s\S]*);\s*$/);if(match)previous=JSON.parse(match[1]);}catch{/* First download. */}
function licenseLink(item){
  const match=item.license.match(/^CC BY(-SA)? ([\d.]+)$/i);
  if(match)return `https://creativecommons.org/licenses/by${match[1]?'-sa':''}/${match[2]}/`;
  if(item.license==='CC0')return 'https://creativecommons.org/publicdomain/zero/1.0/';
  return '';
}
function record(item,localSha256){
  return {stopName:item.stopName,url:item.url,localUrl:`/places/${item.id}.jpg`,source:item.source,credit:item.credit,license:item.license,licenseUrl:licenseLink(item),
    caption:item.caption,alt:item.alt,illustrative:item.illustrative,...(item.focus?{focus:item.focus}:{}),sha1:item.sha1,localSha256};
}
async function download(item){
  if(!/^[a-z0-9-]+$/.test(item.id)||!/^https:\/\/(?:thumb|upload)\.wikimedia\.org\//.test(item.url)||!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(item.source))throw new Error(`Unsafe entry: ${item.id}`);
  const old=previous[item.id];
  // Reuse identical, hash-checked bytes even when only a credit, caption or
  // display focus changes. Metadata is always regenerated from the selection.
  if(old&&old.sha1===item.sha1&&old.source===item.source){
    try{const bytes=await readFile(`public/places/${item.id}.jpg`);const hash=createHash('sha256').update(bytes).digest('hex');
      if(hash===old.localSha256){records[item.id]=record(item,hash);console.log(`${item.id}: retained hash-checked local file`);return;}
    }catch{/* Reacquire a missing file. */}
  }
  let buffer;
  for(let attempt=0;attempt<5;attempt++){
    try{
      const response=await fetch(item.url,{headers,signal:AbortSignal.timeout(45000)});
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      if(!/^image\//i.test(response.headers.get('content-type')||''))throw new Error('Not an image response');
      buffer=Buffer.from(await response.arrayBuffer());
      if(buffer.length<2000||buffer.length>15_000_000)throw new Error('Unexpected image size');
      break;
    }catch(error){if(attempt===4)throw new Error(`${item.id}: ${error.message}`);await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));}
  }
  const output=`public/places/${item.id}.jpg`;
  const convert=spawnSync('convert',['-','-auto-orient','-resize','960x720>','-strip','-quality','80',output],{input:buffer,maxBuffer:16_000_000});
  if(convert.status!==0)throw new Error(`${item.id}: image conversion failed: ${convert.stderr}`);
  const bytes=await readFile(output);
  if(bytes.length<2000||bytes[0]!==0xff||bytes[1]!==0xd8)throw new Error(`${item.id}: invalid JPEG`);
  records[item.id]=record(item,createHash('sha256').update(bytes).digest('hex'));
  console.log(`${item.id}: ${bytes.length} bytes, verified ${item.source}`);
}
async function worker(){for(;;){const i=cursor++;if(i>=picks.length)return;await download(picks[i]);await new Promise(resolve=>setTimeout(resolve,100));}}
await Promise.all(Array.from({length:2},worker));
// Hash-checked local bytes must also be unique except for documented aliases.
const localHashes=new Map();
for(const item of picks.filter(item=>!item.aliasOf)){
  const hash=records[item.id].localSha256;
  if(localHashes.has(hash))throw new Error(`Undocumented duplicate local image: ${item.id}`);
  localHashes.set(hash,item.id);
}
for(const item of picks.filter(item=>item.aliasOf)){
  if(records[item.id].localSha256!==records[item.aliasOf].localSha256)throw new Error(`Alias bytes differ: ${item.id}`);
}
const ordered=Object.fromEntries(picks.map(item=>[item.id,records[item.id]]));
const file=`// Generated from reviewed Wikimedia Commons files by scripts/download-place-photos.mjs.\n// Resized JPEGs are bundled for offline use; see each linked source/licence.\nexport type PlacePhotoInfo = { stopName:string; url:string; localUrl:string; source:string; credit:string; license:string; licenseUrl:string; caption:string; alt:string; illustrative:boolean; focus?:string; sha1:string; localSha256:string };\nexport const placePhotos: Record<string,PlacePhotoInfo> = ${JSON.stringify(ordered,null,2)};\n`;
await writeFile('src/data/placePhotos.ts',file);
const urls=picks.map(item=>`/places/${item.id}.jpg`);
await writeFile('public/places/manifest.js',`// Generated with the stop photo registry.\nconst PLACE_PHOTOS = ${JSON.stringify(urls)};\n`);
console.log(`Verified and bundled ${picks.length} attributed stop assets (including explicit reviewed aliases).`);
