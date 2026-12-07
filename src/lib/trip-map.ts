import type {Feature,FeatureCollection,LineString,Point} from 'geojson';
import {days} from './trip';
import type {TripStop} from './trip-events';

type DayProps={name:string;day:number;count:number};
type StopProps={id:string;name:string;day:number};
export type TripMapData={days:FeatureCollection<Point,DayProps>;stops:FeatureCollection<Point,StopProps>;line:FeatureCollection<LineString>};
/** Coordinates are planning points. Ungeocoded days use their general regional
 * centre. This is intentionally not a road routing or navigation engine. */
export function tripMapData(stops:TripStop[]):TripMapData{
  const visible=stops.filter(stop=>!stop.deleted&&Number.isInteger(stop.day)&&stop.day>=1&&stop.day<=23);
  const dayFeatures:Feature<Point,DayProps>[]=[],stopFeatures:Feature<Point,StopProps>[]=[],path:number[][]=[];
  for(const day of days){
    const group=visible.filter(stop=>stop.day===day.number).sort((a,b)=>a.time&&b.time?a.time.localeCompare(b.time)||a.order-b.order:a.time?-1:b.time?1:a.order-b.order);
    if(!group.length)continue;
    dayFeatures.push({type:'Feature',properties:{name:day.location,day:day.number,count:group.length},geometry:{type:'Point',coordinates:[day.coordinates[1],day.coordinates[0]]}});
    const pinned=group.filter(stop=>stop.coordinates&&Number.isFinite(stop.coordinates[0])&&Number.isFinite(stop.coordinates[1]));
    for(const stop of pinned){const [lat,lon]=stop.coordinates!;stopFeatures.push({type:'Feature',properties:{id:stop.id,name:stop.name,day:stop.day},geometry:{type:'Point',coordinates:[lon,lat]}});}
    const points=pinned.length?pinned.map(stop=>[stop.coordinates![1],stop.coordinates![0]]):[[day.coordinates[1],day.coordinates[0]]];
    for(const point of points){const previous=path.at(-1);if(!previous||previous[0]!==point[0]||previous[1]!==point[1])path.push(point);}
  }
  return {days:{type:'FeatureCollection',features:dayFeatures},stops:{type:'FeatureCollection',features:stopFeatures},line:{type:'FeatureCollection',features:path.length>1?[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:path}}]:[]}};
}
