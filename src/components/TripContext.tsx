'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { days } from '@/lib/trip';
import { appendReviewedEvent, BatchHistoryConflict, cacheItinerary, loadEvents, makeEvent, mergeEvents, saveEvents, validEvent, type EventKind, type TripEvent } from '@/lib/storage';
import { aiBatchHistory, allTripStops, assertStopRevision } from '@/lib/trip-events';
import { decodeAgguBatch, historyFingerprint } from '@/lib/aggu-batch';
import { safeSharedEvent } from '@/lib/validate-shared-event';
import { attractionById, linkedAttractionStops } from '@/lib/attraction-guide';
import { prepareOffline } from '@/lib/pwa';
import { privateSharedFields } from '@/lib/logistics-privacy';

type ExpectedStop = {id:string;revision:string;allowDeleted?:boolean};
type TripContextType = {
  events: TripEvent[]; addEvent: (kind: EventKind, data: TripEvent['data'], afterEventId?:string, expectedStop?:ExpectedStop, uniqueAttractionId?:string) => TripEvent;
  commitBatch:(event:TripEvent)=>Promise<TripEvent>;
  importEvents: (incoming: TripEvent[]) => number; online: boolean; offlineReady: boolean;
  storageReady: boolean; storageHealthy: boolean; refreshOffline: () => Promise<void>;
};
const Context = createContext<TripContextType | null>(null);
export function TripProvider({ children }: {children: React.ReactNode}) {
  const [events, setEvents] = useState<TripEvent[]>([]);
  const eventsRef = useRef<TripEvent[]>([]);
  const batchInFlight = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [storageHealthy, setStorageHealthy] = useState(true);
  const [online, setOnline] = useState(true);
  const [offlineReady, setOfflineReady] = useState(false);
  const refreshOffline = useCallback(async () => { setOfflineReady(await prepareOffline()); }, []);
  const persist = useCallback((items: TripEvent[]) => {
    void saveEvents(items).then(saved => {
      if (!saved) { setStorageHealthy(false); return; }
      // Notify other tabs only after a durable write. Messages never leave this origin
      // and are revalidated on receipt, just like QR and cloud updates.
      try {
        for (let from = 0; from < items.length; from += 250)
          channelRef.current?.postMessage({type:'events', events:items.slice(from, from + 250)});
      } catch { /* Focus/reload still recovers updates from IndexedDB. */ }
    });
  }, []);
  useEffect(() => {
    let mounted = true;
    loadEvents().then(saved => {
      if (!mounted) return;
      // Preserve changes made before the asynchronous initial read completed.
      const merged = mergeEvents(saved, eventsRef.current);
      eventsRef.current = merged;
      setEvents(merged);
      setStorageReady(true);
    });
    cacheItinerary(days);
    setOnline(navigator.onLine);
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    const start = () => { if (mounted) void refreshOffline(); };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, {once:true});
    return () => { mounted = false; window.removeEventListener('online', update); window.removeEventListener('offline', update); window.removeEventListener('load', start); };
  }, [refreshOffline]);
  const addEvent = useCallback((kind: EventKind, data: TripEvent['data'], afterEventId?:string, expectedStop?:ExpectedStop, uniqueAttractionId?:string) => {
    // Use the synchronous ref, not a possibly stale render closure, for local
    // compare-and-append. Offline devices still reconcile by timestamp/ID.
    if(expectedStop) assertStopRevision(eventsRef.current,expectedStop.id,expectedStop.revision,expectedStop.allowDeleted);
    if(uniqueAttractionId){
      const attraction=attractionById(uniqueAttractionId);
      if(!storageReady)throw new Error('The saved trip is still loading. Try again in a moment.');
      if(!attraction||kind!=='place'||data.attractionId!==uniqueAttractionId)throw new Error('That attraction could not be checked.');
      const matches=linkedAttractionStops(attraction,allTripStops(eventsRef.current));
      if(matches.length)throw new Error(`A related stop is already on day ${matches[0].day}. Open it rather than adding another copy.`);
    }
    const parent=afterEventId?eventsRef.current.find(item=>item.id===afterEventId):undefined;
    if(privateSharedFields(kind,data))throw new Error('Keep exact accommodation addresses, host notes and booking references in Family’s private fields. Never enter card numbers or security codes in shared updates.');
    const event = makeEvent(kind, data, parent?Date.parse(parent.createdAt):0);
    if (!validEvent(event)) throw new Error('The update contains invalid data.');
    const next = mergeEvents(eventsRef.current, [event]);
    eventsRef.current = next; setEvents(next); persist([event]);
    // Only locally-created events enter the notification outbox; QR/cloud imports do not.
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('longway:created', {detail:event}));
    return event;
  }, [persist, storageReady]);
  const commitBatch=useCallback(async(event:TripEvent)=>{
    if(!storageReady)throw new Error('The saved trip is still loading. Try again in a moment.');
    if(batchInFlight.current)throw new Error('Another coordinated change is still saving.');
    const batch=decodeAgguBatch(event);
    if(!batch||!safeSharedEvent(event))throw new Error('The proposed transaction is invalid. Nothing was saved.');
    if(eventsRef.current.some(item=>item.id===event.id))throw new Error('This change was already saved.');
    if(batch.base!==historyFingerprint(eventsRef.current))throw new Error('The trip changed while you were reviewing. Ask again to review the latest plan.');
    const candidate=mergeEvents(eventsRef.current,[event]);
    if(!aiBatchHistory(candidate).some(item=>item.event.id===event.id&&item.accepted))throw new Error('The transaction could not be applied safely. Nothing was saved.');
    batchInFlight.current=true;
    try{
      // The stored compare-and-append sees other tabs' committed history and
      // completes before UI, sync or a "saved" message can expose the batch.
      const stored=await appendReviewedEvent(event,batch.base,()=>eventsRef.current);
      const next=mergeEvents(stored,eventsRef.current);
      eventsRef.current=next;setEvents(next);
      try{channelRef.current?.postMessage({type:'events',events:[event]});}catch{/* Focus/reload still sees the durable update. */}
      if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('longway:created',{detail:event}));
      if(!aiBatchHistory(next).some(item=>item.event.id===event.id&&item.accepted))throw new Error('This change was saved in history but not applied because the trip changed. Review the history and retry.');
      return event;
    }catch(error){
      if(error instanceof BatchHistoryConflict){const next=mergeEvents(error.history,eventsRef.current);eventsRef.current=next;setEvents(next);}
      throw error;
    }finally{batchInFlight.current=false;}
  },[storageReady]);
  const importEvents = useCallback((incoming: TripEvent[]) => {
    const existing = new Set(eventsRef.current.map(event => event.id));
    const added: TripEvent[] = [];
    for (const event of incoming) {
      if (validEvent(event) && !existing.has(event.id)) { existing.add(event.id); added.push(event); }
    }
    if (!added.length) return 0;
    const next = mergeEvents(eventsRef.current, added);
    eventsRef.current = next; setEvents(next); persist(added);
    return added.length;
  }, [persist]);
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('long-way-local-events-v1');
        channelRef.current = channel;
        channel.onmessage = event => {
          const data = event.data;
          if (data?.type === 'events' && Array.isArray(data.events) && data.events.length <= 250)
            importEvents(data.events.filter(validEvent));
        };
      }
    } catch { /* Storage remains usable when BroadcastChannel is unavailable. */ }
    const refresh = () => { if (document.visibilityState === 'visible') void loadEvents().then(importEvents); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      if (channelRef.current === channel) channelRef.current = null;
      channel?.close();
    };
  }, [importEvents]);
  const value = useMemo(() => ({ events, addEvent, commitBatch, importEvents, online, offlineReady, storageReady, storageHealthy, refreshOffline }), [events, addEvent, commitBatch, importEvents, online, offlineReady, storageReady, storageHealthy, refreshOffline]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useTrip() { const context = useContext(Context); if (!context) throw new Error('Missing TripProvider'); return context; }
