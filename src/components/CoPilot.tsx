'use client';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, PhoneCall } from 'lucide-react';
import { mapsUrl, type Day, type Place } from '@/lib/trip';
import { privateStopMap } from '@/lib/logistics-privacy';
import { currentDayAlert } from '@/lib/trip-events';
import { Dialog, Label } from './ui';
export function CoPilot({day,places,onClose}:{day:Day;places:Place[];onClose:()=>void}){
  const [index,setIndex]=useState(0);const stop=places[Math.min(index,places.length-1)],alert=currentDayAlert(day,places);
  return <Dialog title="Co-pilot mode" subtitle="For a passenger, or when safely parked. Never use the phone while driving." onClose={onClose} wide>
    <div className="copilot"><Label>DAY {String(day.number).padStart(2,'0')} · {day.location}</Label>{stop?<><span className="copilot-count">STOP {index+1} OF {places.length}</span><h3>{stop.name}</h3><p>{stop.note}</p><div className="copilot-actions">{privateStopMap(stop.name)?<span className="form-help">Private location not sent to Maps; see Family on this device.</span>:<a className="btn btn-primary" href={mapsUrl(stop.name,stop.coordinates)} target="_blank" rel="noreferrer"><MapPin size={18}/> Open directions</a>}<a className="btn btn-outline" href="tel:000"><PhoneCall size={18}/> Emergency 000</a></div><div className="copilot-pager"><button disabled={index===0} onClick={()=>setIndex(index-1)}><ArrowLeft size={18}/> Previous</button><button disabled={index>=places.length-1} onClick={()=>setIndex(index+1)}>Next stop <ArrowRight size={18}/></button></div></>:<p>No stops on this day yet.</p>}{day.locationUnverified&&<p>Location and local time zone are unverified for the changed area.</p>}{day.summaryNotes&&<p>{day.summaryNotes}</p>}{day.weatherTip&&<p><strong>Weather:</strong> {day.weatherTip}</p>}{day.driveWarning&&<p><strong>Driving:</strong> {day.driveWarning}</p>}{alert&&<div className="alert-box"><span>!</span><div><strong>{day.locationUnverified?'ORIGINAL PLAN · REVIEW':'DAY NOTE'}</strong><p>{alert}</p></div></div>}<small>Stops may be alternatives, not a turn-by-turn route. Check hours and road conditions.</small></div>
  </Dialog>;
}
