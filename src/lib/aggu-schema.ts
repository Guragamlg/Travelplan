import { z } from 'zod';
import { categorySchema, stopPatchSchema } from './trip-mutations';
import { logisticsPatchSchema } from './trip-dynamic-schema';
import { isAustralianPoint } from './australian-coordinates';

const day=z.number().int().min(1).max(23);
const clean=(max:number)=>z.string().max(max).refine(value=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
const title=clean(100).refine(value=>!!value.trim());
const id=z.string().min(5).max(100).regex(/^[A-Za-z0-9_-]+$/);
const coordinates=z.object({lat:z.number().finite().min(-44).max(-10),lon:z.number().finite().min(112).max(154)}).strict();
const clock=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const index=z.number().int().min(0).max(250);
const amount=z.number().finite().positive().max(10000000);
const cardLabel=clean(100).describe('Payment card name or label only; never a card number or security code.');
const stopInput=z.object({title,category:categorySchema.optional(),timeSlot:clock.optional(),address:clean(150).optional(),notes:clean(250).optional(),estimatedCostAud:z.number().finite().min(0).max(10000000).optional(),placeSlug:clean(80).optional()}).strict();
const expenseUpdates=z.object({title:title.optional(),amountAud:amount.optional(),category:clean(100).optional(),dayNumber:day.optional(),paidBy:clean(60).optional(),cardUsed:cardLabel.optional(),notes:clean(250).optional()}).strict().refine(value=>Object.keys(value).length>0);
const updateStop=z.object({stopId:id,updates:stopPatchSchema.optional(),title:title.optional(),category:categorySchema.optional(),timeSlot:z.union([clock,z.literal('')]).optional(),address:clean(150).optional(),notes:clean(250).optional(),estimatedCostAud:z.number().finite().min(0).max(10000000).optional(),completed:z.boolean().optional()}).strict()
  .refine(value=>Object.entries(value).some(([key,item])=>key!=='stopId'&&item!==undefined),'A stop update needs at least one field.')
  .refine(value=>!value.updates||value.updates.lat===undefined||value.updates.lat===null||isAustralianPoint(value.updates.lat,value.updates.lon),'Coordinates must be within Australia.');
export const agguToolSchemas={
  add_itinerary_stop:z.object({dayNumber:day,title,category:categorySchema.optional(),time:clock.optional(),timeSlot:clock.optional(),address:clean(150).optional(),coordinates:coordinates.optional(),notes:clean(250).optional(),estimatedCostAud:z.number().finite().min(0).max(10000000).optional(),insertAtIndex:index.optional(),placeSlug:clean(80).optional()}).strict(),
  update_itinerary_stop:updateStop,
  remove_itinerary_stop:z.object({stopId:id,reason:clean(250).optional()}).strict(),
  move_stop_to_day:z.object({stopId:id,targetDayNumber:day}).strict(), // Phase 1–3 compatibility
  move_or_reorder_stop:z.object({stopId:id,targetDayNumber:day,targetIndex:index.optional()}).strict(),
  update_day_summary:z.object({dayNumber:day,title:title.optional(),region:clean(150).optional(),subtitle:clean(250).optional(),notes:clean(500).optional(),weatherTip:clean(250).optional(),driveWarning:clean(250).optional()}).strict().refine(value=>Object.keys(value).length>1),
  swap_days:z.object({dayNumberA:day,dayNumberB:day}).strict().refine(value=>value.dayNumberA!==value.dayNumberB),
  replace_day_plan:z.object({dayNumber:day,newTitle:title,newStops:z.array(stopInput).max(20)}).strict(),
  add_attraction_to_day:z.object({catalogId:z.string().regex(/^[a-z0-9-]{1,80}$/),dayNumber:day,timeSlot:clock.optional(),includeTicketBudget:z.boolean().optional()}).strict(),
  update_trip_logistics:logisticsPatchSchema,
  add_expense:z.object({title,amountAud:amount,category:clean(100).refine(value=>!!value.trim()),dayNumber:day.optional(),paidBy:clean(60).optional(),cardUsed:cardLabel.optional(),notes:clean(250).optional()}).strict(),
  update_or_remove_expense:z.object({expenseId:id,action:z.enum(['update','remove']),updates:expenseUpdates.optional()}).strict().refine(value=>value.action==='remove'?!value.updates:!!value.updates),
  manage_checklist:z.object({action:z.enum(['add','toggle','remove']),listType:z.enum(['packing','souvenirs','car_dad','pre_departure','general']),itemText:clean(100).refine(value=>!!value.trim()),itemId:id.optional()}).strict(),
  post_family_note:z.object({message:clean(180).refine(value=>!!value.trim()),pinned:z.boolean().optional(),notifyFamily:z.boolean().optional()}).strict(),
  inspect_trip_state:z.object({scope:z.enum(['all','day','budget','logistics','explore','checklists']),dayNumber:day.optional()}).strict().refine(value=>value.scope!=='day'||value.dayNumber!==undefined),
  add_expense_or_note:z.object({title,amountAud:amount.optional(),category:clean(100).refine(value=>!!value.trim()).optional(),dayNumber:day}).strict(), // Phase 1–3 compatibility
  search_nearby_for_dad:z.object({query:clean(80).optional(),type:z.enum(['fuel','parking','food'])}).strict(),
} as const;
export type AgguToolName=keyof typeof agguToolSchemas;
export type AgguToolCall={ [K in AgguToolName]: {name:K;args:z.infer<(typeof agguToolSchemas)[K]>} }[AgguToolName];
export function parseAgguTool(name:unknown,args:unknown):AgguToolCall|null{
  if(typeof name!=='string'||!Object.prototype.hasOwnProperty.call(agguToolSchemas,name))return null;
  const result=agguToolSchemas[name as AgguToolName].safeParse(args);
  return result.success?{name,args:result.data} as AgguToolCall:null;
}
// This is a conservative action-intent check, not a trip-relevance classifier.
// Every mutation is still independently validated and reviewed by the client.
const intent:Record<AgguToolName,RegExp>={
  add_itinerary_stop:/\b(add|insert|include|schedule|create|put|fit|squeeze|visit|plan)\b|\bstop\s+(?:at|by)\b/i,
  update_itinerary_stop:/\b(update|edit|change|adjust|set|rename|correct|fix|replace|make|complete|mark)\b/i,
  remove_itinerary_stop:/\b(remove|delete|drop|cancel|skip|omit|scratch)\b|\b(?:leave|take)\b.{0,60}\b(?:out|off)\b/i,
  move_stop_to_day:/\b(move|transfer|shift|reschedule|postpone|push|swap)\b|\bbring\b.{0,30}\bforward\b/i,
  move_or_reorder_stop:/\b(move|transfer|shift|reschedule|postpone|push|swap|reorder|put)\b|\bbring\b.{0,30}\bforward\b/i,
  update_day_summary:/\b(update|edit|change|adjust|set|rename|correct|fix|replace|make|describe)\b/i,
  swap_days:/\b(swap|exchange|switch)\b/i,
  replace_day_plan:/\b(replace|rebuild|change|redo|overhaul|clear)\b/i,
  add_attraction_to_day:/\b(add|insert|include|schedule|create|put|fit|visit|plan)\b/i,
  update_trip_logistics:/\b(update|edit|change|adjust|set|save|record|add|correct|fix|replace|book|rename)\b/i,
  add_expense:/\b(add|log|record|save|spent|paid|write)\b/i,
  update_or_remove_expense:/\b(update|edit|change|adjust|correct|fix|remove|delete|drop)\b/i,
  manage_checklist:/\b(add|include|put|check|uncheck|toggle|mark|complete|remove|delete|drop)\b/i,
  post_family_note:/\b(post|send|tell|notify|message|share|add|write|announce|pin)\b/i,
  inspect_trip_state:/.*/,
  add_expense_or_note:/\b(add|log|record|save|spent|paid|write\s+down|remember|note\s+that)\b/i,
  search_nearby_for_dad:/\b(search|find|show|locate|where|nearby|closest|nearest|radar|parking|fuel|food|petrol)\b/i,
};
const negatedAction=/\b(?:do\s+not|don't|dont|never|avoid|no\s+need\s+to|shouldn't)\s+(?:add|insert|include|schedule|create|put|visit|update|edit|change|adjust|set|rename|remove|delete|drop|cancel|skip|omit|move|transfer|shift|reschedule|postpone|log|record|save|swap|replace)\b/i;
export function toolMatchesUserIntent(call:AgguToolCall,message:string){return call.name==='inspect_trip_state'||(!negatedAction.test(message)&&intent[call.name].test(message));}

const descriptions:Record<AgguToolName,string>={
  add_itinerary_stop:'Propose a new stop on a numbered day. Never guess coordinates; location and photo are checked by the app.',
  update_itinerary_stop:'Propose updates to an existing stop by its exact current ID.',
  remove_itinerary_stop:'Propose removing an existing stop by exact ID. Core anchors need additional confirmation.',
  move_stop_to_day:'Move an existing stop to another day by exact ID.',
  move_or_reorder_stop:'Move or reorder a stop by exact ID. Core anchors require confirmation.',
  update_day_summary:'Edit descriptive fields for a day without changing its date or number.',
  swap_days:'Swap non-core stops and day summaries while calendar dates stay fixed. Requires confirmation.',
  replace_day_plan:'Replace the non-core plan for a populated day. Requires confirmation; never cancel real bookings.',
  add_attraction_to_day:'Schedule a known Explore catalogue ID. Ticket prices are estimates, never assume a purchase.',
  update_trip_logistics:'Update non-sensitive shared trip logistics. The home area is a general suburb or city only. Exact addresses, house details, host notes and booking references remain private on the device.',
  add_expense:'Record an actual user-specified payment, in Australian dollars.',
  update_or_remove_expense:'Update or remove an expense by its exact current ID.',
  manage_checklist:'Add, toggle or remove one item in a named shared checklist.',
  post_family_note:'Post a family update; send an alert only when explicitly requested.',
  inspect_trip_state:'Read the current provided state, without modifying the trip. The state can be truncated; do not guess missing records.',
  add_expense_or_note:'Record a user-requested expense or shared day note.',
  search_nearby_for_dad:'Find nearby fuel, parking or food around the selected day.',
};
/** Generate provider declarations from the same strict Zod objects validated on
 * both sides of the wire. Zod refinements are always enforced again in code. */
export const agguToolDeclarations=Object.entries(agguToolSchemas).map(([name,schema])=>{
  const generated=z.toJSONSchema(schema,{target:'draft-7'}) as Record<string,unknown>;delete generated.$schema;
  return {name:name as AgguToolName,description:descriptions[name as AgguToolName],parameters:generated};
});
