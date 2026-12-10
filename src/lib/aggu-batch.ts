import LZString from 'lz-string';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { z } from 'zod';
import type { EventKind, TripEvent } from './storage';
import { days } from './trip';
import { legacyDays } from './trip-legacy-v1';
import { legacyDaysV2 } from './trip-legacy-v2';
import { DAY_NOTE_TARGET, STOP_NOTE_PREFIX, parseEntryChange, parseStopChange } from './trip-mutations';

/** A whole AI change is one ordinary, room-scoped note event. Old clients keep
 * the reserved note but do not mistake it for a family note. In particular,
 * neither QR pages nor the room API can expose only half of a transaction. */
export const AGGU_BATCH_TARGET = '__aggu_batch_v1__';
const id = z.string().regex(/^[A-Za-z0-9_-]{5,100}$/);
const clean = (max:number) => z.string().max(max).refine(s=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s));
const data = z.record(z.string().max(40), z.union([clean(1000),z.number().finite(),z.boolean()]));
const event = z.object({id,kind:z.enum(['ping','place','expense','member','note','checklist']),createdAt:z.string().max(40).refine(s=>!Number.isNaN(Date.parse(s))),data}).strict();
export const batchTemplateSchema = z.object({kind:z.enum(['ping','place','expense','note','checklist']),data}).strict();
export type BatchTemplate = z.infer<typeof batchTemplateSchema>;
const row = z.object({label:clean(120),before:clean(500).optional(),after:clean(500)}).strict();
export const agguBatchSchema = z.object({
  version:z.literal(1), base:z.string().regex(/^[a-f0-9]{64}$/), label:clean(120).refine(s=>!!s.trim()),
  requestedBy:clean(60).refine(s=>!!s.trim()), changes:z.array(event).min(1).max(80),
  inverse:z.array(batchTemplateSchema).min(1).max(80), touched:z.array(clean(220)).min(1).max(160),
  rows:z.array(row).min(1).max(120), warnings:z.array(clean(300)).max(20).default([]),
  requiresConfirmation:z.boolean(), notify:z.array(id).max(5).default([]), undoOf:id.optional(),
}).strict();
export type AgguBatch = z.infer<typeof agguBatchSchema>;
export type BatchRow = z.infer<typeof row>;
export type BatchStatus = {event:TripEvent;batch:AgguBatch;accepted:boolean;reason?:string};

const ordered = (events:readonly TripEvent[]) => [...events].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)||(a.id<b.id?-1:a.id>b.id?1:0));
const sameData=(a:TripEvent['data'],b:TripEvent['data'])=>JSON.stringify(Object.entries(a).sort(([x],[y])=>x<y?-1:x>y?1:0))===JSON.stringify(Object.entries(b).sort(([x],[y])=>x<y?-1:x>y?1:0));
// JSONB does not retain object-key insertion order. Canonicalize it before
// hashing so the same room history has the same fingerprint on every phone.
function canonical(event:TripEvent):string {
  const values=Object.keys(event.data).sort().map(key=>[key,event.data[key]]);
  return JSON.stringify([event.id,event.kind,event.createdAt,values])+'\n';
}
export function historyFingerprint(events:readonly TripEvent[]):string {
  const hash=sha256.create();for(const item of ordered(events))hash.update(utf8ToBytes(canonical(item)));
  return bytesToHex(hash.digest());
}
const PARTS = ['part1','part2','part3','part4','part5'] as const;
/** Encoding is bounded by the existing 6 KB event cap. Refuse oversized edits
 * rather than silently splitting a transaction into independently visible rows. */
export function encodeAgguBatch(batch:AgguBatch):TripEvent['data'] {
  const checked=agguBatchSchema.parse(batch),json=JSON.stringify(checked);
  if(json.length>100000)throw new Error('This change is too large to save atomically.');
  const encoded=LZString.compressToBase64(json);
  if(encoded.length>5400)throw new Error('This change is too large to save atomically. Split it into smaller changes.');
  const result:TripEvent['data']={day:1,target:AGGU_BATCH_TARGET,note:encoded.slice(0,500)};
  let offset=500;
  for(const part of PARTS){if(offset>=encoded.length)break;result[part]=encoded.slice(offset,offset+980);offset+=980;}
  if(offset<encoded.length)throw new Error('This change is too large to save atomically. Split it into smaller changes.');
  return result;
}
export function decodeAgguBatch(value:TripEvent):AgguBatch|null {
  if(value.kind!=='note'||value.data.target!==AGGU_BATCH_TARGET||typeof value.data.note!=='string')return null;
  const allowed=new Set(['day','target','note',...PARTS]);
  if(Object.keys(value.data).some(key=>!allowed.has(key))||value.data.day!==1)return null;
  let encoded=value.data.note,ended=false;
  for(const part of PARTS){const valuePart=value.data[part];if(valuePart===undefined){ended=true;continue;}if(ended||typeof valuePart!=='string'||!valuePart.length||valuePart.length>980)return null;encoded+=valuePart;}
  // lz-string's base64 variant can emit three padding characters (unlike
  // standard byte base64). Require its canonical encoding, including padding.
  if(encoded.length>5400||encoded.length%4!==0||!/^[A-Za-z0-9+/]*={0,3}$/.test(encoded))return null;
  try{
    const json=LZString.decompressFromBase64(encoded);if(!json||json.length>100000||LZString.compressToBase64(json)!==encoded)return null;
    const result=agguBatchSchema.safeParse(JSON.parse(json));return result.success?result.data:null;
  }catch{return null;}
}
export function isAgguBatch(event:TripEvent){return event.kind==='note'&&event.data.target===AGGU_BATCH_TARGET;}

