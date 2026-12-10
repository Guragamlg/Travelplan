/** A Wikimedia file can be served at several thumbnail widths or hosts. Use its
 * file-page name and, when known, original-content SHA-1 as stable identities. */
export type PhotoIdentity = {url?:string;source?:string;sha1?:string};
function fileName(value:string):string {
  try {
    const url=new URL(value); if(url.protocol!=='https:')return '';
    let part='';
    if((url.hostname==='commons.wikimedia.org'||url.hostname==='en.wikipedia.org')&&/^\/wiki\/File:/i.test(url.pathname))part=url.pathname.replace(/^\/wiki\/File:/i,'');
    else if(url.hostname==='upload.wikimedia.org'||url.hostname==='thumb.wikimedia.org'){
      const path=url.pathname.split('/');part=path[path.length-1]||'';
      // Thumbnail names include a size prefix; use the original filename.
      part=part.replace(/^\d+px-/,'');
    }
    return decodeURIComponent(part).replace(/_/g,' ').normalize('NFC').trim().toLowerCase();
  } catch{return '';}
}
export function photoIdentityKeys(photo:PhotoIdentity):string[]{
  const name=fileName(photo.source||'')||fileName(photo.url||'');
  const hash=typeof photo.sha1==='string'&&/^[a-f\d]{40}$/i.test(photo.sha1)?photo.sha1.toLowerCase():'';
  return [...(name?[`file:${name}`]:[]),...(hash?[`sha1:${hash}`]:[])];
}
export function photoIsExcluded(photo:PhotoIdentity,excluded:ReadonlySet<string>):boolean{
  return photoIdentityKeys(photo).some(key=>excluded.has(key));
}
