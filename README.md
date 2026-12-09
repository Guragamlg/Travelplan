# The Long Way

An offline-first family guide for the Brisbane–Sydney road trip, **14 December 2026–5 January 2027**. Day 1 is 14 December. The Next.js PWA includes the 23-day itinerary, family profiles and preferences, a budget, shared edits and checklists, family pings, practical travel notes, optional family sync and alerts, regional maps, and PDF/calendar exports.

## Before leaving Wi-Fi

1. Open the HTTPS app on **each phone**, then install it from the browser menu (iPhone: Share → Add to Home Screen). Pick a profile; the picker is a label and preference, **not authentication**.
2. Open the connection-status button and wait for **Guide saved offline**. Reopen the installed app in airplane mode to verify the guide, photographs and local changes. Browser storage can be cleared or evicted; it is not a backup.
3. In **Route**, explicitly save each desired map region separately. The saved area is a planning map to zoom 12, not turn-by-turn navigation. It may omit some labels, can be evicted by the browser, and covers only the selected area. Test each on the actual phone in airplane mode. The schematic route and NSW rest-stop list do not need map downloads.
4. Check bookings, road conditions, rest-area access, facilities and holiday opening hours shortly before travelling. The rest-stop list is a selected snapshot, not a guarantee of current access. Follow signs and current navigation, not the illustrative lines.

The map uses OpenFreeMap / OpenMapTiles and © OpenStreetMap contributors. Liberty is derived from OSM Liberty / Mapbox Open Styles; the Dark style credits MapTiler / OpenMapTiles and CartoDB Basemaps by Stamen and Paul Norman (CC BY 3.0). Each individually requested regional download is bounded to 3,000 tiles and 49 MB, with sequential requests and an app-identifying User-Agent through the map proxy. A browser with Web Locks is required to prevent concurrent downloads in its tabs. The map's saved style, tile metadata and tiles are kept as a coherent snapshot; missing resources are not silently replaced with a newer version. Provider availability, terms and device storage can change.

The master PDF contains the current itinerary, shared day notes and the aggregate of recorded expenses; it is **not** a backup of expense details, pings or private fields. Calendar exports contain all-day day plans, including the 3 January rental return; they do not invent a return time at a normally closed Sunday counter. Confirm the actual handover with Hertz. Moving or removing the stop does not change a real reservation. Calendar apps and OS settings control delivery. The in-app chime works only while the app remains open.

**Offline QR:** in connection settings → Offline QR, scan every page on the other phone, then reverse direction. Codes are split into smaller pages for readability; long histories may need many scans. Keep the dialog open while receiving parts of a large update. Older-format pages can still be imported. QR images are decoded on the device. Codes contain shareable updates and are not authenticated or encrypted: exchange only with trusted people.

**Local hotspot:** connect both phones to the same Wi-Fi or personal hotspot and exchange the WebRTC offer and answer. Local text and short voice notes are session-only. Hotspot isolation, permissions and iOS/Android browser policies can prevent a connection. Test the actual phones; this is not Bluetooth, a mesh network or an emergency service.

## Your dashboard and Aggu’s AI

The overview adds a view for the selected device profile: Dad’s fuel/parking radar, rental and road rules; Guragam’s planning, offline-map, sync and AI shortcuts; Mom’s dining, sun, gifts and device-only notes; and Uncle’s arrival, convoy and group highlights. A profile is a **label, not an account or a privacy boundary**. Anyone with the browser can switch it. Current-location lookup is opt-in; the browser rounds it to roughly a kilometre before sending it on a requested search. Distances from that area are approximate.

Nearby fuel and parking searches use OpenStreetMap places (Private.coffee Overpass, with a bounded Photon fallback). They return only a limited sample, so an empty result does not prove there are no nearby places. They **do not provide live pump prices, reliable parking rates, current availability, fuel grades or guaranteed height clearances**. Dad’s 91 and 95 RON price notes are manually entered and stay on the device; check the actual rental’s fuel-door label and manual before filling. Any displayed parking tags are unverified community data. Petrol Spy and NSW FuelCheck links are provided for independent checks; those sites have their own terms. Weather is a current reading near the selected trip day, not a forecast for that date. Gift prices and stock vary by shop.

