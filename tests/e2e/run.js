#!/usr/bin/env node
'use strict';
/* Bloom end-to-end regression suite. Usage: node tests/e2e/run.js [specName ...] */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const L = require('./lib');

const kids = [];
const ping = url => new Promise(res => { const r = http.get(url, x => { x.resume(); res(true); }); r.on('error', () => res(false)); r.setTimeout(1000, () => { r.destroy(); res(false); }); });
async function waitFor(url, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (await ping(url)) return true; await new Promise(r => setTimeout(r, 300)); } return false; }
function start(cmd, args, o) { const k = spawn(cmd, args, Object.assign({ stdio: 'ignore', detached: true }, o)); kids.push(k); return k; }
function stop() { kids.forEach(k => { try { process.kill(-k.pid); } catch (e) { /* gone */ } }); }

/* a fresh, unclaimed local sync worker; returns false (sync checks are skipped) when wrangler is not installed */
async function startWorker() {
  const dir = path.join(L.ROOT, 'worker');
  if (!fs.existsSync(path.join(dir, 'node_modules/.bin/wrangler'))) return false;
  if (await ping('http://localhost:' + L.SYNC_PORT + '/health')) throw new Error('Port ' + L.SYNC_PORT + ' is already in use; set E2E_SYNC_PORT.');
  const persist = process.env.E2E_D1 || path.join(os.tmpdir(), 'bloom-e2e-d1');
  fs.rmSync(persist, { recursive: true, force: true });
  const env = Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false', CI: '1' });
  const m = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'bloom-sync', '--local', '--persist-to', persist], { cwd: dir, env, encoding: 'utf8' });
  if (m.status !== 0) { console.log(m.stdout + m.stderr); return false; }
  start('npx', ['wrangler', 'dev', '--local', '--port', String(L.SYNC_PORT), '--persist-to', persist], { cwd: dir, env });
  return waitFor('http://localhost:' + L.SYNC_PORT + '/health', 60000);
}

(async () => {
  const want = process.argv.slice(2);
  const specs = fs.readdirSync(path.join(__dirname, 'specs')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).filter(f => !want.length || want.includes(f)).sort();
  if (!(await ping(L.BASE))) start('python3', ['-m', 'http.server', String(L.APP_PORT)], { cwd: L.ROOT });
  if (!(await waitFor(L.BASE, 10000))) throw new Error('The app server did not start.');
  const sync = specs.includes('sync') ? await startWorker() : false;
  fs.rmSync(L.SHOTS, { recursive: true, force: true }); fs.mkdirSync(L.SHOTS, { recursive: true });
  await L.launch();
  for (const s of specs) {
    console.log(s);
    L.setSpec(s);
    if (s === 'sync' && !sync) { console.log('  SKIPPED (run npm ci in worker/ to enable)'); continue; }
    try { await require('./specs/' + s)(L); }
    catch (e) { L.results.push({ id: s + ': spec crashed', ok: false, err: e.message }); console.log('  CRASH ' + e.stack); }
    await L.closeAll();
  }
  await L.quit(); stop();
  const bad = L.results.filter(r => !r.ok);
  console.log('\n' + L.results.length + ' checks, ' + (L.results.length - bad.length) + ' passed, ' + bad.length + ' failed');
  bad.forEach(r => console.log('  - ' + r.id + ': ' + r.err));
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); stop(); process.exit(2); });
