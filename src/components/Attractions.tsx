'use client';
import {useEffect, useMemo, useState} from 'react';
import {ArrowRight, ArrowUpRight, CalendarDays, Check, Compass, MapPin, Plus, Search, Ticket, Wallet, X} from 'lucide-react';
import {attractions, deals, ATTRACTION_RESEARCH_DATE, type Attraction, type AttractionKind, type AttractionRegion} from '@/data/attractions';
import {attractionById, attractionEventData, attractionPhoto, linkedAttractionStops} from '@/lib/attraction-guide';
import {allTripStops} from '@/lib/trip-events';
import {encodeStopChange} from '@/lib/trip-mutations';
import {projectedDays,projectedLogistics} from '@/lib/trip-dynamic';
import {safeSharedEvent} from '@/lib/validate-shared-event';
import {PhotoAttribution} from './PlacePhoto';
import {useTrip} from './TripContext';
import {useCurrency} from './CurrencyContext';
import {Dialog, formatShortDate, Label} from './ui';

type HubTab='places'|'offers'|'compare';
type Props={initialAttractionId?:string|null;onDay:(day:number)=>void;onRoute:(day:number)=>void;onBudget:(description:string)=>void};
const regions:AttractionRegion[]=['Gold Coast','Brisbane & islands','Sydney & surrounds','On the road'];
const kinds:AttractionKind[]=['Theme parks','Wildlife','Water & islands','Sights & shows'];
const family='4 adults · Guragam 16 · Zayan 6 · Abby 3';

