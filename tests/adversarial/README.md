# Adversarial tests

Hostile-input, storage, sync and worker tests for Bloom. Every test asserts the safe behaviour, so a FAIL means the problem is still there. Findings are in `FINDINGS.md`.

## Run

    cd worker && npm ci && cd ..      # once
    node tests/adversarial/run.js     # all, about 4 minutes
    node tests/adversarial/run.js sync        # filter by group, severity or name
    node tests/adversarial/run.js critical

Needs Node 22, the preinstalled Playwright Chromium and Python 3. The runner starts its own static server (port 8791) and throwaway local workers (port 8787, fresh D1 in the system temp folder). Set `APP_PORT` or `WORKER_PORT` if a port is taken. Nothing talks to the real server.

Files: `lib.js` (harness), `t-logic.js` (maths, identity rules), `t-app.js` (browser), `t-sync.js` (worker and two-device sync).
