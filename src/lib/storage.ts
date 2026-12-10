import { historyFingerprint } from './aggu-batch';

export type EventKind = 'ping' | 'place' | 'expense' | 'member' | 'note' | 'checklist';
export type TripEvent = {
  id: string;
  kind: EventKind;
  createdAt: string;
  data: Record<string, string | number | boolean>;
};
const DB = 'long-way-trip-v1';
const FALLBACK = 'long-way-events';
const kinds: EventKind[] = ['ping', 'place', 'expense', 'member', 'note', 'checklist'];

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try { request = indexedDB.open(DB, 1); } catch (error) { reject(error); return; }
    let settled = false;
    const timeout = setTimeout(() => { settled = true; reject(new Error('IndexedDB did not open.')); }, 5000);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('events')) db.createObjectStore('events', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('content')) db.createObjectStore('content', { keyPath: 'key' });
    };
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (settled) request.result.close();
      else { settled = true; resolve(request.result); }
    };
    request.onerror = () => { clearTimeout(timeout); if (!settled) { settled = true; reject(request.error); } };
  });
}

function validateEvent(value: unknown, maxDataFields: number): value is TripEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Partial<TripEvent>;
  if (Object.keys(event).some(key => !['id','kind','createdAt','data'].includes(key))) return false;
  if (typeof event.id !== 'string' || event.id.length < 5 || event.id.length > 100 || !kinds.includes(event.kind as EventKind) || typeof event.createdAt !== 'string' || event.createdAt.length > 40 || Number.isNaN(Date.parse(event.createdAt)) || !event.data || typeof event.data !== 'object' || Array.isArray(event.data)) return false;
  const data = event.data;
  const pairs = Object.entries(data);
  if (pairs.length > maxDataFields || !pairs.every(([key, val]) => key.length <= 40 && (typeof val === 'number' ? Number.isFinite(val) : typeof val === 'boolean' || (typeof val === 'string' && val.length <= 1000)))) return false;
  // Leave headroom below the database's 8,000-character payload limit.
  try { if (JSON.stringify(event).length > 6000) return false; } catch { return false; }
  const text = (key: string, max: number, required = true) => typeof data[key] === 'string' && (!required || !!data[key].trim()) && data[key].length <= max;
  const day = () => typeof data.day === 'number' && Number.isInteger(data.day) && data.day >= 1 && data.day <= 23;
  switch (event.kind) {
    case 'ping': return text('message', 180);
    case 'place': return day() && text('name', 100) && text('note', 500, false) && (data.free === undefined || typeof data.free === 'boolean');
    case 'expense': return text('description', 100) && typeof data.amount === 'number' && data.amount > 0 && data.amount <= 10000000 && text('category', 100);
    case 'member': return text('memberId', 100) && text('name', 60) && text('role', 100, false);
    case 'note': return day() && text('target', 100) && text('note', 500, false);
    case 'checklist': return text('list', 80) && text('item', 100) && typeof data.done === 'boolean';
    default: return false;
  }
}

export function validEvent(value:unknown):value is TripEvent { return validateEvent(value,15); }
/** Nested events are never stored individually; their containing batch keeps
 * the normal 15-field and 6 KB limits used by older clients. */
export function validNestedEvent(value:unknown):value is TripEvent { return validateEvent(value,24); }

// Events are immutable. The first copy of an ID wins; ties sort deterministically on every phone.
export function mergeEvents(current: TripEvent[], incoming: TripEvent[]): TripEvent[] {
  const merged = new Map<string, TripEvent>();
  for (const event of [...current, ...incoming]) if (validEvent(event) && !merged.has(event.id)) merged.set(event.id, event);
  return [...merged.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
function fallbackEvents(): TripEvent[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(FALLBACK) || '[]');
    return Array.isArray(parsed) ? parsed.filter(validEvent) : [];
  } catch { return []; }
}

export async function loadEvents(): Promise<TripEvent[]> {
  const fallback = fallbackEvents();
  let db: IDBDatabase | undefined;
  try {
    db = await openDB();
    const result = await new Promise<TripEvent[]>((resolve, reject) => {
      const request = db!.transaction('events', 'readonly').objectStore('events').getAll();
      request.onsuccess = () => resolve(request.result.filter(validEvent));
      request.onerror = () => reject(request.error);
    });
    db.close();
    // Include and migrate updates made while IndexedDB was unavailable on a previous visit.
    if (fallback.length) await saveEvents(fallback);
    return mergeEvents(result, fallback);
  } catch { return mergeEvents([], fallback); } finally { db?.close(); }
}

