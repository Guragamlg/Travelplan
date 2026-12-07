'use client';
import { useState } from 'react';
import { ArrowRight, Check, Compass, Moon, Plus, Settings2, Sun, UserRound } from 'lucide-react';
import { useProfile } from './ProfileContext';
import { Dialog, Label } from './ui';
import { NotificationSettings } from './NotificationSettings';

export function ProfilePicker({onClose}:{onClose?:()=>void}){
  const {profiles,selectProfile,addProfile,localSaveError}=useProfile();
  const [adding,setAdding]=useState(false); const [name,setName]=useState('');
  const choose=(id:string)=>{selectProfile(id);onClose?.();};
  return <div className="profile-picker" role="dialog" aria-modal="true" aria-labelledby="profile-picker-heading">
    <div className="profile-picker-art"><img src="/photos/coast.webp" alt=""/><div/><span>THE LONG WAY · 14 DEC — 05 JAN</span><p>Every good trip<br/><em>starts together.</em></p><small>BURLEIGH HEADS, QUEENSLAND</small></div>
    <div className="profile-picker-content"><div className="profile-mark"><Compass size={18}/> THE FAMILY FIELD GUIDE</div><Label>A PHONE, A PERSON</Label><h1 id="profile-picker-heading">Who’s using<br/><em>this phone?</em></h1><p>Your choice and preferences stay on this device. Your family’s shared updates stay separate from your personal settings.</p>
      <div className="profile-choices">{profiles.filter(profile=>profile.id!=='brother').map((profile,index)=><button key={profile.id} onClick={()=>choose(profile.id)}><span className={`member-avatar avatar-${index%5}`}>{profile.name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</span><span><strong>{profile.name}</strong><small>{profile.role}</small></span><ArrowRight size={18}/></button>)}
      {!adding?<button className="profile-add" onClick={()=>setAdding(true)}><span><Plus size={19}/></span><strong>Add new member</strong><ArrowRight size={18}/></button>:<form className="profile-add-form" onSubmit={event=>{event.preventDefault();if(name.trim()){addProfile(name);onClose?.();}}}><label htmlFor="new-profile">Name</label><div><input autoFocus id="new-profile" maxLength={60} value={name} onChange={event=>setName(event.target.value)} placeholder="First name or family name"/><button className="btn btn-primary" disabled={!name.trim()}>Add</button></div><button type="button" className="text-link" onClick={()=>setAdding(false)}>Cancel</button></form>}</div>
      {localSaveError&&<p className="profile-save-error" role="alert">Local storage is unavailable. Your choice will last only while this tab stays open.</p>}
      <div className="profile-privacy"><UserRound size={15}/> Switch profiles any time in Settings.</div>
    </div>
  </div>;
}

export function ProfileSettings({onClose}:{onClose:()=>void}){
  const {activeProfile,preferences,updatePreferences,localSaveError}=useProfile();const [switching,setSwitching]=useState(false);
  if(switching)return <ProfilePicker onClose={()=>setSwitching(false)}/>;
  return <Dialog title="Your settings" subtitle="Just for this phone. Other family members keep their own choices." onClose={onClose}>
    <div className="settings-profile"><span className="member-avatar">{activeProfile?.name.slice(0,1).toUpperCase()||'?'}</span><div><strong>{activeProfile?.name||'Choose a profile'}</strong><small>This device</small></div><button className="small-add" onClick={()=>setSwitching(true)}>Switch profile <ArrowRight size={14}/></button></div>
    <div className="settings-list"><div><span><Sun size={17}/> Appearance</span><div className="settings-segment"><button className={preferences.theme==='dark'?'active':''} onClick={()=>updatePreferences({theme:'dark'})}><Moon size={14}/> Dark</button><button className={preferences.theme==='light'?'active':''} onClick={()=>updatePreferences({theme:'light'})}><Sun size={14}/> Light</button></div></div>
      <div><span>Display currency</span><div className="settings-segment"><button className={preferences.currency==='AUD'?'active':''} onClick={()=>updatePreferences({currency:'AUD'})}>AUD</button><button className={preferences.currency==='AED'?'active':''} onClick={()=>updatePreferences({currency:'AED'})}>AED</button></div></div>
      <div><span>Card estimate</span><label className="settings-toggle"><input type="checkbox" checked={preferences.cardMarkup} onChange={e=>updatePreferences({cardMarkup:e.target.checked})}/> Add 3.5% preview</label></div>
      <div><span>Map style</span><select aria-label="Map style" value={preferences.mapStyle} onChange={e=>updatePreferences({mapStyle:e.target.value as 'auto'|'light'|'dark'})}><option value="auto">Match appearance</option><option value="light">Light streets</option><option value="dark">Dark streets</option></select></div>
      <div><span>Text spacing</span><select aria-label="Text spacing" value={preferences.textSize} onChange={e=>updatePreferences({textSize:e.target.value as 'compact'|'comfortable'})}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></div>
    </div>
    <NotificationSettings/>
    <p className={`settings-saved ${localSaveError?'error':''}`} role="status">{localSaveError?'Could not save on this device. Check browser storage.':<><Check size={14}/> Preferences saved on this device</>}</p>
    <p className="form-help settings-note"><Settings2 size={14}/> Your profile selection, theme, currency and other preferences are not synced to other phones.</p>
  </Dialog>;
}
