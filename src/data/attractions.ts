// Public research snapshot for this particular seven-person trip. These are not live quotes.
// Keep totals, age rules, exclusions and direct sources together so changes can be audited.
export const ATTRACTION_RESEARCH_DATE = '10 December 2026';
export type AttractionRegion = 'Gold Coast' | 'Brisbane & islands' | 'Sydney & surrounds' | 'On the road';
export type AttractionKind = 'Theme parks' | 'Wildlife' | 'Water & islands' | 'Sights & shows';
export type AttractionSource = {label:string;url:string};
export type FamilyPrice = {
  label:string; basis:string; aud?:number; qualifier?:'indicative'|'from'|'admission only';
};
export type Attraction = {
  id:string; name:string; region:AttractionRegion; kind:AttractionKind; description:string;
  suggestedDay:number; coordinates?:[number,number]; stopIds:string[]; aliases?:string[];
  photo: {type:'stop'|'attraction';id:string;caption?:string;illustrative?:boolean};
  price:FamilyPrice; ages:string; timing:string; tip:string; sources:AttractionSource[];
};
const village:AttractionSource={label:'Village tickets',url:'https://themeparks.com.au/tickets'};
const villageTerms:AttractionSource={label:'Pass conditions',url:'https://themeparks.com.au/terms-and-conditions'};
const dream:AttractionSource={label:'Dreamworld tickets',url:'https://www.dreamworld.com.au/tickets/dreamworld-tickets/'};
const water:AttractionSource={label:'WhiteWater World',url:'https://www.dreamworld.com.au/tickets/whitewater-world-tickets/'};

