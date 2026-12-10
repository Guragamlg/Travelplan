/** Public planning research, not live charger availability or a range calculation.
 * Verify the exact vehicle, connector, payment, opening hours and route on the day.
 * Addresses here are public service locations, never family accommodation. */
export type ConvoyHub = {
  id:string; name:string; coordinates:[number,number]; days:number[];
  fuel:{name:string;address:string;source:string;note:string};
  charging:{name:string;address:string;source:string;connector:string;power:string;note:string};
  coLocation:string;
};
export const convoyHubs:ConvoyHub[]=[
  {id:'ballina',name:'West Ballina',coordinates:[-28.860888,153.516688],days:[6,11],
    fuel:{name:'BP Ballina Travel Centre',address:'41 Bruxner Highway, West Ballina NSW',source:'https://map.bp.com/en-AU/AU/gas-station/west-ballina/bp-ballina-travel-centre/9072',note:'BP lists petrol and amenities. Choose only the fuel approved for the actual rental.'},
    charging:{name:'bp pulse West Ballina',address:'41 Bruxner Highway, West Ballina NSW',source:'https://www.mapquest.com/au/new-south-wales/bp-pulse-charging-station-542925237',connector:'Confirm CCS2 in bp pulse',power:'Confirm live rating',note:'A charging listing gives the same address; connector, status, payment and access must be checked with the operator.'},
    coLocation:'Fuel and charger listings use the same address; verify site access and the exact bays.'},
  {id:'coffs',name:'Coffs Harbour',coordinates:[-30.2916,153.1183],days:[6,11],
    fuel:{name:'BP Coffs Harbour',address:'136 Pacific Highway, Coffs Harbour NSW',source:'https://map.bp.com/en-US/AU/gas-station/coffs-harbour/bp-coffs-harbour/1124',note:'BP lists petrol, toilets and food. Check the vehicle’s fuel label and the pump.'},
    charging:{name:'bp pulse Coffs Harbour',address:'136 Pacific Highway, Coffs Harbour NSW',source:'https://ev-charging-stations.com.au/chargers/bp-pulse-136-pacific-highway-coffs-harbour-nsw-2450',connector:'CCS2 DC · reported',power:'Up to 75 kW · reported',note:'Directory data is not live. Confirm in bp pulse; Tesla Big Banana at 351 Pacific Hwy is a separate backup for compatible CCS EVs; check the specific vehicle and site.'},
    coLocation:'Independent fuel and charger listings use the same street address; confirm access and current status.'},
  {id:'thrumster',name:'Port Macquarie / Thrumster',coordinates:[-31.4634,152.8215],days:[6,11],
    fuel:{name:'BP Gateway Port Macquarie',address:'Corner Pacific and Oxley Highways, Port Macquarie NSW',source:'https://map.bp.com/en-AU/AU/gas-station/port-macquarie/bp-gateway-port-macquarie/5549',note:'BP lists petrol and amenities.'},
    charging:{name:'Chargefox Port Macquarie Service Centre',address:'1063 Oxley Highway, Thrumster NSW',source:'https://openchargemap.io/poi/details/172921',connector:'CCS2 DC · reported',power:'Up to 350 kW · reported',note:'Open Charge Map lists the charger behind the BP. Check Chargefox for live availability and pricing.'},
    coLocation:'Open Charge Map locates the charger behind BP; exact bays and access still need checking.'},
  {id:'heatherbrae',name:'Heatherbrae',coordinates:[-32.7831,151.7372],days:[6,11],
    fuel:{name:'BP Heatherbrae',address:'2398 Pacific Highway, Heatherbrae NSW',source:'https://map.bp.com/en-AU/AU/gas-station/heatherbrae/bp-heatherbrae/2143',note:'BP lists a petrol station. Check current access and fuel grade.'},
    charging:{name:'bp pulse Heatherbrae',address:'2398 Pacific Highway, Heatherbrae NSW',source:'https://ev-charging-stations.com.au/chargers/bp-pulse',connector:'CCS2 DC · reported',power:'Up to 75 kW · reported',note:'Directory listing, not live status. Check bp pulse; do not assume the older 2285 Pacific Hwy Tesla site accepts non-Teslas.'},
    coLocation:'Fuel and charger listings share an address; confirm current access and bay location.'},
  {id:'marsden',name:'Marsden Park',coordinates:[-33.71975,150.844843],days:[10],
    fuel:{name:'BP Marsden Park',address:'851 Richmond Road, Marsden Park NSW',source:'https://map.bp.com/en-AU/AU/gas-station/marsden-park/bp-marsden-park/7629',note:'BP lists a petrol station; check the fuel label and hours.'},
    charging:{name:'bp pulse Marsden Park · verify',address:'851 Richmond Road, Colebee NSW',source:'https://blacktown.infoisinfo-au.com/card/bp-pulse-australia-charging-station/1534550',connector:'CCS2 DC · directory listing',power:'Confirm live rating',note:'A third-party directory lists charging at this address. BP’s fuel page does not verify it: confirm operation, compatibility and access in bp pulse before relying on it.'},
    coLocation:'A third-party charging listing shares the fuel address, but operator confirmation is needed.'},
];
/** These are different forecourts from the paired hubs above. A backup is
 * not necessarily reachable on the actual vehicle's remaining charge. */
