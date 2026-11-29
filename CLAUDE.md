# Bloom

Notes for Claude sessions working in this repo.

## PWA identity rules (shared origin)

This app shares `https://robertwalterj.github.io/` with all of Robert's other apps, so browser storage and Chrome install records are shared. Full rules: `PWA-IDENTITY-RULES.md` in `GPA Work - Claude Cowork\PWA Repos\`.

- Manifest `id` is unique and never the origin root: use `/<repo>/`. `scope` and `start_url` stay in this app's own folder, with no `#fragment`.
- Every cache, localStorage key and IndexedDB name carries this app's prefix.
- The service worker `activate` step deletes only caches with this app's prefix (beware overlapping prefixes). Never call global `caches.match()`; use `caches.open(OWN).then(c => c.match(req))`.
- Never serve `manifest.webmanifest` cache-first. Bump the cache name when the shell changes.
- Never edit a generated `docs/` by hand: fix the source and rebuild.
- Changing the id or scope makes Chrome treat this as a new app: tell Robert to uninstall and reinstall.
- If Chrome says "already installed" when it is not, add an in-page Install button (`beforeinstallprompt`) before anything drastic. Never suggest clearing site data for the whole origin without warning, because it resets every app's saved progress.

## Design

`DESIGN.md` is binding (tokens, type, components, copy voice, the section 7 duotone amendment and the mug illustration in section 8). Read it before touching any UI. In short: two tones (cream and ink, inverted in dark) plus one signal red used rarely; flavour families and bag identities are 1-bit patterns (`.pat .pN` in `ui.js`), always with a text label; bag photos are Atkinson-dithered masks stored in the photo record (`dither`, `ditherFull`) and shown in fixed print tones; radius is 4 px; Doto (never below 32 px, always `ROND` 100), Space Grotesk and Space Mono are self-hosted in `fonts/` and precached by `sw.js` (shell cache `bloom-shell-v4`, no Google Fonts).

## Architecture

- Vanilla HTML/CSS/JS, no build, no deps. Classic scripts load in order: kb, db, vendor/qrcode, sync, calc, insights, ui, rate, explore, app, sync-ui, all attached to `window.Bloom`.
- `js/kb.js` is the knowledge base (`window.KB`), written separately; the app reads it defensively.
- `db.js` wraps IndexedDB `bloom-notebook` (beans, brews, photos) and localStorage `bloom:*`; `calc.js` is dose, recipes and grind maths; `insights.js` is analytics, diagnosis and the roaster note.
- `ui.js` has the safe `html` template tag, icons, sheets (one history entry each), lazy dithered photos, pattern identity, and the instruments (detent scale, rings, dot meters, dot-plot charts, the mug); `rate.js` has the timer, rating sheet with the extraction-map diagnosis, and the bag form; `explore.js` has Insights and Learn; `app.js` has state, router, the Brew dial and the other screens. Brew restores the last-used bag, method, volume and strength from `bloom:last`; there is no welcome screen.
- The owner times brews on his own scale: Brew's primary action is "Log this brew" (times typed into the rating sheet, `TIMES FROM YOUR SCALE`), and the in-app timer is the secondary fallback. The `timeOnScale` setting (default on, synced) flips that emphasis.
- Beans are usually ground at the café, so the bag's `shopGrind` is the primary grind record; the home grinder path is optional in Settings.
- Optional sync: `js/sync.js` talks to the Cloudflare Worker in `worker/` (contract in `worker/README.md`). `db.js` (IndexedDB v2) keeps an `outbox` store of changes and delete tombstones, written only while connected and never for `sample:true` data; pulled records are written with `{ silent: true }` so they are not re-queued. Last write wins on `updatedAt`; theme stays per device. `js/sync-ui.js` is the Settings SYNC section, the QR link sheet and the `#/link?u=&k=` route (the key lives in the hash and is stripped on arrival). Photo bytes sync as the stored JPEG; pulled photos are placeholders fetched lazily by `ui.lazy`.
