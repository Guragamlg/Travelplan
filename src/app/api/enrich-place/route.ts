import { NextResponse } from 'next/server';

function safeUrl(value: unknown, hosts: string[]): string | null {
  if (typeof value !== 'string' || value.length > 1000) return null;
  try { const url = new URL(value); return url.protocol === 'https:' && hosts.includes(url.hostname) ? url.href : null; } catch { return null; }
}
function plain(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
    const named:Record<string,string> = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
    if (entity[0] !== '#') return named[entity.toLowerCase()] || match;
    const n = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2),16) : parseInt(entity.slice(1),10);
    return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  }).replace(/\s+/g, ' ').trim();
}

export async function GET(request: Request) {
  const term = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (term.length < 2 || term.length > 100) return NextResponse.json({error:'Enter a place name between 2 and 100 characters.'},{status:400});
  try {
    const nom = new URL('https://nominatim.openstreetmap.org/search');
    nom.search = new URLSearchParams({q:term + ', Australia',format:'jsonv2',limit:'1',addressdetails:'1'}).toString();
    const wiki = new URL('https://en.wikipedia.org/w/api.php');
    wiki.search = new URLSearchParams({action:'query',generator:'search',gsrsearch:term,gsrlimit:'1',prop:'pageimages|description',piprop:'thumbnail|name',pithumbsize:'640',format:'json',formatversion:'2'}).toString();
    const headers = {'User-Agent':'TheLongWayFamilyTrip/1.0 (travel planner)'};
    const [geoResult, wikiResult] = await Promise.allSettled([
      fetch(nom, {headers,signal:AbortSignal.timeout(7000)}).then(r => r.ok ? r.json() : []),
      fetch(wiki, {headers,signal:AbortSignal.timeout(7000)}).then(r => r.ok ? r.json() : null),
    ]);
    const geo = geoResult.status === 'fulfilled' ? geoResult.value?.[0] : null;
    const page = wikiResult.status === 'fulfilled' ? wikiResult.value?.query?.pages?.[0] : null;
    if (!geo && !page) return NextResponse.json({error:'No matching place was found.'},{status:404});

    // A thumbnail alone is not sufficient attribution for Wikimedia images. Only use a
    // photo when its file page and license metadata are also available.
    let photo:{url:string;credit:string;license:string;source:string}|null = null;
    const thumbnail = safeUrl(page?.thumbnail?.source, ['upload.wikimedia.org']);
    if (thumbnail && typeof page?.pageimage === 'string' && page.pageimage.length < 300) {
      try {
        const infoUrl = new URL('https://en.wikipedia.org/w/api.php');
        infoUrl.search = new URLSearchParams({action:'query',titles:`File:${page.pageimage}`,prop:'imageinfo',iiprop:'url|extmetadata',format:'json',formatversion:'2'}).toString();
        const response = await fetch(infoUrl, {headers,signal:AbortSignal.timeout(7000)});
        const info = response.ok ? (await response.json())?.query?.pages?.[0]?.imageinfo?.[0] : null;
        const source = safeUrl(info?.descriptionurl, ['commons.wikimedia.org','en.wikipedia.org']);
        const license = plain(info?.extmetadata?.LicenseShortName?.value).slice(0,100);
        const credit = (plain(info?.extmetadata?.Artist?.value) || 'Unknown author').slice(0,300);
        if (source && license && /\/wiki\/File:/i.test(new URL(source).pathname)) photo = {url:thumbnail,credit,license,source};
      } catch { /* The stop can still be added without a photo. */ }
    }
    const latitude = geo ? Number(geo.lat) : null, longitude = geo ? Number(geo.lon) : null;
    return NextResponse.json({
      name:geo?.name || page?.title || term,
      description:String(page?.description || geo?.display_name || '').slice(0,500),
      latitude:typeof latitude === 'number' && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 ? latitude : null,
      longitude:typeof longitude === 'number' && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 ? longitude : null,
      photo, source:'OpenStreetMap / Wikipedia',
    });
  } catch { return NextResponse.json({error:'Place lookup is unavailable. You can still add a stop manually.'},{status:503}); }
}
