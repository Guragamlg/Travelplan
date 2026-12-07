'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { defaultProfiles, parsePreferences, preferenceDefaults, PROFILE_KEY, PREFERENCES_KEY, validProfileId, type DevicePreferences, type FamilyProfile } from '@/lib/profile';
import { useTrip } from './TripContext';

type ProfileState = {
  ready:boolean; activeProfileId:string|null; activeProfile:FamilyProfile|null; profiles:FamilyProfile[];
  preferences:DevicePreferences; localSaveError:boolean;
  selectProfile:(id:string)=>void; addProfile:(name:string)=>string; updatePreferences:(patch:Partial<DevicePreferences>)=>void;
};
const Context=createContext<ProfileState|null>(null);
export function ProfileProvider({children}:{children:React.ReactNode}) {
  const {events,addEvent}=useTrip();
  const [ready,setReady]=useState(false);
  const [activeProfileId,setActiveProfileId]=useState<string|null>(null);
  const [preferences,setPreferences]=useState<DevicePreferences>(preferenceDefaults);
  const preferencesRef=useRef(preferences); preferencesRef.current=preferences;
  const [localSaveError,setLocalSaveError]=useState(false);
  const profiles=useMemo(()=>{
    const byId=new Map(defaultProfiles.map(member=>[member.id,member]));
    for(const event of events){
      if(event.kind!=='member')continue;
      const id=event.data.memberId;
      if(validProfileId(id))byId.set(id,{id,name:String(event.data.name),role:String(event.data.role||'Family traveller')});
    }
    return [...byId.values()];
  },[events]);
  useEffect(()=>{
    try {
      const id=localStorage.getItem(PROFILE_KEY); if(validProfileId(id))setActiveProfileId(id);
      const raw=localStorage.getItem(PREFERENCES_KEY);
      if(raw)setPreferences(parsePreferences(JSON.parse(raw)));
      else {
        // Migrate the old device-only theme without treating it as a profile choice.
        const old=localStorage.getItem('long-way-theme');
        if(old==='light'||old==='dark')setPreferences({...preferenceDefaults,theme:old});
      }
    } catch {setLocalSaveError(true);} finally {setReady(true);}
    const changed=(event:StorageEvent)=>{
      if(event.key===PROFILE_KEY){setActiveProfileId(validProfileId(event.newValue)?event.newValue:null);}
      if(event.key===PREFERENCES_KEY && event.newValue){try{setPreferences(parsePreferences(JSON.parse(event.newValue)));}catch{}}
    };
    window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
  },[]);
  useEffect(()=>{document.documentElement.dataset.theme=preferences.theme;document.documentElement.dataset.textSize=preferences.textSize;},[preferences.theme,preferences.textSize]);
  const selectProfile=useCallback((id:string)=>{
    if(!validProfileId(id))throw new Error('Choose a valid profile.');
    setActiveProfileId(id);
    try{localStorage.setItem(PROFILE_KEY,id);setLocalSaveError(false);}catch{setLocalSaveError(true);}
  },[]);
  const addProfile=useCallback((name:string)=>{
    const clean=name.trim().slice(0,60);if(!clean)throw new Error('Enter a name.');
    const id=`member-${crypto.randomUUID()}`;
    addEvent('member',{memberId:id,name:clean,role:'Family traveller'});
    selectProfile(id);return id;
  },[addEvent,selectProfile]);
  const updatePreferences=useCallback((patch:Partial<DevicePreferences>)=>{
    const next=parsePreferences({...preferencesRef.current,...patch});
    preferencesRef.current=next;setPreferences(next);
    try{localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next));setLocalSaveError(false);}catch{setLocalSaveError(true);}
  },[]);
  const value=useMemo(()=>({ready,activeProfileId,activeProfile:profiles.find(item=>item.id===activeProfileId)||null,profiles,preferences,localSaveError,selectProfile,addProfile,updatePreferences}),[ready,activeProfileId,profiles,preferences,localSaveError,selectProfile,addProfile,updatePreferences]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useProfile(){const state=useContext(Context);if(!state)throw new Error('Missing ProfileProvider');return state;}
