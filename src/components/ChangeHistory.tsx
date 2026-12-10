'use client';
import { useMemo, useState } from 'react';
import { ArrowRight, History, RotateCcw } from 'lucide-react';
import { aiBatchHistory } from '@/lib/trip-events';
import { undoAgguBatch } from '@/lib/aggu-planner';
import type { AgguBatch } from '@/lib/aggu-batch';
import type { TripEvent } from '@/lib/storage';
import { useTrip } from './TripContext';
import { Label } from './ui';

export function ChangeHistory({author}:{author:string}){
  const {events,commitBatch}=useTrip(),[pending,setPending]=useState<{event:TripEvent;batch:AgguBatch}|null>(null),[confirm,setConfirm]=useState(false),[message,setMessage]=useState(''),[applying,setApplying]=useState(false);
  const allHistory=useMemo(()=>aiBatchHistory(events),[events]);
  const history=useMemo(()=>allHistory.slice(-20).reverse(),[allHistory]);
  const conflicts=allHistory.filter(item=>!item.accepted).length;
  const latest=useMemo(()=>[...events].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)||(a.id<b.id?-1:a.id>b.id?1:0)).at(-1)?.id,[events]);
  const prepare=(id:string)=>{try{setPending(undoAgguBatch(events,id,author));setConfirm(false);setMessage('');}catch(error){setMessage(error instanceof Error?error.message:'Could not prepare restore.');}};
  const apply=async()=>{if(!pending||applying||(pending.batch.requiresConfirmation&&!confirm))return;setApplying(true);try{await commitBatch(pending.event);setPending(null);setMessage('Restore saved on this device. Share it by family sync or QR.');}catch(error){setMessage(error instanceof Error?error.message:'Could not restore this change.');}finally{setApplying(false);}};
  return <article className="profile-widget change-history"><div className="widget-top"><Label>LAST 20 COORDINATED CHANGES</Label><History size={20}/></div><h3>A little <em>history.</em></h3>
    <p>Batch history is saved with the trip. To protect newer work, only the latest update can be restored; planner edits never change actual bookings. A restore made while a family room is joined queues a general family alert after sync.</p>
    {conflicts>0&&<p className="form-help" role="alert">{conflicts} coordinated {conflicts===1?'change is':'changes are'} waiting for related updates or could not be validated. Sync or scan the missing updates, then review the history.</p>}
    {history.length?<div className="history-list">{history.map(item=><div key={item.event.id}><div><strong>{item.batch.label}</strong><small>{new Date(item.event.createdAt).toLocaleString()} · {item.batch.requestedBy} · {item.accepted?'Applied':'Waiting or invalid'}</small>{!item.accepted&&<small>{item.reason}</small>}</div><button disabled={applying||!item.accepted||item.event.id!==latest} onClick={()=>prepare(item.event.id)} aria-label={`Review restore ${item.batch.label}`}><RotateCcw size={14}/> Restore</button></div>)}</div>:<p>No coordinated changes yet.</p>}
    {pending&&<div className="aggu-diff"><div className="aggu-diff-heading"><span>REVIEW RESTORE</span><strong>{pending.batch.label}</strong></div><dl>{pending.batch.rows.map((row,index)=><div key={`${row.label}-${index}`}><dt>{row.label}</dt><dd>{row.before!==undefined&&<><del>{row.before}</del><ArrowRight size={13}/></>}{row.after}</dd></div>)}</dl>
      {pending.batch.warnings.map(warning=><p className="form-help" key={warning}>{warning}</p>)}
      {pending.batch.requiresConfirmation&&<label className="aggu-confirm core-confirm"><input type="checkbox" disabled={applying} checked={confirm} onChange={event=>setConfirm(event.target.checked)}/><span>I reviewed this restore and its effects on core or multiple changes.</span></label>}
      <div className="aggu-diff-actions"><button className="btn btn-primary" disabled={applying||(pending.batch.requiresConfirmation&&!confirm)} onClick={()=>void apply()}>{applying?'Saving…':'Apply restore'}</button><button className="btn btn-ghost" disabled={applying} onClick={()=>setPending(null)}>Cancel</button></div></div>}
    {message&&<p className="form-help" role="status">{message}</p>}
  </article>;
}
