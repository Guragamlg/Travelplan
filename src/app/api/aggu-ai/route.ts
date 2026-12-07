import { NextResponse } from 'next/server';
import { ApiInputError, apiError, enforceRateLimit, familyKeyStatus, readBoundedJson } from '@/lib/api-security';
import { agguRequestSchema, askProviders, issueAgguSession, validAgguSession } from '@/lib/aggu-server';
import { guardrailReply, isTripRelated, parseOverride } from '@/lib/aggu-guard';

export const dynamic='force-dynamic';
export const maxDuration=30;
const response=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
  // Reuse an existing distributed limiter to avoid changes to unrelated KAIROS objects.
  const blocked=await enforceRateLimit(request,'nearby');if(blocked)return blocked;
  let body:unknown;try{body=await readBoundedJson(request,32*1024);}catch(error){return error instanceof ApiInputError?apiError(error.message,error.status):response({error:'Invalid assistant request.'},400);}
  const parsed=agguRequestSchema.safeParse(body);
  if(!parsed.success)return response({error:'Invalid assistant request.'},400);
  const input=parsed.data,command=parseOverride(input.message);
  const token=command.unlock?issueAgguSession():validAgguSession(input.session)?input.session:undefined;
  const override=command.unlock||Boolean(input.override&&token);
  if(command.unlock&&!command.rest)return response({reply:'Override is on for this session. Ask your question, or re-lock to return to trip-only mode.',session:token,override:true,provider:'local'});
  const message=command.unlock?command.rest:input.message;
  if(!override&&!isTripRelated(message))return response({reply:guardrailReply(input.profile),override:false,provider:'guardrail'});
  const hasProvider=Boolean(process.env.GEMINI_API_KEY||process.env.GROQ_API_KEY||process.env.XAI_API_KEY);
  if(hasProvider&&(process.env.VERCEL_ENV==='production'||process.env.FAMILY_ROOM_KEY)&&familyKeyStatus(request.headers.get('x-trip-room-key'))!=='ok')
    return response({unavailable:true,reason:'Join the family room on this device to use the hosted assistant.',override,session:token,provider:'local'});
  try{
    const result=await askProviders({...input,message,override});
    if(!result)return response({unavailable:true,override,session:token,provider:'local'});
    return response({...result,override,session:token});
  }catch{return response({unavailable:true,override,session:token,provider:'local'});}
}
