import { z } from 'zod';
import { categorySchema, stopPatchSchema } from './trip-mutations';
const day=z.number().int().min(1).max(23);
const title=z.string().trim().min(1).max(100).refine(value=>!/[\u0000-\u001f\u007f]/.test(value));
const id=z.string().min(5).max(100).regex(/^[A-Za-z0-9_-]+$/);
const coordinates=z.object({lat:z.number().finite().min(-45).max(-10),lon:z.number().finite().min(110).max(155)}).strict();
const clock=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const agguToolSchemas={
  add_itinerary_stop:z.object({dayNumber:day,title,category:categorySchema.optional(),time:clock.optional(),address:z.string().max(150).optional(),coordinates:coordinates.optional(),notes:z.string().max(250).optional(),estimatedCostAud:z.number().finite().min(0).max(10000000).optional()}).strict(),
  update_itinerary_stop:z.object({stopId:id,updates:stopPatchSchema}).strict(),
  remove_itinerary_stop:z.object({stopId:id}).strict(),
  move_stop_to_day:z.object({stopId:id,targetDayNumber:day}).strict(),
  add_expense_or_note:z.object({title,amountAud:z.number().finite().min(0.01).max(10000000).optional(),category:z.string().trim().min(1).max(100).optional(),dayNumber:day}).strict(),
  search_nearby_for_dad:z.object({query:z.string().trim().max(80).optional(),type:z.enum(['fuel','parking','food'])}).strict(),
} as const;
export type AgguToolName=keyof typeof agguToolSchemas;
export type AgguToolCall={ [K in AgguToolName]: {name:K;args:z.infer<(typeof agguToolSchemas)[K]>} }[AgguToolName];
export function parseAgguTool(name:unknown,args:unknown):AgguToolCall|null{
  if(typeof name!=='string'||!Object.prototype.hasOwnProperty.call(agguToolSchemas,name))return null;
  const result=agguToolSchemas[name as AgguToolName].safeParse(args);
  return result.success?{name,args:result.data} as AgguToolCall:null;
}
// This is a conservative action-intent check, not a topic classifier. A model
// proposal is still untrusted and can only be applied after the user reviews it.
const intent:Record<AgguToolName,RegExp>={
  add_itinerary_stop:/\b(add|insert|include|schedule|create|put|fit|squeeze|visit|plan)\b|\bstop\s+(?:at|by)\b/i,
  update_itinerary_stop:/\b(update|edit|change|adjust|set|rename|correct|fix|replace|make)\b/i,
  remove_itinerary_stop:/\b(remove|delete|drop|cancel|skip|omit|scratch)\b|\b(?:leave|take)\b.{0,60}\b(?:out|off)\b/i,
  move_stop_to_day:/\b(move|transfer|shift|reschedule|postpone|push|swap)\b|\bbring\b.{0,30}\bforward\b/i,
  add_expense_or_note:/\b(add|log|record|save|spent|paid|write\s+down|remember|note\s+that)\b/i,
  search_nearby_for_dad:/\b(search|find|show|locate|where|nearby|closest|nearest|radar|parking|fuel|food|petrol)\b/i,
};
const negatedAction=/\b(?:do\s+not|don't|dont|never|avoid|no\s+need\s+to|shouldn't)\s+(?:add|insert|include|schedule|create|put|visit|update|edit|change|adjust|set|rename|remove|delete|drop|cancel|skip|omit|move|transfer|shift|reschedule|postpone|log|record|save)\b/i;
export function toolMatchesUserIntent(call:AgguToolCall,message:string){return !negatedAction.test(message)&&intent[call.name].test(message);}

// Provider declarations are deliberately narrower than their free-text responses;
// the exact same calls are revalidated with Zod before any client mutation.
const s=(description:string)=>({type:'string',description});
const integer=(description:string)=>({type:'integer',description});
const number=(description:string)=>({type:'number',description});
const object=(properties:Record<string,unknown>,required:string[]=[])=>({type:'object',properties,required,additionalProperties:false});
const patch=object({day:integer('Target day, 1 to 23'),name:s('New title'),note:s('New note'),kind:{type:'string',enum:['nature','sight','food','activity','logistics']},time:s('24-hour HH:MM'),address:s('Address'),lat:number('Latitude'),lon:number('Longitude'),estimatedCostAud:number('AUD estimate')});
export const agguToolDeclarations=[
  {name:'add_itinerary_stop',description:'Add a user-requested stop to a numbered trip day.',parameters:object({dayNumber:integer('Day 1 to 23'),title:s('Place name'),category:{type:'string',enum:['nature','sight','food','activity','logistics']},time:s('24-hour HH:MM'),address:s('Address'),coordinates:object({lat:number('Latitude'),lon:number('Longitude')},['lat','lon']),notes:s('Short note'),estimatedCostAud:number('Estimated AUD')},['dayNumber','title'])},
  {name:'update_itinerary_stop',description:'Update an existing stop by its exact ID.',parameters:object({stopId:s('Exact stop ID from context'),updates:patch},['stopId','updates'])},
  {name:'remove_itinerary_stop',description:'Remove the exact stop requested; core anchors require confirmation.',parameters:object({stopId:s('Exact stop ID from context')},['stopId'])},
  {name:'move_stop_to_day',description:'Move an existing stop to another day.',parameters:object({stopId:s('Exact stop ID'),targetDayNumber:integer('Target day 1 to 23')},['stopId','targetDayNumber'])},
  {name:'add_expense_or_note',description:'Record a user-requested expense or shared checklist note.',parameters:object({title:s('Description'),amountAud:number('Amount in AUD; omit for a note'),category:s('Expense category'),dayNumber:integer('Day 1 to 23')},['title','dayNumber'])},
  {name:'search_nearby_for_dad',description:'Find nearby fuel, parking or food around the selected trip day.',parameters:object({query:s('Optional name or brand filter'),type:{type:'string',enum:['fuel','parking','food']}},['type'])},
] as const;
