'use client';
import { CheckSquare } from 'lucide-react';
import { checklistState, rentalChecklists } from '@/lib/checklists';
import { useTrip } from './TripContext';
import { Label } from './ui';
export function RentalChecklist({day}:{day:number}){
  const {events,addEvent}=useTrip();const list=rentalChecklists[day];if(!list)return null;
  const count=list.items.filter(item=>checklistState(events,list.id,item)).length;
  return <section className="rental-checklist"><div className="rental-heading"><div><Label>THE PRACTICAL BITS · {count}/{list.items.length}</Label><h4>{list.title}</h4></div><CheckSquare size={20}/></div>
    {list.items.map(item=><label key={item}><input type="checkbox" checked={checklistState(events,list.id,item)} onChange={event=>addEvent('checklist',{list:list.id,item,done:event.target.checked})}/><span>{item}</span></label>)}
    <p>This checklist follows the original rental dates. Confirm your current booking if the plan has changed. Ticks save locally first and can be shared through room sync or QR.</p>
  </section>;
}
