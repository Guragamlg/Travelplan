import { days } from './trip';
import { stopsForDay, visibleDayNotes, visibleExpenses, visiblePings, type TripStop } from './trip-events';
import { projectedDays, projectedLogistics, type TripLogistics } from './trip-dynamic';
import { checklistItems } from './checklists';
import type { TripEvent } from './storage';
import { omitPrivateLogistics, publicReferenceId } from './logistics-privacy';

// These are shareable itinerary fields, not device-only profile notes or a room key.
export type AgguContextStop={
  id:string; day:number; name:string; note?:string; kind?:string; time?:string;
  address?:string; estimatedCostAud?:number; free?:boolean;
};
export type AgguContextExpense={id?:string;description:string;amount:number;category:string;day?:number;paidBy?:string;cardUsed?:string;notes?:string;planned?:boolean};
export type AgguContextNote={day:number;text:string};
export type AgguContext={
  stops:AgguContextStop[]; expenses:AgguContextExpense[]; notes:AgguContextNote[];
  daySummaries:{number:number;title:string;location:string;subtitle?:string;notes?:string;weatherTip?:string;driveWarning?:string}[];
  logistics:TripLogistics; checklists:{id:string;list:string;item:string;done:boolean}[]; familyNotes:{message:string;pinned:boolean}[];
  omitted:{stops:number;expenses:number;notes:number};
};

const months:Record<string,number>={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
const monthPattern='(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const tripDate=(year:number,month:number,date:number)=>{
  const iso=`${year}-${String(month).padStart(2,'0')}-${String(date).padStart(2,'0')}`;
  return days.find(day=>day.date===iso)?.number;
};
export type DayReference={day:number}|{outside:true};
/** Interpret dates as Australian day/month, never in the browser's local timezone.
 * A missing year means Dec 2026 or Jan 2027, the two months of this trip. */
