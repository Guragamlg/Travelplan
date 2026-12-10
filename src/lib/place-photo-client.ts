import {photoIsExcluded,photoIdentityKeys} from './photo-identity';
import {safeSharedEvent} from './validate-shared-event';
import {usedPhotoKeys, type ResolvedPlacePhoto} from './place-photos';
import type {Place} from './trip';
import {privatePlaceLookup} from './logistics-privacy';

function candidate(value:unknown):ResolvedPlacePhoto|null{
  if(!value||typeof value!=='object')return null;
  const p=value as Record<string,unknown>;
  if(typeof p.url!=='string'||typeof p.source!=='string'||typeof p.credit!=='string'||typeof p.license!=='string'||
    typeof p.sha1!=='string'||!/^[a-f0-9]{40}$/i.test(p.sha1)||typeof p.alt!=='string'||p.alt.length>250||
    typeof p.caption!=='string'||p.caption.length>250)return null;
  const licenseUrl=typeof p.licenseUrl==='string'&&p.licenseUrl?p.licenseUrl:undefined;
  const data={day:1,name:'Photo preview',note:'',photo:p.url,photoSource:p.source,photoCredit:p.credit,photoLicense:p.license,photoHash:p.sha1,...(licenseUrl?{photoLicenseUrl:licenseUrl}:{})};
  if(!safeSharedEvent({id:'preview-photo',kind:'place',createdAt:new Date().toISOString(),data}))return null;
  return {url:p.url,source:p.source,credit:p.credit,license:p.license,licenseUrl,sha1:p.sha1,alt:p.alt,caption:p.caption,illustrative:false};
}
export async function findPlacePhoto(place:string,location:string,stops:ReadonlyArray<Place>,signal?:AbortSignal):Promise<ResolvedPlacePhoto|null>{
  if(privatePlaceLookup(place,location))throw new Error('Private or accommodation details cannot be sent to photo search.');
  const exclude=usedPhotoKeys(stops);
  const response=await fetch('/api/place-photo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({place,location,exclude}),signal});
  if(!response.ok)throw new Error('Photo lookup unavailable. You can add the stop without one.');
  const json=await response.json();const result=candidate(json?.photo);
  if(result&&photoIsExcluded(result,new Set(exclude)))return null;
  return result;
}
/** Compact event fields keep even a fully detailed stop below the 15-field sync cap. */
export function photoEventFields(photo:ResolvedPlacePhoto):Record<string,string>{
  return {photo:photo.url,photoSource:photo.source,photoCredit:photo.credit,photoLicense:photo.license,...(photo.sha1?{photoHash:photo.sha1}:{}),...(photo.licenseUrl?{photoLicenseUrl:photo.licenseUrl}:{})};
}
export function photoAlreadyUsed(photo:ResolvedPlacePhoto,stops:ReadonlyArray<Place>):boolean{
  return photoIsExcluded(photo,new Set(usedPhotoKeys(stops)))||!photoIdentityKeys(photo).length;
}
