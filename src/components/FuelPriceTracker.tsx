'use client';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';

const KEY='long-way-fuel-prices-v1';
/** A device-only scratchpad. The nearby OSM search has no live pump prices. */
export function FuelPriceTracker(){
  const [p91,setP91]=useState(''),[p95,setP95]=useState(''),[station,setStation]=useState(''),[status,setStatus]=useState('');
  useEffect(()=>{try{
    const value=JSON.parse(localStorage.getItem(KEY)||'{}');
    if(typeof value.p91==='string')setP91(value.p91);
    if(typeof value.p95==='string')setP95(value.p95);
    if(typeof value.station==='string')setStation(value.station);
    if(typeof value.savedAt==='string'&&!Number.isNaN(Date.parse(value.savedAt)))setStatus(`Saved on this device ${new Date(value.savedAt).toLocaleString('en-AU')}.`);
  }catch{setStatus('Local price notes are unavailable on this device.');}},[]);
  const save=()=>{
    const valid=(value:string)=>!value||(Number.isFinite(Number(value))&&Number(value)>0&&Number(value)<=999.9);
    if((!p91&&!p95)||!valid(p91)||!valid(p95)){setStatus('Enter at least one valid price in cents per litre.');return;}
    try{const savedAt=new Date().toISOString();localStorage.setItem(KEY,JSON.stringify({p91,p95,station:station.trim().slice(0,80),savedAt}));setStatus(`Saved on this device ${new Date(savedAt).toLocaleString('en-AU')}.`);}
    catch{setStatus('Could not save prices. Check this browser’s storage permissions.');}
  };
  return <section className="fuel-prices" aria-labelledby="fuel-prices-heading">
    <div><strong id="fuel-prices-heading">91 &amp; 95 price notes</strong><p>Enter current pump prices yourself; these are not live quotes.</p></div>
    <div className="fuel-price-inputs"><label>91 RON · cents/L<input type="number" inputMode="decimal" min="0.1" max="999.9" step="0.1" value={p91} onChange={event=>{setP91(event.target.value);setStatus('');}} placeholder="e.g. 189.9"/></label>
      <label>95 RON · cents/L<input type="number" inputMode="decimal" min="0.1" max="999.9" step="0.1" value={p95} onChange={event=>{setP95(event.target.value);setStatus('');}} placeholder="e.g. 209.9"/></label></div>
    <label className="fuel-station">Station or area (optional)<input value={station} maxLength={80} onChange={event=>{setStation(event.target.value);setStatus('');}} placeholder="Where were these prices?"/></label>
    <button type="button" className="small-add" onClick={save}><Check size={14}/> Save fuel prices on this device</button><p className="fuel-price-status" role="status">{status}</p>
    <p>Compare prices, but only fill with a grade approved on the actual vehicle’s fuel-door label or in its manual.</p>
  </section>;
}
