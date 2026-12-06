# The Long Way

An offline-first family guide for the Brisbane–Sydney road trip, **14 December 2026 to 5 January 2027**. The Next.js PWA includes the 23-day plan, route overview, local notes and expenses, family pings, photo credits, PDF and calendar exports, offline QR exchange, and an optional private cloud room.

## Use it on the road

1. Open the HTTPS app on **each phone while online**. Install it from the browser menu (on iPhone: Share → Add to Home Screen).
2. Open the connection-status button and wait for **Guide saved offline**. Leave the app open until that message appears. Try airplane mode and reopen it before leaving Wi-Fi.
3. The itinerary, bundled photos, schematic route, saved changes, PDF and calendar exports work offline. The live map and directions, weather, currency conversion, nearby search, place lookup, email sign-in and cloud sync require internet. Previously opened Wikimedia thumbnails may be cached, but are not guaranteed offline.
4. Calendar exports are all-day events with a suggested alert 12 hours beforehand. Calendar applications and device settings control whether alerts actually fire. The in-app chime only runs while the app remains open.

**Offline QR:** open connection settings → Offline QR on both phones, scan every page, then reverse the direction. Large updates can be split into several parts; keep the receiving dialog open until all parts are scanned. Codes are not authenticated or encrypted, so exchange only with people you trust. Scanning many pages may take time.

**Local hotspot:** connect both devices to the same Wi-Fi or personal hotspot and exchange the WebRTC offer and answer. Local text and short voice notes are session-only; no signalling server is used. Hotspot isolation, device/browser policies, microphone permissions, and differences between iOS and Android can prevent a connection. Test the actual phones beforehand. This is not Bluetooth, a mesh network, or a substitute for emergency communications.

## Privacy and storage

- This is a public code repository and the default itinerary is public. The exact home address is intentionally absent. The optional address field under **Our family** is stored only in that browser's local storage and is excluded from QR, cloud and exported itinerary data. It is not encrypted; anyone with access to that browser profile can read it.
- Notes, added stops, family edits, pings and expenses are stored locally in IndexedDB, with localStorage fallback. They are shared only when a user exchanges QR codes or connects a cloud room. Same-origin tabs in the same browser can share saved updates. Avoid entering sensitive data into a shareable update.
- Browser storage can be cleared, evicted or blocked, especially in private browsing. Clearing site data removes local edits and the private address. If a save warning appears, keep the tab open and share the updates to a trusted phone before closing it. The master PDF is an itinerary, **not a backup of family pings or expenses**.
- Online place lookup sends the entered place name to OpenStreetMap Nominatim and Wikipedia; nearby searches send the selected itinerary coordinates to Overpass/OpenStreetMap, with a bounded Nominatim restaurant search as a fallback. Weather coordinates go to Open-Meteo; exchange rates come from Frankfurter. Map links open Google Maps, and live tiles use OpenStreetMap. These services have their own policies and availability.
- Trip details, access, fees, park alerts and holiday hours change. Check the linked official sources and bookings shortly before travel. Images are labelled by their actual or illustrative subject; credits and source links are in the field guide.

## Run locally

Use Node.js 22 and npm:

```sh
npm ci
npm run dev
```

Open the shown URL. Cloud sync is optional and is disabled unless the two public Supabase variables in `.env.example` are provided. A production build is:

```sh
npm run typecheck
npm test
npm run build
npm run start
```

`npm test` includes an isolated PostgreSQL/RLS test using PGlite; it does not stand in for testing a real Supabase deployment. For the optional two-context browser smoke test, start the production server first, then point to an installed Chromium:

```sh
CHROMIUM_PATH="$(command -v chromium)" npm run test:browser
# Optional for a different running server: BASE_URL=https://your-app.example
```

The smoke test uses separate browser contexts and mocked online providers; it checks the offline shell, edits, same-browser tabs, QR encoding/decoding, private-address isolation, exports, map failure handling and local WebRTC text/voice. Real-device camera, hotspot and operating-system behaviour still need a hands-on test.

## Optional private cloud room

The hosted Supabase backend is **not configured by default**. To enable it without touching unrelated projects:

1. Provision a dedicated Supabase project. Apply `supabase/migrations/202612060001_long_way_private_sync.sql` in that project's SQL editor or migration workflow. It sets up Auth-backed membership, row-level security, immutable room events and Realtime publication.
2. Enable email authentication. Set the Supabase Auth site URL and allowed redirects to the app's actual HTTPS origin; configure an appropriate email provider and delivery limits for the family. Test magic links on the intended domains and devices.
3. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to that project's **publishable** URL/key. These values are deliberately public in browser code. Never put a service-role or secret key in the app. Rebuild after changing `NEXT_PUBLIC_*` variables.
4. In connection settings → Online sync, sign in, create a room, and share its invitation code privately. Other members sign in with their own emails and join using that code. Joining uploads the phone's existing shareable history to the room. The owner can replace a lost or exposed invitation; the old code stops working, but existing members retain access.

Cloud event contents are stored in the Supabase database; they are **not end-to-end encrypted**. Row-level security restricts reads and inserts to authenticated room members, but anyone who obtains a working invitation can join. Disconnecting or signing out does not revoke server membership. Removing a member requires an administrator to manage the dedicated project.

To prevent one room's local history from silently being uploaded to a different room, a browser profile is bound to its first room. Reconnect to that room, or use a separate browser profile for another group. To reset the binding, first preserve unsynced updates on a trusted phone, close **all** app tabs, and clear all site data before reopening; this also deletes the private address and local history. Bringing old updates into a new room will share those updates with that room. Local storage errors or conflicting bindings disable cloud sync rather than guessing.

The SQL policies have been exercised in an isolated PostgreSQL test, but real Supabase Auth, Realtime, delivery, recovery and cross-device synchronization must be integration-tested in the provisioned project before relying on them.

## Deployment

Deploy as a Next.js app on an HTTPS-capable host such as a dedicated Vercel project. Use the repository root and the default `npm ci` / `npm run build` commands. If enabling cloud sync, configure the two public Supabase variables in that project and redeploy; update Supabase's allowed auth redirects for the final production origin. Preview URLs and the production URL are separate browser origins and therefore do **not** share local storage or offline caches.

The service worker version and its precache list live in `public/sw.js`; bump the version and retest offline behaviour when changing the shell or bundled assets. No unrelated Vercel or Supabase project needs to be modified.
