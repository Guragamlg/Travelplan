'use client';
import {useEffect,useState} from 'react';
import {Camera,Expand} from 'lucide-react';
import type {Day,Place} from '@/lib/trip';
import {placePhoto,type ResolvedPlacePhoto} from '@/lib/place-photos';
import {Dialog} from './ui';

export function PhotoAttribution({photo}:{photo:ResolvedPlacePhoto}){
  return <span>Photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.credit}</a> · {photo.licenseUrl?<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>:photo.license} · Wikimedia · resized; thumbnails may be cropped</span>;
}
export function PlacePhotoDialog({photo,name,onClose}:{photo:ResolvedPlacePhoto;name:string;onClose:()=>void}){
  return <Dialog title={name} subtitle={photo.caption} onClose={onClose} wide>
    <figure className="photo-lightbox"><img src={photo.localUrl||photo.url} alt={photo.alt}/><figcaption><strong>{photo.caption}</strong><small><PhotoAttribution photo={photo}/></small></figcaption></figure>
  </Dialog>;
}
export function PlacePhoto({day,place,className=''}:{day:Day;place:Place;className?:string}){
  const photo=placePhoto(day,place),[failed,setFailed]=useState(false),[open,setOpen]=useState(false);
  useEffect(()=>setFailed(false),[photo?.url,photo?.localUrl]);
  if(!photo||failed)return <div className={`stop-photo photo-unavailable ${className}`} role="img" aria-label={`Photo unavailable for ${place.name}`}><Camera size={20}/><span>PHOTO UNAVAILABLE</span></div>;
  return <><button type="button" className={`stop-photo place-photo-button ${className}`} onClick={()=>setOpen(true)} aria-label={`Expand photo: ${place.name}`}>
    <img src={photo.localUrl||photo.url} alt={photo.alt} loading="lazy" style={{objectPosition:photo.focus||'center'}} onError={()=>setFailed(true)}/><span>{photo.caption}</span><i aria-hidden="true"><Expand size={14}/></i>
  </button>{open&&<PlacePhotoDialog photo={photo} name={place.name} onClose={()=>setOpen(false)}/>}</>;
}
