'use client';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, MapPin, Route, Sparkles, UsersRound } from 'lucide-react';
import { chapters } from '@/lib/trip';
import { projectedDays } from '@/lib/trip-dynamic';
import { Label, Photo } from './ui';
import { ProfileDashboard } from './ProfileDashboard';
import { ConvoyStatus } from './Convoy';
import { useTrip } from './TripContext';

type Props = { selectedDay:number; onItinerary: (day?:number)=>void; onRoute:()=>void; onGuide:()=>void; onSync:()=>void; onAI:()=>void; onFamily:()=>void; onBudget:()=>void; onAttractions:()=>void };
function Countdown() {
  const [daysLeft, setDaysLeft] = useState<number | null>(null);
  useEffect(() => { setDaysLeft(Math.ceil((new Date('2026-12-14T17:30:00+10:00').getTime() - Date.now()) / 86400000)); }, []);
  if (daysLeft !== null && daysLeft <= 0) return <><span className="countdown-number">23</span><span className="countdown-unit">days<br/>together</span></>;
  return <><span className="countdown-number">{daysLeft === null ? '—' : String(daysLeft).padStart(2,'0')}</span><span className="countdown-unit">days<br/>to go</span></>;
}
export function Dashboard({selectedDay,onItinerary,onRoute,onGuide,onSync,onAI,onFamily,onBudget,onAttractions}:Props) {
  const {events}=useTrip(),days=useMemo(()=>projectedDays(events),[events]);
  const featured = [chapters[1], chapters[2], chapters[4]];
  return <div className="content-wrap dashboard">
    <div className="welcome-row"><div><span className="welcome-dot"/> THE FAMILY FIELD GUIDE <span className="welcome-slash">/</span> AUSTRALIA 2026–27</div><span>MADE FOR THE ROAD AHEAD <Sparkles size={13}/></span></div>
    <div className="hero-grid">
      <section className="hero-card" aria-labelledby="hero-title">
        <Photo name="coast" alt="Aerial view of a beach at Burleigh Heads" className="hero-photo" loading="eager" />
        <div className="hero-overlay" />
        <div className="hero-content">
          <div className="hero-overline"><span className="tiny-sun">✳</span> THE EAST COAST, TOGETHER</div>
          <h1 id="hero-title">The long way<br/><em>is the best way.</em></h1>
          <p>One big family adventure, with room for whatever comes next.</p>
          <button className="btn btn-cream" onClick={() => onItinerary(1)}>Explore the itinerary <ArrowUpRight size={17}/></button>
        </div>
        <div className="hero-caption"><span>BURLEIGH HEADS, QUEENSLAND</span><span>28° 06&apos; S &nbsp; 153° 27&apos; E</span></div>
      </section>
      <aside className="countdown-card">
        <div className="card-topline"><Label>THE COUNTDOWN</Label><span className="outlined-star">✳</span></div>
        <div className="countdown-line"><Countdown/></div>
        <p className="countdown-copy">Until we trade the everyday<br/>for the open road.</p>
        <div className="mini-route" aria-label="Original route sketch: Brisbane to Sydney and back">
          <div><i/><span>BRISBANE</span></div><div><i/><span>SYDNEY</span></div><div><i/><span>BRISBANE</span></div>
        </div>
        <small className="original-route-label">ORIGINAL ROUTE SKETCH · PLANS MAY CHANGE</small>
        <div className="trip-stats">
          <div><strong>23</strong><span>DAYS</span></div><div><strong>02</strong><span>ORIGINAL STATES</span></div><div><strong>01</strong><span>BIG FAMILY</span></div>
        </div>
        <button className="text-link route-link" onClick={onRoute}>See our route <ArrowRight size={15}/></button>
      </aside>
    </div>

    <ConvoyStatus/>
    <ProfileDashboard selectedDay={selectedDay} onDay={onItinerary} onRoute={onRoute} onGuide={onGuide} onSync={onSync} onAI={onAI} onFamily={onFamily} onBudget={onBudget}/>

    <button className="hub-dashboard-link" onClick={onAttractions}><div><Label>PLACES, PASSES & THE FINE PRINT</Label><h2>A little more to look forward to.</h2><p>Explore attraction ideas and compare the original family research scenarios.</p></div><span>EXPLORE <ArrowUpRight size={16}/></span></button>

    <section className="section-block chapter-section">
      <div className="section-heading"><div><Label>THE ROAD AHEAD <span className="label-dash">—</span> 7 ORIGINAL CHAPTERS</Label><h2>A little bit of <em>everything.</em></h2><p>Original chapter themes; open the days for the current plan.</p></div><button className="all-link" onClick={() => onItinerary(1)}>VIEW ALL 23 DAYS <ArrowUpRight size={15}/></button></div>
      <div className="feature-grid">
        {featured.map((chapter,index) => {
          const chapterDays=days.filter(day=>day.chapter===chapter.id),changed=chapterDays.filter(day=>day.locationUnverified);
          return <button className="feature-card" key={chapter.id} onClick={() => onItinerary(changed[0]?.number || chapterDays[0]?.number || 1)}>
            <div className="feature-image"><Photo name={chapter.image} alt="" loading="lazy"/><span className="photo-tag">{chapter.dates}</span><span className="feature-arrow"><ArrowUpRight size={17}/></span></div>
            <div className="feature-body"><div className="feature-kicker"><span>0{index + 1} / {chapter.days.toUpperCase()}</span><MapPin size={13}/></div><h3>{chapter.title}</h3><p>{changed.length?changed.map(day=>`Day ${day.number} · ${day.location}`).join(' | '):chapter.location}</p></div>
          </button>;
        })}
      </div>
    </section>
    <div className="dashboard-bottom-grid">
      <div className="planning-note"><div className="planning-icon"><CalendarDays size={21}/></div><div><Label>BEFORE WE GO</Label><h3>Little details, big difference.</h3><p>Holiday hours can change. Check bookings, park alerts and road conditions before each outing.</p></div><button className="circle-arrow" onClick={onGuide} aria-label="Open field guide"><ArrowUpRight size={17}/></button></div>
      <button className="route-note" onClick={onRoute}><div><Label>THE JOURNEY</Label><h3>Same family.<br/><em>Different roads.</em></h3><p>Explore the current stops and original route sketch.</p></div><div className="route-note-icon"><Route size={29}/><ArrowDownRight size={15}/></div></button>
    </div>
    <footer className="app-footer"><span>BUILT FOR THE MEMORIES WE HAVEN’T MADE YET.</span><span><UsersRound size={14}/> THE LONG WAY © 2026</span></footer>
  </div>;
}
