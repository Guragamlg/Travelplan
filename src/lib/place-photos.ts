import type { Day, Place } from './trip';
import { placePhotos } from '../data/placePhotos';
import { attractionPhotos } from '../data/attractionPhotos';
import { attractionById, attractionPhoto } from './attraction-guide';
import { photoIdentityKeys } from './photo-identity';

type PhotoInfo = {name:string; caption:string; alt:string};
const photos:Record<string, PhotoInfo> = {
  coast:{name:'coast',caption:'BURLEIGH HEADS, QLD',alt:'Aerial view of Burleigh Heads beach'},
  brisbane:{name:'brisbane',caption:'BRISBANE, QLD',alt:'The Brisbane skyline and river'},
  sydney:{name:'sydney',caption:'SYDNEY HARBOUR, NSW',alt:'Sydney Opera House and Harbour Bridge'},
  mountains:{name:'mountains',caption:'BLUE MOUNTAINS, NSW',alt:'The Three Sisters in the Blue Mountains'},
  byron:{name:'byron',caption:'CAPE BYRON, NSW',alt:'Cape Byron lighthouse'},
  fireworks:{name:'fireworks',caption:'SYDNEY HARBOUR, NSW',alt:'Fireworks over Sydney Harbour'},
  koala:{name:'koala',caption:'WILDLIFE PHOTO · SYDNEY',alt:'A koala photographed in Sydney'},
  kangaroo:{name:'kangaroo',caption:'WILDLIFE PHOTO · WA',alt:'A kangaroo photographed in Western Australia'},
  dunes:{name:'dunes',caption:'PORT STEPHENS, NSW',alt:'Sand dunes at Port Stephens'},
  southbank:{name:'southbank',caption:'SOUTH BANK, BRISBANE',alt:'Streets Beach at South Bank, Brisbane'},
  bondi:{name:'bondi',caption:'BONDI BEACH, SYDNEY',alt:'Bondi Beach and the coastal walk'},
  kiama:{name:'kiama',caption:'KIAMA LIGHTHOUSE, NSW',alt:'Kiama Lighthouse and coastline'},
  opera:{name:'opera',caption:'SYDNEY OPERA HOUSE',alt:'Sydney Opera House at sunset'},
  ferry:{name:'ferry',caption:'SYDNEY HARBOUR FERRY',alt:'A Sydney ferry on the harbour'},
  tamborine:{name:'tamborine',caption:'TAMBORINE MOUNTAIN, QLD',alt:'A waterfall on Tamborine Mountain'},
  surfers:{name:'surfers',caption:'SURFERS PARADISE, QLD',alt:'Surfers Paradise and the Q1 tower'},
  taronga:{name:'taronga',caption:'TARONGA, SYDNEY',alt:'Two koalas photographed at Taronga'},
};
export function dayPhoto(day:Day):PhotoInfo { return photos[day.image] || photos.coast; }

export type ResolvedPlacePhoto = {
  url:string; localUrl?:string; source:string; credit:string; license:string; licenseUrl?:string;
  alt:string; caption:string; illustrative:boolean; focus?:string; sha1?:string;
};
/** Resolve by durable identity, not by day, category or a fuzzy name match. A
 * renamed stop intentionally has no stale image. */
export function licenseLink(license:string):string|undefined {
  const match=license.match(/^CC BY(-SA)? ([234]\.[05])$/i);
  if(match)return `https://creativecommons.org/licenses/by${match[1]?'-sa':''}/${match[2]}/`;
  if(license==='CC0')return 'https://creativecommons.org/publicdomain/zero/1.0/';
  return undefined;
}
function sourceTitle(source:string):string {
  try{return decodeURIComponent(new URL(source).pathname.replace(/^\/wiki\/File:/i,'')).replace(/_/g,' ').replace(/\.[a-z0-9]+$/i,'');}catch{return 'Wikimedia image';}
}
export function placePhoto(_day:Day,place:Place):ResolvedPlacePhoto|null {
  if(place.photoInvalidated)return null;
  const built=place.id?placePhotos[place.id]:undefined;
  if(built)return place.name===built.stopName?built:null;
  // Only the six independent catalogue photos are attached to new stops.
  // Representative photos borrowed from existing stops remain in the guide,
  // avoiding silent reuse of another stop's image in the plan or PDFs.
  const attraction=place.attractionId?attractionById(place.attractionId):undefined;
  if(attraction&&place.name===attraction.name&&attraction.photo.type==='attraction')return attractionPhoto(attraction);
  if(!place.photoUrl||!place.photoSource||!place.photoCredit||!place.photoLicense)return null;
  return {url:place.photoUrl,source:place.photoSource,credit:place.photoCredit,license:place.photoLicense,
    licenseUrl:place.photoLicenseUrl||licenseLink(place.photoLicense),sha1:place.photoHash,alt:place.photoAlt||`Suggested photo: ${sourceTitle(place.photoSource)}`,
    caption:place.photoCaption||`Suggested · ${sourceTitle(place.photoSource)} · verify match`,illustrative:false};
}
/** All visible stop identities are sent as exclusions, not just the current day.
 * This also catches different thumbnail sizes of the same Commons file. */
export function usedPhotoKeys(stops:ReadonlyArray<Place>):string[]{
  const keys=new Set<string>([...Object.values(placePhotos),...Object.values(attractionPhotos)].flatMap(photoIdentityKeys));
  for(const stop of stops){
    const built=stop.id?placePhotos[stop.id]:undefined;
    const info=built&&stop.name===built.stopName?built:stop.photoUrl?{url:stop.photoUrl,source:stop.photoSource,sha1:stop.photoHash}:null;
    if(info)for(const key of photoIdentityKeys(info))keys.add(key);
  }
  return [...keys];
}
