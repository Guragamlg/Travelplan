import { days } from './trip';
import { guardrailReply, isTripRelated } from './aggu-guard';
import { parseAgguTool, type AgguToolCall } from './aggu-schema';
export type AgguContextStop={id:string;day:number;name:string};
export type LocalReply={reply:string;toolCall?:AgguToolCall};
/** Useful offline commands use intentionally explicit syntax; ambiguous requests
 * are never guessed into mutations. */
export function localAggu(message:string,profile:string,selectedDay:number,stops:AgguContextStop[],override=false):LocalReply{
  if(!override&&!isTripRelated(message))return {reply:guardrailReply(profile)};
  const dayMatch=message.match(/\bday\s+(\d{1,2})\b/i),day=dayMatch?Number(dayMatch[1]):selectedDay;
  const add=message.match(/\badd\s+["“]([^"”]{1,100})["”]\s+(?:to|on)\s+day\s+(\d{1,2})\b/i);
  if(add){const toolCall=parseAgguTool('add_itinerary_stop',{dayNumber:Number(add[2]),title:add[1]});if(toolCall)return {reply:'I can add that stop to the plan.',toolCall};}
  const sharedNote=message.match(/\b(?:add|log|record|save)\s+(?:a\s+)?(?:shared\s+)?note\s+["“]([^"”]{1,100})["”]\s+(?:to|on|for)\s+day\s+(\d{1,2})\b/i);
  if(sharedNote){const toolCall=parseAgguTool('add_expense_or_note',{title:sharedNote[1],dayNumber:Number(sharedNote[2])});if(toolCall)return {reply:'I can add that shared note.',toolCall};}
  const update=message.match(/\b(?:update|edit|change|set|rename)\s+["“]([^"”]{1,100})["”]\s+(name|note|time|address)\s+to\s+["“]([^"”]{1,250})["”]/i);
  if(update){
    const matches=stops.filter(s=>s.name.toLowerCase()===update[1].toLowerCase()&&(!dayMatch||s.day===day));
    if(matches.length!==1)return {reply:'I couldn’t identify one unique stop. Include its exact name and day.'};
    const field=update[2].toLowerCase(),toolCall=parseAgguTool('update_itinerary_stop',{stopId:matches[0].id,updates:{[field]:update[3]}});
    if(toolCall)return {reply:'I found that stop to update.',toolCall};
    return {reply:'That update is not valid. Use 24-hour HH:MM for a time and keep notes short.'};
  }
  const remove=message.match(/\b(?:remove|delete)\s+["“]([^"”]{1,100})["”]/i);
  if(remove){const matches=stops.filter(s=>s.name.toLowerCase()===remove[1].toLowerCase()&&(!dayMatch||s.day===day));if(matches.length===1){const toolCall=parseAgguTool('remove_itinerary_stop',{stopId:matches[0].id});if(toolCall)return {reply:'I found the stop.',toolCall};}return {reply:'I couldn’t identify one unique stop. Include its exact name and day.'};}
  const move=message.match(/\bmove\s+["“]([^"”]{1,100})["”]\s+(?:from\s+day\s+(\d{1,2})\s+)?to\s+day\s+(\d{1,2})\b/i);
  if(move){
    const matches=stops.filter(s=>s.name.toLowerCase()===move[1].toLowerCase()&&(!move[2]||s.day===Number(move[2])));
    if(matches.length===1){const toolCall=parseAgguTool('move_stop_to_day',{stopId:matches[0].id,targetDayNumber:Number(move[3])});if(toolCall)return {reply:'I found the stop to move.',toolCall};}
    return {reply:'I couldn’t identify one unique stop. Try “Move \"name\" from day 1 to day 2”.'};
  }
  const expense=message.match(/\b(?:add|log|record)\s+(?:an?\s+)?expense\s+(?:of\s+)?(?:a\$|\$|aud\s*)\s*(\d+(?:\.\d{1,2})?)\s+(?:for\s+)?["“]([^"”]{1,100})["”]/i);
  if(expense){const toolCall=parseAgguTool('add_expense_or_note',{title:expense[2],amountAud:Number(expense[1]),dayNumber:Number.isInteger(day)&&day>=1&&day<=23?day:selectedDay,category:'Other'});if(toolCall)return {reply:'I can log that expense.',toolCall};}
  if(/\b(find|search|show|nearest|nearby|closest)\b/i.test(message)){
    const type=/\b(fuel|petrol|diesel)\b/i.test(message)?'fuel':/\b(parking|park\s*n|car\s*park)\b/i.test(message)?'parking':/\b(food|restaurant|halal|vegetarian|dining)\b/i.test(message)?'food':null;
    if(type){const toolCall=parseAgguTool('search_nearby_for_dad',{type});if(toolCall)return {reply:`Let’s look for ${type} around the selected day.`,toolCall};}
  }
  if(dayMatch&&Number.isInteger(day)&&day>=1&&day<=23){const d=days[day-1],names=stops.filter(s=>s.day===day).slice(0,5).map(s=>s.name);return {reply:`Day ${day} · ${d.date}: ${d.title}. ${names.length?`On the plan: ${names.join(', ')}.`:d.intro} Check opening hours and bookings before setting out.`};}
  if(/\b(fuel|petrol|diesel)\b/i.test(message))return {reply:'For current 91, E10 and diesel prices, open Petrol Spy or NSW FuelCheck from Dad’s dashboard. I can find nearby stations, but I won’t invent a price.'};
  if(/\b(parking|park\s*n|car\s*park)\b/i.test(message))return {reply:'Springfield Central has commuter park-and-ride parking. Conditions and availability can change; check signs, clearance and the official source before leaving the car.'};
  if(/\b(hertz|rental)\b/i.test(message))return {reply:'Original booking plan: Hertz Ipswich Downtown, 501 Warwick Road, Yamanto (BNEW01): pickup is planned for 16 December at 8:30 am and return for 19 December at 10 am AEST. Treat 11 am as the planning cutoff and confirm directly.'};
  if(/\b(demerit|road\s+rules|time\s+zone)\b/i.test(message))return {reply:'NSW is one hour ahead of Queensland during this trip. NSW double demerits apply 24 December 2026–3 January 2027 for specified offences. Check Transport for NSW for current rules.'};
  if(override)return {reply:'Override is on, but a hosted AI provider is not available. Local guidance can still help with the trip; configure a provider for open-ended questions.'};
  return {reply:`I’m in local guide mode. Try “show day ${selectedDay}”, “find fuel nearby”, or add a stop with “Add \"place name\" to day 3”. Live AI answers require a configured provider.`};
}
