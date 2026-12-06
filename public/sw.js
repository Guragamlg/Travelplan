/* Save the application shell and licensed photographs before leaving Wi-Fi. */
const CACHE = 'long-way-shell-v5';
const WIKI_CACHE = 'long-way-wiki-v1';
const CORE = ['/', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png',
  '/photos/coast.webp','/photos/sydney.webp','/photos/brisbane.webp','/photos/mountains.webp','/photos/byron.webp','/photos/fireworks.webp','/photos/koala.webp','/photos/kangaroo.webp','/photos/dunes.webp',
  '/photos/southbank.webp','/photos/bondi.webp','/photos/kiama.webp','/photos/opera.webp','/photos/ferry.webp','/photos/tamborine.webp','/photos/surfers.webp','/photos/taronga.webp','/photos/honey.webp','/photos/cookies.webp','/photos/boots.webp','/photos/art.webp'];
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
      const response = await fetch(url);
      if (!response.ok) throw new Error('Resource unavailable');
      await cache.put(url, response);
    }));
    const core = await Promise.all(CORE.map(url => cache.match(url)));
    event.ports[0]?.postMessage({ ready: core.every(Boolean) && results.every(r => r.status === 'fulfilled'), cached: results.length, version:CACHE });
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // An optional Wikipedia thumbnail for a family-added place is cached only after it has loaded.
  // Bound the cache and fall back to the bundled regional photo if it was never loaded.
  if (url.protocol === 'https:' && url.hostname === 'upload.wikimedia.org' && request.destination === 'image') {
    event.respondWith((async () => {
      const cache = await caches.open(WIKI_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') {
        try { await cache.put(request, response.clone()); const keys = await cache.keys(); if (keys.length > 40) await cache.delete(keys[0]); } catch { /* Quota or privacy settings may prevent caching. */ }
      }
      return response;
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
