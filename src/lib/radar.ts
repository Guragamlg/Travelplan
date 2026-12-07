export type RadarType='fuel'|'parking'|'food';
export type RadarPlace={id:string;name:string;type:RadarType;lat:number;lon:number;distanceKm:number;brand?:string;address?:string;charge?:string;height?:string;fee?:string;dietary?:string[]};
// Reduce location precision before asking external providers. Across Australia
// two decimal degrees are roughly a kilometre; displayed distances are estimates.
export function approximateSearchLocation(lat:number,lon:number):[number,number]{
  return [Math.round(lat*100)/100,Math.round(lon*100)/100];
}
export function distanceKm(lat1:number,lon1:number,lat2:number,lon2:number){
  const r=Math.PI/180,dLat=(lat2-lat1)*r,dLon=(lon2-lon1)*r;
  const a=Math.sin(dLat/2)**2+Math.cos(lat1*r)*Math.cos(lat2*r)*Math.sin(dLon/2)**2;
  return Math.round(6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)))*10)/10;
}
