import { validEvent, validNestedEvent, type EventKind, type TripEvent } from './storage';
import { categorySchema, ENTRY_CHANGE_TARGET, parseEntryChange, parseStopChange, STOP_CHANGE_TARGET, STOP_NOTE_PREFIX } from './trip-mutations';
import { AGGU_BATCH_TARGET, batchChildrenMatch, decodeAgguBatch } from './aggu-batch';
import { isAustralianPoint } from './australian-coordinates';
import { DAY_SUMMARY_TARGET, LOGISTICS_TARGET, parseDaySummary, parseLogistics } from './trip-dynamic-schema';

const fields:Record<EventKind,string[]>={
  ping:['message','sender','pinned'], place:['day','name','note','free','lat','lon','photo','photoSource','photoCredit','photoLicense','photoAlt','photoCaption','photoHash','photoLicenseUrl','category','time','address','estimatedCostAud','attractionId','optionLat','optionLon','order','coordinatesApproximate','completed','scheduled'],
  expense:['description','amount','category','day','paidBy','cardUsed','notes','planned'], member:['memberId','name','role','status'],
  note:['day','target','note'], checklist:['list','item','done','itemId','action'],
};
function safeUrl(value:unknown,hosts:string[],filePage=false){
  if(typeof value!=='string'||value.length>1000)return false;
  try{const url=new URL(value);return url.protocol==='https:'&&hosts.includes(url.hostname)&&!url.username&&!url.password&&!url.port&&!url.hash&&(!filePage||/^\/wiki\/File:/i.test(url.pathname));}catch{return false;}
}
/** Treat shared updates as plain text, reject control characters and unknown fields,
 * and restrict links to the image/file hosts actually used by the UI. React and
 * PDF output render values as text, never as raw HTML. */
export function safeSharedEvent(value:unknown):value is TripEvent{return safeEvent(value,false);}
/** Children are only valid inside an independently validated atomic envelope. */
export function safeNestedSharedEvent(value:unknown):value is TripEvent{return safeEvent(value,true);}
function safeEvent(value:unknown,nested:boolean):value is TripEvent{
  if(!validNestedEvent(value))return false;
  if((!nested&&!validEvent(value))||!/^[A-Za-z0-9_-]{5,100}$/.test(value.id)||value.id.startsWith('longway-day-'))return false;
  const data=value.data;
  if(value.kind==='note'&&data.target===AGGU_BATCH_TARGET){
    if(nested)return false;
    const batch=decodeAgguBatch(value);
    if(!batch||!batchChildrenMatch(value,batch)||batch.notify.some(id=>!batch.changes.some(child=>child.id===id&&child.kind==='ping')))return false;
    return batch.changes.every(child=>safeEvent(child,true))&&batch.inverse.every((item,index)=>
      safeEvent({id:`inverse-${index}`,kind:item.kind,createdAt:value.createdAt,data:item.data},true));
  }
  if(Object.entries(data).some(([key,val])=>!fields[value.kind].includes(key)||(typeof val==='string'&&/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(val))))return false;
  const optionalText=(key:string,max:number)=>data[key]===undefined||(typeof data[key]==='string'&&data[key].length<=max);
  if(value.kind==='ping'&&(!optionalText('sender',60)||(data.pinned!==undefined&&typeof data.pinned!=='boolean')))return false;
  if(value.kind==='member'&&!optionalText('status',60))return false;
  if(value.kind==='checklist'&&(!optionalText('itemId',100)||(data.action!==undefined&&!['add','toggle','remove'].includes(String(data.action)))))return false;
  if(value.kind==='note'&&data.target===STOP_CHANGE_TARGET&&!parseStopChange(value))return false;
  if(nested&&value.kind==='note'&&data.target===STOP_CHANGE_TARGET){
    const change=parseStopChange(value);
    if(change?.op==='update'&&(change.patch.lat!==undefined||change.patch.lon!==undefined)&&
      !(change.patch.lat===null&&change.patch.lon===null)&&!isAustralianPoint(change.patch.lat,change.patch.lon))return false;
  }
  if(value.kind==='note'&&data.target===ENTRY_CHANGE_TARGET&&!parseEntryChange(value))return false;
  if(value.kind==='note'&&data.target===DAY_SUMMARY_TARGET&&!parseDaySummary(value))return false;
  if(value.kind==='note'&&data.target===LOGISTICS_TARGET&&!parseLogistics(value))return false;
  if(value.kind==='note'&&typeof data.target==='string'&&data.target.startsWith(STOP_NOTE_PREFIX)&&!/^[A-Za-z0-9_-]{5,100}$/.test(data.target.slice(STOP_NOTE_PREFIX.length)))return false;
  if(value.kind==='expense'){
    if(data.day!==undefined&&(!Number.isInteger(data.day)||Number(data.day)<1||Number(data.day)>23))return false;
    if(!optionalText('paidBy',60)||!optionalText('cardUsed',100)||!optionalText('notes',250)||(data.planned!==undefined&&typeof data.planned!=='boolean'))return false;
  }
  if(value.kind==='place'){
    if(data.order!==undefined&&(typeof data.order!=='number'||!Number.isFinite(data.order)||data.order < -100000||data.order>100000))return false;
    if(['coordinatesApproximate','completed','scheduled'].some(key=>data[key]!==undefined&&typeof data[key]!=='boolean'))return false;
    if(nested&&(data.lat!==undefined||data.lon!==undefined)&&!isAustralianPoint(data.lat,data.lon))return false;
    if(nested&&(data.optionLat!==undefined||data.optionLon!==undefined)&&!isAustralianPoint(data.optionLat,data.optionLon))return false;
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
