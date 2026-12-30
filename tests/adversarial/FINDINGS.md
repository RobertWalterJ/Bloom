# Bloom adversarial findings

Tested against the working tree with local Chromium (400 x 860) and a local `wrangler dev` worker. Nothing touched the live server. App code was not changed. Run `node tests/adversarial/run.js`; a FAIL means the problem is still present. "Test:" gives a name fragment you can pass to the runner.

Confirmed: 2 critical, 10 high, 15 medium, 5 low. Suspected: 3.

## Status after the safety pass (v16, not yet committed or deployed)

- Fixed: C1, C2, H1, H2, H3, H4, H5, H6, H7, H8, H9, H10, M7, M11, M12, M14, M15, L5.
- Partly: M1 (the dialog now says the notebook is uploaded; no extra warning for an unfamiliar host). M5 (numbers must be finite, but ranges are not checked). L3 (long names are capped at 200 characters but an unbroken one still widens the page).
- Open, for Pass 1: M2, M3, M4, M6, M8, M9, M10, M13, L1, L2, L4.
- Suspected D1 query limit: handled in code (not verified against the live worker or current Cloudflare docs). Slow clock and mixed-versions suspicions: open (the service worker now revalidates, which narrows the second).
- Fixes to H5 (server side), L5 and the D1 limit take effect only after the worker is redeployed.
- The descriptions below are as found; line numbers predate the fixes.

## Critical

### C1. Script injection through a photo id
- Area: XSS, import and sync. Confirmed.
- Reproduce: import a file whose bag has `photoIds: ['"><img src=x onerror="...">']` and a `photos` entry with the same id and any valid image; open Shelf. The same happens with a bag record pushed to the sync server.
- Observed: the handler runs in the app origin, which can read the sync key and the storage of every app on `robertwalterj.github.io`. Expected: inert text.
- Code: `js/app.js:109` and `:441` (`raw('data-photo="' + ph + '"...')`); ids are not validated at `js/db.js:239-254` or `js/sync.js` `applyChange`.
- Test: `through a photo id`, `through photoIds`

### C2. One malformed record bricks the app
- Area: import, sync, boot. Confirmed for `bagNotes`, `tasted` or `issues` as a string.
- Reproduce: import a file (or sync a record) with `bagNotes: "a, b"`; reload.
- Observed: `bagNotes` and `tasted` leave every screen on "Bloom needs browser storage... (not private) window" for good, Settings included, so there is no export or erase. `issues` breaks the Brew screen. Expected: the file is refused or the field repaired.
- Code: `js/db.js:229-233` (validation checks only ids, name, method); `js/app.js:79-98` (migrations assume arrays); `js/app.js:787` (any load error is reported as a storage problem).
- Test: `as a string`, `malformed record from the server`

## High

### H1. A second device erases a rating
- Confirmed with two browser contexts.
- Reproduce: device A has a pending brew more than 24 h old; link B; rate it 4.5 on A and sync; reload B.
- Observed: B's boot marks its stale copy NOT RATED with `updatedAt = now`, which wins; A's rating and comment are replaced. Expected: the rating survives.
- Code: `js/app.js:210-211` (`expirePending` saves through `db.put`), `js/db.js:59`; it runs before the first pull.
- Test: `stale pending brew`

### H2. One refused record stops all sync permanently
- Confirmed: imported id `bag one.v2`, or a 300k-character note.
- Observed: the worker answers 400 for the whole batch, the outbox never drains, and no later change is ever uploaded. Expected: the bad record is skipped and reported.
- Code: `js/sync.js:105-116`; `worker/src/index.js:88-103`. The client does not apply the worker's id and size limits.
- Test: `does not block all sync`

### H3. Non-Latin backlog exceeds the body limit
- Confirmed: 300 bags with 3,500 Japanese characters of notes each.
- Observed: "body too large" on every retry. Expected: split into smaller batches.
- Code: `js/sync.js:9` and `:115` count characters; `worker/src/index.js:6` counts bytes.
- Test: `non-Latin`

