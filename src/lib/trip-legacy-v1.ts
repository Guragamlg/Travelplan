// Snapshot of the previous bundled itinerary. Used only to safely recover existing edits.
import type { Day } from './trip';
export const legacyDays: Day[] = [
  {
    "number": 1,
    "date": "2026-12-14",
    "weekday": "Monday",
    "title": "Touchdown, Brisbane",
    "location": "Brisbane → Deebing Heights",
    "chapter": 1,
    "state": "QLD",
    "image": "brisbane",
    "intro": "The adventure begins with a warm welcome and an easy first evening.",
    "pace": "Arrival day",
    "coordinates": [
      -27.3842,
      153.1175
    ],
    "places": [
      {
        "name": "Brisbane Airport (BNE)",
        "note": "Land at 5:30 pm. Uncle picks us up.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Deebing Heights",
        "note": "Settle in at the family home. Store the exact address privately in Family.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Yamanto Central",
        "note": "An easy grocery or dinner stop: Coles, Guzman y Gomez, Grill’d or KFC. Check individual hours.",
        "kind": "food",
        "free": false
      }
    ]
  },
  {
    "number": 2,
    "date": "2026-12-15",
    "weekday": "Tuesday",
    "title": "A day to just be",
    "location": "Deebing Heights",
    "chapter": 1,
    "state": "QLD",
    "image": "kangaroo",
    "intro": "A full rest day: meet the relatives, catch up and let the jet lag drift away.",
    "pace": "Full rest day · no rental car",
    "coordinates": [
      -27.674,
      152.746
    ],
    "places": [
      {
        "name": "Family home",
        "note": "Rest, meet relatives and settle in. No rental car today.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Meeting relatives",
        "note": "Time together with the family; keep the day completely flexible.",
        "kind": "activity",
        "free": true
      }
    ]
  },
  {
    "number": 3,
    "date": "2026-12-16",
    "weekday": "Wednesday",
    "title": "Koalas, lookouts & city lights",
    "location": "Brisbane",
    "chapter": 2,
    "state": "QLD",
    "image": "koala",
    "intro": "Pick up the wheels and give Brisbane a proper hello.",
    "pace": "Self-drive day",
    "coordinates": [
      -27.4698,
      153.0251
    ],
    "places": [
      {
        "name": "Hertz Ipswich Downtown",
        "note": "8:30 am pickup: 501 Warwick Rd, Yamanto QLD 4305 · 07 3294 3165 · location code BNEW01. Reserve an AS/NZS 1754 approved child seat and confirm driver documents.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Europcar Ipswich",
        "note": "Alternative pickup: 32 Brisbane Rd, East Ipswich. Confirm opening and return hours.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Coles or Woolworths",
        "note": "Look for Wednesday half-price road-snack specials.",
        "kind": "food",
        "free": false
      },
      {
        "name": "Lone Pine Koala Sanctuary",
        "note": "Meet some local wildlife; book admission ahead.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Mt Coot-tha Summit Lookout & JC Slaughter Falls",
        "note": "Sweeping city views and a bushland stop.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "South Bank, Streets Beach & Queensland Museum",
        "note": "Riverside strolling, a free lagoon and museum time. Check exhibition costs.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "Fish Lane",
        "note": "Dinner ideas: Betty’s Burgers or Gelato Messina. Look at EatClub and First Table for deals.",
        "kind": "food",
        "free": false
      }
    ]
  },
  {
    "number": 4,
    "date": "2026-12-17",
    "weekday": "Thursday",
    "title": "Brisbane for fifty cents",
    "location": "Brisbane CBD",
    "chapter": 2,
    "state": "QLD",
    "image": "brisbane",
    "intro": "Leave the car behind and let the river carry the day.",
    "pace": "Public transport",
    "coordinates": [
      -27.4698,
      153.0251
    ],
    "places": [
      {
        "name": "Springfield Central Park ’n’ Ride",
        "note": "Park and catch the train. Check parking availability and current Translink fares.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Brisbane Riverwalk & Burnett Lane",
        "note": "An easy city wander with laneway discoveries.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "Brisbane City Hall Clock Tower",
        "note": "Free clock tower tour; reserve a timed ticket if available.",
        "kind": "activity",
        "free": true
      },
      {
        "name": "QAGOMA",
        "note": "Free general entry; some exhibitions are ticketed.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "Queen Street Mall, Brisbane Arcade & King George Square",
        "note": "Shopping arcades and Christmas lights.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "CityCat ferry",
        "note": "A river ride on the Translink network; check the 50¢ fare and timetable.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "The Enchanted Garden, Roma Street Parkland",
        "note": "Evening light trail; check 2026 dates, ticket price and booking.",
        "kind": "activity",
        "free": false
      }
    ]
  },
  {
    "number": 5,
    "date": "2026-12-18",
    "weekday": "Friday",
    "title": "Peninsula or mountain?",
    "location": "Redcliffe / Tamborine",
    "chapter": 2,
    "state": "QLD",
    "image": "coast",
    "intro": "Choose the seaside breeze or a green mountain escape.",
    "pace": "Choose your own day",
    "coordinates": [
      -27.226,
      153.112
    ],
    "places": [
      {
        "name": "Redcliffe Peninsula",
        "note": "Bee Gees Way, Settlement Cove Lagoon, Morgans Seafood and Woody Point Jetty.",
        "kind": "sight",
        "free": false
      },
      {
        "name": "Tamborine Mountain",
        "note": "Alternative: Curtis Falls and Gallery Walk. Check track conditions.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "White Rock – Spring Mountain, Paperbark Flats",
        "note": "Look for wild kangaroos near sunset. Keep your distance and never feed wildlife.",
        "kind": "nature",
        "free": true
      }
    ]
  },
  {
    "number": 6,
    "date": "2026-12-19",
    "weekday": "Saturday",
    "title": "Keys back, family time",
    "location": "Ipswich & Brisbane",
    "chapter": 2,
    "state": "QLD",
    "image": "brisbane",
    "intro": "Return the rental in the morning, then the whole crew is together.",
    "pace": "Rental return",
    "coordinates": [
      -27.626,
      152.762
    ],
    "alert": "Return at 10:00 am. Treat 11:00 am as the hard planning cutoff and set a 9:15 am pre-alert. Hertz sources disagree (11 am vs noon); confirm directly.",
    "places": [
      {
        "name": "Hertz Ipswich Downtown",
        "note": "10:00 am return: 501 Warwick Rd, Yamanto QLD 4305 · 07 3294 3165 · location code BNEW01. Confirm branch hours directly.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Europcar Ipswich",
        "note": "East Ipswich alternative. Confirm the Saturday counter hours directly.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Brisbane favourites",
        "note": "Catch up on anything missed with Uncle’s family.",
        "kind": "sight",
        "free": false
      },
      {
        "name": "Eat Street Northshore",
        "note": "Saturday evening food stalls; check entry fees and holiday hours.",
        "kind": "food",
        "free": false
      }
    ]
  },
  {
    "number": 7,
    "date": "2026-12-20",
    "weekday": "Sunday",
    "title": "The coast is calling",
    "location": "Gold Coast",
    "chapter": 3,
    "state": "QLD",
    "image": "coast",
    "intro": "Windows down, everyone together, and a day of big smiles.",
    "pace": "Theme park day",
    "coordinates": [
      -28.002,
      153.43
    ],
    "places": [
      {
        "name": "Warner Bros. Movie World",
        "note": "Choose Movie World or Sea World; check tickets, opening hours and ride height rules.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Sea World Gold Coast",
        "note": "Alternative theme park, with marine life and family rides.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Surfers Paradise Beachfront",
        "note": "A breezy evening walk by the ocean.",
        "kind": "nature",
        "free": true
      }
    ]
  },
  {
    "number": 8,
    "date": "2026-12-21",
    "weekday": "Monday",
    "title": "Wildlife & blue water",
    "location": "Gold Coast",
    "chapter": 3,
    "state": "QLD",
    "image": "coast",
    "intro": "Make it a theme-park day or find a quieter patch of paradise.",
    "pace": "Choose your own day",
    "coordinates": [
      -28.105,
      153.449
    ],
    "places": [
      {
        "name": "Dreamworld / WhiteWater World",
        "note": "Theme-park option. Check water park seasonal operating dates and book.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Currumbin Wildlife Sanctuary",
        "note": "Wildlife alternative for the family.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Tallebudgera Creek",
        "note": "Calm water and a beach break; swim between flags where available.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Burleigh Heads National Park",
        "note": "Take the coastal headland walk; check current trail alerts.",
        "kind": "nature",
        "free": true
      }
    ]
  },
  {
    "number": 9,
    "date": "2026-12-22",
    "weekday": "Tuesday",
    "title": "Waterfalls or skyline views",
    "location": "Gold Coast & hinterland",
    "chapter": 3,
    "state": "QLD",
    "image": "mountains",
    "intro": "A little rainforest, a little retail therapy, and one more coastal sunset.",
    "pace": "Flexible day",
    "coordinates": [
      -28.213,
      153.267
    ],
    "places": [
      {
        "name": "Springbrook National Park, Natural Bridge",
        "note": "Waterfall cave and subtropical rainforest. Check park alerts and weather.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "SkyPoint Observation Deck",
        "note": "Alternative: the view from Q1 in Surfers Paradise.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Harbour Town Premium Outlets",
        "note": "Browse for gifts and discounted gear.",
        "kind": "sight",
        "free": false
      }
    ]
  },
  {
    "number": 10,
    "date": "2026-12-23",
    "weekday": "Wednesday",
    "title": "Lighthouses & big bananas",
    "location": "Gold Coast → Coffs Harbour",
    "chapter": 4,
    "state": "NSW",
    "image": "byron",
    "intro": "The southbound chapter starts with cliff views and the first state border.",
    "pace": "Drive day",
    "coordinates": [
      -30.296,
      153.115
    ],
    "alert": "Crossing from Queensland to NSW advances the clock by one hour: AEST → AEDT. Allow extra time for stops and holiday traffic.",
    "places": [
      {
        "name": "Cape Byron Lighthouse",
        "note": "Australia’s easternmost point; take in the cliffs and ocean. Parking may be paid.",
        "kind": "nature",
        "free": false
      },
      {
        "name": "The Big Prawn, Ballina",
        "note": "A quick roadside photo stop.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "The Big Banana Fun Park, Coffs Harbour",
        "note": "Visit before Christmas; check the operating hours of individual attractions.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Muttonbird Island Nature Reserve",
        "note": "Walk at sunset and look back over Coffs Harbour.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Coffs Harbour",
        "note": "Overnight stop.",
        "kind": "logistics",
        "free": false
      }
    ]
  },
  {
    "number": 11,
    "date": "2026-12-24",
    "weekday": "Thursday",
    "title": "The road to Sydney",
    "location": "Coffs Harbour → Sydney",
    "chapter": 4,
    "state": "NSW",
    "image": "byron",
    "intro": "A gentle morning stop, a big grocery run, and on to the harbour.",
    "pace": "Long drive day",
    "coordinates": [
      -31.433,
      152.908
    ],
    "alert": "Stock up before shops close today. NSW double demerits run 24 Dec–3 Jan. This is a long driving day: plan breaks and confirm holiday opening hours.",
    "places": [
      {
        "name": "Port Macquarie Koala Hospital",
        "note": "Morning visit. Confirm Christmas Eve access and opening hours directly.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Tacking Point Lighthouse",
        "note": "Ocean views near Port Macquarie.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Coles or Woolworths",
        "note": "Buy milk, bread, snacks and water before Christmas Day. Check today’s closing time.",
        "kind": "food",
        "free": false
      },
      {
        "name": "Sydney",
        "note": "Arrive in the evening, with breaks and extra holiday-traffic time.",
        "kind": "logistics",
        "free": false
      }
    ]
  },
  {
    "number": 12,
    "date": "2026-12-25",
    "weekday": "Friday",
    "title": "Christmas by the harbour",
    "location": "Sydney",
    "chapter": 5,
    "state": "NSW",
    "image": "sydney",
    "intro": "A different kind of Christmas: salty air, harbour views and time together.",
    "pace": "Christmas Day",
    "coordinates": [
      -33.8688,
      151.2093
    ],
    "alert": "Major supermarkets are usually closed on Christmas Day. Attractions and restaurants can change hours or require bookings—confirm before leaving.",
    "places": [
      {
        "name": "Taronga Zoo Sydney",
        "note": "Christmas Day option. Catch the Circular Quay ferry; check the holiday timetable and tickets.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Bondi to Coogee Coastal Walk",
        "note": "Alternative coastal walk with big ocean views.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "The Rocks & Harbour Foreshore",
        "note": "A beautiful free walk around the harbour.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "Chinatown / Haymarket or Harris Park",
        "note": "Christmas dining ideas; call ahead because individual restaurants are not guaranteed to open.",
        "kind": "food",
        "free": false
      }
    ]
  },
  {
    "number": 13,
    "date": "2026-12-26",
    "weekday": "Saturday",
    "title": "A harbour kind of day",
    "location": "Sydney",
    "chapter": 5,
    "state": "NSW",
    "image": "sydney",
    "intro": "A ferry, a garden and all the postcard views.",
    "pace": "Public transport",
    "coordinates": [
      -33.8568,
      151.2153
    ],
    "places": [
      {
        "name": "Sydney Opera House Guided Tour",
        "note": "Check Boxing Day tour availability and book ahead.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Royal Botanic Garden & Mrs Macquarie’s Chair",
        "note": "Harbour viewpoints and a garden stroll.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "The Rocks",
        "note": "Historic streets and waterside wandering.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "Manly Ferry",
        "note": "A scenic return ferry trip. Tap on and off with the same contactless card.",
        "kind": "activity",
        "free": false
      }
    ]
  },
  {
    "number": 14,
    "date": "2026-12-27",
    "weekday": "Sunday",
    "title": "Into the blue",
    "location": "Blue Mountains",
    "chapter": 5,
    "state": "NSW",
    "image": "mountains",
    "intro": "Trade the city skyline for eucalyptus haze and mountain views.",
    "pace": "Day trip",
    "coordinates": [
      -33.732,
      150.312
    ],
    "places": [
      {
        "name": "Echo Point & The Three Sisters",
        "note": "The classic Blue Mountains lookout.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Scenic World",
        "note": "Railway, Skyway and Cableway; reserve tickets and confirm holiday hours.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Leura Village",
        "note": "A relaxed village stop for lunch and browsing.",
        "kind": "food",
        "free": false
      },
      {
        "name": "Wentworth Falls",
        "note": "A waterfall and lookout walk. Check trail alerts and weather.",
        "kind": "nature",
        "free": true
      }
    ]
  },
  {
    "number": 15,
    "date": "2026-12-28",
    "weekday": "Monday",
    "title": "Darling Harbour & laneways",
    "location": "Sydney",
    "chapter": 5,
    "state": "NSW",
    "image": "sydney",
    "intro": "A flexible city day with aquariums, gardens and good food.",
    "pace": "City day",
    "coordinates": [
      -33.873,
      151.2
    ],
    "alert": "Paddy’s Haymarket normally trades Wednesday–Sunday, so Monday 28 December may be closed. Move it to another day unless holiday hours are confirmed.",
    "places": [
      {
        "name": "SEA LIFE Sydney Aquarium / WILD LIFE Sydney Zoo",
        "note": "Pick an indoor wildlife adventure; check holiday hours.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Chinese Garden of Friendship",
        "note": "A quiet pocket beside Darling Harbour.",
        "kind": "sight",
        "free": false
      },
      {
        "name": "Paddy’s Markets, Haymarket",
        "note": "Souvenir idea, but normally closed Mondays; verify holiday trading or move to another day.",
        "kind": "sight",
        "free": false
      },
      {
        "name": "Barangaroo Reserve",
        "note": "A free harbourside walk.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Newtown, King Street",
        "note": "Street art and inexpensive eats.",
        "kind": "food",
        "free": false
      }
    ]
  },
  {
    "number": 16,
    "date": "2026-12-29",
    "weekday": "Tuesday",
    "title": "The coast or the cove",
    "location": "Sydney / South Coast",
    "chapter": 5,
    "state": "NSW",
    "image": "coast",
    "intro": "Pick the open road south or a little more time around the harbour.",
    "pace": "Choose your own day",
    "coordinates": [
      -34.274,
      150.969
    ],
    "places": [
      {
        "name": "Sea Cliff Bridge & Kiama Blowhole",
        "note": "South Coast drive option. Allow plenty of time and check ocean conditions.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Watsons Bay & Gap Park",
        "note": "Harbour-side alternative with views and coastal cliffs.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Doyles Fish & Chips",
        "note": "Watsons Bay food option; check holiday trading.",
        "kind": "food",
        "free": false
      },
      {
        "name": "Queen Victoria Building",
        "note": "A beautiful city arcade for browsing.",
        "kind": "sight",
        "free": true
      }
    ]
  },
  {
    "number": 17,
    "date": "2026-12-30",
    "weekday": "Wednesday",
    "title": "A little breathing room",
    "location": "Sydney",
    "chapter": 5,
    "state": "NSW",
    "image": "sydney",
    "intro": "Sleep in, shop if you like, and get ready for the big night.",
    "pace": "Slow day",
    "coordinates": [
      -33.8688,
      151.2093
    ],
    "places": [
      {
        "name": "Birkenhead Point / DFO Homebush",
        "note": "Optional outlet shopping.",
        "kind": "sight",
        "free": false
      },
      {
        "name": "NYE preparation",
        "note": "Pack picnic food, sunscreen, hats, power banks and refillable water bottles. Check venue rules.",
        "kind": "logistics",
        "free": false
      }
    ]
  },
  {
    "number": 18,
    "date": "2026-12-31",
    "weekday": "Thursday",
    "title": "The night the sky lights up",
    "location": "Sydney Harbour",
    "chapter": 5,
    "state": "NSW",
    "image": "fireworks",
    "intro": "Find your spot, hold your people close, and welcome a brand-new year.",
    "pace": "New Year’s Eve",
    "coordinates": [
      -33.8606,
      151.2024
    ],
    "alert": "Leave the car outside the CBD. Sites are capacity-limited and some require tickets; check the official 2026 event page. Circular Quay station closes 3 pm–midnight.",
    "places": [
      {
        "name": "Barangaroo Reserve",
        "note": "Free general entry, first come first served. The listing says 11 am opening, often full by 2:30 pm; no re-entry or BYO alcohol. Reconfirm this year’s access. Accessible viewing requires registration.",
        "kind": "activity",
        "free": true
      },
      {
        "name": "Birchgrove Park / Campbells Cove",
        "note": "Alternative vantage points: check official entry, sightlines and capacity.",
        "kind": "sight",
        "free": true
      },
      {
        "name": "9 pm Calling Country fireworks",
        "note": "Family-friendly earlier show; confirm local viewing details.",
        "kind": "activity",
        "free": true
      },
      {
        "name": "Midnight Sydney Harbour fireworks",
        "note": "Welcome 2027! Plan the return trip and crowds in advance.",
        "kind": "activity",
        "free": true
      }
    ]
  },
  {
    "number": 19,
    "date": "2027-01-01",
    "weekday": "Friday",
    "title": "Sand dunes & sea air",
    "location": "Sydney → Port Stephens",
    "chapter": 6,
    "state": "NSW",
    "image": "dunes",
    "intro": "A slow start and a fresh route north, with dunes on the horizon.",
    "pace": "Drive day",
    "coordinates": [
      -32.721,
      152.146
    ],
    "places": [
      {
        "name": "Stockton Sand Dunes, Anna Bay",
        "note": "Sand-dune adventures; check permits, tours and heat.",
        "kind": "nature",
        "free": false
      },
      {
        "name": "Tomaree Head Summit",
        "note": "Coastal views. Allow for steep sections and check the track status.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Nelson Bay Marina",
        "note": "An easy evening stroll and overnight near Port Stephens.",
        "kind": "sight",
        "free": true
      }
    ]
  },
  {
    "number": 20,
    "date": "2027-01-02",
    "weekday": "Saturday",
    "title": "The long coastal way",
    "location": "Port Stephens → Yamba",
    "chapter": 6,
    "state": "NSW",
    "image": "coast",
    "intro": "A long but lovely day of lakes, lighthouse views and fresh prawns.",
    "pace": "Long drive day",
    "coordinates": [
      -29.437,
      153.36
    ],
    "alert": "This is a long route with multiple detours. Check the actual drive time, allow rest stops, and shorten the day if needed.",
    "places": [
      {
        "name": "Forster / Tuncurry & Wallis Lake",
        "note": "Stretch your legs along the water.",
        "kind": "nature",
        "free": true
      },
      {
        "name": "Trial Bay Gaol & Smoky Cape Lighthouse",
        "note": "Explore historic ruins and coastal views near South West Rocks; check gaol holiday hours.",
        "kind": "sight",
        "free": false
      },
      {
        "name": "Yamba",
        "note": "An evening by the coast and fresh local seafood. Overnight here.",
        "kind": "food",
        "free": false
      }
    ]
  },
  {
    "number": 21,
    "date": "2027-01-03",
    "weekday": "Sunday",
    "title": "One hour back",
    "location": "Yamba → Deebing Heights",
    "chapter": 6,
    "state": "QLD",
    "image": "coast",
    "intro": "The final stretch north, with one bonus hour as we cross the border.",
    "pace": "Drive home",
    "coordinates": [
      -27.674,
      152.746
    ],
    "alert": "NSW → QLD sets clocks back one hour. Bellingen is south of Yamba and means a substantial backtrack; Tropical Fruit World is the more logical northbound option.",
    "places": [
      {
        "name": "Tropical Fruit World, Duranbah",
        "note": "Optional stop near the border. Confirm tours and holiday hours.",
        "kind": "activity",
        "free": false
      },
      {
        "name": "Bellingen",
        "note": "Alternative only if you’re happy to detour south from Yamba.",
        "kind": "sight",
        "free": false
      },
      {
        "name": "Deebing Heights",
        "note": "Arrive back with the family in the late afternoon, traffic permitting.",
        "kind": "logistics",
        "free": false
      }
    ]
  },
  {
    "number": 22,
    "date": "2027-01-04",
    "weekday": "Monday",
    "title": "A day for the in-between",
    "location": "Deebing Heights",
    "chapter": 7,
    "state": "QLD",
    "image": "brisbane",
    "intro": "No rush. Wash, pack, share stories, and enjoy one more family dinner.",
    "pace": "Rest & buffer",
    "coordinates": [
      -27.674,
      152.746
    ],
    "places": [
      {
        "name": "Family home",
        "note": "Rest, laundry and luggage packing.",
        "kind": "logistics",
        "free": false
      },
      {
        "name": "Coles / Chemist Warehouse",
        "note": "Optional last-minute souvenirs and essentials; check public holiday trading.",
        "kind": "food",
        "free": false
      },
      {
        "name": "Farewell dinner",
        "note": "One more meal together with Uncle’s family.",
        "kind": "food",
        "free": false
      }
    ]
  },
  {
    "number": 23,
    "date": "2027-01-05",
    "weekday": "Tuesday",
    "title": "Until the next adventure",
    "location": "Deebing Heights → BNE",
    "chapter": 7,
    "state": "QLD",
    "image": "brisbane",
    "intro": "A relaxed goodbye, a smooth airport transfer, and memories for the flight home.",
    "pace": "Departure day",
    "coordinates": [
      -27.3842,
      153.1175
    ],
    "places": [
      {
        "name": "Brisbane Airport (BNE)",
        "note": "Allow extra time for the drive, airline check-in and security. Confirm your flight time.",
        "kind": "logistics",
        "free": false
      }
    ]
  }
];