Open **Aggu’s AI** from the sidebar or floating button. The desktop drawer becomes a mobile bottom sheet. In trip-only mode, the hosted model judges relevance using the itinerary and conversation, including indirectly useful travel questions and follow-ups. This semantic guardrail can make mistakes and is **not a security boundary or a guarantee against off-topic answers**. Type `Agam`, `code Agam`, or `Agam: your question` to activate the override; use **Re-lock Guardrail** to return to trip-only. The visible transcript remains, but previous open-topic messages are no longer sent as history after re-lock. This reduces context carryover; it does not guarantee a model’s behaviour. The code is a UX switch, not a password or authentication secret. The signed server-side session expires after eight hours; browser tab/session storage can end it sooner.

When hosted AI is unavailable, over quota or offline, the app uses a limited, deterministic local guide. It can resolve dates such as `21st December` and numbered days against current local trip updates; it does not attempt a semantic off-topic classification. Examples of explicit commands:

- `Show day 3`, `What are we doing on 21st December?` or `Find fuel nearby` (nearby search requires a connection).
- `Add "Lakeside lookout" to day 3` and `Move "Lakeside lookout" to day 4`. If names repeat, use `Move "Lakeside lookout" from day 3 to day 4`.
- `Update "Lakeside lookout" note to "Bring water" on day 4` or `Remove "Lakeside lookout" on day 4`.
- `Log expense $12.50 for "Parking" on day 4` or `Add note "Meet at the gate" to day 4`.

All changes are schema-checked and presented as a before/after review; removing the original airport arrival/departure or Hertz pickup/return needs an additional confirmation. Place lookup is approximate; verify or deselect its suggested map pin. Apply writes an immutable local event and offers a one-step **Undo** while the drawer remains in the session. Undo is a compensating event and refuses to overwrite a newer observed change; concurrently edited offline devices still use deterministic timestamp/ID ordering, so check the result after reconnection. Apply updates the day view, summary, detailed map, budget where applicable, PDF/calendar and family sync. The schematic and detailed map show three coloured planning loops. Detailed-map lines connect current approximate planning points, not roads; mutually exclusive choices are separate pins. Reconnect and reload all devices to update the app: older offline versions still show the previous plan and may not interpret newer change events. Existing edits to old index-based stops are either retained on the same anchor or shown as recovered previous-plan stops for review; they are never reassigned to an unrelated new stop.

For hosted AI, configure a server-only `GEMINI_API_KEY` or `GOOGLE_GENERATIVE_AI_API_KEY`; optional `GROQ_API_KEY` and `XAI_API_KEY` are tried if Gemini is unavailable. The ordered Gemini models are `gemini-4-hydrogen`, `gemini-3.8-flash`, then `gemini-3.5-flash-lite`; an optional `GEMINI_MODEL` is tried afterward. Model access, free-tier eligibility, limits and pricing depend on the provider account and can change. No provider is required for the local guide. **Joining a family room is not required for hosted AI.** Profiles are local display labels, not authentication, so anyone who reaches this public endpoint can incur provider usage within its limits. Set provider-side spending caps and consider a network-edge WAF.

The provider receives the question, up to ten recent messages, all 23 dated day summaries, and bounded current stops, shareable stop notes, shared day notes and expenses. Very large histories can be truncated, and the provider is told when this happens. Device-only profile notes, the private home address and the room key are not sent. Do not enter secrets or private notes. Provider keys stay on the server and never appear in a URL. The server logs HTTP statuses and recognized structured error reasons, not raw errors or keys; users see helpful failure categories. Provider responses and function arguments are untrusted; mutations require review. Gemini calls are one-shot proposals: the app does not send function responses or fabricate call IDs or thought signatures.

## Privacy and storage