### H4. A bad link destroys the existing sync key
- Confirmed.
- Reproduce: while linked, open `#/link?u=<other server>&k=<any 43 characters>`, tap Link, and have that server answer 401.
- Observed: the old key and outbox are deleted. The key is never shown as text, so a single-device owner must reset the claim in the D1 console. Expected: the old connection is restored.
- Code: `js/sync.js:213-217` overwrites first; `:197-200` then disconnects.
- Test: `link that fails`

### H5. A future timestamp can never be corrected
- Confirmed on the worker and through import.
- Observed: a record with `updatedAt` 9e15 (bad clock, crafted file) rejects every later edit and delete, and pulls revert local edits. Expected: clamp to server time plus a small skew.
- Code: `worker/src/index.js:93`; `js/db.js:59` (`keep` trusts the file).
- Test: `future`

### H6. Erase everything fails with a second tab open
- Confirmed.
- Observed: `deleteDatabase` is blocked, the code treats that as success, wipes localStorage (including the sync key) and reloads into a hung app; the data is still there. Expected: the other tab closes its connection, or the user is told.
- Code: `js/db.js:119-125`; no `onversionchange` handler at `js/db.js:21-30`.
- Test: `second tab is open`

### H7. Removing sample data orphans real cups
- Confirmed: Try sample data, Brewing now, Remove sample data.
- Observed: the real cup points at a deleted bag and keeps no bag name. Expected: keep the bag, or stamp `beanName`.
- Code: `js/app.js:709`.
- Test: `orphan`

### H8. Export then import loses all settings
- Confirmed.
- Observed: roasters, grinders, ratio and temperature defaults and volume mode are exported but never restored. Expected: full round trip. (`bloom:stdrecipe`, `bloom:palateoff` and theme are not exported either.)
- Code: `js/db.js:223` writes `settings`; `js/db.js:234-258` ignores it.
- Test: `gives back the settings`

### H9. History does not return after storage is cleared if a cup is logged first
- Confirmed by clearing IndexedDB, keeping localStorage, logging one cup, then syncing.
- Observed: the old cursor is used, so earlier bags and cups never come back on their own. "Restore everything from server" does recover them. Expected: detect the new database (for example a marker stored inside it).
- Code: `js/sync.js:146-149`.
- Test: `one offline brew`

### H10. Script injection through a non-numeric rating
- Confirmed (crafted file; needs two rated cups and a visit to the bag page).
- Observed: `rating` is written unescaped into an SVG `<title>`. Expected: escaped, and non-numbers refused.
- Code: `js/ui.js:281`; `js/insights.js:15` treats any non-null as rated.
- Test: `non-numeric rating`

## Medium

