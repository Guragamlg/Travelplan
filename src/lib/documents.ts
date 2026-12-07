'use client';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { chapters, days, mapsUrl, type Day, type Place } from './trip';
import { allTripStops, currentDayAlert, stopsForDay, visibleDayNotes, visibleExpenses } from './trip-events';
import type { TripEvent } from './storage';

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
  const start = day.date.replaceAll('-', '');
  const endDate = new Date(`${day.date}T12:00:00Z`); endDate.setUTCDate(endDate.getUTCDate() + 1);
  const end = endDate.toISOString().slice(0, 10).replaceAll('-', '');
  const description = `${day.intro}\n\n${day.places.map(place => `${place.time?`${place.time} `:''}${place.name}: ${place.note}`).join('\n')}${sharedNotes.length?`\n\nShared notes:\n${sharedNotes.join('\n')}`:''}\n\nTimes and opening hours can change.`;
  const returnHere=day.places.some(place=>'id' in place ? place.id==='base-6-0' : place.name==='Hertz Ipswich Downtown');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//The Long Way//Family Road Trip//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    `UID:longway-day-${day.number}-${start}@family-trip`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`,
    `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${escapeICS(`Day ${day.number}: ${day.title}`)}`,
    `LOCATION:${escapeICS(day.location)}`, `DESCRIPTION:${escapeICS(description)}`,
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT12H',`DESCRIPTION:${escapeICS(`Day ${day.number}: ${day.title}`)}`,'END:VALARM',
    'END:VEVENT',
    ...(day.date==='2026-12-19' && returnHere ? ['BEGIN:VEVENT',
      'UID:longway-hertz-return-20261219@family-trip',`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')}`,
      'DTSTART:20261219T000000Z','DTEND:20261219T003000Z','SUMMARY:Hertz Ipswich return - 10 am Brisbane time',
      `LOCATION:${escapeICS('Hertz Ipswich Downtown, 501 Warwick Road, Yamanto QLD')}`,
      'DESCRIPTION:Return at 10 am. Treat 11 am as the hard planning cutoff; confirm hours directly.',
      'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT45M','DESCRIPTION:Leave for Hertz return - 9:15 am Brisbane time','END:VALARM','END:VEVENT'] : []),
    'END:VCALENDAR',''].map(foldICS).join('\r\n');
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
  const line = (text: string, size = 10, bold = false, color: [number, number, number] = [48, 61, 54], options?:{indent?:number; font?:'helvetica'|'times'}) => {
    const indent=options?.indent||0;
    doc.setFont(options?.font||'helvetica', bold ? 'bold' : 'normal');doc.setFontSize(size);doc.setTextColor(...color);
    const rows:string[] = doc.splitTextToSize(pdfText(text),width - 32 - indent);
    const height=size*.43+1;
    for(const row of rows){ensure(height);doc.text(row,16+indent,y);y+=height;}
    y+=1;
  };
  const rule=()=>{ensure(7);doc.setDrawColor(217,225,216);doc.line(16,y,width-16,y);y+=6;};
  return {line,ensure,rule,gap:(amount=4)=>{y+=amount;},getY:()=>y};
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
export function createTripPDF(events:TripEvent[] = []): jsPDF {
  const doc=new jsPDF({compress:false});makeCover(doc);doc.addPage();const w=writer(doc);
  w.line('THE JOURNEY AT A GLANCE',9,true,[101,116,83]);w.gap(3);
  w.line('A coast full of stories.',27,false,[31,68,53],{font:'times'});
  w.line('A day-by-day plan with family-added stops, shared day notes and a spending total. Expense details, pings, private notes, private addresses and document ticks are not included.',10);w.gap(3);
  const projection=allTripStops(events);
  const expenses=visibleExpenses(events);if(expenses.length)w.line(`Recorded shared spending: A$${expenses.reduce((sum,event)=>sum+Number(event.data.amount),0).toFixed(2)} (${expenses.length} entries)`,10,true);w.gap(5);
  for(const chapter of chapters){w.line(`${String(chapter.id).padStart(2,'0')}  ${chapter.dates}  |  ${chapter.title}  |  ${chapter.location}`,10,true);}
  w.gap(5);w.line('Plans and prices can change. Confirm opening hours and access with each venue; follow current road signs and official advice.',9,false,[101,116,83]);
  for(const chapter of chapters){
    doc.addPage();const section=writer(doc);
    section.line(`CHAPTER ${String(chapter.id).padStart(2,'0')}  /  ${chapter.dates}`,9,true,[153,113,73]);
    section.gap(3);section.line(chapter.title,26,false,[31,68,53],{font:'times'});
    section.line(`${chapter.location}  |  ${chapter.days}`,10,true,[101,116,83]);section.line(chapter.description,10);section.gap(5);section.rule();
    for(const day of days.filter(item=>item.chapter===chapter.id)){
      section.ensure(34);section.line(`DAY ${day.number} | ${day.date} | ${day.title}`,11,true,[31,68,53]);
      section.line(`${day.location}  |  ${day.pace}`,9,true,[153,113,73]);
      section.line(day.intro,9);section.gap(2);
      const projectedPlaces=stopsForDay(projection,day.number);
      for(const place of projectedPlaces){
        section.ensure(14);section.line(`${place.time?`${place.time}  `:''}${place.name}${place.free?' [FREE]':''}`,9,true,[48,61,54],{indent:3});
        section.line(place.note,9,false,[72,85,75],{indent:3});
        if(place.address||place.estimatedCostAud!==undefined)section.line([place.address,place.estimatedCostAud!==undefined?`Estimate: A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | '),9,false,[72,85,75],{indent:3});
      }
      for(const note of visibleDayNotes(events,day.number))section.line(`SHARED NOTE: ${String(note.data.note)}`,9,false,[72,85,75],{indent:3});
      const alert=currentDayAlert(day,projectedPlaces);if(alert)section.line(`PLANNING NOTE: ${alert}`,9,true,[150,94,48]);
      section.gap(3);section.rule();
    }
  }
  addFooters(doc);return doc;
}
export function downloadTripPDF(events:TripEvent[] = []) { createTripPDF(events).save('the-long-way-master-itinerary.pdf'); }
function drawQr(doc:jsPDF,url:string,x:number,y:number,size:number){
  const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules,quiet=4,cell=size/(qr.size+quiet*2);
  doc.setFillColor(255,255,255);doc.rect(x,y,size,size,'F');doc.setFillColor(31,68,53);
  for(let row=0;row<qr.size;row++)for(let col=0;col<qr.size;col++)if(qr.get(row,col))doc.rect(x+(col+quiet)*cell,y+(row+quiet)*cell,cell+.03,cell+.03,'F');
}
export function createPlacePDF(day: Day, place: Place): jsPDF {
  const doc=new jsPDF({compress:false}),w=writer(doc),url=mapsUrl(place.name,place.coordinates);
  doc.setFillColor(29,58,50);doc.rect(0,0,210,11,'F');
  w.line('THE LONG WAY  /  PLACE NOTE',9,true,[101,116,83]);w.gap(5);
  w.line(place.name,25,false,[31,68,53],{font:'times'});
  w.line(`DAY ${day.number}  |  ${day.date}  |  ${day.location}`,9,true,[153,113,73]);w.gap(6);w.rule();
  w.line('THE LITTLE DETAILS',9,true,[101,116,83]);w.gap(2);w.line(place.note,11);
  if(place.time||place.address||place.estimatedCostAud!==undefined)w.line([place.time,place.address,place.estimatedCostAud!==undefined?`Estimate: A$${place.estimatedCostAud.toFixed(2)}`:''].filter(Boolean).join(' | '),10);w.gap(5);
  w.line(place.free?'Marked as free to visit. Check current conditions.':'Tickets, prices and opening hours are not verified. Check before visiting.',10,true,[150,94,48]);
  if(day.alert){w.gap(3);w.line(`DAY NOTE: ${day.alert}`,9,false,[72,85,75]);}
  if(place.photoSource){w.gap(3);w.line(`Photo credit: ${place.photoCredit||'Wikimedia'} / ${place.photoLicense||'see source'}`,8);}
  w.gap(8);w.ensure(54);const y=w.getY();drawQr(doc,url,16,y,38);
  doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(31,68,53);doc.text('Open this place in Maps',61,y+9);
  doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(72,85,75);
  const explanation=doc.splitTextToSize('Scan the code or tap this link. Google Maps requires a connection; verify the result before travel.',120);
  doc.text(explanation,61,y+17);doc.setTextColor(37,111,92);doc.textWithLink('OPEN GOOGLE MAPS',61,y+32,{url});
  doc.setTextColor(104,121,108);doc.setFontSize(8);doc.text('The map result is a planning aid, not verified navigation.',16,278);
  return doc;
}
export function downloadPlacePDF(day: Day, place: Place) {
  createPlacePDF(day, place).save(`day-${day.number}-${place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`);
}