export const attractions:Attraction[] = [
  {
    id:'movie-world',name:'Warner Bros. Movie World',region:'Gold Coast',kind:'Theme parks',
    description:'Superheroes, shows and rides; the Boxing Day alternative to Wet’n’Wild.',suggestedDay:13,coordinates:[-27.908,153.312],stopIds:['plan2-11-movieworld'],aliases:['Movie World'],
    photo:{type:'stop',id:'plan2-11-movieworld'},
    price:{label:'Dated entry from A$99',basis:'Check each age, date and pass at checkout. A 7-day four-park pass advertises A$159 each when buying 4+; the source page also contains conflicting validity text.'},
    ages:'Under 3 free; Abby is 3 and needs a ticket. Child brackets and ride-height rules vary by product.',
    timing:'Day 13 · 26 Dec: choose Movie World OR Wet’n’Wild. Village parks are closed on Christmas Day; check holiday hours.',
    tip:'Compare a single day with the four-park pass only if you will actually use the other parks. A pass does not include the Outback Spectacular show.',sources:[village,villageTerms,{label:'Park operating hours',url:'https://trade.themeparks.com.au/operating-hours'}],
  },
  {
    id:'sea-world',name:'Sea World Gold Coast',region:'Gold Coast',kind:'Theme parks',description:'Marine life, shows and family rides on a separate Gold Coast day.',suggestedDay:14,coordinates:[-27.957,153.426],stopIds:['plan2-11-seaworld'],aliases:['Sea World'],photo:{type:'stop',id:'plan2-11-seaworld'},
    price:{label:'Dated entry from A$99',basis:'Individual pricing and the four-park pass depend on the date and ticket selected. Animal experiences and after-dark events may be extra.'},
    ages:'Under 3 free; Abby is 3 and needs a ticket. Check each ride’s height and supervision rules.',timing:'Day 14 · 27 Dec: Sea World with an optional Surfers Paradise finish. Closed 25 Dec; confirm holiday hours and shows.',
    tip:'Keep the visit gentle for the little ones; shows, encounters and ride openings can change.',sources:[village,villageTerms,{label:'Park operating hours',url:'https://trade.themeparks.com.au/operating-hours'}],
  },
  {
    id:'wetnwild',name:'Wet’n’Wild Gold Coast',region:'Gold Coast',kind:'Water & islands',description:'Slides and pools for the Boxing Day water-park option.',suggestedDay:13,coordinates:[-27.91,153.313],stopIds:['plan2-13-water'],aliases:['Wet’n’Wild'],photo:{type:'stop',id:'plan2-13-water'},
    price:{label:'Dated entry from A$99',basis:'Compare the dated price against the four-park pass for each paid visitor, plus any extras.'},
    ages:'Under 3 free; Abby is 3. Height and accompanying-adult rules determine which slides children can use.',timing:'Day 13 · 26 Dec: choose the water park OR Movie World; confirm holiday hours and weather.',
    tip:'It is part of the Village pass, not Dreamworld’s WhiteWater World. Lockers and some attractions may cost extra.',sources:[village,villageTerms],
  },
  {
    id:'paradise-country',name:'Paradise Country',region:'Gold Coast',kind:'Wildlife',description:'Farm animals, Australian wildlife and shows; an optional fourth Village park.',suggestedDay:13,coordinates:[-27.904,153.315],stopIds:[],
    photo:{type:'stop',id:'base-3-3',caption:'Illustrative · koala at Lone Pine, not Paradise Country',illustrative:true},
    price:{label:'Flexible entry from A$59',basis:'Check adult and child prices for your date. Included in the advertised four-park Village passes; encounters and meals can cost extra.'},
    ages:'Under 3 free; Abby is 3 and needs a ticket. Check animal-encounter minimum ages.',timing:'Optional only; confirm park and show hours, especially around 25 December.',
    tip:'A possible low-key use of a Village pass, but it adds travel and time. The picture is a labelled representative, not this farm.',sources:[village,villageTerms],
  },
  {
    id:'dreamworld',name:'Dreamworld',region:'Gold Coast',kind:'Theme parks',description:'Rides, tigers and Australian wildlife at Coomera.',suggestedDay:15,coordinates:[-27.863,153.317],stopIds:['plan2-14-dreamworld'],aliases:['Dreamworld & WhiteWater World'],photo:{type:'stop',id:'plan2-14-dreamworld'},
    price:{label:'A$89 Summer Season Pass advertised',basis:'Online-only offer for Dreamworld and seasonal WhiteWater World through 28 Feb 2027. Verify all age prices, eligibility, sale end and 28 Dec availability before buying; SkyPoint is excluded.'},
    ages:'Confirm child, infant and pass age brackets at checkout. Do not assume age 3 is free; rides also have height rules.',timing:'Day 15 · 28 Dec. Queensland tourism lists the sale ending 23 Dec; verify before relying on it. WhiteWater World operates seasonally.',
    tip:'The A$119 online “All the Worlds in One Day” adds SkyPoint on the same day through 31 Jan 2027; three attractions may be too much for one day.',sources:[{label:'Summer Season Pass',url:'https://www.dreamworld.com.au/tickets/summer-season-pass/'},{label:'A$119 same-day ticket',url:'https://www.dreamworld.com.au/tickets/all-the-worlds-in-one-day/'},{label:'Sale listing & exclusions',url:'https://www.queensland.com/au/en/things-to-do/attractions/p-56b25d4b2cbcbe7073ad68bd-dreamworld'},dream],
  },
  {
    id:'whitewater-world',name:'WhiteWater World',region:'Gold Coast',kind:'Water & islands',description:'Dreamworld’s seasonal water park, next door to the rides.',suggestedDay:15,coordinates:[-27.863,153.317],stopIds:['plan2-14-dreamworld'],aliases:['Dreamworld & WhiteWater World'],photo:{type:'attraction',id:'whitewater-world'},
    price:{label:'Single day A$79 adult / A$59 child',basis:'Published standalone rates, not a family quote. Compare with the A$89 Summer Season Pass; verify eligibility, age prices and fees.'},
    ages:'Check the exact child and infant brackets and each slide’s height and supervision requirements.',timing:'Day 15 · 28 Dec: seasonal opening must be confirmed; the existing stop already covers both Dreamworld and WhiteWater World.',
    tip:'Different operator from Wet’n’Wild. The historical 2007 photograph is not a current ride map.',sources:[water,{label:'Summer Season Pass',url:'https://www.dreamworld.com.au/tickets/summer-season-pass/'}],
  },
  {
    id:'skypoint',name:'SkyPoint Observation Deck',region:'Gold Coast',kind:'Sights & shows',description:'A panoramic Gold Coast view from Q1 in Surfers Paradise.',suggestedDay:14,coordinates:[-28.007,153.431],stopIds:['plan2-14-skypoint'],aliases:['SkyPoint'],photo:{type:'stop',id:'plan2-14-skypoint'},
    price:{label:'Fixed-date deck tickets from A$33',basis:'This headline from-price is not a 27 Dec quote or an age-specific family price. The A$119 same-day three-attraction offer includes SkyPoint; the A$89 Summer Season Pass does not.'},
    ages:'Confirm child and infant ticket age brackets for the selected product; SkyPoint Climb is a separate experience.',timing:'Optional, not scheduled: 27 Dec is a Sea World and Surfers day. Check opening hours and avoid overfilling it.',
    tip:'If energy is limited, choose either the observation deck or extra park time rather than rushing both.',sources:[{label:'SkyPoint tickets',url:'https://www.skypoint.com.au/tickets/'},{label:'Same-day offer',url:'https://www.dreamworld.com.au/tickets/all-the-worlds-in-one-day/'}],
  },
  {
    id:'currumbin',name:'Currumbin Wildlife Sanctuary',region:'Gold Coast',kind:'Wildlife',description:'Wildlife, keeper presentations and conservation on the southern Gold Coast.',suggestedDay:19,coordinates:[-28.135,153.488],stopIds:['plan2-17-currumbin'],aliases:['Currumbin'],photo:{type:'stop',id:'plan2-17-currumbin'},
    price:{label:'A$430 before the online fee',aud:430,qualifier:'indicative',basis:'4 adults × A$70 + 3 youths × A$50 = A$430. Official online bookings add a 1.75% transaction fee; verify checkout.'},
    ages:'Adult 18+; youth 3–17. Guragam, Zayan and Abby all use youth tickets; under 3 is free.',timing:'Day 19 · 1 Jan. Confirm New Year’s Day hours; closed Christmas Day. Astra Lumina is a separate night ticket.',
    tip:'RACQ advertises 10% off tickets for eligible members; check its member checkout, eligibility, fees and validity before assuming a saving.',sources:[{label:'Official day tickets',url:'https://currumbinsanctuary.com.au/visit/tickets/'},{label:'RACQ member offer',url:'https://www.racq.com.au/membership/benefits-and-discounts/movies-and-experiences/currumbin-wildlife-sanctuary'}],
  },
  {
    id:'astra-lumina',name:'Astra Lumina · Christmas Illuminights',region:'Gold Coast',kind:'Sights & shows',description:'A separate after-dark light trail; not included in a sanctuary day ticket.',suggestedDay:5,coordinates:[-28.135,153.488],stopIds:[],aliases:['Astra Lumina','Christmas Illuminights'],
    photo:{type:'stop',id:'plan2-17-currumbin',caption:'Illustrative · sanctuary entrance, not the illuminated night trail',illustrative:true},
    price:{label:'A$195 before fees on festive nights',aud:195,qualifier:'indicative',basis:'4 adults × A$45 + 3 youths × A$5, for the separately ticketed Christmas Illuminights dates. Availability and fees must be checked.'},
    ages:'The festive offer’s youth bracket is 3–17, so Guragam, Zayan and Abby are all youths.',timing:'Selected Wed, Fri & Sat nights 11–23 Dec; last festive night 23 Dec. The family is in Sydney 19–24 Dec: an 18 Dec trip is optional and replaces the easy preparation day. The venue says Astra is CLOSED 24–26 Dec.',
    tip:'A reseller advertises a separate adult buy-one-get-one offer but lists 25–26 Dec despite the official closure. Confirm directly; do not assume it stacks with the festive rate.',sources:[{label:'Christmas Illuminights',url:'https://currumbinsanctuary.com.au/events/christmas-illuminights/'},{label:'Experience Oz offer',url:'https://www.experienceoz.com.au/en/gold-coast/currumbin-wildlife-sanctuary-astra-lumina-gold-coast'}],
  },
  {
    id:'australia-zoo',name:'Australia Zoo',region:'Brisbane & islands',kind:'Wildlife',description:'A full wildlife day at Beerwah.',suggestedDay:17,coordinates:[-26.837,152.959],stopIds:['plan2-16-zoo'],photo:{type:'stop',id:'plan2-16-zoo'},
    price:{label:'A$466.30 indicative family combination',aud:466.30,qualifier:'indicative',basis:'One 2-adult + 2-child family pass with hospital sneak peek A$233.95, plus 3 adult tickets × A$77.45. Check concessions, fees and availability.'},
    ages:'Children are 3–14: Zayan and Abby qualify. Guragam is 16; adult is used here unless a valid student concession is accepted.',
    timing:'Day 17 · 30 Dec. The zoo says it is closed 25 Dec; verify the holiday schedule.',tip:'The family combination is one transparent comparison, not a guarantee of the lowest total.',sources:[{label:'Official tickets and family passes',url:'https://australiazoo.com.au/tickets/'},{label:'Zoo FAQ',url:'https://australiazoo.com.au/about-us/faq/'}],
  },
  {
    id:'lone-pine',name:'Lone Pine Koala Sanctuary',region:'Brisbane & islands',kind:'Wildlife',description:'Koalas, free-flight birds and kangaroos close to Brisbane.',suggestedDay:3,coordinates:[-27.533,152.968],stopIds:['base-3-3'],aliases:['Lone Pine'],photo:{type:'stop',id:'base-3-3'},
    price:{label:'A$369 indicative family combination',aud:369,qualifier:'indicative',basis:'Family pass A$193 (2 adults + Zayan and Abby) + 2 adults × A$63 + Guragam student A$50. Check checkout and fees.'},
    ages:'Children 3–13; students 14–17. The FAQ says 14–17-year-old students do not need ID.',timing:'Day 3 · 16 Dec. Confirm the current schedule and any paid encounters.',
    tip:'The family pass allows up to 3 children aged 3–13; Guragam uses the separate student ticket.',sources:[{label:'Official tickets & age FAQ',url:'https://lonepinekoalasanctuary.com/tickets-membership/'}],
  },
  {
    id:'outback',name:'Australian Outback Spectacular',region:'Gold Coast',kind:'Sights & shows',description:'An optional dinner and show, separately ticketed from the Village theme parks.',suggestedDay:13,coordinates:[-27.91,153.314],stopIds:['plan2-17-outback'],aliases:['Australian Outback Spectacular'],photo:{type:'stop',id:'plan2-17-outback'},
    price:{label:'Adult tickets from A$119',basis:'A three-course meal is included in general admission. Check the child price, show date, dietary needs and seating before calculating a family total.'},
    ages:'Child 3–13 pays. Age 2 and under may be free only without a seat or meal; Abby is 3.',timing:'Optional, not in the current schedule. Check show dates and availability; replace other activities rather than overfilling the day.',
    tip:'The Christmas promotion ends 23 Dec; the venue’s pages disagree on its start date. A standard multi-park pass does not include this show.',sources:[{label:'Show tickets',url:'https://outbackspectacular.com.au/tickets'},{label:'Show FAQ',url:'https://outbackspectacular.com.au/visitor-info/faq'}],
  },
  {
    id:'tangalooma',name:'Tangalooma · Moreton Island',region:'Brisbane & islands',kind:'Water & islands',description:'A beach cruise and resort-access day across Moreton Bay.',suggestedDay:16,coordinates:[-27.17,153.37],stopIds:['plan2-15-moreton'],aliases:['Tangalooma'],photo:{type:'stop',id:'plan2-15-moreton'},
    price:{label:'A$703 standard beach cruise for seven',aud:703,qualifier:'indicative',basis:'5 aged 15+ × A$109 + 2 children aged 3–14 × A$79. Includes the listed temporary fuel surcharge and lunch vouchers; date, availability and additional fees can change.'},
    ages:'Child price applies to ages 3–14; both Zayan and Abby pay. Guragam is counted at the 15+ rate.',timing:'Day 16 · 29 Dec: choose Moreton OR North Stradbroke. Confirm ferry departure, holiday availability and return time.',
    tip:'The dolphin-feeding upgrade is a different, pricier package and later return; feeding is subject to conditions. Day-cruise terms restrict changes within 48 hours.',sources:[{label:'Beach Day Cruise',url:'https://www.tangalooma.com/beach-day-cruise'},{label:'Other cruise packages',url:'https://www.tangalooma.com/brisbane-day-trip-cruise/dolphin-feeding'}],
  },
  {
    id:'stradbroke',name:'North Stradbroke Island',region:'Brisbane & islands',kind:'Water & islands',description:'SeaLink passenger ferry and the island bus, instead of the Moreton trip.',suggestedDay:16,coordinates:[-27.43,153.43],stopIds:['plan2-15-straddie'],aliases:['North Stradbroke Island'],photo:{type:'stop',id:'plan2-15-straddie'},
    price:{label:'A$134.50 ferry + daily island bus',aud:134.50,qualifier:'indicative',basis:'Ferry returns: 5 adults × A$23 + Zayan A$13.50 + Abby free = A$128.50; six A$1 daily bus tickets add A$6. Excludes getting to Cleveland and parking.'},
    ages:'Ferry children 5–14; 0–4 free. Island bus under 6 free. A ferry student concession requires an accepted Australian card; Guragam is counted as an adult.',
    timing:'Day 16 · 29 Dec: choose Stradbroke OR Tangalooma. Check the holiday ferry and bus timetables.',tip:'The island bus sells tickets on board by cash or EFTPOS; go cards are not accepted. A vehicle ferry has different fares and rules.',sources:[{label:'SeaLink ferry fares',url:'https://www.sealink.com.au/north-stradbroke-island/ferry-information/north-stradbroke-island-ferry-fares/'},{label:'Island bus tickets',url:'https://www.stradbrokebus.com.au/timetablesandtickets'}],
  },
  {
    id:'taronga',name:'Taronga Zoo Sydney',region:'Sydney & surrounds',kind:'Wildlife',description:'Harbour views and wildlife; an optional alternative to the Circular Quay walking day.',suggestedDay:7,coordinates:[-33.843,151.241],stopIds:['plan2-07-taronga'],aliases:['Taronga Zoo','Taronga'],photo:{type:'stop',id:'plan2-07-taronga'},
    price:{label:'Family combination from A$271.50',aud:271.50,qualifier:'from',basis:'2 adults + 1 child family ticket from A$117.60, plus 3 adults from A$51.30 each. Abby is free. The separate from-rates may not be available together; confirm date and checkout.'},
    ages:'Child 4–15: Zayan qualifies. Abby is under 4 and free; Guragam is counted as an adult unless an accepted concession applies.',timing:'Optional alternative for day 7 · 20 Dec, not an additional commitment on top of the harbour loop. Ferry and transport cost extra.',
    tip:'Compare individual, family and eligible concession rates; confirm your actual date and whether an overseas student card is accepted.',sources:[{label:'Official prices',url:'https://www.taronga.org.au/sydney-zoo/plan/visitor-information/ticket-prices'}],
  },
  {
    id:'merlin',name:'Sydney Big Ticket · 4 attractions',region:'Sydney & surrounds',kind:'Sights & shows',description:'SEA LIFE, WILD LIFE Sydney Zoo, Madame Tussauds and Sydney Tower Eye.',suggestedDay:8,coordinates:[-33.869,151.202],stopIds:['plan2-08-merlin'],aliases:['Sydney 4-Attraction Merlin Pass'],photo:{type:'stop',id:'plan2-08-merlin'},
    price:{label:'Official four-attraction pass from A$59 adult',basis:'From-price is not a date-specific or family quote. Adult and child prices, fees and availability depend on checkout.'},
    ages:'Confirm all ages, especially 3 and 16, for the exact product. Published age descriptions conflict across listings.',timing:'Day 8 · 21 Dec is the Darling Harbour day; choose the attractions that fit. Visit SEA LIFE first; reserve timed entries and use the other attractions within 60 days.',
    tip:'Experience Oz shows different calendar prices; compare the same date, inclusions and cancellation conditions, not just the headline.',sources:[{label:'Official Sydney Big Ticket',url:'https://www.visitsealife.com/sydney/tickets-passes/tickets/multiple-attractions/'},{label:'Experience Oz comparison',url:'https://www.experienceoz.com.au/en/sydney/4-attraction-combo-pass'}],
  },
  {
    id:'luna-park',name:'Luna Park Sydney',region:'Sydney & surrounds',kind:'Theme parks',description:'Harbour-side amusement park and rides at Milsons Point.',suggestedDay:8,coordinates:[-33.848,151.211],stopIds:['plan2-08-luna'],aliases:['Luna Park'],photo:{type:'stop',id:'plan2-08-luna'},
    price:{label:'Grounds free; rides dynamically priced',basis:'An unlimited rides pass is advertised from A$34 per person, not a quote for the trip date. Check non-rider and height-based products at checkout.'},
    ages:'Ride eligibility depends on height and whether an accompanying adult is required; confirm Abby and Zayan’s measurements.',timing:'Optional instead of part of the 21 Dec Darling Harbour day. Check the operating calendar and travel time.',
    tip:'A walk through the grounds and a ride pass are different products; special events can have separate entry rules.',sources:[{label:'Official tickets',url:'https://www.lunaparksydney.com/tickets-passes'},{label:'Official FAQ',url:'https://www.lunaparksydney.com/faq'}],
  },
  {
    id:'scenic-world',name:'Scenic World · Blue Mountains',region:'Sydney & surrounds',kind:'Sights & shows',description:'Skyway, railway, cableway and rainforest boardwalk in Katoomba.',suggestedDay:9,coordinates:[-33.732,150.312],stopIds:['plan2-08-mountains'],aliases:['Scenic World'],photo:{type:'stop',id:'plan2-08-mountains'},
    price:{label:'From A$396.80 for seven',aud:396.8,qualifier:'from',basis:'5 adults × from A$64 + 2 children × from A$38.40. This adds headline minimums, which may not coexist on the selected date; check family products and fees.'},
    ages:'Child 3–15; Abby and Zayan pay child rates. Guragam 16 is counted at the adult rate.',timing:'Day 9 · 22 Dec: the Katoomba / Leura mountain day. Reserve ahead and check weather and track alerts.',
    tip:'Sessions can sell out; confirm your times and weather. Three Sisters viewpoints and Scenic World rides are different experiences.',sources:[{label:'Unlimited Discovery Pass',url:'https://www.scenicworld.com.au/tickets/unlimited-discovery-pass'},{label:'Terms and ages',url:'https://www.scenicworld.com.au/terms-conditions'}],
  },
  {
    id:'cockatoo-island',name:'Cockatoo Island / Wareamah',region:'Sydney & surrounds',kind:'Sights & shows',description:'A harbour island with convict history, dockyards and open spaces.',suggestedDay:7,coordinates:[-33.8471,151.1716],stopIds:[],aliases:['Cockatoo Island'],photo:{type:'attraction',id:'cockatoo-island'},
    price:{label:'Free island admission · ferry extra',aud:0,qualifier:'admission only',basis:'General island admission is free; ferry fares, food, tours and accommodation are additional.'},
    ages:'General island admission is free for all ages; check the relevant ferry and any tour age rules.',timing:'An optional Sydney alternative, not an extra guaranteed stop. Check ferry timetables, island works and access alerts.',
    tip:'The aerial photograph is from 2008; routes and site access may have changed.',sources:[{label:'Official visitor information',url:'https://www.cockatooisland.gov.au/en/visit-us/plan-your-trip/'}],
  },
  {
    id:'sydney-action',name:'Sydney Action Park',region:'Sydney & surrounds',kind:'Water & islands',description:'The former Wet’n’Wild Sydney / Raging Waters water park in Prospect.',suggestedDay:8,coordinates:[-33.8,150.91],stopIds:[],aliases:['Raging Waters Sydney','Wet’n’Wild Sydney'],photo:{type:'attraction',id:'sydney-action-park'},
    price:{label:'Day pass from A$74',basis:'The official page advertises a day pass from A$74 and requires every entering guest to have a valid ticket. It does not clearly publish the full age-price table here; check checkout and fees.'},
    ages:'The age-specific prices and free-entry rules are not verified on the current page. Confirm all seven tickets, especially Abby’s, before buying.',timing:'Optional Sydney alternative; check the operating calendar and do not add it on top of an already full sightseeing day.',
    tip:'Do not apply Jamberoo’s child or infant rules to this park. The historical photo shows the park under its former name in 2015.',sources:[{label:'Official tickets',url:'https://sydneyactionpark.com.au/tickets/'},{label:'Operating calendar',url:'https://sydneyactionpark.com.au/open-hours/'}],
  },
  {
    id:'jamberoo',name:'Jamberoo Action Park',region:'Sydney & surrounds',kind:'Water & islands',description:'A full water-park day south of Sydney, near Kiama.',suggestedDay:8,coordinates:[-34.617,150.783],stopIds:[],photo:{type:'attraction',id:'jamberoo'},
    price:{label:'A$498.95 online for seven',aud:498.95,qualifier:'indicative',basis:'5 guests aged 13–59 × A$84 + Zayan × A$74 + A$4.95 online transaction fee; Abby aged 3 is free. Check the selected date and checkout.'},
    ages:'Ages 4–12 pay child price; 3 and under are free. Guests under 14 need a guest aged 16+.',timing:'A substantial detour and full-day alternative, not a quick Sydney add-on. Check 2026–27 open dates.',
    tip:'The published A$84 / A$74 are online prices, not gate prices. Water slides have height and weight limits.',sources:[{label:'Official ticket table',url:'https://www.jamberoo.net/tickets/'},{label:'Open dates',url:'https://www.jamberoo.net/park-info/open-hours/'}],
  },
  {
    id:'big-banana',name:'The Big Banana Fun Park',region:'On the road',kind:'Water & islands',description:'Coffs Harbour landmark and water-park activities.',suggestedDay:6,coordinates:[-30.273,153.134],stopIds:[],aliases:['The Big Banana'],photo:{type:'stop',id:'plan2-06-coffs',caption:'The Big Banana’s 50th anniversary, Coffs Harbour',illustrative:false},
    price:{label:'Water park A$31 adult; height-based child rates',basis:'The water park lists A$27.50 for children 1.1 m–13 years and A$18 for ages 3–5 under 1.1 m. Check each child’s height and supervising-adult rules before estimating.'},
    ages:'Abby is not under 3. Water play and slide access depend on age, height and adult supervision.',timing:'Day 6 · 19 Dec: an optional detour, not the planned BP break. A water-park visit needs substantially more time and may require splitting the drive.',
    tip:'If choosing the water park, substantially extend or split the drive; do not sacrifice driver rest. Other attractions and combo packages cost extra.',sources:[{label:'Water park rates & rules',url:'https://bigbanana.com/rides-attractions/water-park/'},{label:'Combo packages',url:'https://bigbanana.com/combo-packages/'}],
  },
  {
    id:'koala-hospital',name:'Port Macquarie Koala Hospital',region:'On the road',kind:'Wildlife',description:'Koala rescue and rehabilitation, an alternative detour on the return drive.',suggestedDay:11,coordinates:[-31.445,152.927],stopIds:['plan2-09-koala'],aliases:['Port Macquarie Koala Hospital','Koala Hospital'],photo:{type:'stop',id:'plan2-09-koala'},
    price:{label:'Confirm ticket price with the hospital',basis:'The reopened hospital currently links to ticket bookings. Free admission is not verified; check the exact product and ages.'},
    ages:'Ask the hospital for current child and adult admission terms; do not assume Abby is free.',timing:'Day 11 · 24 Dec: optional detour, not the selected Thrumster charging stop. The hospital says it closes Christmas Day; do not trade rest or charging time for a visit.',
    tip:'The existing stop uses a clearly labelled koala photograph from Billabong Zoo, not an image of the hospital.',sources:[{label:'Hospital visitor information',url:'https://koalaconservationaustralia.org.au/pages/koala-hospital'}],
  },
  {
    id:'irukandji',name:'Irukandji Shark & Ray Encounters',region:'On the road',kind:'Wildlife',description:'Shark and ray encounters near Anna Bay, Port Stephens.',suggestedDay:11,coordinates:[-32.782,152.105],stopIds:[],aliases:['Irukandji'],photo:{type:'attraction',id:'irukandji'},
    price:{label:'Entry A$41 adult / A$25 child listed',basis:'The venue’s ticket page lists child ages 3–14, but its terms describe a different bracket. Confirm all ages and family packages before calculating.'},
    ages:'Published age descriptions conflict; confirm Abby and Guragam’s correct tickets. Encounters have separate age and supervision rules.',timing:'A substantial optional Port Stephens detour on day 11’s very long return; not in the current route. Consider an overnight rather than driving tired.',
    tip:'Wading or snorkelling encounters are extra. The image is an illustrative wild stingray, not the aquarium.',sources:[{label:'Entry and experiences',url:'https://sharkencounters.com.au/tickets-passes/'},{label:'Entry terms',url:'https://sharkencounters.com.au/facility-info/policy/terms-and-conditions-of-entry/'}],
  },
  {
    id:'tropical-fruit-world',name:'Tropical Fruit World',region:'On the road',kind:'Sights & shows',description:'Working fruit farm and market near Duranbah in northern NSW.',suggestedDay:11,coordinates:[-28.287,153.501],stopIds:[],photo:{type:'attraction',id:'tropical-fruit-world'},
    price:{label:'Market free · farm tours paid',basis:'The café, fruit market, nursery and gift shop have free entry. Farm tours are separate and require advance booking; verify ticket prices.'},
    ages:'Tours have age and seating rules; the venue defines infants as under 3 and under its height limit. Abby is 3.',timing:'Optional road-trip detour only if the schedule and driver fatigue allow. Closed Christmas Day.',
    tip:'The Big Avocado photograph dates from 2010; check current tours and access before travelling.',sources:[{label:'Official visit FAQ',url:'https://www.tropicalfruitworld.com.au/pages/plan-your-visit'}],
  },
];

