'use client';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { chapters, mapsUrl, type Day, type Place } from './trip';
import { allTripStops, currentDayAlert, stopsForDay, visibleDayNotes, visibleExpenses } from './trip-events';
import { projectedDays, projectedLogistics } from './trip-dynamic';
import { checklistItems, sharedChecklistLists } from './checklists';
import type { TripEvent } from './storage';
import {placePhoto} from './place-photos';
import { omitPrivateLogistics, privateAccommodationName, PRIVATE_DETAILS_OMITTED } from './logistics-privacy';

// Dedicated private fields are never passed to exporters. For older shared
// history, also omit addresses and redact private-looking free text. Detection
// cannot identify every secret: shared fields must not be used for them.
function exportPlace<T extends Place>(place:T):T {
  const name=omitPrivateLogistics(place.name);
  return {...place,name,note:omitPrivateLogistics(place.note),address:undefined,
    coordinates:privateAccommodationName(place.name)||name===PRIVATE_DETAILS_OMITTED?undefined:place.coordinates};
}
function exportDay(day:Day):Day {
  return {...day,title:omitPrivateLogistics(day.title),location:omitPrivateLogistics(day.location),intro:omitPrivateLogistics(day.intro),
    ...(day.subtitle?{subtitle:omitPrivateLogistics(day.subtitle)}:{}),...(day.summaryNotes?{summaryNotes:omitPrivateLogistics(day.summaryNotes)}:{}),
    ...(day.weatherTip?{weatherTip:omitPrivateLogistics(day.weatherTip)}:{}),...(day.driveWarning?{driveWarning:omitPrivateLogistics(day.driveWarning)}:{}),
    ...(day.alert?{alert:omitPrivateLogistics(day.alert)}:{}),places:day.places.map(exportPlace)};
}
function exportMapUrl(place:Place):string|null {
  if(privateAccommodationName(place.name)||omitPrivateLogistics(place.name)===PRIVATE_DETAILS_OMITTED)return null;
  return mapsUrl(place.name,place.coordinates);
}
const exportOverview=(day:Day)=>day.subtitle||(day.locationUnverified?'The original day outline needs review for the changed area.':day.intro);
const exportPace=(day:Day)=>day.locationUnverified?'Location and time zone unverified':day.pace;
const escapeICS = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
function foldICS(line: string):string {
  const encoder = new TextEncoder();
  const chunks:string[] = [];
  let part = '', bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) { chunks.push(part); part = ' '; bytes = 1; }
    part += character; bytes += size;
  }
  chunks.push(part);
  return chunks.join('\r\n');
}
export function calendarText(day: Day, sharedNotes:string[]=[]): string {
  day=exportDay(day);sharedNotes=sharedNotes.map(omitPrivateLogistics);
  const alert=currentDayAlert(day,day.places);
  const start = day.date.replaceAll('-', '');
  const endDate = new Date(`${day.date}T12:00:00Z`); endDate.setUTCDate(endDate.getUTCDate() + 1);
  const end = endDate.toISOString().slice(0, 10).replaceAll('-', '');
  const description = `${day.locationUnverified?'Location and time zone unverified.\n\n':''}${exportOverview(day)}${day.summaryNotes?`\n\n${day.summaryNotes}`:''}${day.weatherTip?`\nWeather: ${day.weatherTip}`:''}${day.driveWarning?`\nDriving: ${day.driveWarning}`:''}${alert?`\n\n${day.locationUnverified?'Original plan note; review':'Planning note'}: ${alert}`:''}\n\n${day.places.map(place => `${'legacy' in place&&place.legacy===true?'[Previous plan: review] ':''}${place.time?`${place.time} `:''}${place.name}: ${place.note}`).join('\n')}${sharedNotes.length?`\n\nShared notes:\n${sharedNotes.join('\n')}`:''}\n\nTimes and opening hours can change.`;
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//The Long Way//Family Road Trip//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    `UID:longway-day-${day.number}-${start}@family-trip`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`,
    `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${escapeICS(`Day ${day.number}: ${day.title}`)}`,
    `LOCATION:${escapeICS(day.location)}`, `DESCRIPTION:${escapeICS(description)}`,
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT12H',`DESCRIPTION:${escapeICS(`Day ${day.number}: ${day.title}`)}`,'END:VALARM',
    // Sunday return has no confirmed time or location arrangement. An all-day
    // reminder is safer than fabricating an appointment at a closed counter.
    'END:VEVENT','END:VCALENDAR',''].map(foldICS).join('\r\n');
}
export function downloadCalendar(day: Day, sharedNotes:string[] = []) {
  const blob = new Blob([calendarText(day,sharedNotes)], {type:'text/calendar;charset=utf-8'});
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = `day-${day.number}-calendar.ics`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// The built-in PDF fonts are deliberately used so exports work without a network or
// font download. Replace typographic punctuation they do not support reliably.
function pdfText(text:string){return text.replace(/[–—]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/•/g,'-').replace(/→/g,' to ').replace(/…/g,'...');}
function writer(doc: jsPDF) {
  let y = 24; const width = doc.internal.pageSize.getWidth();
  const ensure=(height:number)=>{if(y+height>273){doc.addPage();y=24;}};
  const line = (text: string, size = 10, bold = false, color: [number, number, number] = [48, 61, 54], options?:{indent?:number; font?:'helvetica'|'times'; link?:string}) => {
    const indent=options?.indent||0;
    doc.setFont(options?.font||'helvetica', bold ? 'bold' : 'normal');doc.setFontSize(size);doc.setTextColor(...color);
    const rows:string[] = doc.splitTextToSize(pdfText(text),width - 32 - indent);
    const height=size*.43+1;
    for(const row of rows){ensure(height);if(options?.link)doc.textWithLink(row,16+indent,y,{url:options.link});else doc.text(row,16+indent,y);y+=height;}
    y+=1;
  };
  const measure=(text:string,size=10,bold=false,options?:{indent?:number;font?:'helvetica'|'times'})=>{
    doc.setFont(options?.font||'helvetica',bold?'bold':'normal');doc.setFontSize(size);
    return doc.splitTextToSize(pdfText(text),width-32-(options?.indent||0)).length*(size*.43+1)+1;
  };
  const rule=(allowNewPage=true)=>{
    if(!allowNewPage&&y+7>273)return;
    ensure(7);doc.setDrawColor(217,225,216);doc.line(16,y,width-16,y);y+=6;
  };
  const imageHeight=(data:Uint8Array|undefined,maxWidth:number,maxHeight:number)=>{
    if(!data)return 0;try{const props=doc.getImageProperties(data);if(!props.width||!props.height)return 0;return props.height*Math.min(maxWidth/props.width,maxHeight/props.height)+4;}catch{return 0;}
  };
  const image=(data:Uint8Array|undefined,maxWidth:number,maxHeight:number,indent=3)=>{
    if(!data)return false;
    try{
      const props=doc.getImageProperties(data);if(!props.width||!props.height)return false;
      const scale=Math.min(maxWidth/props.width,maxHeight/props.height),w=props.width*scale,h=props.height*scale;
      ensure(h+4);doc.addImage(data,props.fileType,16+indent,y,w,h);y+=h+4;return true;
    }catch{return false;}
  };
  return {line,measure,ensure,rule,image,imageHeight,gap:(amount=4)=>{y+=amount;},getY:()=>y};
}
/** Bytes are passed in explicitly so the document builders remain synchronous and
 * testable; download actions load local cached files or an approved remote photo. */
export type PdfPhotoData=Record<string,Uint8Array>;
async function loadPdfPhotos(pairs:ReadonlyArray<{day:Day;place:Place}>):Promise<PdfPhotoData>{
  const urls=[...new Set(pairs.map(({day,place})=>{const photo=placePhoto(day,place);return photo?.localUrl||photo?.url;}).filter((url):url is string=>!!url))];
  const result:PdfPhotoData={};let next=0;
  const worker=async()=>{for(;;){const index=next++;if(index>=urls.length)return;const url=urls[index],controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok||!/^image\//i.test(response.headers.get('content-type')||'')||Number(response.headers.get('content-length')||0)>8_000_000)continue;
      const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>=100&&bytes.length<=8_000_000)result[url]=bytes;
    }catch{/* Missing or uncached remote images are explicitly labelled in the PDF. */}finally{clearTimeout(timer);}
  }};
  await Promise.all(Array.from({length:Math.min(6,urls.length)},worker));return result;
}
function photoHeight(w:ReturnType<typeof writer>,day:Day,place:Place,photos:PdfPhotoData,maxWidth:number,maxHeight:number){
  const photo=placePhoto(day,place);if(!photo)return w.measure('PHOTO UNAVAILABLE',8,true,{indent:3});
  const imageHeight=w.imageHeight(photos[photo.localUrl||photo.url],maxWidth,maxHeight);
  const credit=`Photo: ${photo.credit} | ${photo.license} | Wikimedia | resized`;
  const source=`Source: ${new URL(photo.source).href}`;
  return (imageHeight||w.measure('Photo unavailable in this export.',8,true,{indent:3}))+
    w.measure(photo.caption,8,true,{indent:3})+w.measure(credit,7,false,{indent:3})+w.measure(source,7,false,{indent:3})+
    (photo.licenseUrl?w.measure(`Licence: ${photo.licenseUrl}`,7,false,{indent:3}):0);
}
function addPhoto(w:ReturnType<typeof writer>,day:Day,place:Place,photos:PdfPhotoData,maxWidth=60,maxHeight=37){
  // Keep an image, its explanation and attribution together where they fit.
  w.ensure(Math.min(photoHeight(w,day,place,photos,maxWidth,maxHeight),245));
  const photo=placePhoto(day,place);
  if(!photo){w.line('PHOTO UNAVAILABLE',8,true,[101,116,83],{indent:3});return;}
  const drawn=w.image(photos[photo.localUrl||photo.url],maxWidth,maxHeight);
  if(!drawn)w.line('Photo unavailable in this export.',8,true,[101,116,83],{indent:3});
  w.line(photo.caption,8,true,[72,85,75],{indent:3});
  w.line(`Photo: ${photo.credit} | ${photo.license} | Wikimedia | resized`,7,false,[72,85,75],{indent:3});
  // Print full source and licence URLs as well as embedding link annotations so
  // attribution remains useful on paper and in offline electronic copies.
  const source=new URL(photo.source).href;
  w.line(`Source: ${source}`,7,false,[72,85,75],{indent:3,link:source});
  if(photo.licenseUrl)w.line(`Licence: ${photo.licenseUrl}`,7,false,[72,85,75],{indent:3,link:photo.licenseUrl});
}
function addFooters(doc:jsPDF){
  const count=doc.getNumberOfPages(),width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight();
  for(let page=2;page<=count;page++){
    doc.setPage(page);doc.setDrawColor(220,226,218);doc.line(16,height-17,width-16,height-17);
    doc.setFont('helvetica','normal');doc.setFontSize(7);doc.setTextColor(104,121,108);
    doc.text('THE LONG WAY  /  FAMILY FIELD GUIDE',16,height-11);
    doc.text(`${page} / ${count}`,width-16,height-11,{align:'right'});
  }
}
function makeCover(doc:jsPDF){
  const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight();
  doc.setFillColor(29,58,50);doc.rect(0,0,width,height,'F');
  doc.setDrawColor(107,143,126);for(let i=0;i<7;i++)doc.line(0,78+i*7,width,20+i*7);
  doc.setTextColor(234,204,160);doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text('A FAMILY FIELD GUIDE  /  AUSTRALIA',18,29);
  doc.setTextColor(249,244,231);doc.setFont('times','normal');doc.setFontSize(43);doc.text('The long way',18,103);doc.setFont('times','italic');doc.text('together.',18,120);
  doc.setFont('helvetica','normal');doc.setFontSize(11);doc.text('BRISBANE  /  SYDNEY  /  BRISBANE',18,143);
  doc.setDrawColor(234,204,160);doc.line(18,152,192,152);
  doc.setFontSize(10);doc.text('14 DECEMBER 2026 - 5 JANUARY 2027',18,164);doc.text('23 days  /  7 chapters  /  one family',18,173);
  doc.setTextColor(200,213,199);doc.setFontSize(9);
  doc.text('A planning guide, not turn-by-turn navigation.',18,height-36);
  doc.text('Check hours, tickets, road conditions and bookings before travel.',18,height-29);
}
export function createTripPDF(events:TripEvent[] = [],photos:PdfPhotoData = {}): jsPDF {
  const doc=new jsPDF({compress:false});makeCover(doc);doc.addPage();const w=writer(doc);
  w.line('THE JOURNEY AT A GLANCE',9,true,[101,116,83]);w.gap(3);
  w.line('A coast full of stories.',27,false,[31,68,53],{font:'times'});
  w.line('A day-by-day plan with family-added stops, shared day notes and lists, and spending totals. Expense details, pings, private notes, private addresses and document ticks are not included.',10);w.gap(3);
  const projection=allTripStops(events).map(exportPlace),tripDays=projectedDays(events).map(exportDay),logistics=projectedLogistics(events);
  const expenses=visibleExpenses(events),spent=expenses.filter(item=>item.data.planned!==true),planned=expenses.filter(item=>item.data.planned===true);
  if(spent.length)w.line(`Recorded shared spending: A$${spent.reduce((sum,event)=>sum+Number(event.data.amount),0).toFixed(2)} (${spent.length} entries)`,10,true);
  if(planned.length)w.line(`Ticket budget estimates (not purchases): A$${planned.reduce((sum,event)=>sum+Number(event.data.amount),0).toFixed(2)}`,10,true);
  w.line(`Family: ${logistics.familyHeadcount.adults} adults, ${logistics.familyHeadcount.teens} teens, ${logistics.familyHeadcount.kids} children; ${logistics.familyHeadcount.cars} cars.`,9);
  w.line(`General home area: ${omitPrivateLogistics(logistics.homeBase.area)}. Changing it does not move existing stops.`,9);
  w.line(`Flights: ${omitPrivateLogistics(logistics.flights.arrivalInfo)} | ${omitPrivateLogistics(logistics.flights.departureInfo)}`,9);
  w.line(`Rental: ${omitPrivateLogistics(logistics.rentalCar.vehicle)}; ${omitPrivateLogistics(logistics.rentalCar.pickupBranch)} ${omitPrivateLogistics(logistics.rentalCar.pickupTime)}; return ${omitPrivateLogistics(logistics.rentalCar.returnBranch)} ${omitPrivateLogistics(logistics.rentalCar.returnTime)}.`,9);
  w.line(`Sydney stay: ${omitPrivateLogistics(logistics.sydneyAirbnb.name)}; ${omitPrivateLogistics(logistics.sydneyAirbnb.checkIn)} to ${omitPrivateLogistics(logistics.sydneyAirbnb.checkOut)}.`,9);
  w.line('Original convoy research: RAV4 Hybrid and Uncle’s EV; see the current rental plan above. Confirm the EV model, range, CCS2 / Type 2, charging availability and backups. Coffs–Heatherbrae is roughly 360 km; plan a mid-coast charge and rest. Charge times and arrival are not guaranteed.',9);
  w.line('NSW double demerits: 24 Dec 2026–3 Jan 2027 for specified offences. NSW is one hour ahead of QLD; stop overnight if fatigued.',9);
  if(logistics.hotel.name)w.line(`Hotel: ${omitPrivateLogistics(logistics.hotel.name)}; ${omitPrivateLogistics(logistics.hotel.checkIn)} to ${omitPrivateLogistics(logistics.hotel.checkOut)}.`,9);
  w.line('Planner details do not change reservations. Private addresses, host notes and booking references are not included.',8);w.gap(5);
  const checks=checklistItems(events);
  const lists=sharedChecklistLists.map(([id,label])=>({label,items:checks.filter(item=>item.list===id)})).filter(list=>list.items.length);
  if(lists.length){
    w.line('SHARED CHECKLISTS',9,true,[101,116,83]);
    for(const list of lists){w.line(list.label,9,true);for(const item of list.items)w.line(`[${item.done?'x':' '}] ${omitPrivateLogistics(item.item)}`,9,false,[72,85,75],{indent:3});}
    w.line('Shared lists only; device-only document ticks are not included.',8);w.gap(5);
  }
  w.line('ORIGINAL CHAPTER THEMES - SEE CURRENT DAYS BELOW',9,true,[101,116,83]);
  for(const chapter of chapters){
    w.line(`${String(chapter.id).padStart(2,'0')}  ${chapter.dates}  |  ${chapter.title}  |  ${chapter.location}`,10,true);
    for(const day of tripDays.filter(item=>item.chapter===chapter.id&&item.locationUnverified))w.line(`Changed day ${day.number} area: ${day.location} (unverified).`,9);
  }
  w.gap(5);w.line('Plans and prices can change. Confirm opening hours and access with each venue; follow current road signs and official advice.',9,false,[101,116,83]);
  for(const chapter of chapters){
    doc.addPage();const section=writer(doc);
    section.line(`CHAPTER ${String(chapter.id).padStart(2,'0')}  /  ${chapter.dates}`,9,true,[153,113,73]);
    section.gap(3);section.line(chapter.title,26,false,[31,68,53],{font:'times'});
    section.line(`ORIGINAL THEME: ${chapter.location}  |  ${chapter.days}`,10,true,[101,116,83]);section.line(chapter.description,10);section.line('The dated days below reflect the current plan.',9);section.gap(5);section.rule();
    const chapterDays=tripDays.filter(item=>item.chapter===chapter.id);
    for(const [dayIndex,day] of chapterDays.entries()){
      const projectedPlaces=stopsForDay(projection,day.number),first=projectedPlaces[0];
      const dayTitle=`DAY ${day.number} | ${day.date} | ${day.title}`,dayMeta=`${day.location}  |  ${exportPace(day)}`;
      let firstHeight=0;
      if(first){
        const title=`${first.legacy?'[PREVIOUS PLAN - REVIEW]  ':''}${first.time?`${first.time}  `:''}${first.name}${first.free?' [FREE]':''}`;
        const details=[first.address,first.estimatedCostAud!==undefined?`Estimate: A$${first.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | ');
        firstHeight=section.measure(title,9,true,{indent:3})+section.measure(first.note,9,false,{indent:3})+(details?section.measure(details,9,false,{indent:3}):0)+photoHeight(section,day,first,photos,60,37)+3;
      }
      // Avoid leaving a day heading on a page without any of its stops.
      section.ensure(Math.min(245,section.measure(dayTitle,11,true)+section.measure(dayMeta,9,true)+section.measure(exportOverview(day),9)+2+firstHeight));
      section.line(dayTitle,11,true,[31,68,53]);
      section.line(dayMeta,9,true,[153,113,73]);
      section.line(exportOverview(day),9);
      if(day.summaryNotes)section.line(day.summaryNotes,9);
      if(day.weatherTip)section.line(`WEATHER: ${day.weatherTip}`,9);
      if(day.driveWarning)section.line(`DRIVING: ${day.driveWarning}`,9,true,[150,94,48]);
      section.gap(2);
      for(const place of projectedPlaces){
        const title=`${place.legacy?'[PREVIOUS PLAN - REVIEW]  ':''}${place.time?`${place.time}  `:''}${place.name}${place.free?' [FREE]':''}`;
        const details=[place.address,place.estimatedCostAud!==undefined?`Estimate: A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | ');
        section.ensure(Math.min(245,section.measure(title,9,true,{indent:3})+section.measure(place.note,9,false,{indent:3})+(details?section.measure(details,9,false,{indent:3}):0)+photoHeight(section,day,place,photos,60,37)+3));
        section.line(title,9,true,[48,61,54],{indent:3});
        section.line(place.note,9,false,[72,85,75],{indent:3});
        if(place.address||place.estimatedCostAud!==undefined)section.line([place.address,place.estimatedCostAud!==undefined?`Estimate: A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | '),9,false,[72,85,75],{indent:3});
        addPhoto(section,day,place,photos);section.gap(2);
      }
      for(const note of visibleDayNotes(events,day.number))section.line(`SHARED NOTE: ${omitPrivateLogistics(String(note.data.note))}`,9,false,[72,85,75],{indent:3});
      const alert=currentDayAlert(day,projectedPlaces);if(alert)section.line(`${day.locationUnverified?'ORIGINAL PLAN NOTE - REVIEW':'PLANNING NOTE'}: ${alert}`,9,true,[150,94,48]);
      // The next chapter starts on a new page; a trailing separator can otherwise
      // create an empty page when the last stop ends near the bottom margin.
      if(dayIndex<chapterDays.length-1){section.gap(3);section.rule(false);}
    }
  }
  addFooters(doc);return doc;
}
export async function downloadTripPDF(events:TripEvent[] = []) {
  const projection=allTripStops(events),pairs=projectedDays(events).flatMap(day=>stopsForDay(projection,day.number).map(place=>({day,place})));
  createTripPDF(events,await loadPdfPhotos(pairs)).save('the-long-way-master-itinerary.pdf');
}
export function createDayPDF(day:Day,events:TripEvent[] = [],photos:PdfPhotoData = {}):jsPDF {
  day=exportDay(projectedDays(events)[day.number-1]||day);
  const doc=new jsPDF({compress:false}),w=writer(doc),projection=allTripStops(events).map(exportPlace),places=stopsForDay(projection,day.number);
  doc.setFillColor(29,58,50);doc.rect(0,0,210,11,'F');
  w.line('THE LONG WAY  /  DAY NOTE',9,true,[101,116,83]);w.gap(3);
  w.line(`Day ${day.number}: ${day.title}`,25,false,[31,68,53],{font:'times'});
  w.line(`${day.date}  |  ${day.location}  |  ${exportPace(day)}`,9,true,[153,113,73]);w.gap(3);
  w.line(exportOverview(day),10);
  if(day.summaryNotes)w.line(day.summaryNotes,9);if(day.weatherTip)w.line(`WEATHER: ${day.weatherTip}`,9);if(day.driveWarning)w.line(`DRIVING: ${day.driveWarning}`,9,true,[150,94,48]);
  const alert=currentDayAlert(day,places);if(alert)w.line(`${day.locationUnverified?'ORIGINAL PLAN NOTE - REVIEW':'PLANNING NOTE'}: ${alert}`,9,true,[150,94,48]);w.gap(3);w.rule();
  for(const place of places){
    const title=`${place.legacy?'[PREVIOUS PLAN - REVIEW]  ':''}${place.time?`${place.time}  `:''}${place.name}${place.free?' [FREE]':''}`;
    const details=[place.address,place.estimatedCostAud!==undefined?`Estimate: A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | ');
    w.ensure(Math.min(245,w.measure(title,11,true)+w.measure(place.note,10)+(details?w.measure(details,9):0)+photoHeight(w,day,place,photos,100,55)+14));
    w.line(title,11,true,[31,68,53]);
    w.line(place.note,10,false,[72,85,75]);
    if(place.address||place.estimatedCostAud!==undefined)w.line([place.address,place.estimatedCostAud!==undefined?`Estimate: A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | '),9);
    addPhoto(w,day,place,photos,100,55);const url=exportMapUrl(place);
    if(url)w.line('Open this place in Maps (online)',8,false,[37,111,92],{indent:3,link:url});
    else w.line('Private accommodation location is not included.',8,false,[72,85,75],{indent:3});w.gap(2);w.rule();
  }
  for(const note of visibleDayNotes(events,day.number))w.line(`SHARED NOTE: ${omitPrivateLogistics(String(note.data.note))}`,9,false,[72,85,75]);
  w.line('Hours, prices, access and map results are not verified. Confirm before travel.',9,true,[150,94,48]);
  addFooters(doc);return doc;
}
export async function downloadDayPDF(day:Day,events:TripEvent[] = []){
  const pairs=stopsForDay(allTripStops(events),day.number).map(place=>({day,place}));
  createDayPDF(day,events,await loadPdfPhotos(pairs)).save(`day-${day.number}-itinerary.pdf`);
}
function drawQr(doc:jsPDF,url:string,x:number,y:number,size:number){
  const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules,quiet=4,cell=size/(qr.size+quiet*2);
  doc.setFillColor(255,255,255);doc.rect(x,y,size,size,'F');doc.setFillColor(31,68,53);
  for(let row=0;row<qr.size;row++)for(let col=0;col<qr.size;col++)if(qr.get(row,col))doc.rect(x+(col+quiet)*cell,y+(row+quiet)*cell,cell+.03,cell+.03,'F');
}
export function createPlacePDF(day: Day, place: Place, photos:PdfPhotoData = {}): jsPDF {
  const url=exportMapUrl(place);day=exportDay(day);place=exportPlace(place);
  const doc=new jsPDF({compress:false}),w=writer(doc);
  doc.setFillColor(29,58,50);doc.rect(0,0,210,11,'F');
  w.line('THE LONG WAY  /  PLACE NOTE',9,true,[101,116,83]);w.gap(5);
  w.line(place.name,25,false,[31,68,53],{font:'times'});
  w.line(`DAY ${day.number}  |  ${day.date}  |  ${day.location}`,9,true,[153,113,73]);w.gap(6);w.rule();
  w.line('THE LITTLE DETAILS',9,true,[101,116,83]);w.gap(2);w.line(place.note,11);
  if(place.time||place.address||place.estimatedCostAud!==undefined)w.line([place.time,place.address,place.estimatedCostAud!==undefined?`Estimate: A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | '),10);w.gap(5);
  w.line(place.free?'Marked as free to visit. Check current conditions.':'Tickets, prices and opening hours are not verified. Check before visiting.',10,true,[150,94,48]);
  if(day.locationUnverified)w.line('Location and time zone unverified; confirm before travel.',9,true,[150,94,48]);
  if(day.alert){w.gap(3);w.line(`${day.locationUnverified?'ORIGINAL DAY NOTE - REVIEW':'DAY NOTE'}: ${day.alert}`,9,false,[72,85,75]);}
  w.gap(3);addPhoto(w,day,place,photos,115,60);
  if(url){
    w.gap(8);w.ensure(54);const y=w.getY();drawQr(doc,url,16,y,38);
    doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(31,68,53);doc.text('Open this place in Maps',61,y+9);
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(72,85,75);
    const explanation=doc.splitTextToSize('Scan the code or tap this link. Google Maps requires a connection; verify the result before travel.',120);
    doc.text(explanation,61,y+17);doc.setTextColor(37,111,92);doc.textWithLink('OPEN GOOGLE MAPS',61,y+32,{url});
  }else{w.gap(4);w.line('Private accommodation locations are not included in this export.',9);}
  doc.setTextColor(104,121,108);doc.setFontSize(8);doc.text('The map result is a planning aid, not verified navigation.',16,278);
  addFooters(doc);return doc;
}
export async function downloadPlacePDF(day: Day, place: Place) {
  createPlacePDF(day, place,await loadPdfPhotos([{day,place}])).save(`day-${day.number}-${place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`);
}
