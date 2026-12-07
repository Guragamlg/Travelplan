# The Long Way

An offline-first family guide for the Brisbane–Sydney road trip, **14 December 2026–5 January 2027**. Day 1 is 14 December. The Next.js PWA includes the 23-day itinerary, family profiles and preferences, a budget, shared edits and checklists, family pings, practical travel notes, optional family sync and alerts, regional maps, and PDF/calendar exports.

## Before leaving Wi-Fi

1. Open the HTTPS app on **each phone**, then install it from the browser menu (iPhone: Share → Add to Home Screen). Pick a profile; the picker is a label and preference, **not authentication**.
2. Open the connection-status button and wait for **Guide saved offline**. Reopen the installed app in airplane mode to verify the guide, photographs and local changes. Browser storage can be cleared or evicted; it is not a backup.
3. In **Route**, explicitly save each desired map region separately. The saved area is a planning map to zoom 12, not turn-by-turn navigation. It may omit some labels, can be evicted by the browser, and covers only the selected area. Test each on the actual phone in airplane mode. The schematic route and NSW rest-stop list do not need map downloads.
4. Check bookings, road conditions, rest-area access, facilities and holiday opening hours shortly before travelling. The rest-stop list is a selected snapshot, not a guarantee of current access. Follow signs and current navigation, not the illustrative lines.

The map uses OpenFreeMap / OpenMapTiles and © OpenStreetMap contributors. Liberty is derived from OSM Liberty / Mapbox Open Styles; the Dark style credits MapTiler / OpenMapTiles and CartoDB Basemaps by Stamen and Paul Norman (CC BY 3.0). Each individually requested regional download is bounded to 3,000 tiles and 49 MB, with sequential requests and an app-identifying User-Agent through the map proxy. A browser with Web Locks is required to prevent concurrent downloads in its tabs. The map's saved style, tile metadata and tiles are kept as a coherent snapshot; missing resources are not silently replaced with a newer version. Provider availability, terms and device storage can change.

The master PDF contains the itinerary and shared edits but is **not** a backup of pings, expenses or private fields. Calendar exports contain all-day day plans; the 19 December rental-return event is timed at 10:00 Brisbane time with a 09:15 reminder. Calendar apps and OS settings control delivery. The in-app chime works only while the app remains open.

**Offline QR:** in connection settings → Offline QR, scan every page on the other phone, then reverse direction. Keep the dialog open while receiving parts of a large update. QR images are decoded on the device. Codes contain shareable updates and are not authenticated or encrypted: exchange only with trusted people.

**Local hotspot:** connect both phones to the same Wi-Fi or personal hotspot and exchange the WebRTC offer and answer. Local text and short voice notes are session-only. Hotspot isolation, permissions and iOS/Android browser policies can prevent a connection. Test the actual phones; this is not Bluetooth, a mesh network or an emergency service.

## Privacy and storage

