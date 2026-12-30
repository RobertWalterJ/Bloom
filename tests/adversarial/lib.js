'use strict';
/* Shared harness. Every test asserts the SAFE behaviour, so FAIL means the problem is present. */
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), http = require('http');
const { spawn, spawnSync } = require('child_process');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const APP_PORT = +process.env.APP_PORT || 8791, W_PORT = +process.env.WORKER_PORT || 8787;
const APP = `http://localhost:${APP_PORT}/`, WORKER = `http://localhost:${W_PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const tests = [];
const test = (group, sev, name, fn) => tests.push({ group, sev, name, fn });

const up = async url => { try { await fetch(url); return true; } catch (e) { return false; } };
async function waitFor(url, what) { for (let i = 0; i < 80; i++) { if (await up(url)) return; await sleep(250); } throw new Error(what + ' did not start'); }
const kill = p => { if (p) { try { process.kill(-p.pid, 'SIGKILL'); } catch (e) { /* gone */ } } };

let appProc, wProc, wDir;
async function startApp() {
  if (await up(APP)) throw new Error('port ' + APP_PORT + ' is in use; set APP_PORT');
  appProc = spawn('python3', ['-m', 'http.server', String(APP_PORT)], { cwd: ROOT, stdio: 'ignore', detached: true });
  await waitFor(APP, 'static server');
}
async function stopWorker() {
  kill(wProc); wProc = null;
  for (let i = 0; i < 40 && await up(WORKER + '/health'); i++) await sleep(100);
  if (wDir) fs.rmSync(wDir, { recursive: true, force: true });
  wDir = null;
}
/* a brand new, unclaimed worker with an empty database */
async function freshWorker() {
  await stopWorker();
  if (await up(WORKER + '/health')) throw new Error('port ' + W_PORT + ' is in use; set WORKER_PORT');
  const cwd = path.join(ROOT, 'worker'), env = Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false', CI: '1' });
  if (!fs.existsSync(path.join(cwd, 'node_modules'))) throw new Error('run "npm ci" in worker/ first');
  wDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloom-adv-'));
  const m = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'bloom-sync', '--local', '--persist-to', wDir], { cwd, env, stdio: 'ignore' });
  if (m.status !== 0) throw new Error('migrations failed');
  wProc = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(W_PORT), '--persist-to', wDir], { cwd, env, stdio: 'ignore', detached: true });
  await waitFor(WORKER + '/health', 'worker');
}
const api = (p, o = {}) => fetch(WORKER + p, { method: o.method || 'GET', body: o.raw !== undefined ? o.raw : o.body !== undefined ? JSON.stringify(o.body) : undefined,
  headers: Object.assign(o.key ? { Authorization: 'Bearer ' + o.key } : {}, o.headers || {}) });
const ORIGIN = 'http://localhost:' + APP_PORT;
const claim = async () => (await (await api('/claim', { method: 'POST', headers: { Origin: ORIGIN } })).json()).key;
/* run SQL against the local worker's database */
const d1 = sql => { const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'bloom-sync', '--local', '--persist-to', wDir, '--command', sql], { cwd: path.join(ROOT, 'worker'), env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false', CI: '1' }), stdio: 'ignore' }); if (r.status !== 0) throw new Error('d1 execute failed'); };
const sync = (key, changes = [], since = 0) => api('/sync', { method: 'POST', key, body: { since, changes } });
const serverRecords = async key => (await (await api('/export', { key })).json()).records;

let browser;
const contexts = [];
async function getBrowser() { if (!browser) browser = await require('playwright').chromium.launch(); return browser; }
/* one "device": its own storage. o.sw allows the service worker, o.init is an init script */
async function device(o = {}) {
  const b = await getBrowser();
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, serviceWorkers: o.sw ? 'allow' : 'block', acceptDownloads: true });
  contexts.push(ctx);
  if (o.init) await ctx.addInitScript(o.init);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.goto(APP + (o.hash || ''));
  await sleep(400);
  return page;
}
const closeContexts = async () => { while (contexts.length) await contexts.pop().close().catch(() => {}); };
const go = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await sleep(250); };
const reload = async page => { await page.reload(); await sleep(600); };
async function seed(page, data) {
  await page.evaluate(async d => {
    const db = window.Bloom.db;
    for (const s of ['beans', 'brews', 'photos']) for (const r of d[s] || []) await db.put(s, r, { keep: true });
  }, data);
  await reload(page);
}
const bean = (o = {}) => Object.assign({ id: 'bean1', name: 'Test coffee', roaster: 'Roaster', status: 'active', photoIds: [], varieties: [], bagNotes: [], createdAt: Date.now() - 864e5, updatedAt: Date.now() - 864e5 }, o);
const brew = (o = {}) => Object.assign({ id: 'brew1', beanId: 'bean1', method: 'pourover', brewer: 'V60', at: Date.now() - 36e5, updatedAt: Date.now() - 36e5, doseG: 18, waterG: 300, ratio: 16.7, tempC: 94,
  grind: {}, timing: { totalS: 190, laps: [] }, rating: 4, attrs: {}, tasted: [], bagMatch: {}, issues: [], comment: '' }, o);
const file = (o) => Object.assign({ app: 'bloom', version: 1, beans: [], brews: [], photos: [] }, o);
/* a real import through the Settings file picker */
async function importFile(page, data) {
  await go(page, '#/settings');
  await page.locator('#import-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) });
  await sleep(900);
}
/* true when the app still starts and shows a screen */
async function alive(page) {
  const t = await page.evaluate(() => (document.querySelector('#main') || {}).innerText || '');
  return t.trim().length > 0 && !/needs browser storage/i.test(t);
}
const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAD1klEQVR4nK3W1VpVUQCF0SXSLaF0KZIKIt2NoAhICSipoHR3txLSoISkdEmHNAiotHR3d6dPcNgX23cY8/8mAACgoaHh4uISExNTUFDcvXuXmZn50aNHvLy8IiIi0tLS8vLyKioqWlpa+vr679+/t7S0dHBwcHd39/PzCw4OjoyM/PLlS0pKSlZWVmFhYXl5+Y8fP1paWn79+tXX1zcyMgKwsLAICAhISUlpaGgYGBgePnzIxcUlKCgoISEhJyenpKT08uVLHR0dQ0NDMzMzW1tbFxcXb2/vDx8+hIWFxcbGJiUlZWRk5OXllZSUVFdXNzY2tre3d3d3Dw4OTkxMzM/Pg9u3b1NSUt67d4+FhYWDg4OPj09UVFRGRub58+eqqqqvXr0yMDAwNja2srJydHT08PDw9/cPCQmJioqKj49PTU3Nzs4uKiqqqKioq6trbW39/ft3f3//6OjozMzM8vLy1tYWoKWlZWRkZGNj4+bmFhISkpSUfPr06YsXLzQ0NHR1dY2MjMzNze3s7FxdXX18fD5+/BgeHh4XF/f169dv377l5+eXlpbW1NQ0NTV1dHT09PQMDQ1NTk4uLCysr6/v7e2dnp4CVlbWx48f8/Pzi4mJPXnyREFBQU1N7fXr12/evDExMbG2tnZycvL09AwICAgNDY2Ojk5ISEhLS8vJySkuLq6srKyvr29ra/vz58/AwMDY2Njs7OzKysr29vbR0dHl5SUKCgrg4eERFhaWkpJ69uyZsrKypqamnp7eu3fvLCws7O3t3dzcfH19g4KCIiIiPn/+nJycnJmZWVBQUFZWVltb29zc3NnZ2dvbOzw8PDU1tbi4uLGxsb+/f3Z2hoSEhIGBgY+PD8TFxWVlZRUVFdXV1bW1td++fWtqampjY+Ps7Ozl5RUYGPjp06eYmJjExMT09PTc3Nzv379XVVU1NDT8/Pmzq6vr79+/4+Pjc3Nzq6urOzs7x8fHV1dXqKioODg4RERE5OTkAKbC6enppaWlzc3Ng4OD8/PzmzdvYmJi3rp1i4SEhJqa+v79+wCmwrW1td3d3ZOTE0R7AjAVHh4eXlxcICMjI9oTgKnwxo0b6OjoeHh4iPYEYCrExsYmJCQkIyNDtCcAU+GdO3eoqKjo6ekR7QnAVEhHR8fExMTOzo5oTwCmwgcPHnBycgoICCDaE4CpELLqAKZCyKoDmAohqw5gKoSsOoCpELLqAKZCyKoDmAohqw5gKoSsOoCpELLqAKZCyKoDmAohqw5gKoSsOoCpELLqAKZCyKqD//Jwr6k6+C8P95qqg//ycK+p+j9LywxbUjlxKwAAAABJRU5ErkJggg==';
/* connect a device to the fresh worker (claims it) or link it with a key */
const connect = page => page.evaluate(u => window.Bloom.sync.connect(u), WORKER);
const link = (page, key) => page.evaluate(([u, k]) => window.Bloom.sync.link(u, k), [WORKER, key]);
const syncNow = page => page.evaluate(async () => { for (let i = 0; i < 2; i++) { try { await window.Bloom.sync.syncNow(); } catch (e) { return e.message; } } return ''; });
const syncKey = page => page.evaluate(() => (window.Bloom.sync.config() || {}).key);

/* load the pure modules (calc, insights) into Node */
function pure() {
  const sb = {}; sb.window = sb; sb.localStorage = { getItem: () => null, setItem() {} };
  vm.createContext(sb);
  for (const f of ['js/kb.js', 'js/calc.js', 'js/insights.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sb, { filename: f });
  return sb;
}

async function teardown() { await closeContexts(); if (browser) await browser.close(); await stopWorker(); kill(appProc); }

module.exports = { assert, fs, path, http, ROOT, APP, APP_PORT, WORKER, sleep, test, tests, startApp, freshWorker, stopWorker, api, claim, ORIGIN, d1, sync, serverRecords,
  device, closeContexts, go, reload, seed, bean, brew, file, importFile, alive, PNG1, connect, link, syncNow, syncKey, pure, teardown };
