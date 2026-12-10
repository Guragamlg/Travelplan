/* Save the application shell and licensed photographs before leaving Wi-Fi. */
importScripts('/places/manifest.js', '/attractions/manifest.js');
const CACHE = 'long-way-shell-v14';
const WIKI_CACHE = 'long-way-wiki-v1';
const CORE = ['/', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png',
  '/photos/coast.webp','/photos/sydney.webp','/photos/brisbane.webp','/photos/mountains.webp','/photos/byron.webp','/photos/fireworks.webp','/photos/koala.webp','/photos/kangaroo.webp','/photos/dunes.webp',
  '/photos/southbank.webp','/photos/bondi.webp','/photos/kiama.webp','/photos/opera.webp','/photos/ferry.webp','/photos/tamborine.webp','/photos/surfers.webp','/photos/taronga.webp','/photos/honey.webp','/photos/cookies.webp','/photos/boots.webp','/photos/art.webp',
  '/places/manifest.js',...PLACE_PHOTOS,'/attractions/manifest.js',...ATTRACTION_PHOTOS];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('long-way-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'CACHE_URLS') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const urls = Array.isArray(event.data.urls) ? event.data.urls.filter(u => {
      try { const url = new URL(u, self.location.origin); return url.origin === self.location.origin && (url.pathname.startsWith('/_next/') || CORE.includes(url.pathname)); } catch { return false; }
    }) : [];
    const results = await Promise.allSettled(urls.map(async url => {
      const saved = await cache.match(url);
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('Resource unavailable');
        await cache.put(url, response);
      } catch (error) { if (!saved) throw error; }
    }));
    const core = await Promise.all(CORE.map(url => cache.match(url)));
    event.ports[0]?.postMessage({ ready: core.every(Boolean) && results.every(r => r.status === 'fulfilled'), cached: results.length, version:CACHE });
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Cache reviewed family-added Wikimedia photos after viewing. Prefer a CORS
  // response so the same cached bytes can be read for an offline PDF. If a host
  // does not allow CORS, keep the image display working via the normal opaque
  // request; such a photo may be unavailable in an offline export.
  if (url.protocol === 'https:' && (url.hostname === 'upload.wikimedia.org' || url.hostname === 'thumb.wikimedia.org') &&
      (request.destination === 'image' || (request.destination === '' && request.mode === 'cors'))) {
    event.respondWith((async () => {
      const cache = await caches.open(WIKI_CACHE);
      const cached = await cache.match(request);
      if (cached && (request.mode !== 'cors' || cached.type !== 'opaque')) return cached;
      let response;
      try {
        response = await fetch(new Request(request.url, {mode:'cors', credentials:'omit'}));
        if (!response.ok) throw new Error('Readable photo unavailable');
      } catch (error) {
        // Only image elements can consume an opaque response. Keep their old
        // no-CORS path; fetch-based PDF exports explicitly report a missing photo.
        if (request.destination !== 'image' || request.mode !== 'no-cors') throw error;
        response = await fetch(request);
      }
      if (response.ok || response.type === 'opaque') {
        try { await cache.put(request, response.clone()); const keys = await cache.keys(); if (keys.length > 40) await cache.delete(keys[0]); } catch { /* Quota or privacy settings may prevent caching. */ }
      }
      return response;
    })());
    return;
  }
  if (url.origin === self.location.origin && url.pathname === '/api/map-resource') {
    event.respondWith((async () => {
      // A selected region uses only its own coherent style/TileJSON/tile snapshot.
      // Partial downloads, old versions and unrelated caches are never mixed.
      const name=url.searchParams.get('cache');
      if (!name) return fetch(request);
      if (/^long-way-map-region-[a-z0-9-]+$/.test(name) && (await caches.keys()).includes(name)) {
        const cache=await caches.open(name);
        if (await cache.match('/__long-way-offline-map__')) {
          const resource=new URL(request.url); resource.searchParams.delete('cache');
          const response=await cache.match(resource.toString()); if (response) return response;
        }
      }
      // Never fill a snapshot's missing resources from a newer live provider version.
      return new Response('Resource not saved in the selected map.', {status:404,headers:{'Cache-Control':'no-store'}});
    })());
    return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) { try { await (await caches.open(CACHE)).put('/', response.clone()); } catch { /* Keep the online response even if storage is full. */ } }
      return response;
    }).catch(async () => (await (await caches.open(CACHE)).match('/')) || new Response('The offline guide is not saved yet. Reconnect and open it once online.', {status:503,headers:{'Content-Type':'text/plain'}})));
    return;
  }
  if (url.pathname.startsWith('/_next/') || CORE.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache => {
      // Never read from an older worker's cache, even while an upgrade is activating.
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) { try { await cache.put(request, response.clone()); } catch { /* Storage can be unavailable in private mode. */ } }
      return response;
    }));
  }
});

// Web Push is visible by design (including on iOS). Never trust a payload URL.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { data = {}; }
  const title = typeof data.title === 'string' ? data.title.slice(0,80) : 'The Long Way';
  const body = typeof data.body === 'string' ? data.body.slice(0,200) : 'There is a family update.';
  const tag = typeof data.tag === 'string' ? data.tag.slice(0,100) : 'family-update';
  event.waitUntil(self.registration.showNotification(title, {body,tag,icon:'/icons/icon-192.png',badge:'/icons/icon-192.png',data:{path:'/'}}));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients => {
    const existing=clients.find(client => new URL(client.url).origin === self.location.origin);
    if(existing) return existing.focus();
    return self.clients.openWindow('/');
  }));
});
