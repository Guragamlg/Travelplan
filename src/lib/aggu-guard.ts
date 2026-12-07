export type ProfileId='guragam'|'dad'|'mom'|'uncle'|'brother'|'family';
export function profileName(id:string){return ({guragam:'Guragam',dad:'Dad',mom:'Mom',uncle:'Uncle’s Family',brother:'Little Brother',family:'traveller'} as Record<string,string>)[id]||'traveller';}
/** The code is a convenient mode switch, not a password or authentication. */
export function parseOverride(message:string):{unlock:boolean;rest:string}{
  const clean=message.trim();
  if(/^(?:code\s+)?agam$/i.test(clean))return {unlock:true,rest:''};
  const prefixed=clean.match(/^(?:code\s+)?agam\s*:\s*([\s\S]*)$/i);
  return prefixed?{unlock:true,rest:prefixed[1].trim()}:{unlock:false,rest:clean};
}
