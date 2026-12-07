/** A selected subset of Transport for NSW's NSW Rest Areas (2026-09-14).
 * IDs, names (whitespace normalized), coordinates, light-vehicle suitability and recorded
 * direction were cross-checked against the versioned source. Facilities and present-day
 * access have not been verified; two records had no recorded site status. Not a route or navigation database. */
export type RoadStop={id:string;name:string;coordinates:[number,number];direction:string};
export const roadStops:RoadStop[]=[
  {id:'4009',name:'Chinderah Service Centre Northbound',coordinates:[-28.25717,153.52767],direction:'Both directions recorded'},
  {id:'4007',name:'Chinderah Service Centre Southbound',coordinates:[-28.24378,153.55759],direction:'Both directions recorded'},
  {id:'554',name:'Sleepy Hollow Rest Area Northbound',coordinates:[-28.42383,153.52032],direction:'Northbound'},
  {id:'555',name:'Sleepy Hollow Rest Area Southbound',coordinates:[-28.41424,153.52543],direction:'Southbound'},
  {id:'3101',name:'Yelgun Rest Area',coordinates:[-28.49192,153.52283],direction:'Both directions recorded'},
  {id:'552',name:'Tyagarah Rest Area',coordinates:[-28.59784,153.54471],direction:'Northbound'},
  {id:'4186',name:'Ballina Service Centre Northbound',coordinates:[-28.8611,153.51603],direction:'Direction not recorded'},
  {id:'546',name:'New Italy Rest Area',coordinates:[-29.15377,153.2987],direction:'Both directions recorded'},
  {id:'3282',name:'Bundjalung Rest Area Northbound',coordinates:[-29.26235,153.2304],direction:'Northbound'},
  {id:'4173',name:'Mororo Rest Area',coordinates:[-29.31459,153.22577],direction:'Southbound'},
  {id:'1791',name:'Ferry Park Maclean',coordinates:[-29.47233,153.20503],direction:'Both directions recorded'},
  {id:'4512',name:'Halfway Creek Service Centre Northbound',coordinates:[-29.91935,153.06975],direction:'Direction not recorded'},
  {id:'4019',name:'Halfway Creek Service Centre Southbound',coordinates:[-29.93466,153.09455],direction:'Both directions recorded'},
  {id:'4092',name:'Arrawarra Rest Area',coordinates:[-30.05999,153.18505],direction:'Both directions recorded'},
  {id:'1852',name:'Coffs Harbour Service Centre Northbound',coordinates:[-30.3188,153.09],direction:'Northbound'},
  {id:'532',name:'Joy Mitchell Park',coordinates:[-30.49424,153.01467],direction:'Both directions recorded'},
  {id:'4091',name:'Nambucca Heads Service Centre',coordinates:[-30.62643,152.97234],direction:'Both directions recorded'},
  {id:'4010',name:'Clybucca Rest Area Northbound',coordinates:[-30.909,152.91781],direction:'Northbound'},
  {id:'4011',name:'Clybucca Rest Area Southbound',coordinates:[-30.90962,152.919],direction:'Southbound'},
  {id:'4005',name:'Kempsey South Service Centre',coordinates:[-31.12917,152.82736],direction:'Both directions recorded'},
  {id:'4125',name:'Barrys Creek Rest Area Northbound',coordinates:[-31.24847,152.82109],direction:'Northbound'},
  {id:'4126',name:'Barrys Creek Rest Area Southbound',coordinates:[-31.24858,152.82243],direction:'Southbound'},
  {id:'963',name:'Sapling Creek Rest Area',coordinates:[-31.53284,152.7885],direction:'Northbound'},
  {id:'922',name:'Tom Cat Creek Rest Area',coordinates:[-31.76568,152.66888],direction:'Both directions recorded'},
  {id:'491',name:'Talawahl Creek Rest Area',coordinates:[-32.04727,152.44721],direction:'Southbound'},
  {id:'489',name:'Wang Wauk Rest Area',coordinates:[-32.15311,152.32303],direction:'Both directions recorded'},
  {id:'488',name:'Kennedys Gap Rest Area',coordinates:[-32.25074,152.32333],direction:'Southbound'},
  {id:'487',name:'Chapmans Rest Area Southbound',coordinates:[-32.35203,152.31423],direction:'Westbound recorded'},
  {id:'123',name:'Nerong Waterholes Rest Area',coordinates:[-32.55066,152.1517],direction:'Both directions recorded'},
];
export const roadStopsSource='https://publicdata.au/d/nsw-rest-areas/v/2026-09-14/';