- The repository and default itinerary are public. The optional exact family-home address is stored only in the current browser, excluded from QR, cloud updates, PDF/calendar exports and Maps links. The home-base link opens the suburb only. Local storage is not encrypted; anyone using that browser can see the address.
- Notes, itinerary changes, pings, roster/status changes, expenses and shared checklist ticks are stored locally and may be shared via QR or the family room. Document checklist ticks and device preferences remain local. Do not put addresses, passport details, medical documents or other secrets in shareable updates.
- Clearing site data deletes local history, saved maps, preferences and the private address. A blocked/full storage warning means changes may not persist. Preserve unsynced updates on a trusted phone before clearing data. Preview and production URLs have separate storage.
- Online place lookup sends entered place names to Photon/OpenStreetMap and Wikipedia. Nearby searches send selected itinerary coordinates to Overpass/OpenStreetMap, falling back to a bounded Photon query. Photon is a public demonstration service with no availability guarantee; extensive usage may be throttled. Weather uses Open-Meteo; daily indicative exchange rates use the community [exchange-api](https://github.com/fawazahmed0/exchange-api) via jsDelivr or its Cloudflare Pages mirror. The map proxy requests OpenFreeMap resources; Maps links open Google Maps. These services have their own policies and availability.
- Push alerts are optional and may be delayed, missed or repeated; ping text can appear on a lock screen. On iOS/iPadOS, install and open the Home Screen app before requesting permission. The OS and push service control actual delivery, sound and presentation.

## Run and test locally

Use Node.js 22 and npm:

```sh
npm ci
npm run dev
# In another terminal:
npm run typecheck
npm test
npm run build
npm run start
```

The normal server binds to `0.0.0.0`. Cloud sync and production APIs require the public and server-only values shown in `.env.example`. Never expose the family key, server secret or VAPID private key in a public variable. No Supabase service-role key is needed. Rebuild after changing `NEXT_PUBLIC_*` variables.

`npm test` includes isolated PGlite policy/capacity tests and mocked API tests; they are not a live Supabase test. With a production server running and Chromium installed:

```sh
CHROMIUM_PATH="$(command -v chromium)" npm run test:browser
CHROMIUM_PATH="$(command -v chromium)" npm run test:browser:map
# For a server on another port, also set BASE_URL=http://127.0.0.1:PORT
```

The browser smoke covers offline shell/upgrade, profiles, exports, QR, private-address isolation, map failure handling and local WebRTC text/voice. The map test uses pinned provider style/sprite/glyph fixtures and **synthetic** vector tiles to exercise a download, cross-tab lock, both styles and offline reopening; it does not verify the live map provider. `npm run test:browser:cloud` runs a mocked two-browser sync/push test against a separate server built or started with `NEXT_PUBLIC_SUPABASE_URL=https://stub.example` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_test` (use `BASE_URL` to select that server). Use an isolated `NEXT_DIST_DIR`, such as `.arena/next-cloud-test`, if another Next server/build is running.

`tests/production-smoke.mjs` is a separate **opt-in, real-service** check for the production origins named in the script. Run it only in a trusted environment with the production environment variables already available: `TRIP_VERIFY_LIVE=1 TRIP_VERIFY_BROWSER=1 node tests/production-smoke.mjs`. It checks real key isolation, two-client sync, rate-limit concurrency, FX and vector-map resources; with the browser flag it also tests browser reconciliation, a PDF download and map rendering. It creates two uniquely named, hidden test-note events and prints their IDs: after the test browsers have closed, an administrator must delete **only those exact test rows** from `aus_trip_itinerary`. It is not a physical-device or push-delivery test. When `CHROMIUM_PATH` is absent, the browser check downloads a pinned serverless Chromium package to a temporary directory with installation scripts disabled; server-only credentials are removed from the child environment first. Do not put production secrets in command-line arguments or logs.

## Family room: administrator setup

A strong **random 256-bit family key** is the capability: anyone holding it can read and edit the room. There are no individual accounts or per-person revocation, and shared contents are **not end-to-end encrypted**. Give the key only to trusted family through a private channel; never put it in a URL, source control or public issue. The independent server secret must never be given to a client.

1. Generate two distinct 32-byte random hexadecimal strings: a family key and a server secret. Generate a fresh P-256 VAPID pair with `npx web-push generate-vapid-keys`. Securely retain the family key for the three phones; keep the server secret and VAPID private key private. Compute the SHA-256 UTF-8 fingerprints of each hexadecimal string locally.
2. After checking for name collisions and obtaining project permission, apply `supabase/aus_trip_schema.sql` as an administrator. It creates the six `aus_trip_*` family tables, two private `aus_trip_*` rate/config tables and their policies, functions and constraints. It adds **only the six family tables** to the existing `supabase_realtime` publication and does not change existing tables or Auth settings. `supabase/migrations/202612060001_long_way_private_sync.sql` belongs to a superseded dedicated-project design; do not apply it to the shared project.
3. Provision the server-secret fingerprint and one family-key fingerprint as an administrator (substitute fingerprints, **not raw secrets**):

```sql
insert into public.aus_trip_server_config (server_secret_hash)
values ('REPLACE_WITH_SERVER_SECRET_SHA256');
insert into public.aus_trip_itinerary (room_id, id, payload)
values ('REPLACE_WITH_FAMILY_KEY_SHA256', 'longway-room-marker-v1',
  jsonb_build_object('id','longway-room-marker-v1','kind','note',
    'createdAt',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'data',jsonb_build_object('day',1,'target','__room_marker__','note','')));
```

4. Apply `supabase/aus_trip_itinerary_seed.sql` in the same project. It inserts the 23 **complete public baseline days** beneath the marker. Regenerate it with `npx tsx scripts/generate-trip-seed.ts` when deliberately changing the bundled plan. The UI and PDF use the bundled baseline plus shared edit events; seed rows are not sent as editable events and do not create duplicate stops. Keep the seed and bundled data in sync.
5. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `FAMILY_ROOM_KEY`, `TRIP_SERVER_SECRET`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on **this app's project only**, then rebuild/redeploy. `TRIP_SERVER_SECRET` and `FAMILY_ROOM_KEY` are server-only; never prefix them with `NEXT_PUBLIC_`. The API compares the room key server-side, then uses both private headers for Supabase RLS. Public PostgREST requests with the family key alone cannot bypass the API. No Supabase service-role key is used.
6. Each family member joins with the **family key**, which uploads that browser's existing shareable history. Room storage is capped at 1,000 rows per event table (including baseline and marker) and 50 push subscriptions. An administrator must migrate the room if its key is lost/exposed; individual holders cannot be revoked. A VAPID rotation requires each device to opt in to push again.
7. Test real PostgREST isolation, two-device reconciliation, Realtime Broadcast/polling and push on the intended devices. The published tables' RLS requires headers that Realtime Postgres Changes cannot provide. The app therefore uses a secret-derived Broadcast topic for **content-free** wake-up hints, and its key-checked API for all actual data; polling is the fallback. A disconnected device can leave an expired push subscription behind.

The local event store is bound to the first room it joins to avoid accidentally uploading one family's history to another. To change rooms, preserve unsynced updates on a trusted device, close **all** app tabs and clear site data before reopening. This also deletes the private address and local history; importing old history into another room shares it with that room.

## Deployment safeguards

Deploy the Next.js app over HTTPS. All seven API endpoints use an independent server-secret-authorised, fixed-window PostgreSQL limiter with per-client and global caps shared between instances. Client IPs are HMACed before storage; Vercel's overwritten `x-vercel-forwarded-for` is trusted only on Vercel. Outside Vercel all clients share a bucket rather than trusting arbitrary forwarded headers. The Photon fallback and enrichment share a 1.2-second global spacing. Stale limiter rows are cleaned opportunistically; direct clients cannot read or mutate them. A per-instance burst/concurrency limit is an additional safeguard, **not** a distributed boundary. If PostgreSQL or the limiter is missing/unavailable in production, APIs fail closed with 503; local development without server configuration uses a per-process fallback only. These controls reduce abuse but do not replace a network-edge WAF during a large distributed attack.

The map proxy also restricts upstream hosts, resource formats and the trip corridor. Each user-initiated download is bounded by the client workflow; a hostile caller is controlled by the distributed/global request limits, not by the client limits. The service worker and its precache version live in `public/sw.js`; bump and retest the shell whenever published assets change.

Real iOS/Android camera, hotspot, offline-map, calendar and push behaviour still requires hands-on testing. Do not describe mocked or PGlite tests as live-service verification.
