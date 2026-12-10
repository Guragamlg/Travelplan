/** The requested mainland/trip bounding box. Passing this check is not proof
 * that a point is on land or that a geocoder matched the intended entrance. */
export function isAustralianPoint(lat:unknown,lon:unknown):lat is number {
  return typeof lat==='number'&&Number.isFinite(lat)&&lat>=-44&&lat<=-10&&
    typeof lon==='number'&&Number.isFinite(lon)&&lon>=112&&lon<=154;
}
