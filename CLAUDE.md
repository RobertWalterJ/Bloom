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

`DESIGN.md` is binding (tokens, type, components, copy voice, the section 7 duotone amendment and the mug illustration in section 8). Read it before touching any UI. In short: two tones (cream and ink, inverted in dark) plus one signal red used rarely; flavour families and bag identities are 1-bit patterns (`.pat .pN` in `ui.js`), always with a text label; bag photos are Atkinson-dithered masks stored in the photo record (`dither`, `ditherFull`) and shown in fixed print tones; radius is 4 px; Doto (never below 32 px, always `ROND` 100), Space Grotesk and Space Mono are self-hosted in `fonts/` and precached by `sw.js` (shell cache `bloom-shell-v10`, no Google Fonts).

## Core loop (owner's priority)

Keep this primary; everything else is optionality that must not crowd the Brew screen. He mostly brews pour over and times on his own scale.
- Brew is: pick the bag, set the cup (`CUP 300 ML`, minus/plus/typed, quick chips), read the answer at once: the DOSE in grams (hero), water, ratio chip (opens the strength sheet) and the pour schedule table (`calc.schedule`: Bloom, Pour 2, Pour 3 with amount, running scale total and wait). Dose, the whole table and the action bar must fit at 400 x 860 with no scrolling.
- Method and brewer sit in a small `POUR OVER · V60` chip that opens a sheet (pour over is the default; steeped methods adapt the table). The in-app timer is only a small link under the primary `Brewing now` button (`timeOnScale` setting shows or hides it).
- `Brewing now` saves a pending brew (`pending: true`, no rating) through `db` and shows a calm brewing state. Coming back (app open or tab visible) after 3 minutes or more opens the quick follow-up sheet once (`rate.openQuick`: score, time, bag notes, six issue chips plus More, one line; Save, More detail, I don't remember, Discard). Dismissing leaves a banner on Brew and a PENDING row in the Journal; after 24 hours an unanswered brew becomes NOT RATED. Dismiss flags live in `bloom:pdismiss`.
- Unrated brews count as cups but never feed rating stats (`insights.rated`).

## Architecture

- Vanilla HTML/CSS/JS, no build, no deps. Classic scripts load in order: kb, db, sound, vendor/qrcode, sync, calc, insights, ui, rate, explore, globe-data, globe, app, sync-ui, all attached to `window.Bloom`.
- `js/kb.js` is the knowledge base (`window.KB`), written separately; the app reads it defensively.
- `db.js` wraps IndexedDB `bloom-notebook` (beans, brews, photos) and localStorage `bloom:*`; `calc.js` is dose, recipes and grind maths; `insights.js` is analytics, diagnosis and the roaster note.
- `ui.js` has the safe `html` template tag, icons, sheets (one history entry each), lazy dithered photos, pattern identity, and the instruments (detent scale, rings, dot meters, dot-plot charts, the mug); `rate.js` has the timer, rating sheet with the extraction-map diagnosis, and the bag form; `explore.js` has Insights and Learn; `app.js` has state, router, the Brew screen and the other screens. Brew restores the last-used bag, method, volume and strength from `bloom:last`; there is no welcome screen.
- Beans are usually ground at the café, so the bag's `shopGrind` is the primary grind record; the home grinder path is optional in Settings.
- Optional sync: `js/sync.js` talks to the Cloudflare Worker in `worker/` (contract in `worker/README.md`). `db.js` (IndexedDB v2) keeps an `outbox` store of changes and delete tombstones, written only while connected and never for `sample:true` data; pulled records are written with `{ silent: true }` so they are not re-queued. Last write wins on `updatedAt`; theme stays per device. `js/sync-ui.js` is the Settings SYNC section, the QR link sheet and the `#/link?u=&k=` route (the key lives in the hash and is stripped on arrival). Photo bytes sync as the stored JPEG; pulled photos are placeholders fetched lazily by `ui.lazy`.
- Install: one implementation in `app.js` (`beforeinstallprompt` is kept, `appinstalled` and standalone display mode hide it). A top-bar INSTALL button and a first row in Settings both fire `data-act="install"`; with no saved event it opens a sheet of Chrome menu steps.
- Deleting is immediate with `ui.undoToast` (6 s): `A.removeBrew/restoreBrew` and `A.removeBean/restoreBean` take a snapshot, delete through `db` (tombstones) and re-put on Undo. Deleting a bag but keeping its cups stamps `beanName` on those brews so the journal still names the bag. Journal rows swipe left to reveal Delete (`.swr`).
- A bag leaves the shelf as `status: 'finished' | 'tossed'` with `endedAt` and optional `endNote` (old finished bags may lack `endedAt`; show no date then). `active()` and `off()` in `app.js` are the filters; long-press (500 ms, `data-lp`) on a tile or off-shelf row opens the quick action sheet; Insights prints the tossed sentence only with two or more tossed bags (`insights.tossLine`).
- Learn's ORIGIN ATLAS: `js/globe.js` draws a dot-matrix orthographic globe on a canvas from `js/globe-data.js`, which is generated by `scripts/build-globe.mjs` (world-atlas land-110m, packed bits, plus a hand-checked coffee-region point per `KB.origins` country; rerun it if origins are added, and keep its `scripts/node_modules` out of git). The chip list under the globe is the accessible path; `openOrigin` in `explore.js` is the shared origin card sheet.

- Sound: `js/sound.js` (`Bloom.sound`) synthesizes every sound with Web Audio (D major pentatonic, one chain: bus, dry plus short reverb, compressor, master), unlocks on the first trusted gesture and never throws; call `Bloom.sound.play(name, arg)` for semantic events, while one capture click listener gives generic taps and maps `data-act`/chips to sounds (mark a control `data-quiet` when its own sound plays elsewhere). Mode (`full`/`simple`/`off`) and volume (5 steps) are per device in `bloom:sound`, not synced; the room tone runs only in full mode while the in-app timer runs or Keep screen on is active (`sound.hold`).
- Settings SOUND row (`Bloom.sound.section()`, with a collapsible Sound lab) sits under Appearance in the top group; `Bloom.sound.onPlay` is the test hook and `Bloom.sound.render(name, arg, secs)` renders a sound offline to check levels.

## Blends, tab order, Settings (pour-over-first pass)

- Tab order is Brew, Journal, Shelf, Insights, Learn. Journal pins pending brews under `TO RATE`, rows lead with the score then bag and `18 g · 300 g · 3:15`; method filters and the method icon appear only when non-pour-over cups exist. Shelf sorts active bags by last brewed, tiles show days off roast and `~g left`, and OFF THE SHELF is a collapsed `details`. Insights defaults to scope `pourover` (a `POUR OVER` chip appears only when other methods have cups), leads with YOUR BEST POUR OVER (`insights.bestRecipe`) and THIS BAG, numbers its sections dynamically and hides sections with no data (one `locked` line at most).
- Settings top group: Sync, Install, Appearance, Sound, Default method. Everything else sits under a collapsed `MORE` (`#more-d`); open state lives in `A.ui.settings.more` so re-renders keep it.
- Blends: a bean may carry `blend: true` and `components: [{country, region, producer, station, process, varieties[], share?}]` (2 to 5). Top-level `country` (and `region`) stay a readable summary ("Ethiopia + Honduras") for old code and exports. Read origin data only through `Bloom.calc.origins(bean)` (components with shares normalised to 1; a single origin comes back as one entry), `isBlend`, `originText`. `calc.parseBlend` plus `migrateBlends()` in `app.js` turn a legacy bean whose country joins known `KB.origins` names with `+`, `/` or `&` into a blend once, saved through `db`. Insights leaderboards credit a cup to every component weighted by share (`INCL. BLENDS` note); `statsFor` reports `blendBags` and `blendCups`; discovery treats blend origins as tried. Tile identity is split diagonally between the first two components' patterns (`U.bagPatCls`, `.pat.bl`, `--pm2`).
