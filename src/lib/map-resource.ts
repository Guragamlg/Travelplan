export const OPENFREEMAP='https://tiles.openfreemap.org';
export function proxyMapUrl(input:string, cacheName?:string){
  const url=new URL(input,OPENFREEMAP);
  if(url.origin!==OPENFREEMAP||url.search||url.hash)throw new Error('Unsupported map resource.');
  const params=new URLSearchParams({path:url.pathname});
  if(cacheName && /^long-way-map-region-[a-z0-9-]+$/.test(cacheName))params.set('cache',cacheName);
  return `/api/map-resource?${params.toString()}`;
}
export function allowedMapPath(raw:string){
  let path:string;try{path=decodeURIComponent(raw);}catch{return false;}
  if(path.length>350||path.includes('..')||path.includes('\\')||/[?#\u0000-\u001f]/.test(path))return false;
  if(/^\/styles\/(liberty|dark)$/.test(path)||path==='/planet')return true;
  if(/^\/sprites\/ofm_[A-Za-z0-9_-]+\/ofm(?:@2x)?\.(?:json|png)$/.test(path))return true;
  const font=/^\/fonts\/Noto Sans (?:Regular|Bold|Italic)\/(\d{1,5})-(\d{1,5})\.pbf$/.exec(path);
  if(font){const start=Number(font[1]),end=Number(font[2]);return start%256===0&&end===start+255&&end<=65535;}
  const tile=/^\/planet\/\d{8}_\d{6}_pt\/(\d{1,2})\/(\d+)\/(\d+)\.pbf$/.exec(path)||/^\/natural_earth\/ne2sr\/(\d{1,2})\/(\d+)\/(\d+)\.png$/.exec(path);
  if(!tile)return false;
  const [z,x,y]=tile.slice(1).map(Number);if(z<0||z>14||x<0||y<0||x>=2**z||y>=2**z)return false;
  // This is a trip map, not a general-purpose open tile relay. Allow a generous
  // corridor around the itinerary (plus a small viewport halo).
  const n=2**z,longitude=(lon:number)=>Math.floor((lon+180)/360*n);
  const latitude=(lat:number)=>Math.floor((1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*n);
  return x>=Math.max(0,longitude(149.5)-2)&&x<=Math.min(n-1,longitude(154.5)+2)&&y>=Math.max(0,latitude(-26.5)-2)&&y<=Math.min(n-1,latitude(-35.5)+2);
}
