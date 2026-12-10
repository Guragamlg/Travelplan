import {placePhotos} from '../data/placePhotos';

export type PlaceKind = 'nature' | 'sight' | 'food' | 'activity' | 'logistics';
export type Place = {
  /** Explicit, durable identity. Old index-based IDs are reused only for the same stop. */
  id?: string; name: string; note: string; kind: PlaceKind; free?: boolean;
  coordinates?: [number, number]; time?: string; address?: string; estimatedCostAud?: number;
  coordinatesApproximate?: boolean; completed?: boolean; scheduled?: boolean;
  /** Location edits invalidate bundled and suggested images until re-reviewed. */
  photoInvalidated?: boolean;
  photoUrl?: string; photoSource?: string; photoCredit?: string; photoLicense?: string;
  photoAlt?: string; photoCaption?: string; photoHash?: string; photoLicenseUrl?: string;
  /** Stable catalogue identity for an optional family-added attraction. */
  attractionId?: string;
  /** Alternative choices are shown as pins, but not connected as a mandatory route. */
  routeOption?: boolean;
};
export type Day = {
  number: number; date: string; weekday: string; title: string; location: string;
  chapter: number; state: 'QLD' | 'NSW' | 'QLD → NSW' | 'NSW → QLD'; image: string; intro: string;
  pace: string; coordinates: [number, number]; places: Place[]; alert?: string;
  subtitle?: string; summaryNotes?: string; weatherTip?: string; driveWarning?: string;
  /** A changed day label has no newly verified area pin or time zone. */
  locationUnverified?: boolean;
};

type PlaceOptions = { time?: string; routeOption?: boolean };
const p = (id:string, name:string, note:string, kind:PlaceKind, coordinates:[number,number], free=false, options:PlaceOptions={}):Place =>
  ({id,name,note,kind,coordinates,free,...options,...(placePhotos[id]?{
    photoUrl:placePhotos[id].localUrl,photoSource:placePhotos[id].source,photoCredit:placePhotos[id].credit,
    photoLicense:placePhotos[id].license,photoLicenseUrl:placePhotos[id].licenseUrl,photoAlt:placePhotos[id].alt,
    photoCaption:placePhotos[id].caption,photoHash:placePhotos[id].sha1,
  }:{})});

// All points are approximate planning pins, not entrances or navigation directions.
const home:[number,number]=[-27.674,152.746];
const brisbane:[number,number]=[-27.4698,153.0251];
const sydney:[number,number]=[-33.8688,151.2093];
export const COFFS_OVERNIGHT_NOTE = 'Optional Coffs Harbour overnight: stop if traffic or fatigue makes the drive unsafe. Book accommodation, adjust the next day and continue only when rested.';

export const chapters = [
  {id:1,dates:'14–15 DEC',days:'Days 01–02',title:'A soft landing',location:'Brisbane & home',image:'brisbane',description:'Arrive, exhale and settle in with family.'},
  {id:2,dates:'16–18 DEC',days:'Days 03–05',title:'Brisbane, our way',location:'Brisbane & Ipswich',image:'koala',description:'Pick up the RAV4, meet the koalas and explore close to home.'},
  {id:3,dates:'19–24 DEC',days:'Days 06–11',title:'A Sydney story',location:'Brisbane ↔ Sydney',image:'sydney',description:'Two cars, five Sydney nights and a careful road home.'},
  {id:4,dates:'25–28 DEC',days:'Days 12–15',title:'Christmas together',location:'Home & the Gold Coast',image:'coast',description:'Rest together, then choose the parks that fit.'},
  {id:5,dates:'29–30 DEC',days:'Days 16–17',title:'Islands & wild places',location:'Gold Coast & Sunshine Coast',image:'kangaroo',description:'Choose theme parks, island water and wildlife encounters.'},
  {id:6,dates:'31 DEC–03 JAN',days:'Days 18–21',title:'A new year, close to home',location:'Brisbane & Queensland',image:'brisbane',description:'Welcome 2027, explore the hinterland and return the RAV4.'},
  {id:7,dates:'04–05 JAN',days:'Days 22–23',title:'Until next time',location:'Deebing Heights & BNE',image:'brisbane',description:'One last slow day, then homeward bound.'},
];

