# Bloom acceptance audit

Suite: 150 checks, 145 passed, 5 failed after the v16 safety pass (was 139 and 11) (`node tests/e2e/run.js`). Chromium at 400 x 860; Brew fit and the screen sweeps run in light and dark, most other checks in light.

Status: works, partly, broken, untestable. Severity: high (loses data or hits the core loop), medium, low.

| Feature | Status | Evidence | Problem at | Severity |
|---|---|---|---|---|
| Brew fits without scrolling | works | 400 x 860 and 360 x 780, including a waiting rating with an adjusted line, and no bag | | |
| Amount controls, chips, clamps, restore | works | plus, minus, typed, 100 to 1000 | | |
| Ratio sheet | works | change, persist, reset | | |
| Method chip and sheet | partly | Steeped schedules work. On a profile that has never opened the sheet the chip reads `POUR OVER` without `· V60`, and brews are saved with an empty brewer | `js/app.js:228`, `js/app.js:137` (draft default `brewer: ''`) | low |
| In-app timer | works | Runs and opens the follow-up. Closing that sheet (X, swipe, back) discards the whole timed brew with no warning or Undo, since it is not saved yet | Fixed in v16: the timed brew is saved as pending at Finish; drafts keep what was typed | | 
| Brewing now, pending, 3 minute follow-up | works | mocked clock, on return and on reopen | | |
| Dismiss, banner, TO RATE | works | Works when closed directly. "More detail" then close leaves the brew pending and undismissed, so the quick sheet opens by itself again | Fixed in v16: closing the full sheet after "More detail" marks the cup dismissed | | 
| Save, half score, time formatting, slow hint, I don't remember, Discard and Undo, 24 h expiry | works | | | |
| Journal rows, swipe delete, edit, delete, back button, last bag | works | swipe driven by mouse pointer | | |
| Bloom rules and clamps, roast-age prior | works | hand values; never under 2.5 x | | |
| Schedule totals equal water | works | every 10 ml, 2 to 4 pours | | |
| Swirl removed in adjusted plans | partly | "none" plans are right. "gentle" plans print `swirl` after the last pour, while the timer has no swirl step and the advice says one swirl after the bloom only | `js/calc.js:175` | medium |
| Steeped methods, note splitting and canon mapping | works | | | |
| Bag form: single, blend, legacy migration, edit | works | | | |
| Photos and dither | works | gallery input; camera untestable | | |
| Finished, Tossed, back on shelf, long press, delete and Undo | works | | | |
| Shelf, escaping of user text | works | | | |
| Adaptive recipe, gassy, flat, dry, over 400 g, repeat best, failed lever | works | A 3.5 x bloom at 300 g is held to 60 g (3.3 x) by the 20% cap while the label says 3.5 x | | |
| Evidence lines, Why sheet, conflict, standard toggle per bag, next bag note, taste nudge, SUITS YOUR TASTE | works | | | |
| Insights summary, rings, favourites, leaderboards, notes, issues, freshness guard, WHAT YOU LIKE, WHAT TO LOOK FOR, signals, blends, tossed line, scope | works | hand-computed values in `specs/insights.js` | | |
| Insights: no sample, pending or unrated leakage | partly | Sample and pending are excluded. Bag-note marks on unrated cups (for example after "I don't remember") change the NOTES CHECK hit rate, 63% becomes 42% | `js/insights.js:203` | low |
| Roaster note | works | draft text; share and clipboard untested | | |
| Learn READS, GUIDES, ATLAS mount, pin then card, zoom buttons, pause | works | | | |
| Globe unmount | partly | Switching Learn tabs unmounts. Leaving Learn from the atlas does not: `Bloom.globe.view().mounted` stays true, so observers and document listeners stay attached until Learn is next rendered | `js/app.js:743` | low |
| Sync: claim, link route, key stripped, puts, deletes and Undo, blends, lazy photos, no sample data, theme per device, offline queue, disconnect | works | local worker | | |
| Sync: wipe recovery and Restore everything | works | re-pulls by itself after IndexedDB is deleted | | |
| Sync: 409, bad address, bad key messages | works | | | |
| Sync: linking takes the server's settings | works | A device that changed any setting before linking keeps its own settings, never receives the server's and does not push its own, so the two stay different | Fixed in v16 | | 
| Install button states | works | simulated prompt, installed and standalone | | |
| Sound modes, saved mode, offline render of each sound | works | audibility on a phone untestable | | |
| Settings order, MORE, theme, erase | works | | | |
| Export and import of bags, cups, photos; CSV | works | | | |
| Import of settings | works | Settings are in the export file but `importAll` ignores them | Fixed in v16 | | 
| Offline reload, fonts | works | real service worker | | |
| Precache list | works | `manifest.webmanifest` and `icons/icon-maskable-512.png` are referenced but not listed | Fixed in v16 | | 
| Manifest offline | works | The fetch handler falls back to a cache that never holds the manifest, so offline requests fail | Fixed in v16 | | 
| Cache name and activate filter | works | `bloom-shell-v15`; filter checked in source | `bloom-shell-v16`; filter checked in source | | 
| Copy: no em dashes, no "palate" in Insights, no NaN, undefined, Infinity or sideways scroll | works | empty, sample, sparse, unrated-only, sheets, both themes | | |

## Notes from reading the code (not exercised by a check)

- Fixed in v16: the precache uses `cache: 'reload'` and background refreshes use `no-cache`.
- `README.md:22` still says fonts come from Google Fonts; they are self-hosted.

## Not tested

Real Android Chrome (install, camera, haptics, wake lock, audible sound, share sheet, clipboard, QR scan), touch gestures (long press, swipe, pinch, globe inertia), the deployed GitHub Pages update path, the deployed Cloudflare worker, concurrent edits of one record on two devices, sync paging past 500 records, room tone, screen readers, large notebooks.