- The repository and default itinerary are public. Mom’s device-only notes, Dad’s manual fuel-price notes, and the optional exact family-home and Sydney Airbnb addresses are stored only in the current browser, excluded from QR, cloud updates, Aggu, PDF/calendar exports and Maps links. The address links open only the suburb or city. Local storage is not encrypted; anyone using that browser can switch profiles and see these notes or addresses.
- Notes, itinerary changes, pings, roster/status changes, expenses and shared checklist ticks are stored locally and may be shared via QR or the family room. Document checklist ticks and device preferences remain local. Do not put addresses, passport details, medical documents or other secrets in shareable updates.
- Clearing site data deletes local history, saved maps, preferences and the private address. A blocked/full storage warning means changes may not persist. Preserve unsynced updates on a trusted phone before clearing data. Preview and production URLs have separate storage.
- Online place lookup sends entered place names to Photon/OpenStreetMap and Wikipedia. Nearby searches send a rounded search area to [Private.coffee Overpass](https://overpass.private.coffee/) and, if needed, [Photon](https://photon.komoot.io/); the browser rounds current location before it leaves the device. A name/brand filter is applied by the app, not sent to these providers. Both are best-effort public services, without an availability guarantee; Photon may throttle extensive usage. See the linked providers’ terms and privacy information. Weather uses Open-Meteo; daily indicative exchange rates use the community [exchange-api](https://github.com/fawazahmed0/exchange-api) via jsDelivr or its Cloudflare Pages mirror. The map proxy requests OpenFreeMap resources; Maps links open Google Maps. These services have their own policies and availability.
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
CHROMIUM_PATH="$(command -v chromium)" npm run test:browser:upgrade
# For a server on another port, also set BASE_URL=http://127.0.0.1:PORT
```

The browser smoke covers offline shell/upgrade, profiles, exports, QR, private-address isolation, map failure handling and local WebRTC text/voice. The upgrade smoke exercises profile views, local assistant commands, override, reviewed changes, core confirmation, Undo, spending, day notes and PDF on desktop/mobile using mocked external data; it is not a real-provider or physical-device test. The map test uses pinned provider style/sprite/glyph fixtures and **synthetic** vector tiles to exercise a download, cross-tab lock, both styles and offline reopening; it does not verify the live map provider. `npm run test:browser:cloud` runs a mocked two-browser sync/push test against a separate server built or started with `NEXT_PUBLIC_SUPABASE_URL=https://stub.example` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_test` (use `BASE_URL` to select that server). Use an isolated `NEXT_DIST_DIR`, such as `.arena/next-cloud-test`, if another Next server/build is running.

`tests/production-smoke.mjs` is a separate **opt-in, real-service** check for the production origins named in the script. Run it only in a trusted environment with the production environment variables already available: `TRIP_VERIFY_LIVE=1 TRIP_VERIFY_BROWSER=1 node tests/production-smoke.mjs`. It checks real key isolation, two-client sync, rate-limit concurrency, FX and vector-map resources; with the browser flag it also tests browser reconciliation, a PDF download and map rendering. It creates two uniquely named, hidden test-note events and prints their IDs: after the test browsers have closed, an administrator must delete **only those exact test rows** from `aus_trip_itinerary`. It is not a physical-device or push-delivery test. When `CHROMIUM_PATH` is absent, the browser check downloads a pinned serverless Chromium package to a temporary directory with installation scripts disabled; server-only credentials are removed from the child environment first. Do not put production secrets in command-line arguments or logs.

`TRIP_VERIFY_LIVE=1 node tests/production-readonly-smoke.mjs` checks the deployed room probe/read, wrong-key isolation, hosted assistant and fuel radar **without writing events**. Add `TRIP_REQUIRE_HOSTED_AI=1` to require a hosted-provider response. The room portion requires a provisioned `FAMILY_ROOM_KEY`; neither room history nor provider replies are printed. `TRIP_VERIFY_LIVE=1 CHROMIUM_PATH=/path/to/chromium node tests/production-aggu-browser.mjs` checks the production Gemini date answer, personalized refusal and override in a fresh browser without a family-room key; room and push requests are blocked. These read-only checks do not test shared writes or real-device reconciliation.

`TRIP_VERIFY_LIVE=1 node tests/production-upgrade-smoke.mjs` separately checks the deployed assistant and radar endpoints and writes two hidden change/undo events for a nonexistent stop. It also prints the exact IDs to delete from `aus_trip_itinerary` after the check. This is a live test of the real room, not a physical-device, hosted-AI or live-price test.

## Family room: administrator setup

A strong **random 256-bit family key** is the capability: anyone holding it can read and edit the room. There are no individual accounts or per-person revocation, and shared contents are **not end-to-end encrypted**. Give the key only to trusted family through a private channel; never put it in a URL, source control or public issue. The independent server secret must never be given to a client.

1. Generate two distinct 32-byte random hexadecimal strings: a family key and a server secret. Generate a fresh P-256 VAPID pair with `npx web-push generate-vapid-keys`. Securely retain the family key for the three phones; keep the server secret and VAPID private key private. Compute the SHA-256 UTF-8 fingerprints of each hexadecimal string locally.
2. After checking for name collisions and obtaining project permission, apply `supabase/aus_trip_schema.sql` and then `supabase/aus_trip_aggu_sliding_limit.sql` as an administrator. They create six `aus_trip_*` family tables, three private `aus_trip_*` rate/config tables and their policies, functions and constraints. Only the six family tables are added to the existing `supabase_realtime` publication; no existing tables or Auth settings are changed. Existing installations need only the new Aggu limiter file for this upgrade. An installation with the old singleton index can use `supabase/aus_trip_allow_admin_rooms.sql` to permit another administrator-provisioned marker without removing the original room. Public callers still cannot create markers. `supabase/migrations/202612060001_long_way_private_sync.sql` belongs to a superseded dedicated-project design; do not apply it to the shared project.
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

4. In `supabase/aus_trip_itinerary_seed.sql`, replace `REPLACE_WITH_FAMILY_KEY_SHA256` with the intended room's setup fingerprint, then apply it in the same project. It inserts or refreshes 23 **complete public baseline days** only beneath that administrator-provisioned marker. Existing rows are updated only if their kind is `base_day`; markers and family events are never overwritten. Repeat for another room only when explicitly intended. `supabase/aus_trip_itinerary_refresh_v2.sql` is the administrator-only Phase 1 refresh for all existing markers; inspect and authorise its scope before applying it. Regenerate both files with `npx tsx scripts/generate-trip-seed.ts` when deliberately changing the bundled plan. The UI and PDF use the bundled baseline plus shared edit events; seed rows are not sent as editable events and do not create duplicate stops. Keep the seed and bundled data in sync.
5. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `TRIP_SERVER_SECRET`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on **this app's project only**, then rebuild/redeploy. `TRIP_SERVER_SECRET` is server-only; never prefix it with `NEXT_PUBLIC_`. The API verifies a submitted family key against an administrator-created marker through key-scoped Supabase RLS, which also requires the independent server secret. Public PostgREST requests with the family key alone cannot bypass the API. The app does not need a Supabase service-role key or the family key stored in Vercel; `FAMILY_ROOM_KEY` is only used by the opt-in live smoke scripts. Granting production secrets to Preview builds gives those builds access to production resources: restrict who can deploy trusted branches or use separate isolated credentials and data.
6. Each family member joins with the **family key**, which uploads that browser's existing shareable history. Separately provisioned keys represent separate rooms; events are not copied between them. Room storage is capped at 1,000 rows per event table (including baseline and marker) and 50 push subscriptions. An administrator must migrate the room if its key is lost/exposed; individual holders cannot be revoked. A VAPID rotation requires each device to opt in to push again.
7. Test real PostgREST isolation, two-device reconciliation, Realtime Broadcast/polling and push on the intended devices. The published tables' RLS requires headers that Realtime Postgres Changes cannot provide. The app therefore uses a secret-derived Broadcast topic for **content-free** wake-up hints, and its key-checked API for all actual data; polling is the fallback. A disconnected device can leave an expired push subscription behind.

The local event store is bound to the first room it joins to avoid accidentally uploading one family's history to another. To change rooms, preserve unsynced updates on a trusted device, close **all** app tabs and clear site data before reopening. This also deletes the private address and local history; importing old history into another room shares it with that room.

## Deployment safeguards

Deploy the Next.js app over HTTPS. APIs use server-secret-authorised PostgreSQL limits with per-client and global caps shared between instances. Aggu has a separate **sliding 60-second window** (12 per client, 30 globally), isolated from nearby search; the other routes use fixed windows. Client IPs are HMACed before storage; Vercel's overwritten `x-vercel-forwarded-for` is trusted only on Vercel. Outside Vercel all clients share a bucket rather than trusting arbitrary forwarded headers. Photon fallback and enrichment share a global limit of one request per 1.2-second fixed window, not a strict inter-request delay. The Aggu limiter stores at most 30 admitted timestamps, prunes expired entries on the next request and cannot be read or mutated directly by public roles. A per-instance limit is an additional safeguard, **not** a distributed boundary. If PostgreSQL or the limiter is missing/unavailable in production, APIs fail closed with 503; local development without server configuration uses a per-process fallback only. These controls reduce abuse but do not replace provider spending caps or a network-edge WAF during a large distributed attack.

The map proxy also restricts upstream hosts, resource formats and the trip corridor. Each user-initiated download is bounded by the client workflow; a hostile caller is controlled by the distributed/global request limits, not by the client limits. The service worker and its precache version live in `public/sw.js`; bump and retest the shell whenever published assets change.

Real iOS/Android camera, hotspot, offline-map, calendar and push behaviour still requires hands-on testing. Do not describe mocked or PGlite tests as live-service verification.
