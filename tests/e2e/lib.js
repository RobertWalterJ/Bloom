'use strict';
/* Shared harness: check registry, app launcher and seeding through Bloom.db. */
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const APP_PORT = +(process.env.E2E_APP_PORT || 8792);
const SYNC_PORT = +(process.env.E2E_SYNC_PORT || 8788);
const BASE = 'http://localhost:' + APP_PORT + '/';
const SHOTS = path.join(ROOT, '_shots/audit');
const DAY = 864e5;

const results = [];
let browser, spec = '', open = [];
const setSpec = s => { spec = s; };

function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(got, want, msg) { const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'got ' + a + ', want ' + b); }
function has(text, part, msg) { if (!String(text).includes(part)) throw new Error((msg ? msg + ': ' : '') + 'missing "' + part + '" in "' + String(text).slice(0, 300) + '"'); }
function lacks(text, part, msg) { if (String(text).includes(part)) throw new Error((msg ? msg + ': ' : '') + 'unexpected "' + part + '"'); }

/* one check; a failure is recorded with a screenshot of the newest page */
async function check(name, fn) {
  const id = spec + ': ' + name;
  try {
    await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error('timed out after 45 s')), 45000).unref())]);
    results.push({ id, ok: true });
  } catch (e) {
    results.push({ id, ok: false, err: e.message.split('\n')[0] });
    console.log('  FAIL ' + id + '\n       ' + e.message.split('\n')[0]);
    const a = open[open.length - 1];
    if (a) { try { await a.page.screenshot({ path: path.join(SHOTS, id.replace(/[^a-z0-9]+/gi, '-').slice(0, 90) + '.png') }); } catch (x) { /* ignore */ } }
  }
}

async function launch() { browser = await chromium.launch(); }
async function closeAll() { for (const a of open.splice(0)) await a.ctx.close().catch(() => {}); }
async function quit() { await closeAll(); if (browser) await browser.close(); }

/* a fresh browser profile with the app loaded. o: theme, sw, clock, seed, hash, init */
async function app(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 1, hasTouch: false, colorScheme: o.theme || 'light',
    serviceWorkers: o.sw ? 'allow' : 'block', acceptDownloads: true, locale: 'en-CA', timezoneId: 'America/Toronto' });
  ctx.setDefaultTimeout(8000);
  if (o.init) await ctx.addInitScript(o.init);
  /* the repo carries real Learn recordings; a spec about device voices asks for a notebook without them */
  if (o.noAudio) await ctx.route('**/audio/manifest.json', r => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  if (o.clock) await page.clock.install({ time: o.clock });
  const a = { ctx, page, errors };
  open.push(a);
  await page.goto(BASE);
  await ready(page);
  if (o.seed) await seed(page, o.seed);
  if (o.hash) await go(page, o.hash);
  return a;
}
const ready = page => page.waitForFunction(() => window.Bloom && window.Bloom.app && document.querySelector('#main') && document.querySelector('#main').children.length > 0);
async function reload(page) { await page.reload(); await ready(page); await page.waitForTimeout(150); }
async function go(page, hash) { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(150); }

/* write real (non-sample) records through Bloom.db, then reload so the app reads them */
async function seed(page, { beans = [], brews = [], photos = [], ls = {} }) {
  await page.evaluate(async d => {
    const db = window.Bloom.db;
    for (const [k, v] of Object.entries(d.ls)) db.ls.set(k, v);
    for (const b of d.beans) await db.put('beans', b);
    for (const b of d.brews) await db.put('brews', b);
    for (const p of d.photos) await db.put('photos', p);
  }, { beans, brews, photos, ls });
  await reload(page);
}
/* open every fold on the screen and in any sheet (Insights rows, bag page folds, quick-sheet groups, More details) */
const unfold = page => page.evaluate(async () => { document.querySelectorAll('#main details, .sheet details').forEach(d => { d.open = true; }); await new Promise(r => setTimeout(r, 30)); });
const all = (page, store) => page.evaluate(s => window.Bloom.db.all(s), store);
const text = (page, sel = '#main') => page.locator(sel).first().innerText();
const count = (page, sel) => page.locator(sel).count();
const settle = (page, ms = 350) => page.waitForTimeout(ms);
/* close any open sheet through history, as the Android back button does */
async function back(page) { await page.evaluate(() => history.back()); await settle(page); }

/* poll an async condition in the page (waitForFunction does not re-poll a promise that resolves false) */
async function until(page, fn, ms = 15000) { const end = Date.now() + ms; while (Date.now() < end) { if (await page.evaluate(fn)) return; await page.waitForTimeout(200); } throw new Error('condition not met in ' + ms + ' ms: ' + fn); }

let n = 0;
/* dates in the browser's time zone (America/Toronto), so day counts agree at any hour */
const iso = (daysAgo, now = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now - daysAgo * DAY));
const bean = (o = {}) => Object.assign({ id: o.id || 'bean-' + (++n), createdAt: Date.now() - 30 * DAY, status: 'active', photoIds: [], varieties: [], bagNotes: [], favourite: false,
  name: 'Test Bag', roaster: 'The Hub', country: 'Ethiopia', region: 'Guji', process: 'Washed', roastLevel: 'light', weightG: 340 }, o);
/* rating null and pending false unless given; ago is in days */
const brew = (beanId, o = {}) => {
  const dose = o.doseG || 18, water = o.waterG || 300, ago = o.ago == null ? 1 : o.ago;
  const b = Object.assign({ id: o.id || 'brew-' + (++n), beanId, at: Date.now() - ago * DAY, method: 'pourover', brewer: 'V60', targetMl: water, volumeMode: 'water',
    doseG: dose, waterG: water, ratio: Math.round(water / dose * 10) / 10, tempC: 95, grind: { grinder: 'Café grinder', setting: null, descriptor: '', source: 'shop', index: null },
    rating: 3.5, attrs: {}, tasted: [], bagMatch: {}, issues: [], comment: '', variant: 'standard', adjustments: [], pourPlan: null }, o);
  b.timing = Object.assign({ bloomWaterG: 55, bloomS: 45, laps: [], totalS: 195, steepS: 0 }, o.timing || {});
  if (o.totalS != null) b.timing.totalS = o.totalS;
  delete b.ago; delete b.totalS;
  return b;
};

module.exports = { ROOT, BASE, APP_PORT, SYNC_PORT, SHOTS, DAY, results, setSpec, check, assert, eq, has, lacks, launch, quit, closeAll, app, ready, reload, go, seed, until, all, unfold, text, count, settle, back, iso, bean, brew };
