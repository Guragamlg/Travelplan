import { projectedDays, projectedLogistics } from './trip-dynamic';
import { ATTRACTION_RESEARCH_DATE } from '@/data/attractions';
import { convoyBackups,convoyHubs,convoySafety } from './convoy';
import { currentDayAlert, visibleDayNotes, visibleExpenses } from './trip-events';
import { resolveTripDay, type AgguContextStop } from './aggu-context';
import { parseAgguTool, toolMatchesUserIntent, type AgguToolCall } from './aggu-schema';
import type { TripEvent } from './storage';
import { attractionsInQuestion, linkedAttractionStops } from './attraction-guide';
export type { AgguContextStop } from './aggu-context';
export type LocalReply={reply:string;toolCall?:AgguToolCall};

function daySummary(dayNumber:number,stops:AgguContextStop[],events:TripEvent[]){
  const day=projectedDays(events)[dayNumber-1],onDay=stops.filter(stop=>stop.day===dayNumber);
  const date=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${day.date}T00:00:00Z`));
  const details=onDay.map(stop=>{
    const fields=[stop.time?`Time: ${stop.time}`:'',stop.note||'',stop.address?`Address: ${stop.address}`:'',
      stop.estimatedCostAud!==undefined?`Estimate: A$${stop.estimatedCostAud.toFixed(2)}`:''].filter(Boolean);
    return `${'legacy' in stop&&stop.legacy===true?'[Previous plan: review] ':''}${stop.name}${fields.length?` — ${fields.join(' · ')}`:''}`;
  });
  const notes=visibleDayNotes(events,dayNumber).map(event=>String(event.data.note)).filter(Boolean);
  const expenses=visibleExpenses(events).filter(event=>event.data.day===dayNumber);
  const alert=currentDayAlert(day,onDay);
  return [`Day ${dayNumber} · ${day.weekday}, ${date} · ${day.location} — ${day.title}.`,
    day.subtitle||(day.locationUnverified?'The original day outline may no longer fit this changed area.':day.intro),
    day.locationUnverified?'The changed area and local time zone have not been verified.':`Pace: ${day.pace}.`,
    day.summaryNotes?`Day summary: ${day.summaryNotes}`:'',day.weatherTip?`Weather note: ${day.weatherTip}`:'',day.driveWarning?`Driving note: ${day.driveWarning}`:'',
    details.length?`Current plan: ${details.join('; ')}.`:'There are no stops currently on this day.',
    alert?`${day.locationUnverified?'Original planning note; review for the changed area':'Important'}: ${alert}`:'',notes.length?`Shared day notes: ${notes.join('; ')}.`:'',
    expenses.some(event=>event.data.planned!==true)?`Recorded spending for this day: A$${expenses.filter(event=>event.data.planned!==true).reduce((sum,event)=>sum+Number(event.data.amount),0).toFixed(2)}.`:'',
    expenses.some(event=>event.data.planned===true)?'Ticket estimates are planned amounts, not purchases.':'',
    'Check opening hours and bookings before setting out.'].filter(Boolean).join(' ');
}

/** Useful offline commands use intentionally explicit syntax; ambiguous requests
 * are never guessed into mutations. This is not a semantic topic classifier. */
export function localAggu(message:string,_profile:string,selectedDay:number,stops:AgguContextStop[],override=false,events:TripEvent[]=[]):LocalReply{
  const reference=resolveTripDay(message),day=reference&&'day' in reference?reference.day:selectedDay;
  if(reference&&'outside' in reference)return {reply:'That date or day is outside this itinerary. The trip runs from 14 December 2026 to 5 January 2027 (days 1–23).'};
  const safeProposal=(call:AgguToolCall,reply:string):LocalReply=>toolMatchesUserIntent(call,message)?{reply,toolCall:call}:{reply:'No change was proposed. Ask for one explicit change when you are ready.'};
  const dayMatch=message.match(/\bday\s+(\d{1,2})\b/i);
  const add=message.match(/\badd\s+["“]([^"”]{1,100})["”]\s+(?:to|on)\s+day\s+(\d{1,2})\b/i);
  if(add){const toolCall=parseAgguTool('add_itinerary_stop',{dayNumber:Number(add[2]),title:add[1]});if(toolCall)return safeProposal(toolCall,'I can add that stop to the plan.');}
  const sharedNote=message.match(/\b(?:add|log|record|save)\s+(?:a\s+)?(?:shared\s+)?note\s+["“]([^"”]{1,100})["”]\s+(?:to|on|for)\s+day\s+(\d{1,2})\b/i);
  if(sharedNote){const toolCall=parseAgguTool('add_expense_or_note',{title:sharedNote[1],dayNumber:Number(sharedNote[2])});if(toolCall)return safeProposal(toolCall,'I can add that shared note.');}
  const update=message.match(/\b(?:update|edit|change|set|rename)\s+["“]([^"”]{1,100})["”]\s+(name|note|time|address)\s+to\s+["“]([^"”]{1,250})["”]/i);
  if(update){
    const matches=stops.filter(s=>s.name.toLowerCase()===update[1].toLowerCase()&&(!dayMatch||s.day===day));
    if(matches.length!==1)return {reply:'I couldn’t identify one unique stop. Include its exact name and day.'};
    const field=update[2].toLowerCase(),toolCall=parseAgguTool('update_itinerary_stop',{stopId:matches[0].id,updates:{[field]:update[3]}});
    if(toolCall)return safeProposal(toolCall,'I found that stop to update.');
    return {reply:'That update is not valid. Use 24-hour HH:MM for a time and keep notes short.'};
  }
  const remove=message.match(/\b(?:remove|delete)\s+["“]([^"”]{1,100})["”]/i);
  if(remove){const matches=stops.filter(s=>s.name.toLowerCase()===remove[1].toLowerCase()&&(!dayMatch||s.day===day));if(matches.length===1){const toolCall=parseAgguTool('remove_itinerary_stop',{stopId:matches[0].id});if(toolCall)return safeProposal(toolCall,'I found the stop.');}return {reply:'I couldn’t identify one unique stop. Include its exact name and day.'};}
  const move=message.match(/\bmove\s+["“]([^"”]{1,100})["”]\s+(?:from\s+day\s+(\d{1,2})\s+)?to\s+day\s+(\d{1,2})\b/i);
  if(move){
    const matches=stops.filter(s=>s.name.toLowerCase()===move[1].toLowerCase()&&(!move[2]||s.day===Number(move[2])));
    if(matches.length===1){const toolCall=parseAgguTool('move_stop_to_day',{stopId:matches[0].id,targetDayNumber:Number(move[3])});if(toolCall)return safeProposal(toolCall,'I found the stop to move.');}
    return {reply:'I couldn’t identify one unique stop. Try “Move \"name\" from day 1 to day 2”.'};
  }
  const expense=message.match(/\b(?:add|log|record)\s+(?:an?\s+)?expense\s+(?:of\s+)?(?:a\$|\$|aud\s*)\s*(\d+(?:\.\d{1,2})?)\s+(?:for\s+)?["“]([^"”]{1,100})["”]/i);
  if(expense){const toolCall=parseAgguTool('add_expense_or_note',{title:expense[2],amountAud:Number(expense[1]),dayNumber:day,category:'Other'});if(toolCall)return safeProposal(toolCall,'I can log that expense.');}
  if(/\b(find|search|show|nearest|nearby|closest)\b/i.test(message)){
    const type=/\b(fuel|petrol|diesel)\b/i.test(message)?'fuel':/\b(parking|park\s*n|car\s*park)\b/i.test(message)?'parking':/\b(food|restaurant|halal|vegetarian|dining)\b/i.test(message)?'food':null;
    if(type){const toolCall=parseAgguTool('search_nearby_for_dad',{type});if(toolCall)return {reply:`Let’s look for ${type} around the selected day.`,toolCall};}
  }
  const attraction=attractionsInQuestion(message)[0];
  if(attraction&&(!reference||/\b(?:ticket|tickets|price|prices|cost|costs|deal|deals|pass|passes|discount|entry|admission|children|child|ages|age)\b/i.test(message))){
    const linked=linkedAttractionStops(attraction,stops);
    const plan=linked.length?`Related current plan: ${linked.map(item=>`${item.name} on day ${item.day}`).join('; ')}.`:'This is an optional idea, not a stop or booking yet.';
    return {reply:`${attraction.name}: ${attraction.price.label}. ${attraction.price.basis} Ages: ${attraction.ages} ${plan} ${attraction.timing} ${attraction.tip} Research snapshot ${ATTRACTION_RESEARCH_DATE}, not a live quote. Verify availability, fees and terms: ${attraction.sources[0].url}`};
  }
  // A dated itinerary request is not an EV request just because the plan or
  // the question mentions a charge. Do not treat an arbitrary 'charge' (e.g.
  // a credit-card fee) as a vehicle question. This remains a small explicit
  // offline guide, not a general-purpose topic classifier.
  const dayOverview=reference&&(/\b(?:show|summari[sz]e)\s+(?:me\s+)?(?:the\s+)?(?:day\s+\d+|(?:plan|itinerary)\b)/i.test(message)||
    /\bwhat\s+(?:are\s+we\s+doing|(?:is|will be)\s+(?:the|our)\s+(?:plan|itinerary))\b/i.test(message));
  if(dayOverview)return {reply:daySummary(day,stops,events)};
  const evTopic=/\b(?:evs?|electric\s+(?:vehicles?|cars?)|ccs2|type\s*2|convoy)\b/i.test(message)||
    /\b(?:(?:ev|car|vehicle|fast|dc|public)\s+charg(?:ers?|ing)|charg(?:ing|e)\s+(?:stations?|stops?|hubs?|points?))\b/i.test(message);
  if(evTopic){
    const hubs=convoyHubs.filter(hub=>!reference||hub.days.includes(day));
    const leads=hubs.length?hubs.map(hub=>`${hub.name}: ${hub.charging.name}, ${hub.charging.address}, ${hub.charging.connector}, ${hub.charging.power}; fuel: ${hub.fuel.name}. ${hub.charging.source}`).join(' '):
      'No paired hub is recorded for this day; the separate route backups below are general research, not necessarily nearby.';
    return {reply:`Uncle’s EV model and usable range are not confirmed; check CCS2 DC, Type 2 AC, cable, apps, payment and roadside cover. ${convoySafety} Research leads (check operator status): ${leads} Separate backups, not paired fuel stops: ${convoyBackups.map(site=>`${site.name}, ${site.address}; ${site.source}`).join(' ')}.`};
  }
  if(reference||/\b(?:selected day|this day|today’s plan|today's plan|our itinerary)\b/i.test(message))return {reply:daySummary(day,stops,events)};
  if(/\b(fuel|petrol|diesel)\b/i.test(message))return {reply:'For 91 and 95 RON prices, compare Petrol Spy or NSW FuelCheck and keep notes in Dad’s dashboard. Original 2026 RAV4 research indicated 95 RON; your current vehicle may differ, so check its fuel-door label and manual. I won’t invent pump prices.'};
  if(/\b(parking|park\s*n|car\s*park)\b/i.test(message))return {reply:'Springfield Central has commuter park-and-ride parking. Conditions and availability can change; check signs, clearance and the official source before leaving the car.'};
  if(/\b(hertz|rental)\b/i.test(message)){
    const car=projectedLogistics(events).rentalCar;
    return {reply:`Current shared plan: ${car.vehicle}. Pickup: ${car.pickupBranch}, ${car.pickupTime}. Return: ${car.returnBranch}, ${car.returnTime}. Fuel: ${car.fuelType}. Original research for Hertz Ipswich Downtown, 501 Warwick Road, Yamanto: normally closed Sunday 3 January; confirm actual branch hours and authorised return arrangements. Planner edits do not change the booking.`};
  }
  if(/\b(demerit|road\s+rules|time\s+zone)\b/i.test(message))return {reply:'NSW is one hour ahead of Queensland during this trip. NSW double demerits apply 24 December 2026–3 January 2027 for specified offences; the 24 December northbound drive is within that period. Queensland applies double points year-round for specified repeat offences within 12 months. Check official rules.'};
  return {reply:override?'Override is active, but hosted AI is unavailable. The local guide can show the current itinerary for a date or numbered day.':'Hosted AI is unavailable, so I can’t answer that open-ended question here. The local guide can show the current itinerary for a date or numbered day, or handle an explicit trip change.'};
}
