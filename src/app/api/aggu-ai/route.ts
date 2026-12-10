import { NextResponse } from 'next/server';
import { ApiInputError, apiError, enforceRateLimit, readBoundedJson } from '@/lib/api-security';
import { agguRequestSchema, askProviders, issueAgguSession, providerDiagnostic, validAgguSession, type ProviderIssue } from '@/lib/aggu-server';
import { parseOverride } from '@/lib/aggu-guard';
import { PRIVATE_LOGISTICS_NOTICE, privateLogisticsRequest } from '@/lib/logistics-privacy';

export const dynamic='force-dynamic';
export const maxDuration=30;
const response=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
  // Profiles are labels, not authentication. The dedicated distributed limiter
  // must protect provider spend without requiring a family-room capability.
  const blocked=await enforceRateLimit(request,'aggu');if(blocked)return blocked;
  let body:unknown;try{body=await readBoundedJson(request,96*1024);}catch(error){return error instanceof ApiInputError?apiError(error.message,error.status):response({error:'Invalid assistant request.'},400);}
  const parsed=agguRequestSchema.safeParse(body);
  if(!parsed.success)return response({error:'Invalid assistant request. Check the message and trip context, then try again.'},400);
  const input=parsed.data,command=parseOverride(input.message);
  const token=command.unlock?issueAgguSession():validAgguSession(input.session)?input.session:undefined;
  const override=command.unlock||Boolean(input.override&&token);
  if(command.unlock&&!command.rest)return response({reply:'Override is active for this session. Ask your question, or re-lock the guardrail to return to trip-only mode.',session:token,override:true,provider:'mode switch'});
  const message=command.unlock?command.rest:input.message;
  if(privateLogisticsRequest(message,input.history.filter(item=>item.role==='user').map(item=>item.text)))
    return response({reply:PRIVATE_LOGISTICS_NOTICE,override,session:token,provider:'device-only'});
  // A legacy client may include an earlier private message in its transcript.
  // Never forward those entries to a hosted provider on a later turn either.
  const history=input.history.filter(item=>!privateLogisticsRequest(item.text));
  try{
    const issues:ProviderIssue[]=[];
    const result=await askProviders({...input,message,history,override},issue=>issues.push(issue));
    if(!result)return response({unavailable:true,...providerDiagnostic(issues),override,session:token,provider:'local'});
    return response({...result,override,session:token});
  }catch{
    console.error('[Aggu AI] internal provider handling failure');
    return response({unavailable:true,reason:'Hosted AI is temporarily unavailable. The local guide is available.',override,session:token,provider:'local'});
  }
}