export function resolveTripDay(message:string):DayReference|null{
  const explicit=message.match(/\bday\s*#?\s*(\d{1,2})\b/i)||message.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+day\b/i);
  if(explicit){const day=Number(explicit[1]);return day>=1&&day<=days.length?{day}:{outside:true};}
  let year:number|undefined,month:number|undefined,date:number|undefined;
  const iso=message.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  const numeric=message.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}|\d{2}))?\b/);
  const dayFirst=message.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${monthPattern})(?:\\s*,?\\s*(20\\d{2}))?\\b`,'i'));
  const monthFirst=message.match(new RegExp(`\\b(${monthPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(20\\d{2}))?\\b`,'i'));
  if(iso){year=Number(iso[1]);month=Number(iso[2]);date=Number(iso[3]);}
  else if(numeric){date=Number(numeric[1]);month=Number(numeric[2]);if(numeric[3])year=Number(numeric[3].length===2?`20${numeric[3]}`:numeric[3]);}
  else if(dayFirst){date=Number(dayFirst[1]);month=months[dayFirst[2].slice(0,3).toLowerCase()];if(dayFirst[3])year=Number(dayFirst[3]);}
  else if(monthFirst){month=months[monthFirst[1].slice(0,3).toLowerCase()];date=Number(monthFirst[2]);if(monthFirst[3])year=Number(monthFirst[3]);}
  else return null;
  year??=month===1?2027:2026;
  const day=tripDate(year,month!,date!);return day?{day}:{outside:true};
}

// Scrub in the browser, before this context crosses the app-server boundary.
// This heuristic supplements, but cannot replace, the dedicated local fields.
const boundedText=(value:string,max:number)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,max);
const clean=(value:string,max:number)=>omitPrivateLogistics(boundedText(value,max));
const cleanId=(value:string)=>publicReferenceId(boundedText(value,100));
function publicLogistics(events:TripEvent[]):TripLogistics {
  const logistics=projectedLogistics(events);
  const scrub=<T extends object>(section:T):T=>Object.fromEntries(Object.entries(section).map(([key,value])=>[key,typeof value==='string'?omitPrivateLogistics(value):value])) as T;
  return {homeBase:scrub(logistics.homeBase),sydneyAirbnb:scrub(logistics.sydneyAirbnb),hotel:scrub(logistics.hotel),rentalCar:scrub(logistics.rentalCar),flights:scrub(logistics.flights),familyHeadcount:logistics.familyHeadcount};
}
function bounded<T>(values:T[],count:number,byteLimit:number){
  const result:T[]=[];let bytes=2;
  for(const value of values){const size=new TextEncoder().encode(JSON.stringify(value)).byteLength+1;if(result.length>=count||bytes+size>byteLimit)continue;result.push(value);bytes+=size;}
  return {result,omitted:values.length-result.length};
}
/** The complete 23-day calendar is supplied on the server. Prioritise the asked
 * and selected days if an unusually large family history needs truncation. */
export function agguContext(stops:TripStop[],events:TripEvent[],selectedDay:number,message:string):AgguContext{
  const reference=resolveTripDay(message),asked=reference&&'day' in reference?reference.day:selectedDay;
  const ordered=days.flatMap(day=>stopsForDay(stops,day.number));
  const prioritised=[...ordered.filter(stop=>stop.day===asked),...ordered.filter(stop=>stop.day===selectedDay&&stop.day!==asked),...ordered.filter(stop=>stop.day!==asked&&stop.day!==selectedDay)];
  const stopValues:AgguContextStop[]=prioritised.map(stop=>({id:cleanId(stop.id),day:stop.day,name:clean(`${stop.legacy?'[Previous plan: review] ':''}${stop.name}`,100),note:clean(stop.note,500),kind:stop.kind,
    ...(stop.time?{time:clean(stop.time,20)}:{}),
    ...(stop.estimatedCostAud!==undefined?{estimatedCostAud:stop.estimatedCostAud}:{}),...(stop.free!==undefined?{free:stop.free}:{})}));
  const expenses:AgguContextExpense[]=visibleExpenses(events).map(event=>({id:cleanId(event.id),description:clean(String(event.data.description),100),amount:Number(event.data.amount),category:clean(String(event.data.category),100),
    ...(typeof event.data.day==='number'&&event.data.day>=1&&event.data.day<=23?{day:event.data.day}:{}),
    ...(typeof event.data.paidBy==='string'?{paidBy:clean(event.data.paidBy,60)}:{}),...(typeof event.data.cardUsed==='string'?{cardUsed:clean(event.data.cardUsed,100)}:{}),...(typeof event.data.notes==='string'?{notes:clean(event.data.notes,250)}:{}),
    ...(event.data.planned===true?{planned:true}:{})}));
  const notes:AgguContextNote[]=days.flatMap(day=>visibleDayNotes(events,day.number).map(event=>({day:day.number,text:clean(String(event.data.note),500)})));
  const summaries=projectedDays(events).map(day=>({number:day.number,title:clean(day.title,100),location:clean(day.location,150),
    ...(day.subtitle?{subtitle:clean(day.subtitle,100)}:{}),...(day.summaryNotes?{notes:clean(day.summaryNotes,100)}:{}),
    ...(day.weatherTip?{weatherTip:clean(day.weatherTip,100)}:{}),...(day.driveWarning?{driveWarning:clean(day.driveWarning,100)}:{})}));
  const s=bounded(stopValues,250,40_000),e=bounded(expenses.slice().reverse(),100,6_000),n=bounded(notes.slice().reverse(),100,6_000),
    d=bounded(summaries,23,12_000),checks=bounded(checklistItems(events).slice(-80).map(item=>({...item,id:cleanId(item.id),list:clean(item.list,80),item:clean(item.item,100)})),80,4_000),family=bounded(visiblePings(events).slice(-20).map(item=>({message:clean(String(item.data.message),180),pinned:item.data.pinned===true})),20,4_000);
  return {stops:s.result,expenses:e.result,notes:n.result,daySummaries:d.result,logistics:publicLogistics(events),checklists:checks.result,familyNotes:family.result,omitted:{stops:s.omitted,expenses:e.omitted,notes:n.omitted}};
}
