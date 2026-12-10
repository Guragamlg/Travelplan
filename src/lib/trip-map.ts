import type {Feature,FeatureCollection,LineString,Point} from 'geojson';
import {days, type Day} from './trip';
import {stopsForDay, type TripStop} from './trip-events';
import {privateStopMap} from './logistics-privacy';
import {isAustralianPoint} from './australian-coordinates';

export const tripLoops = [
  {id:'brisbane',label:'Brisbane / Ipswich',dates:'16–18 DEC',firstDay:3,lastDay:5,color:'#48ad9b'},
  {id:'sydney',label:'Brisbane ↔ Sydney',dates:'19–22 DEC',firstDay:6,lastDay:9,color:'#e6b459'},
  {id:'coast',label:'Coast / islands / sunshine',dates:'23 DEC–03 JAN',firstDay:10,lastDay:21,color:'#f28f7f'},
] as const;
type LoopId=typeof tripLoops[number]['id'];
type MapLoop=LoopId|'other';
type DayProps={name:string;day:number;count:number;loop:MapLoop};
type StopProps={id:string;name:string;day:number;loop:MapLoop;option:boolean};
type LineProps={loop:LoopId};
export type TripMapData={days:FeatureCollection<Point,DayProps>;stops:FeatureCollection<Point,StopProps>;line:FeatureCollection<LineString,LineProps>};
export type TripMapBounds=[[number,number],[number,number]];
const originalBounds:TripMapBounds=[[150.1,-34.3],[154,-26.3]];
/** Fit the full-journey view to current public pins and verified day centres,
 * not just the original east-coast viewport. Tiles are still corridor-limited. */
export function tripMapBounds(data:TripMapData):TripMapBounds{
  const points=[...data.stops.features,...data.days.features].map(feature=>feature.geometry.coordinates)
    .filter(([lon,lat])=>isAustralianPoint(lat,lon));
  if(!points.length)return originalBounds;
  const lons=points.map(point=>point[0]),lats=points.map(point=>point[1]);
  let west=Math.min(...lons),east=Math.max(...lons),south=Math.min(...lats),north=Math.max(...lats);
  if(east-west<0.2){west-=0.1;east+=0.1;}if(north-south<0.2){south-=0.1;north+=0.1;}
  return [[west,south],[east,north]];
}
const loopFor=(day:number):MapLoop=>tripLoops.find(loop=>day>=loop.firstDay&&day<=loop.lastDay)?.id||'other';
const same=(a:number[],b:number[])=>a[0]===b[0]&&a[1]===b[1];
function pushPoint(path:number[][],point:number[]){if(!path.length||!same(path[path.length-1],point))path.push(point);}
function line(path:number[][],loop:LoopId):Feature<LineString,LineProps>|null{
  return path.length>1?{type:'Feature',properties:{loop},geometry:{type:'LineString',coordinates:path}}:null;
}
/** Lines connect saved approximate planning points, not roads. Colours identify
 * original date groups, not current geography. Never invent a start, end or
 * return to the original home suburb; a changed base has no verified pin.
 * Mutually exclusive options and recognisably private stays are not in lines.
 * The original Sydney date group connects points across multiple days. */
export function tripMapData(stops:TripStop[],tripDays:Day[]=days):TripMapData{
  const visible=stops.filter(stop=>!stop.deleted&&Number.isInteger(stop.day)&&stop.day>=1&&stop.day<=23);
  const dayFeatures:Feature<Point,DayProps>[]=[],stopFeatures:Feature<Point,StopProps>[]=[],lines:Feature<LineString,LineProps>[]=[];
  const sydneyPath:number[][]=[];
  for(const day of tripDays){
    const group=stopsForDay(visible,day.number);
    if(!group.length)continue;
    const loop=loopFor(day.number);
    // A text-only region change does not move or verify the bundled centre.
    if(!day.locationUnverified)dayFeatures.push({type:'Feature',properties:{name:day.location,day:day.number,count:group.length,loop},geometry:{type:'Point',coordinates:[day.coordinates[1],day.coordinates[0]]}});
    const pinned=group.filter(stop=>!privateStopMap(stop.name)&&stop.coordinates&&Number.isFinite(stop.coordinates[0])&&Number.isFinite(stop.coordinates[1]));
    for(const stop of pinned){const [lat,lon]=stop.coordinates!;stopFeatures.push({type:'Feature',properties:{id:stop.id,name:stop.name,day:stop.day,loop,option:stop.routeOption===true},geometry:{type:'Point',coordinates:[lon,lat]}});}
    if(loop==='other')continue;
    const points=pinned.filter(stop=>!stop.routeOption).map(stop=>[stop.coordinates![1],stop.coordinates![0]]);
    if(loop==='sydney'){
      for(const point of points)pushPoint(sydneyPath,point);
    }else if(points.length){
      const path:number[][]=[];for(const point of points)pushPoint(path,point);
      const feature=line(path,loop);if(feature)lines.push(feature);
    }
  }
  const sydneyLine=line(sydneyPath,'sydney');if(sydneyLine)lines.push(sydneyLine);
  return {days:{type:'FeatureCollection',features:dayFeatures},stops:{type:'FeatureCollection',features:stopFeatures},line:{type:'FeatureCollection',features:lines}};
}
