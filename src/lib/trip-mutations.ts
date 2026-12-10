import { z } from 'zod';
import type { TripEvent } from './storage';

/** Changes are append-only note events so old/offline clients can still read the room.
 * Reserved targets prevent an old client from mistaking a change for a visible note. */
export const STOP_CHANGE_TARGET = '__trip_stop_v1__';
export const ENTRY_CHANGE_TARGET = '__trip_entry_v1__';
export const DAY_NOTE_TARGET = '__trip_day_note_v1__';
export const STOP_NOTE_PREFIX = '__stop_note_v1__:';
const id = z.string().min(5).max(100).regex(/^[A-Za-z0-9_-]+$/);
export const categorySchema = z.enum(['nature','sight','food','activity','logistics']);
const shortText = (max:number) => z.string().max(max).refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const stopPatchSchema = z.object({
  day: z.number().int().min(1).max(23).optional(),
  name: shortText(100).refine(value=>!!value.trim()).optional(),
  note: shortText(250).optional(),
  kind: categorySchema.optional(),
  time: z.union([time,z.literal('')]).optional(),
  address: shortText(150).optional(),
  lat: z.number().finite().min(-45).max(-10).nullable().optional(),
  lon: z.number().finite().min(110).max(155).nullable().optional(),
  estimatedCostAud: z.number().finite().min(0).max(10000000).nullable().optional(),
  order: z.number().finite().min(-100000).max(100000).optional(),
  completed: z.boolean().optional(),
  coordinatesApproximate: z.boolean().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'A change needs at least one field.')
  .refine(value => (value.lat === undefined && value.lon === undefined) || (value.lat === null && value.lon === null) || (typeof value.lat === 'number' && typeof value.lon === 'number'), 'Supply or clear latitude and longitude together.');
export type StopPatch = z.infer<typeof stopPatchSchema>;
export const stopChangeSchema = z.discriminatedUnion('op',[
  z.object({op:z.literal('update'),id,patch:stopPatchSchema}).strict(),
  z.object({op:z.literal('delete'),id}).strict(),
  z.object({op:z.literal('restore'),id}).strict(),
  // `from` lets a single atomic inverse restore the snapshot before the first
  // of several changes to the same stop, while checking the latest revision.
  z.object({op:z.literal('undo'),id,of:id,from:id.optional()}).strict(),
]);
export type StopChange = z.infer<typeof stopChangeSchema>;
const expensePatchSchema=z.object({
  description:shortText(100).refine(value=>!!value.trim()).optional(),
  amount:z.number().finite().positive().max(10000000).optional(),
  category:shortText(100).refine(value=>!!value.trim()).optional(),
  day:z.number().int().min(1).max(23).nullable().optional(),
  paidBy:shortText(60).nullable().optional(),cardUsed:shortText(100).nullable().optional(),
  notes:shortText(250).nullable().optional(),planned:z.boolean().optional(),
}).strict().refine(value=>Object.keys(value).length>0);
export const entryChangeSchema=z.discriminatedUnion('op',[
  z.object({op:z.literal('delete'),id}).strict(),
  z.object({op:z.literal('restore'),id}).strict(),
  z.object({op:z.literal('update'),id,patch:expensePatchSchema}).strict(),
]);
export type EntryChange=z.infer<typeof entryChangeSchema>;

export function parseStopChange(event:TripEvent):StopChange|null {
  if(event.kind!=='note'||event.data.target!==STOP_CHANGE_TARGET||typeof event.data.note!=='string')return null;
  try{const result=stopChangeSchema.safeParse(JSON.parse(event.data.note));return result.success?result.data:null;}catch{return null;}
}
export function parseEntryChange(event:TripEvent):EntryChange|null {
  if(event.kind!=='note'||event.data.target!==ENTRY_CHANGE_TARGET||typeof event.data.note!=='string')return null;
  try{const result=entryChangeSchema.safeParse(JSON.parse(event.data.note));return result.success?result.data:null;}catch{return null;}
}
export function encodeStopNote(day:number,idValue:string,note:string):TripEvent['data'] {
  const target=STOP_NOTE_PREFIX+id.parse(idValue);
  if(target.length>100)throw new Error('This stop ID is too long for a note.');
  return {day,target,note:note.slice(0,500)};
}
export function encodeStopChange(day:number,change:StopChange):TripEvent['data'] {
  const checked=stopChangeSchema.parse(change), note=JSON.stringify(checked);
  if(note.length>500)throw new Error('That change is too long. Shorten the note or address.');
  return {day,target:STOP_CHANGE_TARGET,note};
}
export function encodeEntryChange(day:number,change:EntryChange):TripEvent['data'] {
  return {day,target:ENTRY_CHANGE_TARGET,note:JSON.stringify(entryChangeSchema.parse(change))};
}

/** Durable identities protect the six agreed foundations even if renamed. */
export const CORE_STOP_IDS=new Set(['base-1-0','base-3-0','plan2-06-departure','plan2-09-checkout','base-6-0','base-23-0']);