function GuidePhoto({attraction,className=''}:{attraction:Attraction;className?:string}){
  const photo=attractionPhoto(attraction),[failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[attraction.id]);
  if(!photo||failed)return <div className={`hub-photo-unavailable ${className}`}>Photo unavailable</div>;
  return <figure className={className}><img src={photo.localUrl||photo.url} alt={photo.alt} loading="lazy" onError={()=>setFailed(true)}/><figcaption>{photo.caption}</figcaption></figure>;
}
function Sources({sources}:{sources:Attraction['sources']}){
  return <div className="hub-sources">{sources.map(source=><a key={`${source.label}-${source.url}`} href={source.url} target="_blank" rel="noreferrer">{source.label} <ArrowUpRight size={13}/></a>)}</div>;
}
function AttractionCard({attraction,onOpen,stops}:{attraction:Attraction;onOpen:()=>void;stops:ReturnType<typeof allTripStops>}){
  const matches=linkedAttractionStops(attraction,stops);
  return <article className="hub-card">
    <button className="hub-card-image" type="button" onClick={onOpen} aria-label={`View ${attraction.name} details`}><GuidePhoto attraction={attraction}/><span className="hub-image-arrow" aria-hidden="true"><ArrowUpRight size={16}/></span></button>
    <div className="hub-card-body"><div className="hub-card-meta"><span>{attraction.region}</span><span>{attraction.kind}</span></div>
      <h3>{attraction.name}</h3><p>{attraction.description}</p>
      <div className="hub-card-price"><Ticket size={16}/><div><small>RESEARCH SNAPSHOT</small><strong>{attraction.price.label}</strong></div></div>
      <div className="hub-card-bottom"><span>{matches.length?`Related to day${matches.length===1?'':'s'} ${[...new Set(matches.map(s=>s.day))].join(', ')}`:`Optional idea · day ${attraction.suggestedDay}`}</span><button onClick={onOpen}>Details <ArrowRight size={14}/></button></div>
    </div>
  </article>;
}
function AttractionDetails({attraction,onClose,onDay,onRoute,onBudget}:{attraction:Attraction;onClose:()=>void;onDay:Props['onDay'];onRoute:Props['onRoute'];onBudget:Props['onBudget']}){
  const {events,addEvent,storageReady}=useTrip(),{pair,status,fx}=useCurrency();
  const days=useMemo(()=>projectedDays(events),[events]);
  const stops=useMemo(()=>allTripStops(events),[events]);
  const matches=linkedAttractionStops(attraction,stops);
  const photo=attractionPhoto(attraction);
  const [adding,setAdding]=useState(false),[day,setDay]=useState(attraction.suggestedDay);
  const [note,setNote]=useState(`Optional idea: ${attraction.description} Check dates, travel time and tickets.`.slice(0,500));
  const [notice,setNotice]=useState(''),[removeId,setRemoveId]=useState<string|null>(null);
  const selected=days[day-1];
  const save=()=>{
    try{
      const data=attractionEventData(attraction,day,note);
      if(!safeSharedEvent({id:'attraction-preview',kind:'place',createdAt:new Date().toISOString(),data}))throw new Error('This idea could not be shared safely. Please shorten the note.');
      addEvent('place',data,undefined,undefined,attraction.id);
      setAdding(false);setNotice(`Optional stop saved on day ${day}. It is not a booking or expense; family sync or QR will share it. Update other phones for the optional pin and guide photo.`);
    }catch(error){setNotice(error instanceof Error?error.message:'The stop could not be saved.');}
  };
  const remove=()=>{
    const stop=stops.find(item=>item.id===removeId&&!item.deleted&&item.attractionId===attraction.id);
    if(!stop){setRemoveId(null);setNotice('That stop has already changed. Review the current plan.');return;}
    try{
      addEvent('note',encodeStopChange(stop.day,{op:'delete',id:stop.id}),stop.revision,{id:stop.id,revision:stop.revision});
      setRemoveId(null);setNotice('Optional stop removed from the plan. Its history is preserved and the update can sync.');
    }catch(error){setNotice(error instanceof Error?error.message:'The stop could not be removed.');}
  };
  return <Dialog title={attraction.name} subtitle={`${attraction.region} · ${attraction.kind}`} onClose={onClose} wide>
    <div className="hub-detail">
      <GuidePhoto attraction={attraction} className="hub-detail-photo"/>
      {photo&&<p className="hub-detail-credit"><PhotoAttribution photo={photo}/></p>}
      <p className="hub-detail-intro">{attraction.description}</p>
      <div className="hub-detail-price"><div><span>FAMILY TICKET RESEARCH</span><strong>{attraction.price.label}</strong></div>{attraction.price.aud!==undefined&&attraction.price.aud>0&&<small>{pair(attraction.price.aud)}<br/>{status}{fx.date?` · ${fx.date}`:''} · indicative conversion</small>}</div>
      <p>{attraction.price.basis}</p>
      <div className="hub-detail-facts"><div><strong>Who pays?</strong><p>{attraction.ages}</p></div><div><strong>When might it fit?</strong><p>{attraction.timing}</p></div></div>
      <div className="hub-detail-tip"><Compass size={18}/><p>{attraction.tip}</p></div>
      <p className="hub-snapshot-note">Research snapshot: {ATTRACTION_RESEARCH_DATE}. Prices and offers are not live availability or a booking. Verify dates, age bands, inclusions, fees and cancellation conditions with the seller.</p>
      <Sources sources={attraction.sources}/>
      <section className="hub-plan-section" aria-label="Attraction and the itinerary"><div className="hub-plan-heading"><div><Label>YOUR CURRENT PLAN</Label><h3>{matches.length?'A related stop is already here.':'Just an idea, for now.'}</h3></div><CalendarDays size={19}/></div>
        {matches.length?<><p>These are the current linked or exact-name matches, including family edits. Open the existing day rather than making another copy.</p>
          {matches.map(match=>{const full=stops.find(item=>item.id===match.id)!;return <div className="hub-plan-row" key={match.id}><div><strong>{match.name}</strong><small>Day {match.day} · {formatShortDate(days[match.day-1].date)}{full.routeOption?' · optional':''}</small></div><div><button onClick={()=>{onClose();onDay(match.day);}}>Open day <ArrowUpRight size={13}/></button><button onClick={()=>{onClose();onRoute(match.day);}}>Route <MapPin size={13}/></button>{full.attractionId===attraction.id&&<button className="hub-remove-link" onClick={()=>{setRemoveId(match.id);setNotice('');}}>Remove</button>}</div></div>;})}
          {matches.length>1&&<p className="hub-snapshot-note">More than one related stop exists. Two phones can add the same idea while disconnected; review the entries before removing anything.</p>}
        </>:<><p>The suggested day is a starting point only. Adding it makes an optional pin; it will not remove existing alternatives, book tickets or record spending.</p>{!adding&&<button className="btn btn-primary" disabled={!storageReady} onClick={()=>{setAdding(true);setNotice('');}}><Plus size={15}/> Add optional stop</button>}</>}
        {adding&&!matches.length&&<div className="hub-add-form"><label>Choose a day<select value={day} onChange={event=>setDay(Number(event.target.value))}>{days.map(item=><option key={item.number} value={item.number}>Day {item.number} · {formatShortDate(item.date)} · {item.location}</option>)}</select></label>
          <p><strong>{selected.title}</strong>{selected.locationUnverified?' · Changed area; check travel time and local time zone':` · ${selected.pace}`}. Check that this fits the day and that the venue is open; the suggestion is not an availability check.</p>
          {selected.alert&&<p className="hub-day-alert">{selected.locationUnverified?'Original plan note; review for the changed area: ':''}{selected.alert}</p>}
          <label>Shared planning note<textarea value={note} onChange={event=>setNote(event.target.value)} maxLength={500} rows={3}/></label>
          <div className="hub-form-actions"><button className="btn btn-primary" onClick={save} disabled={!storageReady}><Check size={15}/> Save optional stop</button><button className="btn btn-ghost" onClick={()=>setAdding(false)}>Cancel</button></div>
          <p className="form-help">The pin is approximate and is not connected as a mandatory route. Saved on this device first. Two disconnected phones can still add the same idea before they sync.</p>
        </div>}
        {removeId&&<div className="hub-remove-confirm" role="group" aria-label="Confirm removing optional attraction"><p>Remove this optional stop from the plan? This does not cancel a booking or erase its history.</p><div><button className="btn btn-outline" onClick={remove}>Yes, remove stop</button><button className="btn btn-ghost" onClick={()=>setRemoveId(null)}>Keep it</button></div></div>}
        {notice&&<p className="hub-notice" role="status">{notice}</p>}
      </section>
      <button className="hub-record" onClick={()=>{onClose();onBudget(`${attraction.name} tickets`);}}><Wallet size={16}/> Record a ticket purchase in Budget <ArrowUpRight size={14}/></button>
      <p className="form-help">Only record what you actually paid. Research estimates are not automatically added to spending.</p>
    </div>
  </Dialog>;
}

