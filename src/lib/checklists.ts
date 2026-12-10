import type {TripEvent} from './storage';
import { effectiveTripEvents } from './trip-events';
export const sharedChecklistLists=[['packing','Packing'],['souvenirs','Souvenirs'],['car_dad','Dad’s car'],['pre_departure','Before departure'],['general','General']] as const;
export const rentalChecklists:Record<number,{id:string;title:string;items:string[]}>= {
  3:{id:'hertz-pickup',title:'Rental pickup checklist',items:[
    'Bring booking confirmation, primary driver’s licence and passport.',
    'Check licence translation or international driving permit requirements with Hertz.',
    'Bring the required payment card in the primary driver’s name; confirm the deposit.',
    'Check the reserved AS/NZS 1754 child restraint is fitted correctly.',
    'Photograph all existing damage, tyres and fuel level before leaving.',
    'Check the vehicle fuel-door label and manual for its required petrol grade.',
    'Check the actual vehicle height, including accessories, before low-clearance parking.',
    'Confirm return time, fuel policy, tolls, extra drivers and roadside assistance.',
  ]},
  21:{id:'hertz-return',title:'Before returning the rental',items:[
    'Confirm Sunday after-hours key drop, airport return or Monday handover with Hertz.',
    'Check the agreed return time, location and any extra fees before travelling.',
    'Refuel as required by the rental agreement and keep the receipt.',
    'Remove belongings and photograph the vehicle and fuel level.',
    'Return the keys as instructed and request a receipt.',
  ]},
};
export type ChecklistItem={id:string;list:string;item:string;done:boolean};
/** Project both older rental toggles and the five editable shared lists. */
export function checklistItems(events:TripEvent[]):ChecklistItem[]{
  const values=new Map<string,ChecklistItem>();
  const sorted=effectiveTripEvents(events);
  for(const event of sorted){
    if(event.kind!=='checklist')continue;
    const list=String(event.data.list),item=String(event.data.item);
    // Old rental checklists had no ID: use their stable list/item pair.
    const key=typeof event.data.itemId==='string'?event.data.itemId:`${list}\u0000${item}`;
    if(event.data.action==='remove')values.delete(key);
    else values.set(key,{id:typeof event.data.itemId==='string'?event.data.itemId:event.id,list,item,done:event.data.done===true});
  }
  return [...values.values()];
}
export function checklistState(events:TripEvent[],list:string,item:string){
  return checklistItems(events).some(value=>value.list===list&&value.item===item&&value.done);
}
