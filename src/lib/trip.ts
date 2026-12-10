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
export const COFFS_OVERNIGHT_NOTE = 'Optional Coffs Harbour overnight: stop if traffic or fatigue makes the return unsafe. Book accommodation, adjust the next day and continue only when rested.';

export const chapters = [
  {id:1,dates:'14–15 DEC',days:'Days 01–02',title:'A soft landing',location:'Brisbane & home',image:'brisbane',description:'Arrive, exhale and settle in with family.'},
  {id:2,dates:'16–18 DEC',days:'Days 03–05',title:'Brisbane, our way',location:'Brisbane & Ipswich',image:'koala',description:'Pick up the RAV4, meet the koalas and explore close to home.'},
  {id:3,dates:'19–22 DEC',days:'Days 06–09',title:'A Sydney story',location:'Brisbane ↔ Sydney',image:'sydney',description:'One big convoy, three harbour nights and a flexible way home.'},
  {id:4,dates:'23–26 DEC',days:'Days 10–13',title:'Christmas together',location:'Home & the Gold Coast',image:'coast',description:'Recover, find the ocean and celebrate with the family.'},
  {id:5,dates:'27–30 DEC',days:'Days 14–17',title:'Islands & wild places',location:'Gold Coast & Sunshine Coast',image:'kangaroo',description:'Choose theme parks, island water and wildlife encounters.'},
  {id:6,dates:'31 DEC–03 JAN',days:'Days 18–21',title:'A new year, close to home',location:'Brisbane & Queensland',image:'brisbane',description:'Welcome 2027, explore the hinterland and return the RAV4.'},
  {id:7,dates:'04–05 JAN',days:'Days 22–23',title:'Until next time',location:'Deebing Heights & BNE',image:'brisbane',description:'One last slow day, then homeward bound.'},
];

