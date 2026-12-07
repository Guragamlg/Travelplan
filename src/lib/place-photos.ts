import type { Day, Place } from './trip';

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
export function placePhoto(day:Day, place:Place):PhotoInfo {
  const name=place.name.toLowerCase();
  if (name.includes('south bank') || name.includes('streets beach')) return photos.southbank;
  if (name.includes('bondi')) return photos.bondi;
  if (name.includes('taronga')) return photos.taronga;
  if (name.includes('opera house')) return photos.opera;
  if (name.includes('manly ferry')) return photos.ferry;
  if (name.includes('kiama')) return photos.kiama;
  if (name.includes('tamborine')) return photos.tamborine;
  if (name.includes('surfers paradise') || name.includes('skypoint')) return photos.surfers;
  if (name.includes('three sisters') || name.includes('echo point')) return photos.mountains;
  if (name.includes('cape byron')) return photos.byron;
  if (name.includes('burleigh heads')) return photos.coast;
  if (name.includes('sand dunes')) return photos.dunes;
  if (name.includes('fireworks')) return photos.fireworks;
  // A caption explicitly identifies the real image instead of implying it shows the particular stop.
  return dayPhoto(day);
}
