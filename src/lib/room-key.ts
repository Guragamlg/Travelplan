// A private capability, not an identity. Generate on device with 256 bits of entropy.
export function normalizeRoomKey(input:string){return input.trim().toLowerCase().replace(/[\s-]/g,'');}
export function validRoomKey(key:unknown):key is string{return typeof key==='string'&&/^[0-9a-f]{64}$/.test(key);}
export function generateRoomKey(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
async function digest(input:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
export function roomFingerprint(key:string){if(!validRoomKey(key))throw new Error('Invalid family key.');return digest(key);}
// Independent topic: broadcast only invalidation hints, never content or the room fingerprint.
export function roomBroadcastTopic(key:string){if(!validRoomKey(key))throw new Error('Invalid family key.');return digest(`the-long-way-broadcast-v1:${key}`);}
