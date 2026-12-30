# Bloom end-to-end regression suite

```
node tests/e2e/run.js                 # everything
node tests/e2e/run.js core insights   # chosen specs
```

Needs Playwright with Chromium (preinstalled; no npm dependencies are added to the app) and Python 3. The runner serves the app on port 8792.
The sync spec also needs the worker's dev dependencies (`cd worker && npm ci`); without them it is skipped. It starts a fresh local worker on port 8788.

| Variable | Default | Meaning |
|---|---|---|
| `E2E_APP_PORT` | 8792 | app server port |
| `E2E_SYNC_PORT` | 8788 | local sync worker port |
| `E2E_D1` | `<tmp>/bloom-e2e-d1` | local D1 state; deleted at the start of each sync run |

- `lib.js`: `app()` opens a clean 400 x 860 profile, `seed()` writes real (non-sample) records through `Bloom.db`, `bean()` and `brew()` build records, `until()` polls an async condition (do not use `waitForFunction` with an async predicate).
- `specs/`: core, calc, bag, adapt, insights, learn, sync, platform, copy, focus and others. Insights expectations are worked by hand in the header of `specs/insights.js`.
- A failed check saves a screenshot to `_shots/audit/` (cleared at the start of each run).

A failing check is meant to describe intended behaviour. See `AUDIT.md` for the defects that are open now.
