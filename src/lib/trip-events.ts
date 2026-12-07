import type { TripEvent } from './storage';
import type { Day, Place } from './trip';

export function placesForDay(day: Day, events: TripEvent[]): Place[] {
  const added: Place[] = events.filter(event => event.kind === 'place' && event.data.day === day.number).map(event => {
    const {name,note,free,lat,lon,photo,photoSource,photoCredit,photoLicense} = event.data;
    const coordinates: [number,number] | undefined = typeof lat === 'number' && typeof lon === 'number' && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 ? [lat,lon] : undefined;
    const safePhoto = typeof photo === 'string' && (photo.startsWith('https://upload.wikimedia.org/') || photo.startsWith('https://thumb.wikimedia.org/'));
    const safeSource = typeof photoSource === 'string' && (photoSource.startsWith('https://commons.wikimedia.org/wiki/File:') || photoSource.startsWith('https://en.wikipedia.org/wiki/File:'));
    const attributed = safePhoto && safeSource && typeof photoCredit === 'string' && !!photoCredit.trim() && typeof photoLicense === 'string' && !!photoLicense.trim();
    return {name:String(name),note:String(note),kind:'sight',free:free===true,coordinates,photoUrl:attributed ? photo as string : undefined,photoSource:attributed ? photoSource as string : undefined,photoCredit:attributed ? photoCredit as string : undefined,photoLicense:attributed ? photoLicense as string : undefined};
  });
  return [...day.places, ...added].map(place => {
    const last = [...events].reverse().find(event => event.kind === 'note' && event.data.day === day.number && event.data.target === place.name);
    return last ? {...place, note:String(last.data.note)} : place;
  });
}
