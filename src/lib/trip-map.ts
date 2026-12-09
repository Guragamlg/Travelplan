import type {Feature,FeatureCollection,LineString,Point} from 'geojson';
import {days} from './trip';
import type {TripStop} from './trip-events';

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
const base:[number,number]=[152.746,-27.674]; // General suburb only, never the device-only address.
const loopFor=(day:number):MapLoop=>tripLoops.find(loop=>day>=loop.firstDay&&day<=loop.lastDay)?.id||'other';
const same=(a:number[],b:number[])=>a[0]===b[0]&&a[1]===b[1];
function pushPoint(path:number[][],point:number[]){if(!path.length||!same(path[path.length-1],point))path.push(point);}
function line(path:number[][],loop:LoopId):Feature<LineString,LineProps>|null{
  return path.length>1?{type:'Feature',properties:{loop},geometry:{type:'LineString',coordinates:path}}:null;
}
/** These lines connect approximate planning points, not roads. Each local day
 * starts/ends at the general home suburb. Mutually exclusive options are pins,
 * not a claim that every alternative will be visited. The Sydney loop is one
 * continuous multi-day route. Saved edits and moves update both pins and lines. */
export function tripMapData(stops:TripStop[]):TripMapData{
  const visible=stops.filter(stop=>!stop.deleted&&Number.isInteger(stop.day)&&stop.day>=1&&stop.day<=23);
  const dayFeatures:Feature<Point,DayProps>[]=[],stopFeatures:Feature<Point,StopProps>[]=[],lines:Feature<LineString,LineProps>[]=[];
  const sydneyPath:number[][]=[base];
  for(const day of days){
    const group=visible.filter(stop=>stop.day===day.number).sort((a,b)=>a.time&&b.time?a.time.localeCompare(b.time)||a.order-b.order:a.time?-1:b.time?1:a.order-b.order);
    if(!group.length)continue;
    const loop=loopFor(day.number);
    dayFeatures.push({type:'Feature',properties:{name:day.location,day:day.number,count:group.length,loop},geometry:{type:'Point',coordinates:[day.coordinates[1],day.coordinates[0]]}});
    const pinned=group.filter(stop=>stop.coordinates&&Number.isFinite(stop.coordinates[0])&&Number.isFinite(stop.coordinates[1]));
    for(const stop of pinned){const [lat,lon]=stop.coordinates!;stopFeatures.push({type:'Feature',properties:{id:stop.id,name:stop.name,day:stop.day,loop,option:stop.routeOption===true},geometry:{type:'Point',coordinates:[lon,lat]}});}
    if(loop==='other')continue;
    const points=pinned.filter(stop=>!stop.routeOption).map(stop=>[stop.coordinates![1],stop.coordinates![0]]);
    if(loop==='sydney'){
      for(const point of points)pushPoint(sydneyPath,point);
    }else if(points.length){
      const path:number[][]=[base];for(const point of points)pushPoint(path,point);pushPoint(path,base);
      const feature=line(path,loop);if(feature)lines.push(feature);
    }
  }
  pushPoint(sydneyPath,base);const sydneyLine=line(sydneyPath,'sydney');if(sydneyLine)lines.push(sydneyLine);
  return {days:{type:'FeatureCollection',features:dayFeatures},stops:{type:'FeatureCollection',features:stopFeatures},line:{type:'FeatureCollection',features:lines}};
}
