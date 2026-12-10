import { validEvent, type EventKind, type TripEvent } from './storage';
import { categorySchema, ENTRY_CHANGE_TARGET, parseEntryChange, parseStopChange, STOP_CHANGE_TARGET, STOP_NOTE_PREFIX } from './trip-mutations';

const fields:Record<EventKind,string[]>={
  ping:['message','sender'], place:['day','name','note','free','lat','lon','photo','photoSource','photoCredit','photoLicense','photoAlt','photoCaption','photoHash','photoLicenseUrl','category','time','address','estimatedCostAud','attractionId','optionLat','optionLon'],
  expense:['description','amount','category','day'], member:['memberId','name','role','status'],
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
  if(value.kind==='note'&&data.target===STOP_CHANGE_TARGET&&!parseStopChange(value))return false;
  if(value.kind==='note'&&data.target===ENTRY_CHANGE_TARGET&&!parseEntryChange(value))return false;
  if(value.kind==='note'&&typeof data.target==='string'&&data.target.startsWith(STOP_NOTE_PREFIX)&&!/^[A-Za-z0-9_-]{5,100}$/.test(data.target.slice(STOP_NOTE_PREFIX.length)))return false;
  if(value.kind==='expense'&&data.day!==undefined&&(!Number.isInteger(data.day)||Number(data.day)<1||Number(data.day)>23))return false;
  if(value.kind==='place'){
    if(data.attractionId!==undefined&&(typeof data.attractionId!=='string'||!/^[a-z0-9-]{1,80}$/.test(data.attractionId)))return false;
    if(data.optionLat!==undefined||data.optionLon!==undefined){
      if(typeof data.attractionId!=='string'||typeof data.optionLat!=='number'||data.optionLat < -90||data.optionLat > 90||
        typeof data.optionLon!=='number'||data.optionLon < -180||data.optionLon > 180||data.lat!==undefined||data.lon!==undefined)return false;
    }
    if(data.category!==undefined&&!categorySchema.safeParse(data.category).success)return false;
    if(data.time!==undefined&&(typeof data.time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(data.time)))return false;
    if(!optionalText('address',150))return false;
    if(data.estimatedCostAud!==undefined&&(typeof data.estimatedCostAud!=='number'||data.estimatedCostAud<0||data.estimatedCostAud>10000000))return false;
    if(data.lat!==undefined&&(typeof data.lat!=='number'||data.lat < -90||data.lat > 90))return false;
    if(data.lon!==undefined&&(typeof data.lon!=='number'||data.lon < -180||data.lon > 180))return false;
    const photoKeys=['photo','photoSource','photoCredit','photoLicense'];
    if(photoKeys.some(key=>data[key]!==undefined)){
      if(!safeUrl(data.photo,['upload.wikimedia.org','thumb.wikimedia.org'])||!safeUrl(data.photoSource,['commons.wikimedia.org','en.wikipedia.org'],true)||
        typeof data.photoCredit!=='string'||!data.photoCredit.trim()||data.photoCredit.length>300||typeof data.photoLicense!=='string'||!data.photoLicense.trim()||data.photoLicense.length>100||
        !optionalText('photoAlt',250)||!optionalText('photoCaption',250)||
        (data.photoHash!==undefined&&(typeof data.photoHash!=='string'||!/^[a-f0-9]{40}$/i.test(data.photoHash)))||
        (data.photoLicenseUrl!==undefined&&!safeUrl(data.photoLicenseUrl,['creativecommons.org'])))return false;
    } else if(['photoAlt','photoCaption','photoHash','photoLicenseUrl'].some(key=>data[key]!==undefined))return false;
  }
  return true;
}
