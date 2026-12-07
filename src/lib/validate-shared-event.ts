import { validEvent, type EventKind, type TripEvent } from './storage';

const fields:Record<EventKind,string[]>={
  ping:['message','sender'], place:['day','name','note','free','lat','lon','photo','photoSource','photoCredit','photoLicense'],
  expense:['description','amount','category'], member:['memberId','name','role','status'],
  note:['day','target','note'], checklist:['list','item','done'],
};
function safeUrl(value:unknown,hosts:string[],filePage=false){
  if(typeof value!=='string'||value.length>1000)return false;
  try{const url=new URL(value);return url.protocol==='https:'&&hosts.includes(url.hostname)&&!url.username&&!url.password&&!url.port&&!url.hash&&(!filePage||/^\/wiki\/File:/i.test(url.pathname));}catch{return false;}
}
/** Treat shared updates as plain text, reject control characters and unknown fields,
 * and restrict links to the image/file hosts actually used by the UI. React and
 * PDF output render values as text, never as raw HTML. */
export function safeSharedEvent(value:unknown):value is TripEvent{
  if(!validEvent(value)||!/^[A-Za-z0-9_-]{5,100}$/.test(value.id)||value.id.startsWith('longway-day-'))return false;
  const data=value.data;
  if(Object.entries(data).some(([key,val])=>!fields[value.kind].includes(key)||(typeof val==='string'&&/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(val))))return false;
  const optionalText=(key:string,max:number)=>data[key]===undefined||(typeof data[key]==='string'&&data[key].length<=max);
  if(value.kind==='ping'&&!optionalText('sender',60))return false;
  if(value.kind==='member'&&!optionalText('status',60))return false;
  if(value.kind==='place'){
    if(data.lat!==undefined&&(typeof data.lat!=='number'||data.lat < -90||data.lat > 90))return false;
    if(data.lon!==undefined&&(typeof data.lon!=='number'||data.lon < -180||data.lon > 180))return false;
    const photoKeys=['photo','photoSource','photoCredit','photoLicense'];
    if(photoKeys.some(key=>data[key]!==undefined)){
      if(!safeUrl(data.photo,['upload.wikimedia.org','thumb.wikimedia.org'])||!safeUrl(data.photoSource,['commons.wikimedia.org','en.wikipedia.org'],true)||
        typeof data.photoCredit!=='string'||!data.photoCredit.trim()||data.photoCredit.length>300||typeof data.photoLicense!=='string'||!data.photoLicense.trim()||data.photoLicense.length>100)return false;
    }
  }
  return true;
}
