import {days, type Day} from './trip';
import {effectiveTripEvents} from './trip-events';
import {parseDaySummary,parseLogistics} from './trip-dynamic-schema';
import type {TripEvent} from './storage';

/** Only descriptive fields are projected. The 23 number/date/weekday values
 * and the bundled route skeleton remain immutable regardless of AI output. */
export function projectedDays(events:TripEvent[]):Day[]{
  const result=days.map(day=>({...day}));
  for(const event of effectiveTripEvents(events)){
    const patch=parseDaySummary(event),number=event.data.day;
    if(!patch||typeof number!=='number'||!result[number-1])continue;
    const day=result[number-1];
    if(patch.title!==undefined)day.title=patch.title;
    if(patch.region!==undefined){day.location=patch.region;day.locationUnverified=patch.region!==days[number-1].location;}
    if(patch.subtitle!==undefined)day.subtitle=patch.subtitle;
    if(patch.notes!==undefined)day.summaryNotes=patch.notes;
    if(patch.weatherTip!==undefined)day.weatherTip=patch.weatherTip;
    if(patch.driveWarning!==undefined)day.driveWarning=patch.driveWarning;
  }
  return result;
}

export type TripLogistics={
  homeBase:{area:string};
  sydneyAirbnb:{name:string;checkIn:string;checkOut:string;parkingNotes:string};
  hotel:{name:string;checkIn:string;checkOut:string;parkingNotes:string};
  rentalCar:{vehicle:string;pickupBranch:string;pickupTime:string;returnBranch:string;returnTime:string;fuelType:string;notes:string};
  flights:{arrivalInfo:string;departureInfo:string};
  familyHeadcount:{adults:number;teens:number;kids:number;cars:number};
};
export const initialLogistics:TripLogistics={
  homeBase:{area:'Deebing Heights, Queensland'},
  sydneyAirbnb:{name:'Sydney Airbnb · Marsden Park–Parramatta corridor',checkIn:'19 December 2026',checkOut:'24 December 2026',parkingNotes:''},
  hotel:{name:'',checkIn:'',checkOut:'',parkingNotes:''},
  rentalCar:{vehicle:'Toyota RAV4 Hybrid',pickupBranch:'Hertz Ipswich Downtown, Yamanto',pickupTime:'16 December · morning, confirm time',returnBranch:'Hertz Ipswich Downtown, Yamanto',returnTime:'3 January · confirm Sunday handover',fuelType:'Check the actual fuel-door label and manual',notes:''},
  flights:{arrivalInfo:'Brisbane Airport · 14 December, 5:30 pm AEST; confirm flight',departureInfo:'Brisbane Airport · 5 January; confirm flight time'},
  familyHeadcount:{adults:4,teens:1,kids:2,cars:2},
};
export function projectedLogistics(events:TripEvent[]):TripLogistics{
  const value:TripLogistics={homeBase:{...initialLogistics.homeBase},sydneyAirbnb:{...initialLogistics.sydneyAirbnb},hotel:{...initialLogistics.hotel},rentalCar:{...initialLogistics.rentalCar},flights:{...initialLogistics.flights},familyHeadcount:{...initialLogistics.familyHeadcount}};
  for(const event of effectiveTripEvents(events)){
    const patch=parseLogistics(event);if(!patch)continue;
    if(patch.homeBase)Object.assign(value.homeBase,patch.homeBase);
    if(patch.sydneyAirbnb)Object.assign(value.sydneyAirbnb,patch.sydneyAirbnb);
    if(patch.hotel)Object.assign(value.hotel,patch.hotel);
    if(patch.rentalCar)Object.assign(value.rentalCar,patch.rentalCar);
    if(patch.flights)Object.assign(value.flights,patch.flights);
    if(patch.familyHeadcount)Object.assign(value.familyHeadcount,patch.familyHeadcount);
  }
  return value;
}