export const days:Day[] = [
  {number:1,date:'2026-12-14',weekday:'Monday',title:'Touchdown, Brisbane',location:'Brisbane → Deebing Heights',chapter:1,state:'QLD',image:'brisbane',intro:'The adventure begins with a warm welcome and an easy first evening.',pace:'Arrival day',coordinates:[-27.3842,153.1175],places:[
    p('base-1-0','Brisbane Airport (BNE)','Land at 5:30 pm AEST. Uncle picks us up; confirm the flight and meeting point.','logistics',[-27.3842,153.1175],false,{time:'17:30'}),
    p('base-1-1','Deebing Heights','Settle in at the family home. Keep the exact address privately in Family.','logistics',home),
    p('base-1-2','Yamanto Central','Optional easy groceries or dinner; check individual opening hours.','food',[-27.6582,152.7392],false,{routeOption:true}),
  ]},
  {number:2,date:'2026-12-15',weekday:'Tuesday',title:'A day to just be',location:'Deebing Heights',chapter:1,state:'QLD',image:'kangaroo',intro:'A full rest day: meet the relatives, catch up and let the jet lag drift away.',pace:'Full rest day · no rental car',coordinates:home,places:[
    p('base-2-0','Family home','Rest and settle in. There is no rental car today.','logistics',home),
    p('base-2-1','Meeting relatives','Time together with the family; keep the day completely flexible.','activity',home,true),
  ]},
  {number:3,date:'2026-12-16',weekday:'Wednesday',title:'Koalas, lookouts & city lights',location:'Ipswich → Brisbane',chapter:2,state:'QLD',image:'koala',intro:'Pick up the Toyota RAV4 Hybrid in the morning and give Brisbane a proper hello.',pace:'Rental pickup · self-drive',coordinates:brisbane,places:[
    p('base-3-0','Hertz Ipswich Downtown','Morning pickup: 501 Warwick Road, Yamanto. Confirm the reservation, time, 5-seat RAV4 Hybrid, child restraint, authorised drivers and Sunday return arrangements.','logistics',[-27.6585,152.7407]),
    p('base-3-3','Lone Pine Koala Sanctuary','Meet the local wildlife; check hours and book admission ahead.','activity',[-27.533,152.968]),
    p('base-3-4','Mt Coot-tha Summit Lookout','City views from the summit; check the weather and access.','nature',[-27.477,152.952],true),
    p('base-3-5','South Bank & Streets Beach','Riverside strolling and the free lagoon; check swimming conditions and opening hours.','sight',[-27.478,153.021],true),
  ]},
  {number:4,date:'2026-12-17',weekday:'Thursday',title:'Brisbane for fifty cents',location:'Brisbane CBD',chapter:2,state:'QLD',image:'brisbane',intro:'Leave the car at a park-and-ride and make a day of the city.',pace:'Public transport',coordinates:brisbane,places:[
    p('base-4-0','Springfield Central Park ’n’ Ride','Park and catch the train. Queensland Translink fares are 50¢ per journey; check current rules, capacity and timetable.','logistics',[-27.677,152.901]),
    p('base-4-4','Queen Street Mall & cultural precinct','Browse the mall and cross the river for Brisbane’s cultural precinct.','sight',[-27.469,153.023],true),
    p('base-4-3','QAGOMA','Explore the cultural precinct; general entry is free but some exhibitions are ticketed.','sight',[-27.471,153.018],true),
    p('base-4-6','Roma Street Parkland & The Enchanted Garden','Wander the parkland and check 2026 light-trail dates, tickets and booking.','activity',[-27.464,153.018]),
  ]},
  {number:5,date:'2026-12-18',weekday:'Friday',title:'Seaside or close to home?',location:'Redcliffe / Ipswich & Springfield',chapter:2,state:'QLD',image:'coast',intro:'Choose a peninsula breeze or an easy local day, then get road-ready.',pace:'Choose one · convoy preparation',coordinates:home,alert:'Fill the tank, buy groceries and pack for the early convoy. The two daytime outings are alternatives, not a schedule to do both.',places:[
    p('base-5-0','Redcliffe & Shorncliffe','Seaside option: Bee Gees Way, a waterfront walk and Shorncliffe Pier.','sight',[-27.227,153.112],true,{routeOption:true}),
    p('plan2-05-ipswich','Ipswich Nature Centre & Springfield','Local alternative: wildlife at Ipswich Nature Centre and time around Springfield. Check the centre’s opening hours.','activity',[-27.617,152.772],false,{routeOption:true}),
    p('plan2-05-groceries','Groceries, packing & full tank','Stock up on water and snacks, pack the cars and refuel before tomorrow’s early start. Check the actual RAV4 fuel-door label first.','logistics',home),
  ]},
  {number:6,date:'2026-12-19',weekday:'Saturday',title:'One big road to Sydney',location:'Brisbane → Sydney',chapter:3,state:'QLD → NSW',image:'byron',intro:'Leave at 5 am AEST in a two-car convoy for the Pacific Highway and three Sydney nights.',pace:'Very long convoy drive',coordinates:[-30.296,153.115],alert:'Nominal Brisbane–Sydney planning estimate: ~920 km, ~10.5 hours driving plus ~1.5 hours for breaks and buffer. Traffic, weather and fatigue can add much more. NSW clocks move forward one hour to AEDT. Stop whenever needed; split the trip if anyone is tired.',places:[
    p('plan2-06-departure','5 am convoy departure','Leave the Brisbane / Deebing Heights area at 5:00 am AEST. The RAV4 joins Uncle’s primary car; his second car is in repair.','logistics',home,false,{time:'05:00'}),
    p('plan2-06-ballina','Ballina / Woodburn · break 1','Choose a safe stop around Ballina or Woodburn for ~15 minutes; stretch and check the convoy.','logistics',[-28.868,153.56]),
    p('plan2-06-coffs','Coffs Harbour · break 2','The Big Banana or Park Beach: allow ~40 minutes for lunch and a driver swap if available.','food',[-30.273,153.134]),
    p('plan2-06-heatherbrae','Heatherbrae / Nabiac · break 3','Choose a suitable stop around Heatherbrae or Nabiac for ~20 minutes and fuel if needed.','logistics',[-32.792,151.733]),
    p('plan2-06-sydney','Sydney Airbnb · night 1 of 3','Arrival time is not guaranteed. Store the exact Airbnb address privately on this device in Family.','logistics',sydney),
  ]},
  {number:7,date:'2026-12-20',weekday:'Sunday',title:'Hello, Sydney Harbour',location:'Sydney',chapter:3,state:'NSW',image:'sydney',intro:'A harbour day, a ferry or wildlife, and a second night together in Sydney.',pace:'Sydney · Airbnb night 2 of 3',coordinates:sydney,alert:'Choose Manly ferry or Taronga and leave room for rest. Confirm ferry schedules and attraction bookings.',places:[
    p('plan2-07-quay','Circular Quay & Sydney Opera House','Explore the harbour foreshore and the Opera House; guided tours need separate booking.','sight',[-33.858,151.214],true),
    p('plan2-07-bridge','Harbour Bridge & The Rocks','Walk the historic streets and take in the bridge views.','sight',[-33.857,151.207],true),
    p('plan2-07-manly','Manly ferry','Choose this harbour ferry to Manly instead of Taronga Zoo; check ferry timetables.','activity',[-33.8028,151.2868],false,{routeOption:true}),
    p('plan2-07-taronga','Taronga Zoo · alternative','Choose Taronga Zoo instead of the Manly ferry; check timetables and admission.','activity',[-33.843,151.241],false,{routeOption:true}),
    p('plan2-07-darling','Darling Harbour','Finish with an easy waterfront wander or dinner.','sight',[-33.871,151.199],true),
    p('plan2-07-airbnb','Sydney Airbnb · night 2 of 3','Rest at the Sydney base; the exact address stays in Family on this device only.','logistics',sydney),
  ]},
  {number:8,date:'2026-12-21',weekday:'Monday',title:'Mountains or beach?',location:'Sydney / Blue Mountains',chapter:3,state:'NSW',image:'mountains',intro:'Choose the Blue Mountains or Bondi, then pick the Sydney extras that fit your energy.',pace:'Choose one · Airbnb night 3 of 3',coordinates:sydney,alert:'The mountains are a full-day option; Bondi, the pass attractions and Luna Park may not all fit on the same day. Choose priorities and verify hours and tickets.',places:[
    p('plan2-08-mountains','Blue Mountains · Scenic World & Three Sisters','Mountain option: Echo Point / Three Sisters and Scenic World; book ahead and check track and weather alerts.','nature',[-33.732,150.312],false,{routeOption:true}),
    p('plan2-08-bondi','Bondi Beach','Coastal alternative to the mountains; check conditions and swim between the flags.','nature',[-33.8915,151.2767],true,{routeOption:true}),
    p('plan2-08-merlin','Sydney 4-Attraction Merlin Pass','Compare the four-attraction pass, inclusions, validity and individual opening hours before buying.','activity',[-33.869,151.202],false,{routeOption:true}),
    p('plan2-08-luna','Luna Park Sydney','Optional harbour-side amusement park; check opening hours and tickets separately.','activity',[-33.848,151.211],false,{routeOption:true}),
    p('plan2-08-chair','Mrs Macquarie’s Chair','Harbour views from the Royal Botanic Garden, if time allows.','sight',[-33.859,151.223],true,{routeOption:true}),
    p('plan2-08-airbnb','Sydney Airbnb · night 3 of 3','Last Sydney night. Pack for an approximately 8 am AEDT checkout tomorrow.','logistics',sydney),
  ]},
  {number:9,date:'2026-12-22',weekday:'Tuesday',title:'The flexible way home',location:'Sydney → Deebing Heights',chapter:3,state:'NSW → QLD',image:'byron',intro:'Check out around 8 am AEDT and head north, choosing the detours that actually fit.',pace:'Very long drive · flexible overnight',coordinates:[-30.296,153.115],alert:'This is an ambitious route with substantial detours. Golden hour and same-evening arrival are not guaranteed. NSW → QLD gains one hour (AEDT → AEST), but not extra driving time. Shorten the plan or overnight at Coffs if traffic or fatigue makes continuing unsafe.',places:[
    p('plan2-09-checkout','Sydney Airbnb checkout','Aim for checkout around 8:00 am AEDT; confirm the host’s arrangements.','logistics',sydney,false,{time:'08:00'}),
    p('plan2-09-dunes','Port Stephens · Birubi / Stockton dunes','Choose this optional detour instead of Port Macquarie Koala Hospital. Dune tours need time and bookings; skip it if it makes the drive unsafe.','activity',[-32.778,152.081],false,{routeOption:true}),
    p('plan2-09-koala','Port Macquarie Koala Hospital · alternative','Alternative to Port Stephens, not an additional planned detour. Check opening hours before leaving.','activity',[-31.445,152.927],false,{routeOption:true}),
    p('plan2-09-coffs','Coffs Jetty / Forest Sky Pier','Lunch and a stretch around Coffs Harbour, traffic permitting. Check Forest Sky Pier access.','food',[-30.302,153.14]),
    p('plan2-09-byron','Cape Byron Lighthouse','Golden hour if conditions and the remaining drive allow. Skip or shorten this detour if needed.','nature',[-28.639,153.636],false),
    p('plan2-09-home','Deebing Heights','Continue home only if everyone is fit to drive. Otherwise stop overnight; the next day may need to shift.','logistics',home),
  ]},
  {number:10,date:'2026-12-23',weekday:'Wednesday',title:'A little breathing room',location:'Deebing Heights & Springfield',chapter:4,state:'QLD',image:'brisbane',intro:'Recover from the long road and keep today gentle.',pace:'Recovery day',coordinates:home,places:[
    p('plan2-10-rest','Family home','Sleep in and recover. If the drive needed an overnight, adjust today’s plans.','logistics',home),
    p('plan2-10-orion','Orion Lagoon','Optional easy swim at Springfield; check opening hours and conditions.','activity',[-27.675,152.906],true),
    p('plan2-10-groceries','Groceries','Restock before Christmas closures; check individual shop hours.','food',[-27.673,152.904]),
  ]},
  {number:11,date:'2026-12-24',weekday:'Thursday',title:'A day of big smiles',location:'Gold Coast',chapter:4,state:'QLD',image:'coast',intro:'Pick a theme park, then find an easy stretch of coast.',pace:'Choose one theme park',coordinates:[-27.96,153.43],alert:'Choose Movie World OR Sea World. Confirm the end date and eligibility of the RACQ Currumbin Astra Lumina 2-for-1 offer directly; do not assume it is valid on 24 December. Astra Lumina is a separate evening ticket.',places:[
    p('plan2-11-movieworld','Movie World','Choose this park instead of Sea World; check tickets, opening hours and ride restrictions.','activity',[-27.908,153.312],false,{routeOption:true}),
    p('plan2-11-seaworld','Sea World · alternative','Marine life and family rides instead of Movie World; check tickets and opening hours.','activity',[-27.957,153.426],false,{routeOption:true}),
    p('plan2-11-surfers','Surfers Paradise','A breezy beachfront walk after the park, if energy allows.','nature',[-28.002,153.43],true),
  ]},
  {number:12,date:'2026-12-25',weekday:'Friday',title:'Christmas with the family',location:'Gold Coast / Brisbane',chapter:4,state:'QLD',image:'coast',intro:'A relaxed Christmas, salty air and a family feast.',pace:'Christmas Day',coordinates:home,alert:'Choose Burleigh OR Kirra OR South Bank. Christmas Day closures are common. Movie World is closed; check all shops, attractions and restaurants individually and stock up beforehand.',places:[
    p('plan2-12-beach','Burleigh Heads','Beach option: choose this, Kirra or South Bank. Check weather, swimming conditions and public holiday access.','nature',[-28.087,153.453],true,{routeOption:true}),
    p('plan2-12-kirra','Kirra Beach · alternative','Choose Kirra instead of Burleigh or South Bank; check weather and swimming conditions.','nature',[-28.168,153.535],true,{routeOption:true}),
    p('plan2-12-southbank','South Bank · alternative','Choose a riverside wander in Brisbane instead of the beach; check public holiday access.','sight',[-27.478,153.021],true,{routeOption:true}),
    p('plan2-12-feast','Family Christmas feast','Share a meal together at home; keep the day unhurried.','food',home),
  ]},
  {number:13,date:'2026-12-26',weekday:'Saturday',title:'Boxing Day, our way',location:'Gold Coast',chapter:4,state:'QLD',image:'surfers',intro:'A little shopping, water or beach time—choose what feels right.',pace:'Flexible Gold Coast day',coordinates:[-28.035,153.43],alert:'Choose Pacific Fair OR Harbour Town, and Wet’n’Wild OR Broadbeach. Boxing Day can be busy; confirm holiday hours and tickets.',places:[
    p('plan2-13-shopping','Pacific Fair','Shopping option: choose Pacific Fair instead of Harbour Town; check holiday hours.','sight',[-28.035,153.429],false,{routeOption:true}),
    p('plan2-13-harbourtown','Harbour Town · alternative','Shopping alternative to Pacific Fair; check holiday hours.','sight',[-27.9348,153.4],false,{routeOption:true}),
    p('plan2-13-water','Wet’n’Wild','Water-park option instead of Broadbeach; confirm tickets and holiday hours.','activity',[-27.91,153.313],false,{routeOption:true}),
    p('plan2-13-broadbeach','Broadbeach · alternative','Relaxed beach alternative to Wet’n’Wild; check swimming conditions.','nature',[-28.029,153.431],true,{routeOption:true}),
  ]},
  {number:14,date:'2026-12-27',weekday:'Sunday',title:'Big views & big rides',location:'Gold Coast',chapter:5,state:'QLD',image:'coast',intro:'A theme-park day with room for a skyline view if there is time.',pace:'Theme parks · check passes',coordinates:[-27.864,153.317],alert:'Dreamworld, WhiteWater World and SkyPoint may be too much for one day. Check operating dates, hours and exactly which attractions any multipark pass covers.',places:[
    p('plan2-14-dreamworld','Dreamworld & WhiteWater World','Choose rides and water attractions; verify seasonal opening, entry and age / height requirements.','activity',[-27.863,153.317]),
    p('plan2-14-skypoint','SkyPoint Observation Deck','Optional Surfers Paradise skyline view if time and energy permit; check admission separately.','activity',[-28.007,153.431],false,{routeOption:true}),
    p('plan2-14-pass','Multipark pass comparison','Compare valid dates and inclusions before purchasing; different park operators do not necessarily share passes.','logistics',[-27.863,153.317],false,{routeOption:true}),
  ]},
  {number:15,date:'2026-12-28',weekday:'Monday',title:'An island kind of day',location:'Moreton Island / North Stradbroke Island',chapter:5,state:'QLD',image:'coast',intro:'Choose one island and leave the day open to water and sand.',pace:'Choose one island',coordinates:[-27.27,153.37],alert:'Island ferries and vehicle transfers need planning and may sell out. Check timetables, fares, access and holiday operating hours.',places:[
    p('plan2-15-moreton','Tangalooma / Moreton Island','Option one: book the appropriate ferry and any resort or activity access; confirm terms.','activity',[-27.17,153.37],false,{routeOption:true}),
    p('plan2-15-straddie','North Stradbroke Island · SeaLink & island bus','Option two: SeaLink ferry and the 50¢ island bus; verify the current Translink fare, routes and holiday timetable.','activity',[-27.43,153.43],false,{routeOption:true}),
  ]},
  {number:16,date:'2026-12-29',weekday:'Tuesday',title:'Wildlife & mountain views',location:'Sunshine Coast',chapter:5,state:'QLD',image:'koala',intro:'Meet the wildlife and look out over the Glass House Mountains.',pace:'Sunshine Coast day trip',coordinates:[-26.837,152.959],alert:'Australia Zoo, a mountain stop and Mooloolaba make a full day. Choose shorter stops if needed and check holiday hours.',places:[
    p('plan2-16-zoo','Australia Zoo','Plan a wildlife day; check opening hours, tickets and presentations.','activity',[-26.837,152.959]),
    p('plan2-16-glasshouse','Glass House Mountains','A lookout stop if time permits; check weather and park alerts.','nature',[-26.902,152.956],true),
    p('plan2-16-mooloolaba','Mooloolaba','Optional coastal walk or dinner before the return.','sight',[-26.68,153.119],true,{routeOption:true}),
  ]},
  {number:17,date:'2026-12-30',weekday:'Wednesday',title:'Wildlife, headlands & a show',location:'Gold Coast',chapter:5,state:'QLD',image:'coast',intro:'One more wildlife day, a coastal view and an optional evening show.',pace:'Gold Coast day',coordinates:[-28.135,153.488],places:[
    p('plan2-17-currumbin','Currumbin Wildlife Sanctuary','Check holiday hours, tickets and animal encounter availability.','activity',[-28.135,153.488]),
    p('plan2-17-burleigh','Burleigh Point','Coastal headland views; check trail and swimming conditions.','nature',[-28.093,153.454],true),
    p('plan2-17-outback','Australian Outback Spectacular OR multipark pass','Optional evening show; confirm show dates, dinner, tickets and which passes include it.','activity',[-27.91,153.314],false,{routeOption:true}),
  ]},
  {number:18,date:'2026-12-31',weekday:'Thursday',title:'The night the sky lights up',location:'Brisbane / Surfers Paradise',chapter:6,state:'QLD',image:'brisbane',intro:'Welcome the new year at South Bank or choose a beach celebration.',pace:'New Year’s Eve',coordinates:brisbane,alert:'The family plan mentioned 8:30 pm, but Brisbane City Council currently lists the early family show at 7:45 pm and another at midnight. Reconfirm the 2026 event, access and times; do not arrive expecting 8:30 pm.',places:[
    p('plan2-18-southbank','South Bank family fireworks & midnight','Brisbane riverfront option: council currently lists 7:45 pm and midnight. Check its event page, transport, crowd limits and road closures.','activity',[-27.478,153.021],true,{routeOption:true}),
    p('plan2-18-surfers','Surfers Paradise beach · alternative','Choose the Gold Coast instead; confirm local event details and safe transport.','nature',[-28.002,153.43],true,{routeOption:true}),
  ]},
  {number:19,date:'2027-01-01',weekday:'Friday',title:'A green start to the year',location:'Tamborine / Springbrook',chapter:6,state:'QLD',image:'mountains',intro:'Start the year slowly in the hinterland.',pace:'Choose a hinterland outing',coordinates:[-27.93,153.19],alert:'A public-holiday dining surcharge may apply (for example 15%); rates vary, so check the menu before ordering. Confirm holiday opening hours and park alerts.',places:[
    p('plan2-19-tamborine','Tamborine · Gallery Walk, Curtis Falls & Glow Worm Caves','Explore Gallery Walk and Curtis Falls; check track conditions and book Glow Worm Caves if open.','nature',[-27.927,153.189],false,{routeOption:true}),
    p('plan2-19-springbrook','Springbrook National Park · alternative','Choose Springbrook instead; check weather, road conditions and park alerts.','nature',[-28.213,153.267],true,{routeOption:true}),
  ]},
  {number:20,date:'2027-01-02',weekday:'Saturday',title:'One last full day with the RAV4',location:'Brisbane & Ipswich',chapter:6,state:'QLD',image:'brisbane',intro:'Collect the little things to take home and revisit a favourite place.',pace:'Last full rental day',coordinates:brisbane,places:[
    p('plan2-20-gifts','Chemist Warehouse / Coles','Pick up souvenirs and essentials; check baggage, customs and biosecurity rules.','sight',[-27.658,152.74]),
    p('plan2-20-dfo','Brisbane DFO','Browse the outlets and check opening hours.','sight',[-27.419,153.079]),
    p('plan2-20-revisit','A favourite place','Leave room to revisit somewhere the family loved.','activity',brisbane,true,{routeOption:true}),
  ]},
  {number:21,date:'2027-01-03',weekday:'Sunday',title:'Thank you for the miles',location:'Ipswich / rental return',chapter:6,state:'QLD',image:'brisbane',intro:'Refuel and return the RAV4, using arrangements confirmed with the rental company.',pace:'Rental return · confirm Sunday handover',coordinates:[-27.6585,152.7407],alert:'Hertz Ipswich Downtown is normally closed Sunday. Confirm an authorised after-hours key drop, airport branch return or Monday handover, including any fees. Do not assume a staffed counter or a return time.',places:[
    p('base-6-0','Hertz Ipswich Downtown','RAV4 Hybrid return: 501 Warwick Road, Yamanto, subject to confirmed Sunday / after-hours arrangements. Refuel as agreed, photograph the car and obtain a receipt.','logistics',[-27.6585,152.7407]),
  ]},
  {number:22,date:'2027-01-04',weekday:'Monday',title:'A day for the in-between',location:'Deebing Heights',chapter:7,state:'QLD',image:'brisbane',intro:'No driving today. Rest, pack and enjoy one more family dinner.',pace:'Zero-driving rest & packing',coordinates:home,places:[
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
