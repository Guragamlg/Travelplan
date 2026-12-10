/** The original 75 Commons images are unique. New stops may deliberately use
 * an explicitly reviewed alias, but accidental/undocumented duplicate originals
 * (by original SHA-1 or Commons file identity) must never enter the registry. */
const sourceKey=value=>{
  try{return decodeURIComponent(new URL(value).pathname).replace(/_/g,' ').normalize('NFC').toLowerCase();}
  catch{return '';}
};
export function validatePhotoSelection(picks){
  if(!Array.isArray(picks)||!picks.length)throw new Error('Expected a non-empty photo selection.');
  const byId=new Map();
  for(const item of picks){
    if(!item||typeof item.id!=='string'||!item.id||byId.has(item.id))throw new Error('Expected unique stop IDs.');
    if(!/^[a-f0-9]{40}$/i.test(item.sha1||'')||!sourceKey(item.source))throw new Error(`Invalid source identity: ${item.id}`);
    byId.set(item.id,item);
  }
  const hashes=new Map(),sources=new Map();
  for(const item of picks.filter(item=>!item.aliasOf)){
    const sha=item.sha1.toLowerCase(),source=sourceKey(item.source);
    if(hashes.has(sha)||sources.has(source))throw new Error(`Undocumented duplicate original: ${item.id}`);
    hashes.set(sha,item.id);sources.set(source,item.id);
  }
  for(const item of picks.filter(item=>item.aliasOf)){
    const original=byId.get(item.aliasOf);
    if(!original||original.aliasOf||item.id===original.id||
      item.sha1.toLowerCase()!==original.sha1.toLowerCase()||sourceKey(item.source)!==sourceKey(original.source)||
      item.url!==original.url||item.credit!==original.credit||item.license!==original.license||
      hashes.get(item.sha1.toLowerCase())!==original.id||sources.get(sourceKey(item.source))!==original.id){
      throw new Error(`Invalid reviewed alias: ${item.id}`);
    }
  }
}
