'use client';
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { BookOpen, CalendarDays, ChevronRight, Compass, Download, LayoutGrid, Map, Moon, Sparkles, Sun, Ticket, UsersRound, Wallet, Wifi, WifiOff } from 'lucide-react';
import { TripProvider, useTrip } from './TripContext';
import { CloudProvider, useCloud } from './CloudContext';
import { Dashboard } from './Dashboard';
import { Itinerary } from './Itinerary';
import { RouteMap } from './RouteMap';
import { Family } from './Family';
import { Budget } from './Budget';
import { FieldGuide } from './FieldGuide';
import { SyncPanel } from './SyncPanel';
import { ProfileProvider, useProfile } from './ProfileContext';
import { ProfilePicker, ProfileSettings } from './ProfileSettings';
import { CurrencyProvider } from './CurrencyContext';
import { AgguAssistant } from './AgguAssistant';
import { Attractions } from './Attractions';

type View='overview'|'itinerary'|'route'|'attractions'|'family'|'budget'|'guide';
type InstallEvent=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
const nav: {id:View;label:string;icon:typeof Compass}[]=[
  {id:'overview',label:'Overview',icon:LayoutGrid},{id:'itinerary',label:'Day by day',icon:CalendarDays},{id:'route',label:'The route',icon:Map},{id:'attractions',label:'Attractions & deals',icon:Ticket},
  {id:'family',label:'Our family',icon:UsersRound},{id:'budget',label:'Budget & food',icon:Wallet},{id:'guide',label:'Field guide',icon:BookOpen},
];
function DualClock(){const [now,setNow]=useState<Date|null>(null);useEffect(()=>{setNow(new Date());const timer=setInterval(()=>setNow(new Date()),60000);return()=>clearInterval(timer);},[]);const format=(zone:string)=>now?new Intl.DateTimeFormat('en-AU',{timeZone:zone,hour:'2-digit',minute:'2-digit',hour12:false}).format(now):'--:--';return <div className="dual-clock"><span>QLD <b>{format('Australia/Brisbane')}</b></span><i/><span>NSW <b>{format('Australia/Sydney')}</b></span></div>;}
function Shell(){
  const [view,setView]=useState<View>('overview');const [selected,setSelected]=useState(1);const [freeMode,setFreeMode]=useState(false);const [sync,setSync]=useState(false);const [settings,setSettings]=useState(false);const [aggu,setAggu]=useState(false);const [install,setInstall]=useState<InstallEvent|null>(null);
  const [attractionId,setAttractionId]=useState<string|null>(null),[routeDay,setRouteDay]=useState<number|null>(null),[purchase,setPurchase]=useState<string|null>(null);
  const {online,offlineReady,storageHealthy}=useTrip();const cloud=useCloud(); const reduced=useReducedMotion();
  const {ready:profileReady,activeProfileId,activeProfile,preferences,updatePreferences}=useProfile(); const theme=preferences.theme;
  useEffect(()=>{const listener=(event:Event)=>{event.preventDefault();setInstall(event as InstallEvent);};window.addEventListener('beforeinstallprompt',listener);return()=>window.removeEventListener('beforeinstallprompt',listener);},[]);
  const scrollTop=()=>window.scrollTo({top:0,behavior:reduced?'auto':'smooth'});
  const go=(next:View)=>{if(next==='attractions')setAttractionId(null);if(next==='route')setRouteDay(null);if(next==='budget')setPurchase(null);setView(next);if(next!=='itinerary')setFreeMode(false);scrollTop();};
  const openDay=(day=1,free=false)=>{setSelected(day);setFreeMode(free);setView('itinerary');scrollTop();};
  const openAttraction=(id:string)=>{setAttractionId(id);setFreeMode(false);setView('attractions');scrollTop();};
  const openRoute=(day:number)=>{setRouteDay(day);setFreeMode(false);setView('route');scrollTop();};
  const recordPurchase=(description:string)=>{setPurchase(description);setFreeMode(false);setView('budget');scrollTop();};
  const closeSync=useCallback(()=>setSync(false),[]);
  const startInstall=async()=>{if(!install)return;await install.prompt();await install.userChoice;setInstall(null);};
  const status=online?(cloud.status==='Live family sync'?'Family synced':'Online · local'):(offlineReady?'Offline · saved':'Offline');
  if(!profileReady)return <div className="profile-boot" aria-label="Opening the family guide"/>;
  return <div className="app-shell">
    <aside className="sidebar"><button className="brand" onClick={()=>go('overview')} aria-label="The Long Way home"><img src="/icons/icon.svg" alt=""/><span><strong>the long way<span className="brand-period">.</span></strong><small>FAMILY FIELDNOTES</small></span></button>
      <div className="sidebar-nav"><div className="nav-label">THE ADVENTURE</div>{nav.slice(0,4).map(item=><button key={item.id} className={`nav-item ${view===item.id?'active':''}`} onClick={()=>go(item.id)}><item.icon size={18}/><span>{item.label}</span>{view===item.id&&<ChevronRight size={14}/>}</button>)}<div className="nav-label second">THE LITTLE EXTRAS</div>{nav.slice(4).map(item=><button key={item.id} className={`nav-item ${view===item.id?'active':''}`} onClick={()=>go(item.id)}><item.icon size={18}/><span>{item.label}</span>{view===item.id&&<ChevronRight size={14}/>}</button>)}<button className={`nav-item aggu-nav ${aggu?'active':''}`} onClick={()=>setAggu(true)}><Sparkles size={18}/><span>Aggu’s AI</span><ChevronRight size={14}/></button></div>
      <div className="sidebar-bottom"><div className="sidebar-postcard"><div className="postcard-icon"><Compass size={19}/><span>✳</span></div><small>THIS ONE’S FOR THE BOOKS</small><p>Good days are<br/><em>on the way.</em></p><div>DEC ’26 — JAN ’27</div></div><button className="sidebar-install" onClick={()=>setSync(true)}><Download size={16}/><span>Install on your phone</span><ChevronRight size={14}/></button><div className="sidebar-version">MADE WITH LOVE & A FULL TANK <span>✳</span></div></div>
    </aside>
    <div className="workspace"><header className="topbar"><div className="topbar-left"><div className="mobile-brand"><img src="/icons/icon.svg" alt=""/><strong>the long way<span>.</span></strong></div><div className="breadcrumb"><span>OUR AUSTRALIA ADVENTURE</span><ChevronRight size={13}/><strong>{nav.find(item=>item.id===view)?.label}</strong></div></div><div className="topbar-right"><DualClock/><button className="sync-pill" onClick={()=>setSync(true)} aria-label={`Connection status: ${status}. Open connection settings.`}>{online?<Wifi size={15}/>:<WifiOff size={15}/>}<span>{status}</span><i/></button><button className="icon-button theme-button" onClick={()=>updatePreferences({theme:theme==='dark'?'light':'dark'})} aria-label={`Switch to ${theme==='dark'?'light':'dark'} mode`}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button><button className="header-avatar" onClick={()=>setSettings(true)} aria-label="Settings: switch profile and preferences" title="Profile & settings">{activeProfile?.name?.slice(0,1).toUpperCase()||'?'}</button></div></header>
      <div className="mobile-clock-strip" aria-label="Queensland and New South Wales local time"><DualClock/></div>
      {!storageHealthy&&<div className="storage-warning" role="alert">An update could not be saved on this device. Check storage permissions and free space; keep this tab open and share or copy your changes. <button onClick={()=>setSync(true)}>Connection options</button></div>}
      <main id="main-content"><AnimatePresence mode="wait" initial={false}><motion.div key={view} initial={reduced?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={reduced?undefined:{opacity:0,y:-4}} transition={{duration:.18}}>
        {view==='overview'&&<Dashboard selectedDay={selected} onItinerary={day=>openDay(day)} onRoute={()=>go('route')} onGuide={()=>go('guide')} onSync={()=>setSync(true)} onAI={()=>setAggu(true)} onFamily={()=>go('family')} onBudget={()=>go('budget')} onAttractions={()=>go('attractions')}/>}
        {view==='itinerary'&&<Itinerary selected={selected} onSelect={setSelected} initialFree={freeMode} onAttraction={openAttraction}/>}
        {view==='route'&&<RouteMap initialDay={routeDay} onDay={day=>openDay(day)}/>}
        {view==='attractions'&&<Attractions initialAttractionId={attractionId} onDay={openDay} onRoute={openRoute} onBudget={recordPurchase}/>}
        {view==='family'&&<Family onSync={()=>setSync(true)}/>}
        {view==='budget'&&<Budget onFree={()=>openDay(2,true)} initialPurchase={purchase}/>}
        {view==='guide'&&<FieldGuide onBudget={()=>go('budget')}/>}
      </motion.div></AnimatePresence></main>
      <nav className="mobile-nav" aria-label="Primary navigation">{[{id:'overview' as View,label:'Home',icon:LayoutGrid},{id:'itinerary' as View,label:'Days',icon:CalendarDays},{id:'attractions' as View,label:'Explore',icon:Ticket},{id:'route' as View,label:'Route',icon:Map},{id:'family' as View,label:'Family',icon:UsersRound},{id:'guide' as View,label:'Guide',icon:BookOpen}].map(item=><button key={item.id} className={view===item.id?'active':''} onClick={()=>go(item.id)}><item.icon size={19}/><span>{item.label}</span></button>)}</nav>
    </div>
    {sync&&<SyncPanel onClose={closeSync} onInstall={()=>void startInstall()} canInstall={!!install}/>}
    {settings&&<ProfileSettings onClose={()=>setSettings(false)}/>}
    {activeProfileId&&<AgguAssistant open={aggu} onOpen={()=>setAggu(true)} onClose={()=>setAggu(false)} selectedDay={selected} onDay={openDay} onSync={()=>setSync(true)}/>}
    {profileReady&&!activeProfileId&&<ProfilePicker/>}
  </div>;
}
export function App(){return <TripProvider><ProfileProvider><CurrencyProvider><CloudProvider><Shell/></CloudProvider></CurrencyProvider></ProfileProvider></TripProvider>;}