export const days:Day[] = [
  {number:1,date:'2026-12-14',weekday:'Monday',title:'Touchdown, Brisbane',location:'Brisbane → Deebing Heights',chapter:1,state:'QLD',image:'brisbane',intro:'A warm welcome and an easy first evening together.',pace:'Arrival day',coordinates:[-27.3842,153.1175],places:[
    p('base-1-0','Brisbane Airport (BNE)','Land at 5:30 pm AEST. Uncle picks us up; confirm the flight and meeting point.','logistics',[-27.3842,153.1175],false,{time:'17:30'}),
    p('base-1-1','Deebing Heights','Settle in at the family home. Keep the exact address privately in Family.','logistics',home),
    p('base-1-2','Yamanto Central','Optional easy groceries or dinner; check individual opening hours.','food',[-27.6582,152.7392],false,{routeOption:true}),
  ]},
  {number:2,date:'2026-12-15',weekday:'Tuesday',title:'A day to just be',location:'Deebing Heights',chapter:1,state:'QLD',image:'kangaroo',intro:'Rest, meet the relatives and let the jet lag drift away.',pace:'Easy · one local pocket · no rental car',coordinates:home,places:[
    p('base-2-0','Family home','Rest and settle in. There is no rental car today.','logistics',home),
    p('base-2-1','Meeting relatives','Time together with the family; keep the day completely flexible.','activity',home,true),
  ]},
  {number:3,date:'2026-12-16',weekday:'Wednesday',title:'Koalas & a city lookout',location:'Ipswich → Brisbane',chapter:2,state:'QLD',image:'koala',intro:'Pick up the Toyota RAV4 Hybrid and give Brisbane a proper hello.',pace:'Rental pickup · self-drive',coordinates:brisbane,places:[
    p('base-3-0','Hertz Ipswich Downtown','Morning pickup: 501 Warwick Road, Yamanto. Confirm the reservation, time, five seats, child restraints, authorised drivers and Sunday return.','logistics',[-27.6585,152.7407]),
    p('base-3-3','Lone Pine Koala Sanctuary','Meet the local wildlife; check hours and book admission ahead.','activity',[-27.533,152.968]),
    p('base-3-4','Mt Coot-tha Summit Lookout','City views from the summit; check weather and access.','nature',[-27.477,152.952],true),
  ]},
  {number:4,date:'2026-12-17',weekday:'Thursday',title:'A slow South Bank day',location:'South Bank, Brisbane',chapter:2,state:'QLD',image:'southbank',intro:'One walkable riverside pocket: art, gardens and the lagoon.',pace:'Easy · one walkable zone',coordinates:[-27.474,153.02],places:[
    p('base-4-0','Springfield Central Park ’n’ Ride','Optional train to South Bank. Translink’s 50¢ fare is subject to current rules and service availability.','logistics',[-27.677,152.901],false,{routeOption:true}),
    p('base-4-3','QAGOMA','Explore the cultural precinct; general entry is free but some exhibitions are ticketed.','sight',[-27.471,153.018],true),
    p('base-3-5','South Bank & Streets Beach','Stroll the river and enjoy the free lagoon; check swimming conditions and opening hours.','sight',[-27.478,153.021],true),
  ]},
  {number:5,date:'2026-12-18',weekday:'Friday',title:'Springfield & road-ready',location:'Springfield',chapter:2,state:'QLD',image:'brisbane',intro:'Keep it local, pack, and prepare both cars for the early convoy.',pace:'Easy · Springfield pocket · preparation',coordinates:[-27.675,152.906],alert:'Refuel the RAV4 using its actual fuel-flap grade; agree where and when Uncle will charge his EV. Confirm his pickup, cable, range and route before the long drive.',places:[
    p('plan2-10-orion','Orion Lagoon','Optional easy swim at Springfield; check opening hours and conditions.','activity',[-27.675,152.906],true),
    p('plan2-05-groceries','Groceries, packing & full tank','Pack water, snacks, medicines and charging cables. Refuel the rental, and confirm Uncle’s EV is charged for tomorrow’s first safe leg.','logistics',home),
  ]},
  {number:6,date:'2026-12-19',weekday:'Saturday',title:'Two cars, one long road',location:'Brisbane → Sydney',chapter:3,state:'QLD → NSW',image:'byron',intro:'Set off early in Dad’s RAV4 Hybrid and Uncle’s EV for five Sydney nights.',pace:'Very long convoy · plan an overnight fallback',coordinates:[-30.296,153.115],alert:'About 920 km before detours: allow a full long day plus charging, meals, queues, traffic and fatigue breaks. NSW is one hour ahead (AEST → AEDT). Coffs–Heatherbrae is roughly 360 km: plan a Thrumster or Taree charge in between, with more stops as needed. Stop overnight if tired; arrival is not guaranteed.',places:[
    p('plan2-06-departure','5 am convoy departure','Target 5:00 am AEST, subject to rest and vehicle readiness. Agree on the first meeting point; never use a phone while driving.','logistics',home,false,{time:'05:00'}),
    p('plan2-06-ballina','Ballina / Woodburn · break 1','BP Ballina Travel Centre, 41 Bruxner Hwy: fuel listed and bp pulse at the same address. Confirm connector and access; stretch and reassess.','logistics',[-28.860888,153.516688]),
    p('plan2-06-coffs','Coffs Harbour · break 2','BP and bp pulse at 136 Pacific Hwy are listed; the Big Banana Tesla site is a separate compatible-EV backup. Check live status, take lunch and rest.','food',[-30.2916,153.1183]),
    p('phase5-06-thrumster','Port Macquarie / Thrumster · charge buffer','BP Gateway and the listed Chargefox site behind it are a mid-coast option. Check CCS2, live status and payment; add stops if the EV needs them.','logistics',[-31.4634,152.8215]),
    p('plan2-06-heatherbrae','Heatherbrae / Nabiac · break 3','BP Heatherbrae and a listed bp pulse are at 2398 Pacific Hwy. Verify status and access. Do not assume the older 2285 Pacific Hwy Tesla site is open to other EVs.','logistics',[-32.7831,151.7372]),
    p('plan2-06-sydney','Sydney Airbnb · check-in','Check in 19 December for five nights, through 24 December. General Marsden Park–Parramatta corridor only; the exact address and host details stay privately on this device.','logistics',[-33.80,150.94]),
  ]},
  {number:7,date:'2026-12-20',weekday:'Sunday',title:'Hello, Sydney Harbour',location:'Circular Quay & The Rocks',chapter:3,state:'NSW',image:'sydney',intro:'A gentle harbour loop around Circular Quay, the Opera House and The Rocks.',pace:'Easy · one walkable harbour pocket · night 2 of 5',coordinates:[-33.858,151.214],alert:'Sunday Opal caps may help with train and ferry costs; check current adult and child eligibility, schedules and any excluded fares. Walks and transfers depend on mobility and conditions.',places:[
    p('plan2-07-quay','Circular Quay & Sydney Opera House','Explore the foreshore and Opera House; guided tours need separate booking.','sight',[-33.858,151.214],true),
    p('plan2-07-bridge','Harbour Bridge & The Rocks','Walk the historic streets and take in the bridge views.','sight',[-33.857,151.207],true),
    p('plan2-08-chair','Mrs Macquarie’s Chair','Optional Royal Botanic Garden views if time, weather and walking energy permit.','sight',[-33.859,151.223],true,{routeOption:true}),
  ]},
  {number:8,date:'2026-12-21',weekday:'Monday',title:'Darling Harbour, together',location:'Darling Harbour, Sydney',chapter:3,state:'NSW',image:'sydney',intro:'Keep the day around Darling Harbour, Merlin attractions and Tumbalong Park.',pace:'Easy · one walkable harbour pocket · night 3 of 5',coordinates:[-33.871,151.199],alert:'Choose attractions that fit the group. Check timed entry, opening hours and pass inclusions; the Sydney Tower Eye is in a separate city location and need not be squeezed into today.',places:[
    p('plan2-07-darling','Darling Harbour','Wander the waterfront and Tumbalong Park; leave time for lunch and playground breaks.','sight',[-33.871,151.199],true),
    p('plan2-08-merlin','Sydney 4-Attraction Merlin Pass','Compare SEA LIFE, WILD LIFE Sydney Zoo and Madame Tussauds; book timed entries. Sydney Tower Eye is a separate location. Verify pass inclusions and validity.','activity',[-33.869,151.202]),
  ]},
  {number:9,date:'2026-12-22',weekday:'Tuesday',title:'Into the Blue Mountains',location:'Katoomba & Leura',chapter:3,state:'NSW',image:'mountains',intro:'A mountain day around Katoomba, with a gentle return via Leura.',pace:'Blue Mountains · one day-trip pocket · night 4 of 5',coordinates:[-33.732,150.312],alert:'Check Scenic World bookings, mountain weather, road and track alerts. Echo Point and Leura need their own travel time; skip an extra stop if the day gets too full.',places:[
    p('plan2-08-mountains','Blue Mountains · Scenic World & Three Sisters','Visit Scenic World and Echo Point / Three Sisters; return through Leura for a village stop if energy allows. Book ahead and check conditions.','nature',[-33.732,150.312]),
  ]},
  {number:10,date:'2026-12-23',weekday:'Wednesday',title:'Wildlife & an old friend',location:'Western Sydney / Marsden Park',chapter:3,state:'NSW',image:'koala',intro:'Choose Featherdale OR another Blue Mountains day, then catch up with Mom’s school friend in Marsden Park.',pace:'Choose one outing · friend dinner · night 5 of 5',coordinates:[-33.72,150.85],alert:'Featherdale and the Blue Mountains are alternatives, not two commitments. Confirm the friend’s meeting details privately; prepare both cars for tomorrow. Check Christmas opening hours.',places:[
    p('phase5-10-featherdale','Featherdale Sydney Wildlife Park','Western Sydney wildlife option instead of another mountain day. Check tickets and holiday hours.','activity',[-33.766,150.885],false,{routeOption:true}),
    p('phase5-10-mountains','Blue Mountains · alternative','Choose a return to Katoomba / Echo Point instead of Featherdale; check weather and allow a full day.','nature',[-33.732,150.312],true,{routeOption:true}),
    p('phase5-10-friend','Mom’s school friend · Marsden Park','Catch up over dinner on 23 December. Agree the exact meeting place privately, not in the shared itinerary.','food',[-33.72,150.85]),
    p('phase5-10-marsden','Marsden Park · fuel & charging check','BP lists petrol at 851 Richmond Rd. A third-party directory lists bp pulse at that address; confirm CCS2 and live access with the operator or choose a backup.','logistics',[-33.71975,150.844843]),
  ]},
  {number:11,date:'2026-12-24',weekday:'Thursday',title:'Christmas Eve, northbound',location:'Sydney → Deebing Heights',chapter:3,state:'NSW → QLD',image:'byron',intro:'Check out of the Sydney stay and travel north together, one safe leg at a time.',pace:'Very long convoy · plan an overnight fallback',coordinates:[-30.296,153.115],alert:'NSW double demerits for specified offences start today, 24 December, and run through 3 January. NSW → QLD moves clocks back one hour, not the driving time. Coffs–Heatherbrae is roughly 360 km: plan an intermediate charge and further breaks. If tired or delayed, overnight rather than push through.',places:[
    p('plan2-09-checkout','Sydney Airbnb checkout','Check out on 24 December after five nights; confirm the host’s arrangements privately.','logistics',[-33.80,150.94]),
    p('phase5-11-heatherbrae','Heatherbrae · fuel & charge','BP and a listed bp pulse are at 2398 Pacific Hwy. Confirm current CCS2 status and access; do not assume every Tesla site serves other EVs.','logistics',[-32.7831,151.7372]),
    p('phase5-11-thrumster','Port Macquarie / Thrumster · charge buffer','BP Gateway and a Chargefox charger listed behind it can break the long mid-coast leg. Check live status, reserve and alternatives.','logistics',[-31.4634,152.8215]),
    p('phase5-11-coffs','Coffs Harbour · fuel & charge','BP and bp pulse are listed at 136 Pacific Hwy. Check access and take a proper meal and driver rest.','logistics',[-30.2916,153.1183]),
    p('phase5-11-ballina','West Ballina · fuel & charge','BP Ballina Travel Centre and a listed bp pulse share 41 Bruxner Hwy. Check connector, access and live status.','logistics',[-28.860888,153.516688]),
    p('plan2-09-home','Deebing Heights','Continue home only if everyone is fit to drive. Otherwise stop overnight and adjust the next day.','logistics',home),
  ]},
  {number:12,date:'2026-12-25',weekday:'Friday',title:'Christmas at home',location:'Deebing Heights',chapter:4,state:'QLD',image:'brisbane',intro:'A no-driving Christmas and a long, unhurried meal together.',pace:'Easy · zero-drive Christmas',coordinates:home,alert:'Christmas Day closures are widespread. Buy essentials beforehand; check any service or restaurant directly.',places:[
    p('plan2-10-rest','Family home','Rest at home after the convoy. If an overnight was needed, adjust the plan safely.','logistics',home),
    p('plan2-12-feast','Family Christmas feast','Share a meal together at home; keep the day unhurried.','food',home),
  ]},
  {number:13,date:'2026-12-26',weekday:'Saturday',title:'Boxing Day in Oxenford',location:'Oxenford, Gold Coast',chapter:4,state:'QLD',image:'coast',intro:'Choose the Oxenford park that suits the group.',pace:'Choose one · Oxenford park pocket',coordinates:[-27.91,153.313],alert:'Movie World and Wet’n’Wild are alternatives for a realistic day. Boxing Day is busy; check holiday hours, weather, tickets and ride restrictions.',places:[
    p('plan2-11-movieworld','Movie World','Choose Movie World for rides and shows; verify holiday hours and pass inclusions.','activity',[-27.908,153.312],false,{routeOption:true}),
    p('plan2-13-water','Wet’n’Wild','Water-park alternative in Oxenford; confirm holiday hours, weather and tickets.','activity',[-27.91,153.313],false,{routeOption:true}),
  ]},
  {number:14,date:'2026-12-27',weekday:'Sunday',title:'Sea World & the shore',location:'Main Beach & Surfers Paradise',chapter:4,state:'QLD',image:'surfers',intro:'Marine life and an easy Gold Coast beach finish.',pace:'Gold Coast · Sea World and Surfers',coordinates:[-27.957,153.426],alert:'Check holiday hours and tickets; beach conditions and travel time can change. Skip the beach if the park day runs long.',places:[
    p('plan2-11-seaworld','Sea World Gold Coast','Visit Sea World; check shows, entry and ride requirements.','activity',[-27.957,153.426]),
    p('plan2-11-surfers','Surfers Paradise','Optional beach walk or dinner after Sea World; swim between the flags.','sight',[-28.002,153.43],true,{routeOption:true}),
  ]},
  {number:15,date:'2026-12-28',weekday:'Monday',title:'Dreamworld day',location:'Coomera, Gold Coast',chapter:4,state:'QLD',image:'coast',intro:'Choose rides and seasonal water play around one park precinct.',pace:'One park pocket · Dreamworld & WhiteWater World',coordinates:[-27.863,153.317],alert:'WhiteWater World is seasonal; verify holiday hours, tickets and each child’s height rules. Do not assume both parks can be fully covered in one day.',places:[
    p('plan2-14-dreamworld','Dreamworld & WhiteWater World','Choose rides and water attractions; verify seasonal opening, entry and age / height requirements.','activity',[-27.863,153.317]),
  ]},
  {number:16,date:'2026-12-29',weekday:'Tuesday',title:'An island kind of day',location:'North Stradbroke Island / Moreton Island',chapter:5,state:'QLD',image:'coast',intro:'Choose one island and travel as walk-on passengers.',pace:'Choose one island · walk-on ferry',coordinates:[-27.27,153.37],alert:'Choose Stradbroke OR Moreton, not both. Book passenger ferries and any resort access; verify island transport, return times, weather and holiday fares. Do not assume the island bus is 50¢.',places:[
    p('plan2-15-straddie','North Stradbroke Island · SeaLink & island bus','Option one: walk-on ferry and island bus; verify the operator’s fare, route and holiday timetable.','activity',[-27.43,153.43],false,{routeOption:true}),
    p('plan2-15-moreton','Tangalooma / Moreton Island','Option two: walk-on passenger ferry; check any resort or activity access and the return booking.','activity',[-27.17,153.37],false,{routeOption:true}),
  ]},
  {number:17,date:'2026-12-30',weekday:'Wednesday',title:'A day with the wildlife',location:'Beerwah, Sunshine Coast',chapter:5,state:'QLD',image:'koala',intro:'Give Australia Zoo the day without adding a second distant outing.',pace:'One wildlife day trip',coordinates:[-26.837,152.959],alert:'Check holiday opening hours, admission and presentations; allow time for the return drive.',places:[
    p('plan2-16-zoo','Australia Zoo','Plan a wildlife day; check opening hours, tickets and presentations.','activity',[-26.837,152.959]),
  ]},
  {number:18,date:'2026-12-31',weekday:'Thursday',title:'The night the sky lights up',location:'South Bank, Brisbane',chapter:6,state:'QLD',image:'brisbane',intro:'Welcome the new year beside the river at South Bank.',pace:'New Year’s Eve · one riverside pocket',coordinates:brisbane,alert:'Brisbane City Council currently lists the early family show at 7:45 pm and another at midnight, not 8:30 pm. Reconfirm the 2026 event, access, transport and closures.',places:[
    p('plan2-18-southbank','South Bank family fireworks & midnight','Council currently lists 7:45 pm and midnight. Check its event page, transport, crowd limits and road closures.','activity',[-27.478,153.021],true),
  ]},
  {number:19,date:'2027-01-01',weekday:'Friday',title:'Wildlife & the headland',location:'Currumbin & Burleigh, Gold Coast',chapter:6,state:'QLD',image:'coast',intro:'A relaxed wildlife and coastal day to begin the year.',pace:'Gold Coast wildlife & coast',coordinates:[-28.135,153.488],alert:'New Year’s Day hours and public-holiday dining surcharges vary. Confirm sanctuary opening, track alerts and swimming conditions.',places:[
    p('plan2-17-currumbin','Currumbin Wildlife Sanctuary','Check holiday hours, tickets and animal encounter availability.','activity',[-28.135,153.488]),
    p('plan2-17-burleigh','Burleigh Point','Coastal headland views; check trail and swimming conditions.','nature',[-28.093,153.454],true),
  ]},
  {number:20,date:'2027-01-02',weekday:'Saturday',title:'A little room for souvenirs',location:'DFO & Skygate, Brisbane Airport',chapter:6,state:'QLD',image:'brisbane',intro:'Browse the outlets and pick up essentials in one shopping pocket.',pace:'Easy · DFO / Skygate pocket',coordinates:[-27.419,153.079],places:[
    p('plan2-20-dfo','Brisbane DFO','Browse DFO and Skygate; check individual opening hours, baggage allowance and customs rules.','sight',[-27.419,153.079]),
  ]},
  {number:21,date:'2027-01-03',weekday:'Sunday',title:'Thank you for the miles',location:'Ipswich / rental return',chapter:6,state:'QLD',image:'brisbane',intro:'Refuel and return the RAV4 using arrangements confirmed with the rental company.',pace:'Rental return · confirm Sunday handover',coordinates:[-27.6585,152.7407],alert:'Hertz Ipswich Downtown is normally closed Sunday. Confirm an authorised after-hours key drop, airport branch return or Monday handover, including fees. Do not assume a staffed counter or return time.',places:[
    p('base-6-0','Hertz Ipswich Downtown','RAV4 Hybrid return: 501 Warwick Road, Yamanto, subject to confirmed Sunday / after-hours arrangements. Refuel with the approved grade as agreed, photograph the car and obtain a receipt.','logistics',[-27.6585,152.7407]),
  ]},
  {number:22,date:'2027-01-04',weekday:'Monday',title:'A day for the in-between',location:'Deebing Heights',chapter:7,state:'QLD',image:'brisbane',intro:'Rest, pack and enjoy one more family dinner.',pace:'Easy · zero-driving rest & packing',coordinates:home,places:[
    p('plan2-22-rest','Family home · rest & pack','A zero-driving day: rest, finish packing and check airline baggage weight and allowances.','logistics',home),
    p('plan2-22-dinner','Farewell dinner','One more meal together with Uncle’s family at home.','food',home),
  ]},
  {number:23,date:'2027-01-05',weekday:'Tuesday',title:'Until the next adventure',location:'Deebing Heights → BNE',chapter:7,state:'QLD',image:'brisbane',intro:'A relaxed goodbye, a smooth airport transfer and memories for the flight home to the UAE.',pace:'Departure day',coordinates:[-27.3842,153.1175],places:[
    p('base-23-0','Brisbane Airport (BNE)','Flight to the UAE. Confirm flight time, terminal, baggage and allow extra time for the airport transfer and check-in.','logistics',[-27.3842,153.1175]),
  ]},
];

export const photos = [
  '/photos/coast.webp','/photos/sydney.webp','/photos/brisbane.webp','/photos/mountains.webp',
  '/photos/byron.webp','/photos/fireworks.webp','/photos/koala.webp','/photos/kangaroo.webp','/photos/dunes.webp',
];
export const dayByNumber = (number:number) => days.find(day=>day.number===number) ?? days[0];
export const mapsUrl = (place:string, coordinates?:[number,number]) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordinates?coordinates.join(','):`${place}, Australia`)}`;
