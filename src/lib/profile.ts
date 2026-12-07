export type FamilyProfile = { id: string; name: string; role: string };
export const defaultProfiles: FamilyProfile[] = [
  {id:'guragam',name:'Guragam',role:'Trip planner'},
  {id:'dad',name:'Dad',role:'Chief navigator'},
  {id:'mom',name:'Mom',role:'Memory maker'},
  {id:'uncle',name:'Uncle’s Family',role:'Family travellers'},
  {id:'brother',name:'Little Brother',role:'Little traveller'},
];
export type DevicePreferences = {
  theme:'dark'|'light'; currency:'AUD'|'AED'; notifications:boolean;
  mapStyle:'auto'|'light'|'dark'; textSize:'comfortable'|'compact'; cardMarkup:boolean;
};
export const preferenceDefaults:DevicePreferences = {theme:'dark',currency:'AUD',notifications:false,mapStyle:'auto',textSize:'comfortable',cardMarkup:false};
export const PROFILE_KEY='long-way-active-profile-v1';
export const PREFERENCES_KEY='long-way-device-preferences-v1';

/** Ignore malformed / older values rather than copying shared profile data into preferences. */
export function parsePreferences(value:unknown):DevicePreferences {
  const v=value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
  return {
    theme:v.theme==='light'?'light':'dark', currency:v.currency==='AED'?'AED':'AUD',
    notifications:v.notifications===true,
    mapStyle:v.mapStyle==='light'||v.mapStyle==='dark'?v.mapStyle:'auto',
    textSize:v.textSize==='compact'?'compact':'comfortable', cardMarkup:v.cardMarkup===true,
  };
}
export function validProfileId(value:unknown):value is string {
  return typeof value==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
}