export async function saveEvents(events: TripEvent[]): Promise<boolean> {
  const safe = mergeEvents([], events);
  if (!safe.length) return true;
  let db: IDBDatabase | undefined;
  try {
    db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction('events', 'readwrite');
      const store = tx.objectStore('events');
      for (const event of safe) {
        // add(), not put(): a conflicting QR must never replace an existing event.
        const request = store.add(event);
        request.onerror = error => {
          if (request.error?.name === 'ConstraintError') { error.preventDefault(); error.stopPropagation(); }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch {
    try {
      // Single-event writes must merge with the fallback, not replace its history.
      localStorage.setItem(FALLBACK, JSON.stringify(mergeEvents(fallbackEvents(), safe)));
      return true;
    } catch { return false; }
  } finally { db?.close(); }
}

/** An observed local conflict is returned with the durable history so the UI
 * can refresh before asking the user to review again. */
export class BatchHistoryConflict extends Error {
  constructor(public readonly history:TripEvent[],message='The trip changed while you were reviewing. Ask again to review the latest plan. Nothing was saved.'){
    super(message);this.name='BatchHistoryConflict';
  }
}
function sameEvent(a:TripEvent,b:TripEvent){
  const keys=Object.keys(a.data);
  return a.id===b.id&&a.kind===b.kind&&a.createdAt===b.createdAt&&keys.length===Object.keys(b.data).length&&keys.every(key=>a.data[key]===b.data[key]);
}
/** Compare and append a reviewed envelope in one IndexedDB write transaction.
 * Read durable history from all tabs, merge in the currently observed/fallback
 * events, and persist those observations together with the envelope. Unlike an
 * ordinary update, a batch fails closed if IndexedDB is unavailable: a
 * localStorage read-modify-write cannot provide a cross-tab compare-and-append.
 * This does not seal remote/offline finality; a later imported event can still
 * cause the deterministic batch conflict rule to reject the entire envelope. */
export async function appendReviewedEvent(event:TripEvent,expected:string,current:()=>TripEvent[]):Promise<TripEvent[]>{
  if(!validEvent(event))throw new Error('The reviewed change is invalid. Nothing was saved.');
  let db:IDBDatabase;
  try{db=await openDB();}catch{throw new Error('Coordinated changes need working IndexedDB on this device. Nothing was saved.');}
  try{
    return await new Promise<TripEvent[]>((resolve,reject)=>{
      const tx=db.transaction('events','readwrite'),store=tx.objectStore('events'),request=store.getAll();
      let result:TripEvent[]=[],failure:Error|undefined;
      request.onsuccess=()=>{
        try{
          const stored=mergeEvents([],request.result.filter(validEvent)),fallback=fallbackEvents(),memory=mergeEvents([],current());
          const seen=new Map<string,TripEvent>();
          for(const item of [...stored,...fallback,...memory]){
            const previous=seen.get(item.id);
            if(previous&&!sameEvent(previous,item)){
              failure=new BatchHistoryConflict(mergeEvents(mergeEvents(stored,fallback),memory),'The saved trip has conflicting copies of an update. Review the trip before retrying; nothing was saved.');
              tx.abort();return;
            }
            seen.set(item.id,item);
          }
          const history=mergeEvents(mergeEvents(stored,fallback),memory);
          if(history.some(item=>item.id===event.id)){
            failure=new BatchHistoryConflict(history,'This change was already saved. Review the current trip before retrying.');tx.abort();return;
          }
          result=mergeEvents(history,[event]);
          if(historyFingerprint(history)!==expected||result.at(-1)?.id!==event.id){failure=new BatchHistoryConflict(history);tx.abort();return;}
          const persisted=new Set(stored.map(item=>item.id));
          for(const item of history)if(!persisted.has(item.id))store.add(item);
          store.add(event);
        }catch(error){failure=error instanceof Error?error:new Error('The change could not be checked. Nothing was saved.');tx.abort();}
      };
      tx.oncomplete=()=>resolve(result);
      tx.onerror=()=>{ /* onabort reports the transaction failure */ };
      tx.onabort=()=>reject(failure||new Error('The change could not be saved on this device. Nothing was saved.'));
    });
  }finally{db.close();}
}

// The event store is not namespaced by room. Bind it atomically to one room in the same
// IndexedDB as the history, and mirror the binding in localStorage. This prevents a tab
// or a partial localStorage clear from silently sharing old history with a new room.
const CLOUD_BINDING = 'cloud-room-binding';
const CLOUD_MIRROR = 'long-way-bound-room';
const ACTIVE_ROOM = 'long-way-room';
// Preserve legacy UUID bindings and accept the SHA-256 fingerprint of the new capability key.
const ROOM_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{64})$/i;

function checkedRoom(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !ROOM_ID.test(value)) throw new Error('The saved room binding is invalid. Cloud sync is disabled.');
  return value.toLowerCase();
}
function checkCloudStorage() {
  const probe = 'long-way-cloud-storage-test';
  const previous = localStorage.getItem(probe);
  localStorage.setItem(probe, 'available');
  if (previous === null) localStorage.removeItem(probe); else localStorage.setItem(probe, previous);
}
export async function bindCloudRoom(roomId: string): Promise<void> {
  const room = checkedRoom(roomId);
  if (!room) throw new Error('Invalid family room.');
  checkCloudStorage();
  const mirror = checkedRoom(localStorage.getItem(CLOUD_MIRROR));
  if (mirror && mirror !== room) throw new Error('This device is already bound to another family room.');
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('content', 'readwrite');
      const store = tx.objectStore('content');
      let conflict = false;
      const request = store.get(CLOUD_BINDING);
      request.onsuccess = () => {
        try {
          const stored = checkedRoom(request.result?.roomId);
          if (stored && stored !== room) { conflict = true; tx.abort(); return; }
          store.put({key:CLOUD_BINDING, roomId:room});
        } catch { conflict = true; tx.abort(); }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Unable to save room binding.'));
      tx.onabort = () => reject(conflict ? new Error('This device is already bound to another family room.') : tx.error || new Error('Unable to save room binding.'));
    });
    // If this write fails the IndexedDB binding remains, so future attempts still fail closed.
    localStorage.setItem(CLOUD_MIRROR, room);
  } finally { db.close(); }
}
export async function loadCloudRoomBinding(): Promise<string | null> {
  checkCloudStorage();
  const mirror = checkedRoom(localStorage.getItem(CLOUD_MIRROR));
  const legacyActive = checkedRoom(localStorage.getItem(ACTIVE_ROOM));
  const db = await openDB();
  let stored:string | null;
  try {
    stored = await new Promise((resolve, reject) => {
      const request = db.transaction('content', 'readonly').objectStore('content').get(CLOUD_BINDING);
      request.onsuccess = () => { try { resolve(checkedRoom(request.result?.roomId)); } catch (error) { reject(error); } };
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
  if (stored && mirror && stored !== mirror) throw new Error('Saved room bindings disagree. Cloud sync is disabled.');
  const room = stored || mirror || legacyActive;
  if (room) await bindCloudRoom(room);
  return room;
}

export async function cacheItinerary(content: unknown) {
  try {
    const db = await openDB();
    const tx = db.transaction('content', 'readwrite');
    tx.objectStore('content').put({ key: 'itinerary', content, savedAt: new Date().toISOString() });
    tx.oncomplete = () => db.close();
  } catch { /* The bundled itinerary is still available through the service worker. */ }
}

let lastCreatedAt = 0;
export function makeEvent(kind: EventKind, data: TripEvent['data'], after = 0): TripEvent {
  // A locally observed edit must sort after its parent even when another device's
  // clock is ahead. This is not a claim that offline clocks can totally order concurrency.
  const local = Math.max(Date.now(), lastCreatedAt + 1); lastCreatedAt = local;
  const stamp = Math.max(local, Number.isFinite(after) ? after + 1 : 0);
  if (stamp > 8640000000000000) throw new Error('A device clock is too far ahead to save this change.');
  return { id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${local}-${Math.random().toString(36).slice(2)}`, kind, createdAt: new Date(stamp).toISOString(), data };
}
