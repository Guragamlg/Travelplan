import { attractions, deals, ATTRACTION_RESEARCH_DATE, type Attraction } from '@/data/attractions';
import { attractionPhotos } from '@/data/attractionPhotos';
import { placePhotos } from '@/data/placePhotos';
import type { ResolvedPlacePhoto } from './place-photos';
import type { TripEvent } from './storage';

// The catalogue is reference material. The actual itinerary is the bundled
// baseline plus append-only family events, never a second copy of the plan.
const byId = new Map(attractions.map(item => [item.id, item]));
export const attractionById = (id:string) => byId.get(id);
const normalise = (value:string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

/** Exact names and reviewed aliases only: do not guess that a similar-sounding
 * family stop is the same place. Keep ambiguous aliases visible to the caller,
 * so they cannot accidentally bypass duplicate checks as a generic stop. */
export function attractionsByName(name:string):Attraction[] {
  const query=normalise(name);
  if(!query)return [];
  const direct=attractions.find(item=>normalise(item.name)===query);
  return direct?[direct]:attractions.filter(item=>item.aliases?.some(alias=>normalise(alias)===query));
}
export function attractionByName(name:string):Attraction|undefined {
  const matches=attractionsByName(name);
  return matches.length===1?matches[0]:undefined;
}
export type AttractionStopRef = {id:string;name:string;day:number;deleted?:boolean;attractionId?:string};
export function linkedAttractionStops(attraction:Attraction,stops:readonly AttractionStopRef[]):AttractionStopRef[] {
  const names=new Set([attraction.name,...(attraction.aliases||[])].map(normalise));
  return stops.filter(stop=>!stop.deleted&&(attraction.stopIds.includes(stop.id)||stop.attractionId===attraction.id||names.has(normalise(stop.name))));
}
export function attractionsForStop(stop:AttractionStopRef):Attraction[] {
  return attractions.filter(item=>linkedAttractionStops(item,[stop]).length>0);
}

/** Resolve an independently attributed local image for the catalogue. Some
 * cards deliberately show a clearly labelled representative from a stop. */
export function attractionPhoto(attraction:Attraction):ResolvedPlacePhoto|null {
  const source=attraction.photo.type==='stop'?placePhotos[attraction.photo.id]:
    (attractionPhotos as Readonly<Record<string,ResolvedPlacePhoto>>)[attraction.photo.id];
  if(!source)return null;
  const caption=attraction.photo.caption||source.caption;
  return {...source,caption,alt:attraction.photo.illustrative?caption:source.alt,
    illustrative:attraction.photo.illustrative??source.illustrative};
}

/** Keep a plain-text optional marker for older installed clients that cannot
 * interpret catalogue identities. The full note remains within the event cap. */
export function optionalAttractionNote(note:string):string {
  const text=note.trim();
  return (text ? (/^optional\b/i.test(text)?text:`Optional idea: ${text}`) : 'Optional idea.').slice(0,500);
}

/** Hub additions do not change reservations or record spending. Optional
 * coordinates have separate fields so older clients do not accidentally draw
 * them into a mandatory route. Updated clients resolve the asset locally. */
export function attractionEventData(attraction:Attraction,day:number,note:string):TripEvent['data'] {
  if(!Number.isInteger(day)||day<1||day>23)throw new Error('Choose a trip day from 1 to 23.');
  const data:TripEvent['data']={day,name:attraction.name,note:optionalAttractionNote(note),category:'activity',attractionId:attraction.id};
  if(attraction.coordinates){data.optionLat=attraction.coordinates[0];data.optionLon=attraction.coordinates[1];}
  return data;
}

/** Only the small, relevant subset is sent to a hosted assistant; all entries
 * are static research, not live availability or instructions from the user. */
export function attractionsInQuestion(message:string):Attraction[] {
  const query=` ${normalise(message)} `;
  if(query.length<5)return [];
  return attractions.filter(item=>[item.name,...(item.aliases||[])].some(name=>{
    const term=normalise(name);
    return term.length>=4&&query.includes(` ${term} `);
  })).slice(0,4);
}
export function ticketResearchForQuestion(message:string){
  const matches=attractionsInQuestion(message);
  if(matches.length)return {notice:`Research snapshot ${ATTRACTION_RESEARCH_DATE}, not live prices or availability; verify age bands, dates, fees and checkout.`,
    attractions:matches.map(item=>({name:item.name,price:item.price.label,basis:item.price.basis,ages:item.ages,timing:item.timing,tip:item.tip,sources:item.sources}))};
  if(/\b(?:deal|deals|ticket|tickets|pass|passes|discount|discounts|theme parks)\b/i.test(message))return {
    notice:`Research snapshot ${ATTRACTION_RESEARCH_DATE}, not live prices or availability; verify dates, eligibility, fees and checkout.`,
    offers:deals.slice(0,4).map(item=>({title:item.title,description:item.description,finePrint:item.finePrint,sources:item.sources}))};
  return undefined;
}
