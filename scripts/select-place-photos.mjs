// Reviewed selections from Commons research. A different file is selected for
// each stable stop ID. "Illustrative" entries name what is actually pictured.
import {readFile,writeFile} from 'node:fs/promises';
import {days} from '../src/lib/trip.ts';
const source=JSON.parse(await readFile('.photo-work/candidates.json','utf8'));
// [stop ID, research group, unique part of Wikimedia title, caption, illustrative?]
const picks=[
['base-1-0','base-23-0','Departure hall of Brisbane International Terminal, Queensland 04','Brisbane Airport international terminal'],
['base-1-1','base-1-1','Deebing Heights.jpg','Illustrative · Deebing Heights, not the family home',true],
['base-1-2','base-1-2','Coles Supermarket Click & Collect service, Corinda','Illustrative · Coles in Corinda, not Yamanto Central',true],
['base-2-0','base-2-0',"Curator's house in the City Botanic Gardens, Brisbane, Queensland, 2020, 02",'Illustrative · Brisbane Botanic Gardens, not the family home',true],
['base-2-1','base-2-1','Family eating meal.jpg','Illustrative · a family meal, not our relatives',true],
['base-3-0','_rav4','2024 Toyota RAV4 Cruiser Hybrid front','Illustrative · RAV4 Hybrid, not our rental car or branch',true],
['base-3-3','_koalaexact','Koala Jump.jpg','Koala at Lone Pine Koala Sanctuary, Brisbane'],
['base-3-4','base-3-4','Brisbane CBD seen from Mount Coot-tha Lookout, 2025, 01','Brisbane from Mount Coot-tha Lookout'],
['base-3-5','base-3-5','Streets Beach, South Bank Parklands, Brisbane, 2020, 01','Streets Beach, South Bank'],
['base-4-0','base-4-0','Springfield Central Railway Station, Queensland, December 2013','Springfield Central railway station'],
['base-4-4','base-4-4','Stratocumulus at sunrise Queen Street Mall Brisbane P1320585','Queen Street Mall, Brisbane'],
['base-4-3','base-4-3','Queensland Gallery of Modern Art at dusk, Brisbane, 2019.jpg','Queensland Gallery of Modern Art'],
['base-4-6','base-4-6','Roma Street Parkland, Brisbane 2020, 02','Roma Street Parkland, Brisbane'],
['base-5-0','base-5-0','Shorncliffe Pier 2012','Shorncliffe Pier, Brisbane'],
['plan2-05-ipswich','plan2-05-ipswich','BIlby (16052180861)','Bilby at Ipswich Nature Centre'],
['plan2-05-groceries','_groceries','Fruit section of a grocery store','Illustrative · a grocery produce section',true],
['plan2-06-departure','plan2-06-departure','Captain Cook Bridge South Brisbane Reach Brisbane River P1230586','Illustrative · Brisbane’s Captain Cook Bridge, not our convoy',true],
['plan2-06-ballina','plan2-06-ballina','Ballina waterfront residences','Ballina waterfront, NSW'],
['plan2-06-coffs','plan2-06-coffs','Big Banana 50 Years.jpg','The Big Banana’s 50th anniversary, Coffs Harbour'],
['plan2-06-heatherbrae','plan2-06-heatherbrae','Nabiac Buildings - panoramio','Nabiac, NSW'],
['plan2-06-sydney','plan2-06-sydney','High Street, Millers Point 04','Illustrative · Millers Point terraces, not our accommodation',true],
['plan2-07-quay','plan2-07-quay','Sydney Opera House from Circular Quay, 2023, 01','Sydney Opera House from Circular Quay'],
['plan2-07-bridge','plan2-07-bridge','Sydney Harbour Bridge for the Rocks','Sydney Harbour Bridge from The Rocks'],
['plan2-07-manly','plan2-07-manly','Sydney ferry FRESHWATER at Manly on her first run','Manly ferry at Manly Wharf, 1982'],
['plan2-07-taronga','plan2-07-taronga','Sydney taronga zoo.jpg','Giraffes at Taronga Zoo, Sydney'],
['plan2-07-darling','plan2-07-darling','Sydney (AU), Darling Harbour -- 2019 -- 3193-5','Darling Harbour, Sydney'],
['plan2-07-airbnb','plan2-07-airbnb','Surry Hills terrace 001','Illustrative · Surry Hills terraces, not our accommodation',true],
['plan2-08-mountains','plan2-08-mountains','Three Sisters Sunset','The Three Sisters, Blue Mountains'],
['plan2-08-bondi','plan2-08-bondi','Bondi Beach, southwest view 20230224 1','Bondi Beach, Sydney'],
['plan2-08-merlin','plan2-08-merlin','Sydney Aquarium Sea Life','Illustrative · SEA LIFE Sydney Aquarium; check pass inclusions',true],
['plan2-08-luna','plan2-08-luna','Luna Park Main Entrance Sydney Australia','Luna Park Sydney entrance'],
['plan2-08-chair','plan2-08-chair',"Mrs Macquarie's Chair 2013",'Mrs Macquarie’s Chair, Sydney'],
['plan2-08-airbnb','plan2-08-airbnb','Terraced houses, Paddington, New South Wales','Illustrative · Paddington terraces, not our accommodation',true],
['plan2-09-checkout','plan2-09-checkout','Georgian terrace Darlinghurst 001','Illustrative · Darlinghurst terrace, not our accommodation',true],
['plan2-09-dunes','plan2-09-dunes','Stockton Sand Dunes.JPG','Stockton Sand Dunes, Port Stephens'],
['plan2-09-koala','plan2-09-koala','Friendly Female Koala','Illustrative · koala at Billabong Zoo, not the Koala Hospital',true],
['plan2-09-coffs','plan2-09-coffs','Coffs Harbour Jetty - panoramio','Coffs Harbour Jetty'],
['plan2-09-byron','plan2-09-byron','2020-12-19 Cape Byron Lighthouse','Cape Byron Lighthouse, NSW'],
['plan2-09-home','plan2-09-home','Pedestrian path along Jones Road at Bellbird Park','Illustrative · Bellbird Park, Ipswich; not the family home',true],
['plan2-10-rest','plan2-10-rest','House in Charleville, Queensland, 2024, 07','Illustrative · Queensland house, not the family home',true],
['plan2-10-orion','plan2-10-orion','Springfield Central - Orion Lagoon','Orion Lagoon, Springfield'],
['plan2-10-groceries','_groceries','Fresh fruits and vegetables in 2020 03','Illustrative · grocery produce, not a particular shop',true],
['plan2-11-movieworld','plan2-11-movieworld','Grand Entrance - Warner Bros. Movie World','Warner Bros. Movie World, Gold Coast'],
['plan2-11-seaworld','plan2-11-seaworld','Sea World (Australia) 01','Sea World, Gold Coast'],
['plan2-11-surfers','plan2-11-surfers','Surfers Paradise Beach, Queensland, January 2022, 01','Surfers Paradise Beach, Gold Coast'],
['plan2-12-beach','plan2-12-beach','Looking South along Burleigh Heads beach, Queensland, Australia towards Burleigh Headland','Burleigh Heads Beach, Gold Coast'],
['plan2-12-kirra','plan2-12-kirra','Kirra Beach seen from jetty between Coolangatta Beach and Kirra Beach','Kirra Beach, Gold Coast'],
['plan2-12-southbank','plan2-12-southbank','Promenade along the river, South Bank Parklands','South Bank Parklands, Brisbane'],
['plan2-12-feast','plan2-12-feast','Christmas Dinner 2009-','Illustrative · a Christmas meal, not our family feast',true],
['plan2-13-shopping','plan2-13-shopping','Pacific Fair Shopping Centre Gold Coast 01','Pacific Fair, Gold Coast'],
['plan2-13-harbourtown','plan2-13-harbourtown','Harbour Town Shopping Centre on the Gold Coast 01','Harbour Town, Gold Coast'],
['plan2-13-water','plan2-13-water','WetnWild Water World entrance sign','Wet’n’Wild entrance, Gold Coast'],
['plan2-13-broadbeach','plan2-13-broadbeach','Broadbeach beach looking south','Broadbeach, Gold Coast'],
['plan2-14-dreamworld','plan2-14-dreamworld','2024-10-04 Dreamworld 029','Dreamworld entrance, Gold Coast, 2024'],
['plan2-14-skypoint','plan2-14-skypoint','Looking north from the Q1 (SkyPoint), Gold Coast','Looking north from SkyPoint, Gold Coast'],
['plan2-14-pass','plan2-14-pass','2024-10-04 Dreamworld 010','Illustrative · Dreamworld in 2024; check pass inclusions',true],
['plan2-15-moreton','plan2-15-moreton','Tangalooma Resort on Moreton Island','Tangalooma, Moreton Island'],
['plan2-15-straddie','plan2-15-straddie','North Stradbroke Island (Cylinder Beach)','Cylinder Beach, North Stradbroke Island'],
['plan2-16-zoo','plan2-16-zoo','Alligator - Australia Zoo','Wildlife at Australia Zoo'],
['plan2-16-glasshouse','plan2-16-glasshouse','Glass House Mountains, Queensland, Australia.jpg','Glass House Mountains, Queensland'],
['plan2-16-mooloolaba','plan2-16-mooloolaba','Mooloolaba Beach, Queensland, 2020, 01','Mooloolaba Beach, Sunshine Coast'],
['plan2-17-currumbin','plan2-17-currumbin','Currumbin Wildlife Sanctuary entrance','Currumbin Wildlife Sanctuary entrance'],
['plan2-17-burleigh','plan2-17-burleigh','Tallebudgera Creek and mouth with Burleigh headland on the left','Burleigh headland and Tallebudgera Creek'],
['plan2-17-outback','plan2-17-outback','Australian Outback Spectacular.jpg','Australian Outback Spectacular, Gold Coast'],
['plan2-18-southbank','plan2-18-southbank','New Years Eve fireworks in Brisbane','Illustrative · a previous Brisbane fireworks display',true],
['plan2-18-surfers','plan2-18-surfers','Surfers Paradise Beach, Queensland, September 2019, 03','Surfers Paradise Beach, Gold Coast'],
['plan2-19-tamborine','plan2-19-tamborine','Curtis Falls Mt. Tamborine - panoramio','Curtis Falls, Tamborine Mountain'],
['plan2-19-springbrook','plan2-19-springbrook','Natural Bridge, Springbrook National Park, Queensland - Cave Creek','Natural Bridge, Springbrook National Park'],
['plan2-20-gifts','plan2-20-gifts','Chemist Warehouse, Cannington South','Illustrative · Chemist Warehouse in Cannington, not this branch',true],
['plan2-20-dfo','plan2-20-dfo','DFO at Skygate shopping centre, Brisbane Airport, Queensland 01','DFO at Skygate, Brisbane'],
['plan2-20-revisit','plan2-20-revisit','Brisbane River in Graceville, Queensland, 2023, 01','Illustrative · Brisbane River at Graceville',true],
['base-6-0','_rav4','2024 Toyota RAV4 Cruiser Hybrid rear','Illustrative · RAV4 Hybrid, not our rental car or branch',true],
['plan2-22-rest','plan2-22-rest','Packing Suitcase in Car Boot for a Holiday','Illustrative · packing a car, not our family',true],
['plan2-22-dinner','plan2-22-dinner','Liat Portal for Foodie Disorder - Israeli weekday family dinner feast','Illustrative · a family dinner, not our farewell meal',true],
['base-23-0','base-23-0','Departure hall of Brisbane International Terminal, Queensland 02','Brisbane Airport international departures'],
];
const byId=new Map(days.flatMap(day=>day.places.map(place=>[place.id,place.name])));
if(picks.length!==75||new Set(picks.map(row=>row[0])).size!==75||picks.some(row=>!byId.has(row[0])))throw new Error('Selections must cover the 75 baseline stops exactly.');
const seen=new Set();const selected=[];
for(const [id,group,needle,caption,illustrative=false] of picks){
  const matches=(source[group]?.candidates||[]).filter(c=>c.title.toLowerCase().includes(needle.toLowerCase()));
  if(matches.length!==1)throw new Error(`${id}: expected one candidate for ${needle}, got ${matches.length}`);
  const c=matches[0];
  if(!c.url||!c.source||!c.artist||/\b(?:unknown|anonymous|uncredited)\b/i.test(c.artist)||!c.license||!(/^(CC BY(?:-SA)? [234]\.[05]|CC0|Public domain)$/i.test(c.license))||(c.license.startsWith('CC BY')&&!/^https:\/\/creativecommons\.org\//.test(c.licenseUrl))||c.restrictions||!c.sha1||!/^image\/(jpeg|png|webp)$/.test(c.mime)||seen.has(c.sha1))throw new Error(`${id}: bad or duplicate source ${c.title}`);
  seen.add(c.sha1);
  selected.push({id,stopName:byId.get(id),caption,alt:caption,illustrative,title:c.title,url:c.url,source:c.source,credit:id==='plan2-11-seaworld'?'TELLURIDE 749':c.artist,license:c.license,licenseUrl:c.licenseUrl,sha1:c.sha1,sourceWidth:c.width,sourceHeight:c.height,sourceDescription:c.description,...(id==='plan2-09-koala'?{focus:'50% 0%'}:{})});
}
await writeFile('scripts/place-photo-selection.json',JSON.stringify(selected,null,2)+'\n');
console.log(`Selected ${selected.length} distinct, attributed Commons images.`);
