'use client';
import { useMemo, useState } from 'react';
import { CheckSquare, Plus, Trash2 } from 'lucide-react';
import { checklistItems, sharedChecklistLists } from '@/lib/checklists';
import { useTrip } from './TripContext';
import { Label } from './ui';

type List=typeof sharedChecklistLists[number][0];
export function SharedChecklists(){
  const {events,addEvent}=useTrip(),[list,setList]=useState<List>('packing'),[text,setText]=useState(''),[removeId,setRemoveId]=useState<string|null>(null),[notice,setNotice]=useState('');
  const items=useMemo(()=>checklistItems(events).filter(item=>item.list===list),[events,list]);
  const add=()=>{
    const item=text.trim();if(!item)return;
    if(items.some(value=>value.item.toLowerCase()===item.toLowerCase())){setNotice('That item is already on this list.');return;}
    try{const id=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      addEvent('checklist',{list,item:item.slice(0,100),done:false,itemId:id,action:'add'});setText('');setNotice('Saved on this device; family sync can share it.');
    }catch(error){setNotice(error instanceof Error?error.message:'Could not save this item.');}
  };
  const change=(id:string,action:'toggle'|'remove')=>{
    const item=items.find(value=>value.id===id);if(!item){setNotice('That item has changed.');return;}
    try{addEvent('checklist',{list:item.list,item:item.item,done:action==='toggle'?!item.done:item.done,itemId:item.id,action});setRemoveId(null);setNotice(action==='remove'?'Item removed.':'Checklist updated.');}
    catch(error){setNotice(error instanceof Error?error.message:'Could not update the checklist.');}
  };
  return <section className="shared-checklists panel"><div className="panel-heading"><div><Label>THE LITTLE THINGS</Label><h2>Lists for the long way.</h2><p>Shared lists update locally first and sync with the family room.</p></div><CheckSquare size={21}/></div>
    <div className="shared-list-tabs" aria-label="Choose checklist">{sharedChecklistLists.map(([id,label])=><button key={id} type="button" aria-pressed={list===id} onClick={()=>{setList(id);setRemoveId(null);setNotice('');}}>{label}</button>)}</div>
    <div className="shared-list-items">{items.length?items.map(item=><div key={item.id}><label><input type="checkbox" checked={item.done} onChange={()=>change(item.id,'toggle')}/><span>{item.item}</span></label>{removeId===item.id?<span className="shared-list-confirm"><button onClick={()=>change(item.id,'remove')}>Confirm remove</button><button onClick={()=>setRemoveId(null)}>Cancel</button></span>:<button className="shared-list-remove" aria-label={`Remove ${item.item}`} onClick={()=>setRemoveId(item.id)}><Trash2 size={15}/></button>}</div>):<p>No items on this list yet.</p>}</div>
    <form className="ping-form" onSubmit={event=>{event.preventDefault();add();}}><label className="sr-only" htmlFor="shared-list-new">New checklist item</label><input id="shared-list-new" maxLength={100} value={text} onChange={event=>setText(event.target.value)} placeholder="Add something to remember…"/><button className="btn btn-primary" disabled={!text.trim()}><Plus size={15}/> Add item</button></form>
    {notice&&<p className="form-help" role="status">{notice}</p>}
  </section>;
}
