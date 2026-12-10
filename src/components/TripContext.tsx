'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { days } from '@/lib/trip';
import { cacheItinerary, loadEvents, makeEvent, mergeEvents, saveEvents, validEvent, type EventKind, type TripEvent } from '@/lib/storage';
import { allTripStops, assertStopRevision } from '@/lib/trip-events';
import { attractionById, linkedAttractionStops } from '@/lib/attraction-guide';
import { prepareOffline } from '@/lib/pwa';

type ExpectedStop = {id:string;revision:string;allowDeleted?:boolean};
type TripContextType = {
  events: TripEvent[]; addEvent: (kind: EventKind, data: TripEvent['data'], afterEventId?:string, expectedStop?:ExpectedStop, uniqueAttractionId?:string) => TripEvent;
  importEvents: (incoming: TripEvent[]) => number; online: boolean; offlineReady: boolean;
  storageReady: boolean; storageHealthy: boolean; refreshOffline: () => Promise<void>;
};
const Context = createContext<TripContextType | null>(null);
export function TripProvider({ children }: {children: React.ReactNode}) {
  const [events, setEvents] = useState<TripEvent[]>([]);
  const eventsRef = useRef<TripEvent[]>([]);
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
    const event = makeEvent(kind, data, parent?Date.parse(parent.createdAt):0);
    if (!validEvent(event)) throw new Error('The update contains invalid data.');
    const next = mergeEvents(eventsRef.current, [event]);
    eventsRef.current = next; setEvents(next); persist([event]);
    // Only locally-created events enter the notification outbox; QR/cloud imports do not.
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('longway:created', {detail:event}));
    return event;
  }, [persist, storageReady]);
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
  const value = useMemo(() => ({ events, addEvent, importEvents, online, offlineReady, storageReady, storageHealthy, refreshOffline }), [events, addEvent, importEvents, online, offlineReady, storageReady, storageHealthy, refreshOffline]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useTrip() { const context = useContext(Context); if (!context) throw new Error('Missing TripProvider'); return context; }