export const convoyBackups=[
  {id:'coffs-tesla',name:'Coffs Harbour · Tesla Big Banana',address:'351 Pacific Highway, Coffs Harbour NSW',source:'https://www.tesla.com/en_AU/findus/location/supercharger/31615',coordinates:[-30.2748842,153.1337514] as [number,number],note:'Tesla lists this site as open to compatible CCS EVs. Separate from BP Coffs; check the Tesla app, vehicle fit, access and live availability.'},
  {id:'taree-tesla',name:'Taree · Tesla Wynter Street',address:'37 Wynter Street, Taree NSW',source:'https://www.tesla.com/findus/location/supercharger/31602',note:'Tesla lists this town-centre site for compatible CCS EVs. It is a separate detour and not at Taree South service centre; verify the route, vehicle and availability.'},
  {id:'taree-evie',name:'Taree South · Evie',address:'201 Manning River Drive, Glenthorne NSW',source:'https://www.roadtripapp.com/ev-charging/evie',note:'A third-party directory reports Evie at this service centre. It is not the Wynter Street Tesla site; confirm connector, access and live status with Evie.'},
  {id:'raymond-tesla',name:'Raymond Terrace · Tesla',address:'Corner Sturgeon and Glenelg Streets, Raymond Terrace NSW',source:'https://www.tesla.com/en_AU/findus/location/supercharger/31616',coordinates:[-32.7580767,151.7490347] as [number,number],note:'Tesla lists this site for compatible CCS EVs. It is separate from BP Heatherbrae and from the older Heatherbrae Tesla-only site; verify in the Tesla app.'},
];
export const chargingApps=[
  {name:'PlugShare',url:'https://www.plugshare.com/',note:'Community check-ins and backups; not a guarantee.'},
  {name:'Chargefox',url:'https://www.chargefox.com/',note:'Check account, payment, price and live charger status.'},
  {name:'Evie',url:'https://goevie.com.au/',note:'Check account, payment and live status.'},
  {name:'bp pulse',url:'https://bppulse.au/',note:'Check a specific site, connector and access.'},
  {name:'Tesla',url:'https://www.tesla.com/en_au/support/charging/supercharging-other-evs',note:'For compatible non-Teslas, check the exact site and vehicle in the app.'},
];
export const convoySafety='Plan with the EV’s actual highway range, current charge, reserve, weather, queues and live chargers. Coffs–Heatherbrae is roughly 360 km by road: plan a Thrumster or Taree charging buffer and more stops if needed. Charging time, arrival charge and driving range are not guaranteed. Stop early, swap only authorised drivers, and overnight if fatigued.';
