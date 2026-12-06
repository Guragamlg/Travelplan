'use client';
import { jsPDF } from 'jspdf';
import { chapters, days, type Day, type Place } from './trip';
import { placesForDay } from './trip-events';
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
export function calendarText(day: Day): string {
  const start = day.date.replaceAll('-', '');
  const endDate = new Date(`${day.date}T12:00:00Z`); endDate.setUTCDate(endDate.getUTCDate() + 1);
  const end = endDate.toISOString().slice(0, 10).replaceAll('-', '');
  const description = `${day.intro}\n\n${day.places.map(place => `${place.name}: ${place.note}`).join('\n')}\n\nTimes and opening hours can change.`;
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//The Long Way//Family Road Trip//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    `UID:longway-day-${day.number}-${start}@family-trip`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`,
    `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${escapeICS(`Day ${day.number}: ${day.title}`)}`,
    `LOCATION:${escapeICS(day.location)}`, `DESCRIPTION:${escapeICS(description)}`,
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT12H',`DESCRIPTION:${escapeICS(`Day ${day.number}: ${day.title}`)}`,'END:VALARM',
    'END:VEVENT','END:VCALENDAR',''].map(foldICS).join('\r\n');
}
export function downloadCalendar(day: Day) {
  const blob = new Blob([calendarText(day)], {type:'text/calendar;charset=utf-8'});
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = `day-${day.number}-calendar.ics`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function writer(doc: jsPDF) {
  let y = 22; const width = doc.internal.pageSize.getWidth();
  const line = (text: string, size = 10, bold = false, color: [number, number, number] = [48, 61, 54]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color);
    const rows: string[] = doc.splitTextToSize(text, width - 32);
    const lineHeight = size * 0.44 + 1;
    for (const row of rows) {
      if (y + lineHeight > 275) { doc.addPage(); y = 20; }
      doc.text(row, 16, y); y += lineHeight;
    }
    y += 1;
  };
  return {line, gap: (amount = 4) => { y += amount; }};
}
export function createTripPDF(events:TripEvent[] = []): jsPDF {
  const doc = new jsPDF(); const w = writer(doc);
  w.line('THE LONG WAY', 23, true, [31, 68, 53]);
  w.line('A family road trip / 14 December 2026 – 5 January 2027', 11);
  w.line('Times, prices and opening hours can change. Confirm before travelling.', 9); w.gap(8);
  for (const chapter of chapters) {
    w.line(`CHAPTER ${chapter.id} — ${chapter.title.toUpperCase()}`, 13, true, [101, 116, 83]); w.gap(2);
    for (const day of days.filter(item => item.chapter === chapter.id)) {
      w.line(`DAY ${day.number} | ${day.date} | ${day.title}`, 11, true);
      w.line(`${day.location} · ${day.pace}`, 9); w.line(day.intro, 9);
      for (const place of placesForDay(day,events)) w.line(`• ${place.name}${place.free ? ' [FREE]' : ''}: ${place.note}`, 9);
      if (day.alert) w.line(`NOTE: ${day.alert}`, 9, true, [150, 94, 48]);
      w.gap(3);
    }
    w.gap(5);
  }
  return doc;
}
export function downloadTripPDF(events:TripEvent[] = []) { createTripPDF(events).save('the-long-way-master-itinerary.pdf'); }
export function createPlacePDF(day: Day, place: Place): jsPDF {
  const doc = new jsPDF(); const w = writer(doc);
  w.line('THE LONG WAY / PLACE NOTE', 11, true, [101, 116, 83]); w.gap(5);
  w.line(place.name, 24, true, [31, 68, 53]); w.line(`Day ${day.number} · ${day.date} · ${day.location}`, 10); w.gap(7);
  w.line(place.note, 11); w.gap(7);
  w.line(place.free ? 'Marked as free to visit. Check current conditions.' : 'Check current tickets, hours and conditions before visiting.', 10, true);
  w.line('Use the itinerary’s Maps link for directions when online.', 9);
  return doc;
}
export function downloadPlacePDF(day: Day, place: Place) {
  createPlacePDF(day, place).save(`day-${day.number}-${place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`);
}
