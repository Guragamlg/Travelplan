import { OPENFREEMAP, proxyMapUrl } from './map-resource';
export type Bounds=[number,number,number,number]; // west, south, east, north
export type MapRegion={id:string;name:string;bounds:Bounds};
export const mapRegions:MapRegion[]=[
  {id:'brisbane',name:'Ipswich & Brisbane',bounds:[152.55,-27.83,153.20,-27.25]},
  {id:'gold-coast',name:'Gold Coast & hinterland',bounds:[153.15,-28.33,153.58,-27.75]},
  {id:'sunshine-coast',name:'Sunshine Coast & Australia Zoo',bounds:[152.82,-26.98,153.18,-26.55]},
  {id:'moreton-island',name:'Moreton Island',bounds:[153.26,-27.32,153.53,-26.92]},
  {id:'stradbroke-island',name:'North Stradbroke Island',bounds:[153.22,-27.76,153.59,-27.38]},
  {id:'byron',name:'Byron Bay & Ballina',bounds:[153.30,-28.95,153.68,-28.45]},
  {id:'coffs',name:'Coffs Harbour',bounds:[152.88,-30.50,153.28,-30.12]},
  {id:'south-west-rocks',name:'South West Rocks & Kempsey',bounds:[152.70,-31.18,153.13,-30.78]},
  {id:'port-macquarie',name:'Port Macquarie',bounds:[152.70,-31.63,153.05,-31.28]},
  {id:'sydney',name:'Sydney Harbour',bounds:[150.92,-34.04,151.35,-33.67]},
  {id:'blue-mountains',name:'Blue Mountains',bounds:[150.20,-33.85,150.52,-33.62]},
  {id:'forster',name:'Forster, Tuncurry & Taree',bounds:[152.32,-32.38,152.66,-31.82]},
  {id:'central-coast',name:'Central Coast',bounds:[151.15,-33.65,151.57,-33.15]},
  {id:'port-stephens',name:'Port Stephens',bounds:[151.90,-32.86,152.29,-32.60]},
  {id:'yamba',name:'Yamba',bounds:[153.15,-29.58,153.48,-29.28]},
];
const TEMP_PREFIX='long-way-map-temp-',REGION_PREFIX='long-way-map-region-',MANIFEST='/__long-way-offline-map__';
const LIMIT=49_000_000,MAX_RESOURCE=500_000,MAX_TILES=3000;
export type SavedMap={id:string;name:string;bounds:Bounds;tiles:number;bytes:number;savedAt:string;cacheName:string};
export function tileNumbers(bounds:Bounds,z:number){
  const [west,south,east,north]=bounds,n=2**z;
  const x=(lon:number)=>Math.max(0,Math.min(n-1,Math.floor((lon+180)/360*n)));
  const y=(lat:number)=>Math.max(0,Math.min(n-1,Math.floor((1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*n)));
  const values:[number,number,number][]=[];
  // A small tile halo helps the viewport and label placement at region edges.
  const halo=z>=11?2:z>=7?1:0;
  for(let i=Math.max(0,x(west)-halo);i<=Math.min(n-1,x(east)+halo);i++)
    for(let j=Math.max(0,y(north)-halo);j<=Math.min(n-1,y(south)+halo);j++)values.push([z,i,j]);
  return values;
}
function fromTemplate(template:string,z:number,x:number,y:number){return template.replace('{z}',String(z)).replace('{x}',String(x)).replace('{y}',String(y));}
export async function savedMaps():Promise<SavedMap[]>{
  if(typeof caches==='undefined')return [];
  const found:SavedMap[]=[];
  for(const name of await caches.keys())if(name.startsWith(REGION_PREFIX)){
    try{const metadata=await (await caches.open(name)).match(MANIFEST);const item=await metadata?.json();if(item&&mapRegions.some(region=>region.id===item.id))found.push({...item,cacheName:name});}catch{}
  }
  return found.sort((a,b)=>a.name.localeCompare(b.name));
}
export async function deleteSavedMap(map:SavedMap){if(map.cacheName.startsWith(REGION_PREFIX))await caches.delete(map.cacheName);}

/** Each user-triggered region is downloaded sequentially: <= 3,000 tiles, <=49 MB,
 * one upstream request at a time. The server caps each response at 500 kB and
 * identifies the app to OpenFreeMap. A failed download never becomes a saved region. */
export async function downloadMapRegion(region:MapRegion,onProgress:(text:string)=>void,signal?:AbortSignal){
  if(typeof caches==='undefined')throw new Error('Offline map storage is unavailable in this browser.');
  // Downloads are explicitly started one at a time across all same-origin tabs.
  // Fail closed on older browsers instead of silently exceeding the provider's
  // per-download concurrency rules or corrupting a concurrent replacement.
  if(typeof navigator==='undefined'||!navigator.locks?.request)throw new Error('Offline map downloads need a modern browser with Web Locks. Update your browser and try again.');
  return navigator.locks.request('long-way-map-download',{ifAvailable:true},lock=>{
    if(!lock)throw new Error('Another map download is already running on this browser. Finish or cancel it first.');
    return saveMapRegion(region,onProgress,signal);
  });
}
async function saveMapRegion(region:MapRegion,onProgress:(text:string)=>void,signal?:AbortSignal){
  const temp=TEMP_PREFIX+region.id+'-'+Date.now(),final=REGION_PREFIX+region.id+'-'+Date.now();
  const cache=await caches.open(temp);let bytes=0;
  async function store(url:string){
    if(signal?.aborted)throw new Error('Download cancelled.');
    // Reserve one whole response, so even an unexpectedly large resource cannot cross 50 MB.
    if(bytes+MAX_RESOURCE>LIMIT)throw new Error('This region reached the 49 MB safety limit. Choose a smaller region.');
    const proxied=proxyMapUrl(url);const response=await fetch(proxied,{headers:{'x-longway-offline':'1'},signal,cache:'no-store'});
    if(!response.ok)throw new Error('A map resource could not be downloaded. Try again on a stable connection.');
    const data=await response.arrayBuffer();if(data.byteLength>MAX_RESOURCE)throw new Error('A map resource was too large.');
    bytes+=data.byteLength;
    await cache.put(proxied,new Response(data,{headers:{'Content-Type':response.headers.get('content-type')||'application/octet-stream'}}));
    return data;
  }
  try{
    onProgress('Preparing map styles…');
    const styles=[await store(`${OPENFREEMAP}/styles/liberty`)];
    styles.push(await store(`${OPENFREEMAP}/styles/dark`));
    const parsed=styles.map(value=>JSON.parse(new TextDecoder().decode(value)));
    const planet=JSON.parse(new TextDecoder().decode(await store(`${OPENFREEMAP}/planet`)));
    const template=planet?.tiles?.[0];if(typeof template!=='string'||!template.startsWith(OPENFREEMAP+'/planet/'))throw new Error('Map tile format changed; download unavailable.');
    const resources=new Set<string>();
    for(const style of parsed){
      if(style?.version!==8||!Array.isArray(style.layers)||typeof style.sources!=='object'||!style.sources||style.glyphs!==`${OPENFREEMAP}/fonts/{fontstack}/{range}.pbf`)throw new Error('Map style format changed; offline download is unavailable.');
      // These are the only upstream sources this downloader knows how to save.
      for(const source of Object.values(style.sources) as Array<{type?:string;url?:string;tiles?:string[]}>) {
        const vector=source?.type==='vector'&&source.url===`${OPENFREEMAP}/planet`;
        const raster=source?.type==='raster'&&source.tiles?.length===1&&source.tiles[0]===`${OPENFREEMAP}/natural_earth/ne2sr/{z}/{x}/{y}.png`;
        if(!vector&&!raster)throw new Error('Map source format changed; offline download is unavailable.');
      }
      if(typeof style.sprite!=='string'||!style.sprite.startsWith(OPENFREEMAP+'/sprites/'))throw new Error('Map sprite format changed.');
      for(const suffix of ['.json','.png','@2x.json','@2x.png'])resources.add(style.sprite+suffix);
      for(const layer of style.layers){
        const fonts=layer?.layout?.['text-font'];
        if(fonts!==undefined&&(!Array.isArray(fonts)||fonts.length!==1||typeof fonts[0]!=='string'||!/^Noto Sans (Regular|Bold|Italic)$/.test(fonts[0])))throw new Error('Map font format changed; offline download is unavailable.');
      }
    }
    // Explicitly include fonts used by the published Liberty and Dark styles.
    for(const font of ['Noto Sans Regular','Noto Sans Bold','Noto Sans Italic'])for(const range of ['0-255','256-511','8192-8447'])resources.add(`${OPENFREEMAP}/fonts/${encodeURIComponent(font)}/${range}.pbf`);
    for(const resource of resources)await store(resource);
    const tiles:string[]=[];
    for(let z=0;z<=12;z++)for(const [,x,y] of tileNumbers(region.bounds,z)){
      tiles.push(fromTemplate(template,z,x,y));
      if(z<=6)tiles.push(`${OPENFREEMAP}/natural_earth/ne2sr/${z}/${x}/${y}.png`);
    }
    if(tiles.length>MAX_TILES)throw new Error('This region exceeds the 3,000-tile limit.');
    for(let index=0;index<tiles.length;index++){
      await store(tiles[index]);if(index%10===0||index===tiles.length-1)onProgress(`Saving ${index+1} of ${tiles.length} map tiles · ${(bytes/1_000_000).toFixed(1)} MB`);
    }
    const manifest={id:region.id,name:region.name,bounds:region.bounds,tiles:tiles.length,bytes,savedAt:new Date().toISOString()};
    const dest=await caches.open(final);
    for(const request of await cache.keys()){
      const response=await cache.match(request);if(!response)throw new Error('A downloaded map resource went missing.');await dest.put(request,response);
    }
    await dest.put(MANIFEST,new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));
    for(const old of await savedMaps())if(old.id===region.id&&old.cacheName!==final)await caches.delete(old.cacheName);
    return {...manifest,cacheName:final};
  }catch(error){await caches.delete(final);if(error instanceof DOMException&&error.name==='QuotaExceededError')throw new Error('Not enough browser storage for this map. Free space and try again; your previous saved map was kept.');throw error;}
  finally{await caches.delete(temp);}
}
