import { NextResponse } from 'next/server';
import { ApiInputError, apiError, enforceRateLimit, readBoundedJson } from '@/lib/api-security';
import { agguRequestSchema, askProviders, hasHostedProvider, issueAgguSession, providerDiagnostic, validAgguSession, type ProviderIssue } from '@/lib/aggu-server';
import { guardrailReply, isTripRelated, parseOverride } from '@/lib/aggu-guard';
import { roomExists } from '@/lib/room-server';
import { validRoomKey } from '@/lib/room-key';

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
  const hasProvider=hasHostedProvider();
  // Hosted deployments fail closed unless the caller presents a key whose
  // fingerprint has an administrator-provisioned marker. This uses the same
  // server-secret-protected RLS check as sync, not a project-wide service key.
  const requireRoom=Boolean(process.env.VERCEL_ENV||process.env.TRIP_SERVER_SECRET||process.env.FAMILY_ROOM_KEY||process.env.NODE_ENV==='production');
  if(hasProvider&&requireRoom){
    const key=request.headers.get('x-trip-room-key');
    if(!validRoomKey(key))return response({unavailable:true,reason:'Join the family room on this device to use the hosted assistant.',override,session:token,provider:'local'});
    try{
      if(!(await roomExists(key)))return response({unavailable:true,reason:'Join the family room on this device to use the hosted assistant.',override,session:token,provider:'local'});
    }catch{return response({unavailable:true,reason:'Family room verification is temporarily unavailable. Try again online.',override,session:token,provider:'local'});}
  }
  try{
    const issues:ProviderIssue[]=[];
    const result=await askProviders({...input,message,override},issue=>issues.push(issue));
    if(!result)return response({unavailable:true,...providerDiagnostic(issues),override,session:token,provider:'local'});
    return response({...result,override,session:token});
  }catch{return response({unavailable:true,reason:'Hosted AI is temporarily unavailable. The local guide is available.',override,session:token,provider:'local'});}
}