/** Replay the immutable mutations in mutation-time/parent-ID order. createdAt
 * is the timestamp of each new mutation (the event-log equivalent of updated_at),
 * not the database row's server-insertion created_at. A batch is validated and
 * expanded as one ordered unit; its children must not be sorted independently.
 *
 * `base` protects the local review/compare-and-append, not replay: an older
 * offline event arriving later must not make a previously committed batch vanish.
 * Later mutations may still supersede individual fields in the usual LWW way. */
export function resolveAgguBatches(events:readonly TripEvent[],isSafe:(event:TripEvent)=>boolean):{events:TripEvent[];batches:BatchStatus[]} {
  const expanded:TripEvent[]=[],batches:BatchStatus[]=[];
  const stops=new Set(days.flatMap(day=>day.places.map((place,index)=>place.id||`base-${day.number}-${index}`)));
  for(const day of legacyDays)day.places.forEach((_,index)=>stops.add(`base-${day.number}-${index}`));
  for(const day of legacyDaysV2)day.places.forEach((place,index)=>stops.add(place.id||`base-${day.number}-${index}`));
  const entries=new Set<string>(),items=new Set<string>(),revisions=new Map<string,string>(),accepted=new Map<string,AgguBatch>();
  const record=(item:TripEvent,stopIds:Set<string>,entryIds:Set<string>,itemIds:Set<string>,revisionIds:Map<string,string>)=>{
    if(item.kind==='place')stopIds.add(item.id);
    if(item.kind==='ping'||item.kind==='expense'||(item.kind==='note'&&item.data.target===DAY_NOTE_TARGET))entryIds.add(item.id);
    if(item.kind==='checklist')itemIds.add(typeof item.data.itemId==='string'?item.data.itemId:item.id);
    const change=parseStopChange(item);if(change)revisionIds.set(item.id,change.id);
  };
  for(const item of ordered(events)){
    if(!isAgguBatch(item)){
      expanded.push(item);record(item,stops,entries,items,revisions);continue;
    }
    const batch=decodeAgguBatch(item);
    if(!batch||!isSafe(item))continue;
    const original=batch.undoOf?accepted.get(batch.undoOf):undefined;
    // A restore must carry the exact inverse of the already-replayed batch.
    // Compare sorted fields because JSONB does not preserve key order.
    let ready=!batch.undoOf||Boolean(original&&original.inverse.length===batch.changes.length&&batch.changes.every((child,index)=>child.kind===original.inverse[index].kind&&sameData(child.data,original.inverse[index].data)));
    // Check every child against a temporary view before committing any of them.
    // A multipart QR may deliver a dependent batch before the update it edits;
    // keep the complete batch pending until its referenced records are present.
    const nextStops=new Set(stops),nextEntries=new Set(entries),nextItems=new Set(items),nextRevisions=new Map(revisions);
    for(const child of batch.changes as TripEvent[]){
      const change=parseStopChange(child),entry=parseEntryChange(child);
      if(change&&(!nextStops.has(change.id)||(change.op==='undo'&&(!batch.undoOf||nextRevisions.get(change.of)!==change.id||nextRevisions.get(change.from||change.of)!==change.id))))ready=false;
      if(entry&&!nextEntries.has(entry.id))ready=false;
      if(child.kind==='note'&&typeof child.data.target==='string'&&child.data.target.startsWith(STOP_NOTE_PREFIX)&&!nextStops.has(child.data.target.slice(STOP_NOTE_PREFIX.length)))ready=false;
      if(child.kind==='checklist'&&child.data.action!=='add'&&typeof child.data.itemId==='string'&&!nextItems.has(child.data.itemId))ready=false;
      record(child,nextStops,nextEntries,nextItems,nextRevisions);
    }
    batches.push({event:item,batch,accepted:ready,...(!ready?{reason:'Waiting for related updates, or this restore could not be validated.'}:{})});
    if(!ready)continue;
    expanded.push(...batch.changes as TripEvent[]);accepted.set(item.id,batch);
    for(const child of batch.changes as TripEvent[])record(child,stops,entries,items,revisions);
  }
  return {events:expanded,batches};
}

/** Synthetic events are bound to their enclosing immutable event and ordered
 * within it. A child can never be replayed as an independent family update. */
export function makeBatchChildren(parent:TripEvent,templates:readonly BatchTemplate[]):TripEvent[]{
  if(templates.length>80)throw new Error('Too many changes in one batch.');
  return templates.map((template,index)=>({id:`${parent.id}-${String(index).padStart(2,'0')}`,kind:template.kind as EventKind,createdAt:parent.createdAt,data:template.data}));
}
export function batchChildrenMatch(parent:TripEvent,batch:AgguBatch):boolean {
  return batch.changes.every((child,index)=>child.id===`${parent.id}-${String(index).padStart(2,'0')}`&&child.createdAt===parent.createdAt);
}