export function Attractions({initialAttractionId,onDay,onRoute,onBudget}:Props){
  const [tab,setTab]=useState<HubTab>('places'),[query,setQuery]=useState('');
  const [region,setRegion]=useState<AttractionRegion|'All'>('All'),[kind,setKind]=useState<AttractionKind|'All'>('All');
  const [active,setActive]=useState<string|null>(initialAttractionId||null);
  const {events}=useTrip(),{pair,status,fx}=useCurrency();
  const stops=useMemo(()=>allTripStops(events),[events]);
  const headcount=useMemo(()=>projectedLogistics(events).familyHeadcount,[events]);
  useEffect(()=>{if(initialAttractionId){setActive(initialAttractionId);setTab('places');}},[initialAttractionId]);
  const filtered=useMemo(()=>{
    const needle=query.trim().toLowerCase();
    return attractions.filter(item=>(region==='All'||item.region===region)&&(kind==='All'||item.kind===kind)&&
      (!needle||[item.name,item.description,item.region,item.kind,...(item.aliases||[])].join(' ').toLowerCase().includes(needle)));
  },[query,region,kind]);
  const estimates=attractions.filter(item=>item.price.aud!==undefined);
  const selected=active?attractionById(active):undefined;
  return <div className="content-wrap inner-page attractions-page">
    <section className="hub-hero"><div className="hub-hero-copy"><Label>THE FUN PART OF PLANNING</Label><h1>More stories<br/><em>to take home.</em></h1><p>Theme parks, wildlife, islands and little detours — with the important ticket details beside the daydreaming.</p><div className="hub-family"><span>ORIGINAL RESEARCH SCENARIO</span><strong>{family}</strong></div><button className="btn btn-cream" onClick={()=>setTab('compare')}>Compare family estimates <ArrowUpRight size={16}/></button></div>
      <div className="hub-hero-art"><GuidePhoto attraction={attractions.find(item=>item.id==='dreamworld')!}/><span className="hub-hero-art-label">THE GOLD COAST<br/><b>27° 51′ S · 153° 19′ E</b></span><small><PhotoAttribution photo={attractionPhoto(attractions.find(item=>item.id==='dreamworld')!)!}/></small></div>
    </section>
    <div className="hub-disclaimer"><span>✳</span><p><strong>Good plans leave room to change.</strong> Research snapshot: {ATTRACTION_RESEARCH_DATE}, not live availability. Ticket scenarios use the original group and do not automatically recalculate. Confirm prices, age rules, holiday hours and terms before booking.</p></div>
    <nav className="hub-tabs" aria-label="Attractions guide sections"><button className={tab==='places'?'active':''} aria-pressed={tab==='places'} onClick={()=>setTab('places')}>Explore places <span>{attractions.length}</span></button><button className={tab==='offers'?'active':''} aria-pressed={tab==='offers'} onClick={()=>setTab('offers')}>Deals & passes <span>{deals.length}</span></button><button className={tab==='compare'?'active':''} aria-pressed={tab==='compare'} onClick={()=>setTab('compare')}>Family comparison</button></nav>
    {tab==='places'&&<section className="hub-section" aria-labelledby="hub-places-heading"><div className="hub-section-heading"><div><Label>THE SHORTLIST</Label><h2 id="hub-places-heading">Find your kind of <em>day.</em></h2><p>Some are already linked to the itinerary; the rest are ideas, not an extra schedule.</p></div><span>{filtered.length} {filtered.length===1?'PLACE':'PLACES'}</span></div>
      <div className="hub-filters"><div className="search-box hub-search"><Search size={16}/><input aria-label="Search attractions" placeholder="Search places or regions" value={query} onChange={event=>setQuery(event.target.value)}/>{query&&<button onClick={()=>setQuery('')} aria-label="Clear attraction search"><X size={14}/></button>}</div><label>Region<select aria-label="Filter attractions by region" value={region} onChange={event=>setRegion(event.target.value as typeof region)}><option value="All">All regions</option>{regions.map(value=><option key={value}>{value}</option>)}</select></label><label>Type<select aria-label="Filter attractions by type" value={kind} onChange={event=>setKind(event.target.value as typeof kind)}><option value="All">All kinds</option>{kinds.map(value=><option key={value}>{value}</option>)}</select></label></div>
      <div className="hub-grid">{filtered.map(attraction=><AttractionCard key={attraction.id} attraction={attraction} stops={stops} onOpen={()=>setActive(attraction.id)}/>)}</div>{!filtered.length&&<div className="hub-empty"><p>No places match those filters.</p><button className="text-link" onClick={()=>{setQuery('');setRegion('All');setKind('All');}}>Clear filters <ArrowRight size={14}/></button></div>}
    </section>}
    {tab==='offers'&&<section className="hub-section" aria-labelledby="hub-offers-heading"><div className="hub-section-heading"><div><Label>THE FINE PRINT MATTERS</Label><h2 id="hub-offers-heading">A little more <em>for less.</em></h2><p>Compare the exact product, dates and eligibility — not just the headline price.</p></div></div><div className="hub-offer-grid">{deals.map(deal=><article className="hub-offer" key={deal.id}><div><span>{deal.eyebrow}</span><Ticket size={19}/></div><h3>{deal.title}</h3><p>{deal.description}</p><p className="hub-offer-fine">{deal.finePrint}</p><Sources sources={deal.sources}/></article>)}</div></section>}
    {tab==='compare'&&<section className="hub-section" aria-labelledby="hub-compare-heading"><div className="hub-section-heading"><div><Label>THE ORIGINAL FAMILY SCENARIO</Label><h2 id="hub-compare-heading">The numbers, <em>gently.</em></h2><p>Individual research scenarios, not an itinerary total. Alternatives, shared passes and transport overlap; do not add these together blindly.</p></div></div>
      <div className="hub-compare-note"><strong>Research scenario: {family}</strong><span>Current shared group: {headcount.adults} adults, {headcount.teens} teens and {headcount.kids} children. Estimates do not automatically recalculate when the group changes. {status}{fx.date?` · rate dated ${fx.date}`:' · fallback rate'}. AED is an indicative conversion, not a checkout or card quote.</span></div>
      <div className="hub-table-wrap"><table className="hub-table" role="table"><caption className="sr-only">Family ticket research scenarios in Australian dollars and UAE dirhams</caption><thead><tr role="row"><th scope="col" role="columnheader">Attraction</th><th scope="col" role="columnheader">Scenario / AUD & AED</th><th scope="col" role="columnheader">What this covers</th></tr></thead><tbody>{estimates.map(item=><tr key={item.id} role="row"><td role="cell"><button onClick={()=>setActive(item.id)}>{item.name} <ArrowUpRight size={13}/></button><small>{item.region}</small></td><td role="cell"><strong>{item.price.label}</strong><small>{item.price.aud===0?'Admission only · other costs apply':pair(item.price.aud!)}</small></td><td role="cell">{item.price.basis}</td></tr>)}</tbody></table></div>
      <p className="hub-snapshot-note">A “from” total combines published minima that may not be available together. All estimates need fresh date-specific checkout, applicable fees and age verification. Nothing here is recorded as a paid expense.</p>
    </section>}
    {selected&&<AttractionDetails key={selected.id} attraction={selected} onClose={()=>setActive(null)} onDay={onDay} onRoute={onRoute} onBudget={onBudget}/>}
  </div>;
}
