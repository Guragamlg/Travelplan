import {z} from 'zod';
import type {TripEvent} from './storage';
import { mayContainPrivateLogistics } from './logistics-privacy';

export const DAY_SUMMARY_TARGET='__trip_day_summary_v1__';
export const LOGISTICS_TARGET='__trip_logistics_v1__';
const text=(max:number)=>z.string().max(max).refine(value=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
const optionalText=text(250).optional();
export const daySummaryPatchSchema=z.object({
  title:text(100).refine(value=>!!value.trim()).optional(),region:text(150).refine(value=>!!value.trim()).optional(),
  subtitle:optionalText,notes:text(500).optional(),weatherTip:optionalText,driveWarning:optionalText,
}).strict().refine(value=>Object.keys(value).length>0,'A day change needs at least one field.');
export type DaySummaryPatch=z.infer<typeof daySummaryPatchSchema>;

// Exact addresses, host notes and booking references are intentionally absent.
// These fields remain device-only and are never sent in a shared event or PDF.
const sharedText=(max:number)=>text(max).refine(value=>!mayContainPrivateLogistics(value),'Keep exact addresses, host notes and booking references on this device.');
const homeBase=z.object({area:sharedText(150).refine(value=>!!value.trim()).describe('General suburb or city only; never an exact address, house name or host detail.').optional()}).strict();
const accommodation=z.object({name:sharedText(100).optional(),checkIn:sharedText(80).optional(),checkOut:sharedText(80).optional(),parkingNotes:sharedText(250).optional()}).strict();
const hotel=z.object({name:sharedText(100).optional(),checkIn:sharedText(80).optional(),checkOut:sharedText(80).optional(),parkingNotes:sharedText(250).optional()}).strict();
const rentalCar=z.object({vehicle:sharedText(100).optional(),pickupBranch:sharedText(150).optional(),pickupTime:sharedText(100).optional(),returnBranch:sharedText(150).optional(),returnTime:sharedText(100).optional(),fuelType:sharedText(100).optional(),notes:sharedText(250).optional()}).strict();
const flights=z.object({arrivalInfo:sharedText(180).optional(),departureInfo:sharedText(180).optional()}).strict();
const familyHeadcount=z.object({adults:z.number().int().min(0).max(50).optional(),teens:z.number().int().min(0).max(50).optional(),kids:z.number().int().min(0).max(50).optional(),cars:z.number().int().min(0).max(20).optional()}).strict();
export const logisticsPatchSchema=z.object({homeBase:homeBase.optional(),sydneyAirbnb:accommodation.optional(),hotel:hotel.optional(),rentalCar:rentalCar.optional(),flights:flights.optional(),familyHeadcount:familyHeadcount.optional()}).strict()
  .refine(value=>Object.values(value).some(item=>item&&Object.keys(item).length),'A logistics change needs at least one field.');
export type LogisticsPatch=z.infer<typeof logisticsPatchSchema>;

export function parseDaySummary(event:TripEvent):DaySummaryPatch|null{
  if(event.kind!=='note'||event.data.target!==DAY_SUMMARY_TARGET||typeof event.data.note!=='string')return null;
  try{const parsed=daySummaryPatchSchema.safeParse(JSON.parse(event.data.note));return parsed.success?parsed.data:null;}catch{return null;}
}
export function encodeDaySummary(day:number,patch:DaySummaryPatch):TripEvent['data']{
  const note=JSON.stringify(daySummaryPatchSchema.parse(patch));if(note.length>500)throw new Error('The day summary is too long for one update.');
  return {day,target:DAY_SUMMARY_TARGET,note};
}
export function parseLogistics(event:TripEvent):LogisticsPatch|null{
  if(event.kind!=='note'||event.data.target!==LOGISTICS_TARGET||typeof event.data.note!=='string')return null;
  try{const parsed=logisticsPatchSchema.safeParse(JSON.parse(event.data.note));return parsed.success?parsed.data:null;}catch{return null;}
}
export function encodeLogistics(patch:LogisticsPatch):TripEvent['data']{
  const note=JSON.stringify(logisticsPatchSchema.parse(patch));if(note.length>500)throw new Error('The logistics update is too long for one change.');
  return {day:1,target:LOGISTICS_TARGET,note};
}