| # | Finding (all confirmed) | Reproduce, observed vs expected | Code | Test |
|---|---|---|---|---|
| M1 | A link to a hostile server uploads the whole notebook | One tap on "Link this device". The dialog names the host and says "kept and merged", not that everything is uploaded. Expected: say so, and warn on an unfamiliar host | `js/sync-ui.js:93`, `js/sync.js:213` | `will be uploaded` |
| M2 | Anyone can claim an unclaimed server, including from another website | `POST /claim` with `Origin: https://evil.example` returns 200. The public app pre-fills the owner's worker URL. Expected: refuse foreign origins, ideally require a setup secret | `worker/src/index.js:224`, `js/sync-ui.js:28` | `cannot claim` |
| M3 | Temperature advice can point the wrong way | Set 100 C, sour cup: "Drop the water to 98 C". Set 80 C, bitter cup: "Raise the water to 85 C". Expected: never move against the taste | `js/calc.js:333` | `told to use` |
| M4 | The Settings temperature is ignored for any bag with a roast level | Set 88 C, light roast: Brew shows 96 C. Expected: the setting, or an offset from it (ratio is offset) | `js/calc.js:82-86` | `Settings temperature` |
| M5 | No range checks on numbers | Settings temperature 500 shows "500 °C" on Brew; the edit sheet saves dose -5, water 1e308, temperature 900 | `js/app.js:770`, `js/rate.js:182` | `input` |
| M6 | A failed photo save is silent | Force `QuotaExceededError` on the photo put, tap Save bag: no message, unhandled rejection. Brewing now and Rate have no handling either (by reading) | `js/app.js:26-27`, `js/rate.js` save handler | `quota` |
| M7 | One corrupt photo aborts the import, leaving part written | A good and a zero-content JPEG: no bags or cups imported, one orphan photo stored | `js/db.js:239-244` | `corrupt photo` |
| M8 | Photos are lost if a no-photo export is imported first | Then importing the full export says unchanged; the photo is stored but not attached | `js/db.js:251-254` | `re-attaches` |
| M9 | Photos are re-compressed on every import | Bytes differ after export, erase, import; quality degrades each cycle | `js/db.js:242` | `photo bytes` |
| M10 | CSV formula injection | A bag named `=HYPERLINK(...)` is exported as a live formula. A lone carriage return is also not quoted (by reading) | `js/app.js:682` | `CSV` |
| M11 | An import file can make the app request any URL | `photos[].data = "https://..."` is fetched. Expected: only `data:` | `js/db.js:241` | `arbitrary URL` |
| M12 | The sync key is written to Cache Storage | Open the link with the service worker active: the cache entry URL contains `#/link?...&k=`. It survives Disconnect and Erase, and the cache is visible to every app on the origin | `sw.js:20` | `Cache Storage` |
| M13 | A sample bag you edit stays "sample" | Rename a sample bag: it is never synced and is deleted by Remove sample data | `js/rate.js` bag save, `js/app.js:26` | `no longer treated` |
| M14 | An unknown method crashes the cup | Import a brew with `method: "espresso"`, tap it in the Journal: `Cannot read properties of undefined (reading 'label')` | `js/rate.js:11`, `js/db.js:232` | `unknown method` |
| M15 | Full localStorage during Connect loses the key | With the `bloom:sync` write failing, the server is claimed and the key is discarded (simulated quota) | `js/sync.js:208-210`, `js/db.js:11` | `lose the key` |

## Low

| # | Finding (all confirmed) | Detail | Code | Test |
|---|---|---|---|---|
| L1 | Odd addresses throw or print objects | `#/bean/%` throws "URI malformed"; `#/constructor` shows `[object Object]`; `#/__proto__` throws | `js/app.js:727-738` | `malformed addresses` |
| L2 | Future roast date and negative weight are accepted | "-26300 DAYS" on Shelf, bag page and Brew | `js/calc.js:28`, `js/rate.js` bag save | `negative age` |
| L3 | A very long unbroken name breaks layout | 10,000 characters: page 80,700 px wide on Brew | `css/app.css`; no `maxlength` | `widen` |
| L4 | Two tabs overwrite each other | Edit different fields of one bag in two tabs: the second save discards the first. Sync has the same whole-record rule | `js/app.js:26-31` | `two tabs` |
| L5 | Photos served without `nosniff` | Upload only checks the first bytes | `worker/src/index.js:191` | `nosniff` |

## Suspected (not reproduced)

- **D1 free plan query limit (would be high).** Cloudflare documents 50 D1 queries per invocation on the free plan. A sync batch uses up to 2 per change plus 1, and the client sends up to 500 changes (`worker/src/index.js:118-132`, `js/sync.js:9`). If batched statements count, a backlog above about 24 changes fails in production only. Check on the real worker.
- **Silent loss on a slow clock.** A change older than the server copy is ignored, but the push asks for no results and drops it from the outbox, so the two sides stay different (`js/sync.js:107-109`).
- **Mixed versions after a deploy.** `swr` refreshes shell files one at a time into the current cache, so one load can pair old and new scripts unless every change also bumps `SHELL` (`sw.js:18-22`).

## Held up under attack

Text escaping on all tested screens and sheets; schedule totals, pour amounts and bloom bounds (100 to 1000 ml, ratios 13 to 19); prototype pollution; malformed JSON; auth on every private route; CORS; simultaneous claims; tombstones; body, batch and type validation; deletes across devices; the key only going to the configured server; offline start; blocked IndexedDB or localStorage; storage name prefixes and cache deletion scope; 200 bags and 700 cups; large photos.

## Not tested

The live worker and Cloudflare limits; a real Android phone (camera, EXIF rotation, share sheet, install, eviction); a service worker update mid-session; timing analysis of the key comparison (the hashes are compared in constant time by reading); Chrome history retention of link addresses.
