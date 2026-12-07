'use client';
import { useEffect,useState } from 'react';
import { ArrowUpRight, FileCheck2, PhoneCall } from 'lucide-react';
import { Label } from './ui';
const documentItems=[
  'Passports and Australian visas or entry permission checked for every traveller.',
  'Flights, travel insurance and emergency contacts accessible offline.',
  'Rental booking, driver licence, card and any required English translation / permit.',
  'Medicines in original packaging with prescriptions or doctor’s letter; check restrictions.',
  'Child-seat reservation and age/size requirements confirmed.',
  'Incoming passenger declaration understood; food, plant, animal and wooden items declared.',
];
const KEY='long-way-document-check-v1';
export function DocumentsGuide(){
  const [checked,setChecked]=useState<number[]>([]),[error,setError]=useState(false);
  useEffect(()=>{try{const raw=JSON.parse(localStorage.getItem(KEY)||'[]');if(Array.isArray(raw))setChecked(raw.filter(n=>Number.isInteger(n)&&n>=0&&n<documentItems.length));}catch{}},[]);
  const toggle=(index:number,on:boolean)=>{const next=on?[...checked,index]:checked.filter(n=>n!==index);setChecked(next);try{localStorage.setItem(KEY,JSON.stringify(next));setError(false);}catch{setError(true);}};
  return <section className="guide-content"><div className="section-heading"><div><Label>PRIVATE CHECKLIST · THIS PHONE ONLY</Label><h2>Ready for <em>take-off.</em></h2><p>Only ticks are saved locally. Never upload passport scans, visa numbers or medical documents here.</p></div><FileCheck2 size={23}/></div>
    <div className="document-checklist">{documentItems.map((text,index)=><label key={text}><input type="checkbox" checked={checked.includes(index)} onChange={event=>toggle(index,event.target.checked)}/><span>{text}</span></label>)}{error&&<p role="alert">Could not save the checklist on this phone.</p>}</div>
    <div className="rules-grid essentials-rules"><article><h3>Declare or dispose</h3><p>Declare biosecurity-risk goods including food, spices, plant, animal and wooden articles, and used outdoor equipment, or dispose of them before inspection. Follow the incoming declaration and officer’s directions.</p><a href="https://www.agriculture.gov.au/biosecurity-trade/travelling/to-australia" target="_blank" rel="noreferrer">AUSTRALIAN BIOSECURITY <ArrowUpRight size={13}/></a></article><article><h3>Travelling with medicines</h3><p>Keep medicine in its original packaging, carry the prescription or doctor’s letter, and check restrictions. Some medicines require permission or are excluded from the traveller exemption.</p><a href="https://www.abf.gov.au/entering-and-leaving-australia/can-you-bring-it-in/categories/medicines-and-substances" target="_blank" rel="noreferrer">BORDER FORCE GUIDANCE <ArrowUpRight size={13}/></a></article><article><h3>Driver documents</h3><p>Bring the current licence. If not in English, check the translation or international driving permit requirements in each state and with the rental company.</p><a href="https://www.nsw.gov.au/driving-boating-and-transport/driving-nsw/driver-and-rider-licences/visiting-or-moving-to-nsw/visiting-from-overseas-or-interstate" target="_blank" rel="noreferrer">NSW DRIVER GUIDANCE <ArrowUpRight size={13}/></a></article></div>
  </section>;
}
const emergency=[
  {name:'Police, fire or ambulance',detail:'Life-threatening emergency · 000. Mobile alternative 112 where service is available.',phone:'000',display:'000',source:'https://www.triplezero.gov.au/'},
  {name:'Poisons Information Centre',detail:'Advice for poisoning or exposure.',phone:'131126',display:'13 11 26',source:'https://www.poisonsinfo.health.qld.gov.au/'},
  {name:'Queensland health advice',detail:'13 HEALTH for non-urgent health advice.',phone:'13432584',display:'13 43 25 84',source:'https://www.qld.gov.au/health/contacts/advice/13health'},
  {name:'Hertz roadside assistance',detail:'Breakdown support. Have your agreement, registration and exact location ready; some services cost extra.',phone:'1800996010',display:'1800 996 010',source:'https://www5.hertz.com/rentacar/productservice/index.jsp?targetPage=aunz24hrroadsideassistance.jsp'},
  {name:'Hertz Ipswich Downtown',detail:'501 Warwick Road, Yamanto QLD 4305. Confirm the booking and Saturday hours.',phone:'0732943165',display:'07 3294 3165',source:'https://www.hertz.com.au/p/hire-a-car/australia/queensland/ipswich/ipswich-downtown'},
  {name:'Ipswich Hospital',detail:'Chelmsford Avenue, Ipswich QLD 4305. Emergency care.',phone:'0738101111',display:'07 3810 1111',source:'https://www.westmoreton.health.qld.gov.au/hospitals-and-health-centres/ipswich-hospital'},
  {name:'Queensland Children’s Hospital',detail:'501 Stanley Street, South Brisbane QLD 4101. Children’s emergency department.',phone:'0730681111',display:'07 3068 1111',source:'https://www.childrens.health.qld.gov.au/'},
  {name:'Sydney Children’s Hospital, Randwick',detail:'Children’s emergency: Bilima Building, Botany Street, Randwick NSW.',phone:'0293821111',display:'02 9382 1111',source:'https://www.schn.health.nsw.gov.au/emergency-department-sydney-childrens-hospital-randwick'},
  {name:'UAE Embassy, Canberra',detail:'Consular enquiries. Check your own nationality’s consular contact too.',phone:'+61262868802',display:'+61 2 6286 8802',source:'https://www.mofa.gov.ae/en/missions/canberra'},
];
export function EmergencyGuide(){
  return <section className="guide-content"><div className="section-heading"><div><Label>KEEP CLOSE · SAVE BEFORE THE ROAD</Label><h2>If you need <em>a hand.</em></h2><p>In an immediate emergency call 000. Calls need an available mobile network; this app cannot place an offline call.</p></div><PhoneCall size={23}/></div><div className="emergency-grid">{emergency.map(item=><article key={item.name}><div><h3>{item.name}</h3><p>{item.detail}</p><a className="emergency-source" href={item.source} target="_blank" rel="noreferrer">Source <ArrowUpRight size={12}/></a></div><a className="emergency-call" href={`tel:${item.phone}`}><PhoneCall size={14}/>{item.display}</a></article>)}</div><p className="guide-note">Addresses and contact details can change. Confirm before travel. For emergency care, follow the dispatcher’s directions rather than choosing a hospital from this list.</p></section>;
}
