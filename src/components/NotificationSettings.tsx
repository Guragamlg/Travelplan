'use client';
import { useEffect, useState } from 'react';
import { BellRing, Smartphone } from 'lucide-react';
import { useCloud } from './CloudContext';
import { useProfile } from './ProfileContext';

function urlBase64ToBytes(value:string){
  const base64=value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4);
  const raw=atob(base64);return Uint8Array.from(raw,char=>char.charCodeAt(0));
}
function iPhone(){return /iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);}
function installed(){return window.matchMedia('(display-mode: standalone)').matches||Boolean((navigator as Navigator & {standalone?:boolean}).standalone);}
export function NotificationSettings(){
  const cloud=useCloud();const {preferences,updatePreferences}=useProfile();
  const [supported,setSupported]=useState(false),[ios,setIos]=useState(false),[standalone,setStandalone]=useState(false),[subscription,setSubscription]=useState<PushSubscription|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{
    setIos(iPhone());setStandalone(installed());
    const ok='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;setSupported(ok);
    if(ok)void navigator.serviceWorker.getRegistration().then(registration=>registration?.pushManager.getSubscription()).then(value=>setSubscription(value||null)).catch(()=>{});
  },[]);
  const run=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await fn();}catch(error){setMessage(error instanceof Error?error.message:'Could not change alerts.');}finally{setBusy(false);}};
  const enable=()=>run(async()=>{
    if(!cloud.room)throw new Error('Join your family room in connection settings first.');
    if(ios&&!standalone)throw new Error('On iPhone, add this app to the Home Screen and open it there first.');
    if(!supported)throw new Error('This browser does not support web push.');
    const permission=await Notification.requestPermission();if(permission!=='granted')throw new Error('Notification permission was not granted. Check your device settings.');
    const response=await cloud.sendPushRequest('vapid');if(!response.publicKey)throw new Error('Family alerts are not available.');
    const registration=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});await navigator.serviceWorker.ready;
    let current=await registration.pushManager.getSubscription(),created=false;
    if(current){
      const key=current.options.applicationServerKey;
      const actual=key?new Uint8Array(key):null;const expected=urlBase64ToBytes(response.publicKey);
      // A subscription is tied to one VAPID key. Never silently reuse an unknown or
      // previous room's subscription; make a new one when the key cannot be verified.
      if(!actual||actual.length!==expected.length||actual.some((byte,index)=>byte!==expected[index])){await current.unsubscribe();current=null;}
    }
    if(!current){current=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToBytes(response.publicKey)});created=true;}
    try{const saved=await cloud.sendPushRequest('register',current.toJSON());setSubscription(current);updatePreferences({notifications:true});setMessage(saved.message||'Alerts enabled.');}
    catch(error){if(created)await current.unsubscribe().catch(()=>{});throw error;}
  });
  const disable=()=>run(async()=>{
    if(subscription&&cloud.room)await cloud.sendPushRequest('unregister',subscription.toJSON());
    if(subscription)await subscription.unsubscribe();setSubscription(null);updatePreferences({notifications:false});
    setMessage(cloud.room?'Family alerts disabled on this device.':'Disabled locally. A disconnected room may retain the old subscription until it expires.');
  });
  const test=()=>run(async()=>{if(!subscription)throw new Error('Enable alerts first.');const result=await cloud.sendPushRequest('test',subscription.toJSON());setMessage(result.message||'Test sent.');});
  return <div className="notification-settings"><div className="notification-heading"><BellRing size={17}/><div><strong>Family alerts</strong><small>{subscription&&preferences.notifications?'Enabled on this device':'Not enabled on this device'}</small></div></div>
    {ios&&!standalone&&<p><Smartphone size={14}/> On iPhone or iPad, use Share → Add to Home Screen, then open the installed app before enabling notifications.</p>}
    {!supported&&<p>This browser may not support push notifications. Calendar reminders and offline QR still work.</p>}
    <div className="notification-actions">{subscription&&preferences.notifications?<><button className="btn btn-outline" disabled={busy||!cloud.room} onClick={test}>Send a test</button><button className="btn btn-ghost" disabled={busy} onClick={disable}>Turn off</button></>:<button className="btn btn-outline" disabled={busy||!supported||!cloud.room||(ios&&!standalone)} onClick={enable}>Enable family alerts</button>}</div>
    {!cloud.room&&<p>Connect to a family room in connection settings first.</p>}
    <p>Push needs internet and permission; delivery can be delayed, missed or repeated. Sound and lock-screen display are controlled by the device. Ping text may appear on the lock screen.</p>{message&&<p className="timer-status" role="status">{message}</p>}
  </div>;
}
