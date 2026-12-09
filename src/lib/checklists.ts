import type {TripEvent} from './storage';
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
export function checklistState(events:TripEvent[],list:string,item:string){
  let done=false;
  for(const event of events)if(event.kind==='checklist'&&event.data.list===list&&event.data.item===item)done=event.data.done===true;
  return done;
}
