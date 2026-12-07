import { createECDH, timingSafeEqual } from 'node:crypto';
import type { PushSubscription } from 'web-push';

function exactBase64Url(value:unknown,bytes:number){
  if(typeof value!=='string'||! /^[A-Za-z0-9_-]+$/.test(value))return false;
  try{const decoded=Buffer.from(value,'base64url');return decoded.length===bytes&&decoded.toString('base64url')===value;}catch{return false;}
}
/** Fresh deployment-specific VAPID keys live only in server configuration.
 * Rotating them requires subscribers to opt in again. */
export function configuredVapid(){
  const publicKey=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,privateKey=process.env.VAPID_PRIVATE_KEY,subject=process.env.VAPID_SUBJECT;
  if(!exactBase64Url(publicKey,65)||!exactBase64Url(privateKey,32)||typeof subject!=='string'||subject.length>300||(!/^mailto:[^\s@]+@[^\s@]+$/.test(subject)&&!/^https:\/\/[^\s]+$/.test(subject)))throw new Error('Alerts are not configured.');
  const ecdh=createECDH('prime256v1');ecdh.setPrivateKey(Buffer.from(privateKey!,'base64url'));
  const derived=ecdh.getPublicKey(),configured=Buffer.from(publicKey!,'base64url');
  if(derived.length!==configured.length||!timingSafeEqual(derived,configured))throw new Error('Invalid alert keys.');
  return {publicKey:publicKey!,privateKey:privateKey!,subject};
}
/** Push recipients may not supply arbitrary network destinations. */
export function validPushSubscription(value:unknown):value is PushSubscription{
  if(!value||typeof value!=='object')return false;
  const sub=value as {endpoint?:unknown;keys?:{p256dh?:unknown;auth?:unknown}};
  if(typeof sub.endpoint!=='string'||sub.endpoint.length>2048||!sub.keys||!exactBase64Url(sub.keys.p256dh,65)||!exactBase64Url(sub.keys.auth,16))return false;
  try{
    const url=new URL(sub.endpoint);const host=url.hostname.toLowerCase();
    if(url.protocol!=='https:'||url.username||url.password||(url.port&&url.port!=='443')||url.hash)return false;
    return host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com');
  }catch{return false;}
}