export type Deal = {id:string;title:string;eyebrow:string;description:string;finePrint:string;sources:AttractionSource[]};
export const deals:Deal[]=[
  {id:'summer-pass',eyebrow:'DREAMWORLD · CHECK FIRST',title:'A summer pass worth comparing',description:'Dreamworld advertises an online A$89 Summer Season Pass for Dreamworld and seasonal WhiteWater World until 28 Feb 2027.',finePrint:'SkyPoint, special events and upgrades are excluded. Tourism Queensland lists a sale end of 23 Dec and says the pass is non-refundable; confirm age prices, eligibility, conditions and operating dates before paying. The A$119 same-day ticket includes SkyPoint.',sources:[{label:'Summer pass',url:'https://www.dreamworld.com.au/tickets/summer-season-pass/'},{label:'Sale and exclusions',url:'https://www.queensland.com/au/en/things-to-do/attractions/p-56b25d4b2cbcbe7073ad68bd-dreamworld'},{label:'Same-day offer',url:'https://www.dreamworld.com.au/tickets/all-the-worlds-in-one-day/'}]},
  {id:'village',eyebrow:'FOUR PARKS · 7 DAYS',title:'Compare the Village pass',description:'Movie World, Sea World, Wet’n’Wild and Paradise Country are offered together. The public page advertises A$159 per person when buying 4+.',finePrint:'The source page calls the pass both 7 and 14 days in different places; its FAQ says 7 days from first use. Check the final product and each age at checkout. Under 3 is free, so Abby is not. The cheaper Locals Lite is restricted to eligible Queensland or northern NSW residents and is blacked out 19 Dec–26 Jan. Parks close 25 Dec. Dinner shows and most after-dark events are separate.',sources:[village,{label:'Super Pass details',url:'https://themeparks.com.au/en/page/tickets/super-pass'},villageTerms]},
  {id:'racq',eyebrow:'MEMBER SAVINGS',title:'RACQ Lifestyle · A$5/year',description:'RACQ advertises member offers for Village passes and 10% off Currumbin tickets. Compare the actual member checkout with direct rates.',finePrint:'Confirm eligibility, redemption, fees and product terms. Its 10% Village offer through 26 Dec applies to selected retail purchases, not automatically to admission. Some Village member tickets are non-refundable.',sources:[{label:'Lifestyle membership',url:'https://www.racq.com.au/leisure/lifestyle'},{label:'Village member offers',url:'https://www.racq.com.au/membership/benefits-and-discounts/movies-and-experiences/village-roadshow-theme-parks'},{label:'Currumbin member offer',url:'https://www.racq.com.au/membership/benefits-and-discounts/movies-and-experiences/currumbin-wildlife-sanctuary'}]},
  {id:'nrma',eyebrow:'CHECK THE COMMITMENT',title:'NRMA is not a free trial',description:'My NRMA advertises 10% off selected Village passes, with a first month free on an eligible monthly subscription.',finePrint:'The published minimum is A$55 over 12 months. Check eligibility and compare the complete membership cost against the actual savings.',sources:[{label:'NRMA offer and terms',url:'https://www.mynrma.com.au/membership/benefits/gold-coast-theme-parks/movie-world'}]},
  {id:'compare',eyebrow:'BOOKING & CANCELLATIONS',title:'Compare like with like',description:'Check date, number of admissions, taxes, booking fees and the age bands before comparing a reseller with the attraction’s own checkout.',finePrint:'Klook cancellation is product-specific, not universally 24 hours. Do not assume a promotion combines with another offer. Availability and prices can change without notice.',sources:[{label:'Klook cancellation FAQ',url:'https://www.klook.com/en-AU/faq/category-14-question-934/'},{label:'Village terms',url:'https://themeparks.com.au/terms-and-conditions'}]},
  {id:'card',eyebrow:'CARD & EXCHANGE RATE',title:'Check the real cost in AUD',description:'Compare the final AUD charge, card conversion and fees before deciding whether to pay in AUD or accept a merchant’s conversion.',finePrint:'Emirates Islamic’s up-to-2.5% eligible international rewards require Prime and depend on merchant coding, location, exclusions and limits. AED checkout alone does not guarantee the rate. The app’s offline FX rate is an estimate, not a live quote.',sources:[{label:'Amazon card rewards',url:'https://www.emiratesislamic.ae/en/personal-banking/cards/credit-cards/amazon-reward-points'},{label:'Card fees',url:'https://www.emiratesislamic.ae/en/soc/cards'}]},
];
