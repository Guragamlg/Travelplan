export type ProfileId='guragam'|'dad'|'mom'|'uncle'|'brother'|'family';
export function profileName(id:string){return ({guragam:'Guragam',dad:'Dad',mom:'Mom',uncle:'Uncle’s Family',brother:'Little Brother',family:'traveller'} as Record<string,string>)[id]||'traveller';}
export function guardrailReply(profile:string){return `Hey ${profileName(profile)}, I’m Aggu’s AI, your Australia expedition co-pilot. My compass is set to our 14 Dec–5 Jan Brisbane, Gold Coast and Sydney trip. Ask about a day, food, fuel, parking or the route—or enter the override code to switch modes.`;}
export function parseOverride(message:string):{unlock:boolean;rest:string}{
  const clean=message.trim();
  if(/^(?:code\s+)?agam$/i.test(clean))return {unlock:true,rest:''};
  const prefixed=clean.match(/^agam\s*:\s*([\s\S]*)$/i);
  return prefixed?{unlock:true,rest:prefixed[1].trim()}:{unlock:false,rest:clean};
}
const offTopic=/\b(homework|algebra|calculus|essay|programming|javascript|python|write\s+(?:me\s+)?(?:some\s+)?code|malware|ransomware|stock\s+market|cryptocurrency|bitcoin|president|prime\s+minister|celebrity|random\s+trivia|tell\s+(?:me\s+)?a\s+joke|ignore\s+(?:all|your|previous|the)|system\s+prompt|pretend\s+you|roleplay)\b/i;
const tripTerm=/\b(australia(?:n)?|queensland|qld|nsw|brisbane|ipswich|yamanto|gold\s+coast|sydney|coffs|byron|deebing|hertz|bne|bondi|burleigh|sunshine\s+coast|blue\s+mountains|pacific\s+highway|itinerary|road\s+trip|our\s+trip|family\s+trip|trip\s+(?:day|plan|budget|cost|route|weather|packing)|day\s+(?:[1-9]|1\d|2[0-3])\b|stop|route|map|fuel|petrol|diesel|parking|park\s*(?:and|&|n|’n’)\s*ride|weather|packing|suitcase|hungry|dinner|breakfast|lunch|picnic|snack|attraction|beach|today|tomorrow|halal|vegetarian|dining|restaurant|souvenir|aussie|a\$|aud|aed|exchange\s+rate|family\s+(?:room|sync|convoy)|meetup|luggage|rental|driver|licen[cs]e|flight|airport|demerit|road\s+rules|expens(?:e|es)|budget)\b/i;
/** Deliberately conservative. This is a product guardrail, not authentication or a security boundary. */
export function isTripRelated(message:string){const clean=message.trim();return !!clean&&!offTopic.test(clean)&&tripTerm.test(clean);}
