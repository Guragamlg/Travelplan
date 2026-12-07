import LZString from 'lz-string';
import { mergeEvents, validEvent, type TripEvent } from './storage';
const PREFIX = 'LONGWAY1:';
const PART_PREFIX = 'LONGWAYP1:';
// Keep generated pages sparse enough for the on-screen QR to scan at phone
// sizes. Older app versions used larger pages, which remain valid to receive.
const MAX_QR_LENGTH = 450;
const PART_LENGTH = 380;
const LEGACY_QR_LENGTH = 550;
const LEGACY_PART_LENGTH = 430;
const MAX_PARTS = 100;
const MAX_CODE_LENGTH = LEGACY_PART_LENGTH * MAX_PARTS;
type QRPage = {code:string; count:number; part?:number; parts?:number};
export type OfflinePart = {group:string; index:number; total:number; chunk:string};

function encode(events: TripEvent[]) {
  return PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify({ version: 1, trip: 'australia-2026', events }));
}
// This is an integrity check for mixed pages, not an authentication mechanism.
function fingerprint(value:string) {
  let a=2166136261, b=0x9e3779b9;
  for (let i=0;i<value.length;i++) { const c=value.charCodeAt(i); a=Math.imul(a^c,16777619); b=Math.imul(b^c,2246822519); }
  return `${(a>>>0).toString(36)}-${(b>>>0).toString(36)}-${value.length.toString(36)}`;
}
export function encodeOfflineBatches(events: TripEvent[]): {pages:QRPage[]; total:number} {
  const valid = mergeEvents([], events);
  const pages:QRPage[] = [];
  let selected:TripEvent[] = [];
  const flush=()=>{if(selected.length){pages.push({code:encode(selected),count:selected.length});selected=[];}};
  for (const event of valid) {
    const candidate = [...selected, event];
    if (candidate.length <= 100 && encode(candidate).length <= MAX_QR_LENGTH) { selected=candidate; continue; }
    flush();
    const single=encode([event]);
    if (single.length <= MAX_QR_LENGTH) { selected=[event]; continue; }
    const total=Math.ceil(single.length/PART_LENGTH);
    if(total>MAX_PARTS) throw new Error('An update is too large to share. Try a shorter note.');
    const group=fingerprint(single);
    for(let index=0;index<total;index++) pages.push({code:`${PART_PREFIX}${group}:${index+1}:${total}:${single.slice(index*PART_LENGTH,(index+1)*PART_LENGTH)}`,count:0,part:index+1,parts:total});
  }
  flush();
  if (!pages.length) pages.push({code:encode([]),count:0});
  return {pages,total:valid.length};
}
export function parseOfflinePart(code:string): OfflinePart | null {
  if (!code.startsWith(PART_PREFIX)) return null;
  if (code.length > LEGACY_QR_LENGTH) throw new Error('This update page is too large.');
  const match=/^LONGWAYP1:([a-z0-9-]+):(\d{1,3}):(\d{1,3}):([A-Za-z0-9+\-$:]+)$/.exec(code);
  if(!match) throw new Error('This update page could not be read.');
  const index=Number(match[2]), total=Number(match[3]);
  if(total<2 || total>MAX_PARTS || index<1 || index>total || match[4].length>LEGACY_PART_LENGTH) throw new Error('This update page has an invalid number.');
  return {group:match[1],index,total,chunk:match[4]};
}
export function joinOfflineParts(parts:OfflinePart[]): TripEvent[] {
  const first=parts[0];
  if(!first || parts.length!==first.total || parts.some((part,i)=>part.group!==first.group || part.total!==first.total || part.index!==i+1)) throw new Error('Some update pages are missing.');
  const code=parts.map(part=>part.chunk).join('');
  if(code.length>MAX_CODE_LENGTH || fingerprint(code)!==first.group) throw new Error('These update pages do not belong together.');
  return decodeOfflineUpdate(code);
}
export function decodeOfflineUpdate(code: string): TripEvent[] {
  if (!code.startsWith(PREFIX) || code.length > MAX_CODE_LENGTH) throw new Error('This is not a Long Way family update.');
  let parsed:unknown;
  try {
    const json = LZString.decompressFromEncodedURIComponent(code.slice(PREFIX.length));
    if (!json || json.length > 100000) throw new Error();
    parsed = JSON.parse(json);
  } catch { throw new Error('This update could not be read.'); }
  if (!parsed || typeof parsed !== 'object') throw new Error('This update has an invalid format.');
  const value = parsed as {version?:unknown;trip?:unknown;events?:unknown};
  if (value.version !== 1 || value.trip !== 'australia-2026' || !Array.isArray(value.events) || value.events.length > 100 || !value.events.every(validEvent)) throw new Error('This update has an invalid format.');
  return value.events;
}
