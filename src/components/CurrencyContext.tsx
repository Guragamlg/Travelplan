'use client';
import { createContext,useContext,useEffect,useMemo,useState } from 'react';
import { audToAed, fallbackRate, validRate, type FxRate } from '@/lib/currency';
import { useTrip } from './TripContext';
import { useProfile } from './ProfileContext';

type CurrencyState={fx:FxRate;status:string;format:(aud:number)=>string;pair:(aud:number)=>string};
const Context=createContext<CurrencyState|null>(null);
const KEY='long-way-fx-v3';
export function CurrencyProvider({children}:{children:React.ReactNode}){
  const {online}=useTrip();const {preferences}=useProfile();
  const [fx,setFx]=useState<FxRate>(fallbackRate);const [status,setStatus]=useState('Offline estimate');
  useEffect(()=>{
    let active=true;let saved:FxRate|null=null;
    try{const raw=localStorage.getItem(KEY);const parsed=raw?JSON.parse(raw):null;if(validRate(parsed)&&!parsed.fallback){saved=parsed;setFx(parsed);setStatus('Last saved daily rate');}}catch{}
    if(!online){setStatus(saved?'Offline · last saved daily rate':'Offline estimate');return;}
    void fetch('/api/fx').then(response=>{if(!response.ok)throw new Error();return response.json();}).then((result:unknown)=>{
      if(!active)return;
      if(!validRate(result)||result.fallback)throw new Error('Invalid exchange rate');
      setFx(result);setStatus('Latest available daily rate');try{localStorage.setItem(KEY,JSON.stringify(result));}catch{}
    }).catch(()=>{if(active)setStatus(saved?'Daily rate unavailable · last saved':'Daily rate unavailable · offline estimate');});
    return()=>{active=false;};
  },[online]);
  const value=useMemo(()=>({fx,status,
    format:(aud:number)=>preferences.currency==='AED'?`AED ${audToAed(aud,fx.rate,preferences.cardMarkup).toFixed(2)}`:`A$${aud.toFixed(2)}`,
    pair:(aud:number)=>`A$${aud.toFixed(2)} · AED ${audToAed(aud,fx.rate,preferences.cardMarkup).toFixed(2)}${preferences.cardMarkup?' (3.5% preview)':''}`,
  }),[fx,status,preferences.currency,preferences.cardMarkup]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useCurrency(){const value=useContext(Context);if(!value)throw new Error('Missing CurrencyProvider');return value;}
