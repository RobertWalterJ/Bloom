'use strict';
const L = require('./lib');
const { assert, test, sleep, device, go, reload, seed, bean, brew, file, importFile, alive, PNG1, APP } = L;

const X = '"><img src=x onerror="window.__pwn=1"><svg onload="window.__pwn=1">';
const pwned = page => page.evaluate(() => !!window.__pwn || !!document.querySelector('img[onerror],svg[onload]'));
async function tour(page, beanId) {
  for (const h of ['#/', '#/journal', '#/shelf', '#/bean/' + encodeURIComponent(beanId), '#/insights', '#/learn', '#/settings']) {
    await go(page, h); assert.ok(!(await pwned(page)), 'script ran or markup injected on ' + h);
  }
}

test('xss', 'high', 'hostile text in every free-text field is escaped on every screen and sheet', async () => {
  const p = await device();
  await seed(p, { beans: [bean({ name: X, roaster: X, country: X, region: X, process: X, producer: X, station: X, varieties: [X], bagNotes: [X], notes: X, nextBagNote: X, boughtFrom: X, endNote: X,
    blend: true, components: [{ country: X, region: X, process: X }, { country: X + 'b' }] })],
    brews: [1, 2, 3, 4].map(i => brew({ id: 'b' + i, comment: X, tasted: [X], brewer: X, bagMatch: { [X]: 'found' }, grind: { grinder: X, descriptor: X } })) });
  await tour(p, 'bean1');
  await go(p, '#/journal'); await p.click('.jrow'); await sleep(400); assert.ok(!(await pwned(p)), 'rating sheet');
  await p.goBack(); await sleep(400);
  await go(p, '#/'); await p.click('#b-cart button'); await sleep(400); assert.ok(!(await pwned(p)), 'bag picker');
});

test('xss', 'critical', 'an imported file cannot inject markup through a photo id', async () => {
  const p = await device();
  await importFile(p, file({ beans: [bean({ photoIds: [X] })], photos: [{ id: X, beanId: 'bean1', data: PNG1 }] }));
  for (const h of ['#/shelf', '#/', '#/bean/bean1']) { await go(p, h); await sleep(300); assert.ok(!(await pwned(p)), 'injected on ' + h); }
});
test('xss', 'high', 'a non-numeric rating from a file cannot inject markup into a chart', async () => {
  const p = await device();
  const evil = '</title></circle></svg><img src=x onerror="window.__pwn=1">';
  await importFile(p, file({ beans: [bean()], brews: [brew({ id: 'a', rating: evil }), brew({ id: 'b', rating: evil })] }));
  await go(p, '#/bean/bean1'); await sleep(400);
  assert.ok(!(await pwned(p)), 'injected on the bag page');
});

test('import', 'medium', 'an import file cannot make the app fetch an arbitrary URL', async () => {
  const p = await device(); const hits = [];
  p.on('request', r => { if (r.url().includes('tracking-probe')) hits.push(r.url()); });
  await importFile(p, file({ beans: [bean({ photoIds: ['p1'] })], photos: [{ id: 'p1', beanId: 'bean1', data: APP + 'tracking-probe?who=me' }] }));
  assert.equal(hits.length, 0, 'fetched ' + hits[0]);
});

for (const [what, b, w] of [
  ['bagNotes as a string', { bagNotes: 'peach, honey' }, {}],
  ['tasted as a string', {}, { tasted: 'peach, honey' }],
  ['a number as roaster', { roaster: 5 }, {}],
  ['an unknown method', {}, { method: 'espresso' }],
  ['issues as a string', {}, { issues: 'sour' }]
]) test('import', what === 'an unknown method' ? 'medium' : 'critical', 'a file with ' + what + ' cannot stop the app from working', async () => {
  const p = await device();
  await importFile(p, file({ beans: [bean(b)], brews: [brew(w)] }));
  await reload(p);
  const bad = [];
  for (const h of ['#/', '#/journal', '#/shelf', '#/bean/bean1', '#/insights', '#/settings']) {
    p.errors.length = 0; await go(p, h); if (h === '#/journal' && await p.locator('.jrow').count()) { await p.click('.jrow'); await sleep(400); }
    if (p.errors.length || !(await alive(p))) bad.push(h + (p.errors[0] ? ' ' + p.errors[0].slice(0, 60) : ' blank or storage message'));
    if (await p.locator('.sheet').count()) { await p.goBack(); await sleep(300); }
  }
  assert.equal(bad.length, 0, bad.join(' | '));
});

test('import', 'medium', 'prototype pollution keys in a file have no effect', async () => {
  const p = await device();
  await importFile(p, '{"app":"bloom","version":1,"__proto__":{"polluted":1},"beans":[{"id":"__proto__","name":"x","__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}}}],"brews":[]}');
  assert.equal(await p.evaluate(() => ({}).polluted), undefined);
  await reload(p); assert.ok(await alive(p));
});
test('import', 'medium', 'malformed JSON and wrong shapes are refused with nothing written', async () => {
  const p = await device();
  for (const d of ['{', '[]', 'null', '{"app":"bloom"}', JSON.stringify(file({ beans: [{ name: 'no id' }] })), JSON.stringify(file({ brews: [{ id: 'x' }] }))]) await importFile(p, d);
  assert.equal(await p.evaluate(async () => (await window.Bloom.db.all('beans')).length), 0);
  assert.ok(await alive(p));
});
test('import', 'medium', 'one corrupt photo does not abort the whole import', async () => {
  const p = await device();
  await importFile(p, file({ beans: [bean({ photoIds: ['good', 'bad'] })], brews: [brew()], photos: [{ id: 'good', beanId: 'bean1', data: PNG1 }, { id: 'bad', beanId: 'bean1', data: 'data:image/jpeg;base64,AAAA' }] }));
  const n = await p.evaluate(async () => ({ beans: (await window.Bloom.db.all('beans')).length, photos: (await window.Bloom.db.all('photos')).length }));
  assert.equal(n.beans, 1, 'bags imported ' + n.beans + ', orphan photos left ' + n.photos);
});
test('import', 'high', 'export, erase, import gives back the settings (roasters, grinders, defaults)', async () => {
  const p = await device();
  const r = await p.evaluate(async () => {
    const db = window.Bloom.db;
    db.settings.set({ roasters: [{ name: 'My Roaster', city: 'X' }], volumeMode: 'cup' });
    const out = JSON.stringify(await db.exportAll(true));
    await db.eraseAll(); await db.importAll(JSON.parse(out));
    return db.settings.get();
  });
  assert.equal(r.volumeMode, 'cup'); assert.equal(r.roasters[0].name, 'My Roaster');
});
test('import', 'medium', 'importing without photos, then the full export, re-attaches the photos', async () => {
  const p = await device();
  const full = file({ beans: [bean({ photoIds: ['p1'] })], photos: [{ id: 'p1', beanId: 'bean1', data: PNG1 }] });
  await importFile(p, Object.assign({}, full, { photos: [] }));
  await importFile(p, full);
  const ids = await p.evaluate(async () => (await window.Bloom.db.get('beans', 'bean1')).photoIds);
  assert.deepStrictEqual(ids, ['p1']);
});
test('import', 'medium', 'photo bytes survive a round trip unchanged', async () => {
  const p = await device();
  const same = await p.evaluate(async () => {
    const db = window.Bloom.db, c = document.createElement('canvas'); c.width = 900; c.height = 600;
    const x = c.getContext('2d'); for (let i = 0; i < 3000; i++) { x.fillStyle = 'hsl(' + (i * 37 % 360) + ',60%,50%)'; x.fillRect(i * 53 % 900, i * 31 % 600, 9, 9); }
    const rec = await db.makePhoto(await new Promise(r => c.toBlob(r, 'image/png')), 'bean1'); await db.put('photos', rec);
    const before = new Uint8Array(await rec.blob.arrayBuffer());
    const out = await db.exportAll(true); await db.eraseAll(); await db.importAll(out);
    const after = new Uint8Array(await (await db.get('photos', rec.id)).blob.arrayBuffer());
    return before.length === after.length && before.every((v, i) => v === after[i]);
  });
  assert.ok(same, 'the JPEG was re-encoded on import');
});
test('import', 'medium', 'a far-future updatedAt in a file is not trusted', async () => {
  const p = await device();
  await importFile(p, file({ beans: [bean({ updatedAt: 9e15 })] }));
  const u = await p.evaluate(async () => (await window.Bloom.db.get('beans', 'bean1')).updatedAt);
  assert.ok(u < Date.now() + 864e5, 'stored updatedAt ' + u);
});
test('export', 'medium', 'CSV export neutralises spreadsheet formulas', async () => {
  const p = await device();
  await seed(p, { beans: [bean({ name: '=HYPERLINK("http://evil.example","x")' })], brews: [brew({ comment: '+1+1', tasted: ['@SUM(A1)'] })] });
  await go(p, '#/settings'); await p.click('#more-d summary');
  await p.evaluate(() => { navigator.canShare = undefined; });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('[data-act=export-csv]')]);
  const csv = L.fs.readFileSync(await dl.path(), 'utf8');
  assert.ok(!/(^|,)"?[=+@]/m.test(csv), 'a cell starts with a formula character');
});

test('router', 'low', 'odd and malformed addresses never throw or blank the screen', async () => {
  const p = await device(); const bad = [];
  for (const h of ['#/bean/%', '#/bean/%E0%A4%A', '#/constructor', '#/toString', '#/__proto__', '#/learn/o/__proto__', '#/learn/o/constructor', '#/learn/p/constructor', '#/learn/a/zzz', '#/bean/nope']) {
    p.errors.length = 0; await go(p, h);
    const t = await p.locator('#main').innerText();
    if (p.errors.length || !t.trim() || /\[object |undefined|function /.test(t)) bad.push(h);
    await go(p, '#/');
  }
  assert.equal(bad.length, 0, bad.join(' '));
});

test('input', 'medium', 'negative and absurd dose, water and temperature are not saved from the edit sheet', async () => {
  const p = await device();
  await seed(p, { beans: [bean()], brews: [brew()] });
  await go(p, '#/journal'); await p.click('.jrow'); await sleep(400);
  await p.click('#r-details summary');
  await p.fill('[data-f=doseG]', '-5'); await p.fill('[data-f=waterG]', '1e308'); await p.fill('[data-f=tempC]', '900');
  await p.click('.sheet [data-a=save]'); await sleep(500);
  const b = await p.evaluate(async () => window.Bloom.db.get('brews', 'brew1'));
  assert.ok(b.doseG > 0 && b.waterG < 5000 && b.tempC <= 100, 'saved dose ' + b.doseG + ', water ' + b.waterG + ', temp ' + b.tempC);
});
test('input', 'medium', 'the Brew screen never shows a water temperature above 100 C', async () => {
  const p = await device();
  await go(p, '#/settings'); await p.click('#more-d summary');
  await p.fill('[data-set="methods.pourover.tempC"]', '500'); await p.locator('[data-set="methods.pourover.tempC"]').blur();
  await go(p, '#/');
  const m = (await p.locator('#b-card').innerText()).match(/(-?\d+) °C/);
  assert.ok(+m[1] >= 0 && +m[1] <= 100, 'shows ' + m[0]);
});
test('input', 'low', 'a future roast date does not show a negative age', async () => {
  const p = await device();
  await seed(p, { beans: [bean({ roastDate: '2099-01-01', weightG: -250 })] });
  const bad = [];
  for (const h of ['#/shelf', '#/bean/bean1', '#/']) { await go(p, h); const t = await p.locator('#main').innerText(); const m = t.match(/(DAY\s+-\d+|-\d+\s*(DAYS|days|G\b))|NaN|Infinity/); if (m) bad.push(h + ' "' + m[0].replace(/\s+/g, ' ') + '"'); }
  assert.equal(bad.length, 0, bad.join(' | '));
});
test('input', 'low', '10k-character, emoji, RTL and zero-width text does not widen the page', async () => {
  const p = await device();
  const s = 'W'.repeat(10000);
  await seed(p, { beans: [bean({ name: s, roaster: s, country: s, bagNotes: [s] }), bean({ id: 'e', name: '\u202Eabc \u200B\u200B ☕️👩‍👩‍👧', roaster: '   ' })], brews: [brew({ comment: s, tasted: [s] })] });
  const bad = [];
  for (const h of ['#/', '#/journal', '#/shelf', '#/bean/bean1', '#/insights']) { await go(p, h); const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 401) bad.push(h + ' ' + w + 'px'); }
  assert.equal(bad.length, 0, bad.join(' | '));
});
test('ui', 'medium', 'Insights with no cups, one cup, unrated cups and sample data shows no NaN or undefined', async () => {
  const p = await device(); const bad = [];
  const look = async tag => { for (const h of ['#/insights', '#/shelf', '#/journal', '#/']) { await go(p, h); const t = await p.locator('#main').innerText(); const m = t.match(/NaN|undefined|Infinity|\[object/); if (m) bad.push(tag + ' ' + h + ' ' + m[0]); } };
  await look('empty');
  await seed(p, { beans: [bean({ blend: true, components: [{ country: 'Kenya', share: 0 }, { country: 'Brazil', share: 0 }] })], brews: [brew({ rating: null })] }); await look('unrated');
  await seed(p, { brews: [brew({ id: 'r1', timing: {} })] }); await look('one');
  await seed(p, { brews: [brew({ id: 'r2' }), brew({ id: 'r3', rating: 0.5, timing: { totalS: 6039 } })] }); await look('three');
  await p.evaluate(async () => { const s = window.Bloom.db.sample(); await window.Bloom.db.putMany('beans', s.beans); await window.Bloom.db.putMany('brews', s.brews); }); await reload(p); await look('sample');
  assert.equal(bad.length, 0, bad.join(' | '));
});
test('scale', 'medium', '200 bags and 700 cups: every screen renders in under 1.5 s', async () => {
  const p = await device();
  await seed(p, { beans: Array.from({ length: 200 }, (_, i) => bean({ id: 'n' + i, name: 'Bag ' + i, country: 'Kenya' })), brews: Array.from({ length: 700 }, (_, i) => brew({ id: 'c' + i, beanId: i < 500 ? 'n0' : 'n' + (i % 200), at: Date.now() - i * 36e5 })) });
  const slow = [];
  for (const h of ['#/journal', '#/shelf', '#/bean/n0', '#/insights', '#/']) {
    const ms = await p.evaluate(h => new Promise(res => { const t = performance.now(); addEventListener('hashchange', () => setTimeout(() => { document.body.offsetHeight; res(performance.now() - t); }, 0), { once: true }); location.hash = h; }), h);
    if (ms > 1500) slow.push(h + ' ' + Math.round(ms) + ' ms');
  }
  assert.equal(slow.length, 0, slow.join(' | '));
});

test('data', 'high', 'removing sample data does not orphan or delete a real cup brewed on a sample bag', async () => {
  const p = await device();
  await p.click('[data-act=load-sample]'); await sleep(600);
  await p.click('[data-act=brewing-now]'); await sleep(400);
  await p.evaluate(() => { location.hash = '#/shelf'; }); await sleep(300);
  await p.click('[data-act=remove-sample]'); await sleep(700);
  const r = await p.evaluate(async () => { const beans = await window.Bloom.db.all('beans'), brews = await window.Bloom.db.all('brews'); return { brews: brews.length, orphans: brews.filter(b => b.beanId && !b.beanName && !beans.some(x => x.id === b.beanId)).length }; });
  assert.equal(r.brews, 1); assert.equal(r.orphans, 0, 'the real cup now points at a deleted bag with no name');
});
test('data', 'medium', 'a sample bag the user has edited is no longer treated as sample data', async () => {
  const p = await device();
  await p.click('[data-act=load-sample]'); await sleep(600);
  const id = await p.evaluate(() => window.Bloom.app.state.beans.find(b => b.status === 'active').id);
  await p.evaluate(i => window.Bloom.rate.openBeanForm(window.Bloom.app.state.beans.find(b => b.id === i)), id); await sleep(300);
  await p.fill('[data-f=name]', 'My real coffee'); await p.click('.sheet [data-a=save]'); await sleep(600);
  assert.ok(!(await p.evaluate(async i => (await window.Bloom.db.get('beans', i)).sample, id)), 'still sample: never synced, removed with the sample data');
});

test('storage', 'medium', 'IndexedDB unavailable shows a clear message', async () => {
  const p = await device({ init: () => { IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError'); }; } });
  assert.match(await p.locator('#main').innerText(), /browser storage/i);
});
test('storage', 'medium', 'localStorage throwing still lets the app start and save a cup', async () => {
  const p = await device({ init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); } });
  await p.click('[data-act=brewing-now]'); await sleep(500);
  assert.equal(await p.evaluate(async () => (await window.Bloom.db.all('brews')).length), 1);
});
test('storage', 'medium', 'quota exceeded while saving a bag photo tells the user', async () => {
  const p = await device();
  await p.evaluate(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v) { if (this.name === 'photos') throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, arguments); }; });
  await p.evaluate(() => window.Bloom.rate.openBeanForm(null)); await sleep(300);
  await p.fill('[data-f=name]', 'Quota bag');
  await p.locator('#f-gal').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PNG1.split(',')[1], 'base64') }); await sleep(700);
  assert.equal(await p.locator('#thumbs .thumb').count(), 1, 'test photo did not decode');
  await sleep(3500); /* let any earlier toast expire */
  await p.click('.sheet [data-a=save]'); await sleep(700);
  const t = await p.locator('#toasts').innerText();
  assert.match(t, /storage|space|full|could not|couldn/i, 'no message (' + (p.errors[0] || 'silent') + ')');
});
test('storage', 'high', 'Erase everything works while a second tab is open', async () => {
  const a = await device();
  await seed(a, { beans: [bean()] });
  const b = await a.context().newPage(); await b.goto(APP); await sleep(700);
  await a.evaluate(() => { window.Bloom.db.eraseAll().then(() => location.reload()); });
  await sleep(2500);
  const r = await a.evaluate(() => Promise.race([window.Bloom.db.all('beans').then(x => x.length), new Promise(res => setTimeout(() => res('hung'), 3000))]));
  assert.equal(r, 0, 'after erase with another tab open: ' + (r === 'hung' ? 'app hangs, database not deleted' : r + ' bags left'));
});
test('storage', 'low', 'two tabs editing the same bag keep both edits', async () => {
  const a = await device();
  await seed(a, { beans: [bean()] });
  const b = await a.context().newPage(); await b.goto(APP); await sleep(700);
  for (const p of [a, b]) { await p.evaluate(() => window.Bloom.rate.openBeanForm(window.Bloom.app.state.beans[0])); await sleep(300); }
  await a.click('#f-more > summary'); await a.fill('[data-f=notes]', 'from tab A'); await a.click('.sheet [data-a=save]'); await sleep(500);
  await b.click('#f-more > summary'); await b.fill('[data-f=price]', '22'); await b.click('.sheet [data-a=save]'); await sleep(500);
  const r = await a.evaluate(async () => window.Bloom.db.get('beans', 'bean1'));
  assert.equal(r.price, 22); assert.equal(r.notes, 'from tab A', 'tab A notes were overwritten by the stale tab');
});

test('offline', 'high', 'the service worker lets the app start offline', async () => {
  const p = await device({ sw: true });
  await p.evaluate(() => navigator.serviceWorker.ready); await reload(p);
  await p.context().setOffline(true); await p.reload(); await sleep(900);
  assert.ok(await p.locator('#b-card .dose').count());
});
test('link', 'medium', 'the sync key in a #/link address is stripped and never lands in Cache Storage', async () => {
  const p = await device({ sw: true });
  await p.evaluate(() => navigator.serviceWorker.ready); await reload(p);
  const key = 'SECRETKEY_abcdefghijklmnopqrstuvwxyz';
  await p.goto(APP + 'index.html?v=1#/link?u=' + encodeURIComponent('http://localhost:9') + '&k=' + key); await sleep(900);
  assert.ok(!p.url().includes(key), 'key still in the address');
  const urls = await p.evaluate(async () => { const out = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url); return out; });
  assert.ok(!urls.some(u => u.includes(key)), 'key stored in a cache entry');
});
test('identity', 'high', 'every localStorage key, database and cache the app creates starts with bloom', async () => {
  const p = await device({ sw: true });
  await p.click('[data-act=load-sample]'); await sleep(600); await p.click('[data-act=brewing-now]');
  for (const h of ['#/journal', '#/insights', '#/learn', '#/settings']) await go(p, h);
  await p.click('[data-act=theme][data-v=dark]'); await sleep(300);
  const names = await p.evaluate(async () => [...Object.keys(localStorage), ...Object.keys(sessionStorage), ...(await indexedDB.databases()).map(d => d.name), ...(await caches.keys())]);
  assert.deepStrictEqual(names.filter(n => !n.startsWith('bloom')), []);
});

/* ---------- safety pass (v16) ---------- */
const pending = (o = {}) => brew(Object.assign({ pending: true, rating: null, at: Date.now() - 10 * 60e3 }, o));
const stored = (p, id = 'brew1') => p.evaluate(i => window.Bloom.db.get('brews', i), id);
const star = async (p, n) => { const s = p.locator(`.sheet [data-star="${n}"]`).last(), b = await s.boundingBox(); await s.click({ position: { x: b.width - 3, y: b.height / 2 } }); };

test('draft', 'high', 'a quick rating draft survives tapping outside and a reload, and saving clears it', async () => {
  const p = await device();
  await seed(p, { beans: [bean()], brews: [pending()] });
  await p.waitForSelector('.sheet.quick'); await star(p, 4); await p.click('.sheet [data-qg=line] > summary'); await p.fill('#q-note', 'half typed');
  await p.mouse.click(200, 15); await sleep(400);
  assert.equal(await p.locator('.sheet').count(), 0, 'tap outside did not close');
  await reload(p);
  assert.equal(await p.locator('.sheet').count(), 0, 'the follow-up opened by itself again');
  await p.click('[data-act=rate-now]'); await sleep(300);
  assert.equal(await p.inputValue('#q-note'), 'half typed'); assert.equal(await p.getAttribute('.sheet .cups', 'aria-valuenow'), '4');
  await p.click('.sheet [data-a=save]'); await sleep(800);
  assert.equal((await stored(p)).rating, 4);
  assert.equal(await p.evaluate(() => Object.keys(window.Bloom.db.ls.get('rdraft', {})).length), 0, 'draft left behind');
});
test('draft', 'high', '"More detail" then close keeps what was typed and does not reopen the follow-up', async () => {
  const p = await device();
  await seed(p, { beans: [bean()], brews: [pending()] });
  await p.waitForSelector('.sheet.quick'); await star(p, 3); await p.click('.sheet [data-a=more]'); await sleep(600);
  await p.fill('#t-total', '315'); await p.click('.sheet header [data-close]'); await sleep(400);
  await reload(p);
  assert.equal(await p.locator('.sheet').count(), 0, 'the follow-up looped');
  assert.equal((await stored(p)).pending, true);
  await p.click('[data-act=rate-now]'); await sleep(300);
  assert.equal(await p.inputValue('#q-total'), '3:15'); assert.equal(await p.getAttribute('.sheet .cups', 'aria-valuenow'), '3');
});
test('draft', 'high', 'a timed brew survives closing the follow-up and a reload', async () => {
  const p = await device();
  await p.click('[data-act=start]'); await p.click('.sheet [data-a=start]'); await sleep(1200); await p.click('.sheet [data-a=finish]'); await sleep(900);
  await p.click('.sheet.quick header [data-close]'); await sleep(400); await reload(p);
  const b = await p.evaluate(() => window.Bloom.db.all('brews'));
  assert.deepStrictEqual(b.map(x => [x.pending, x.timing.totalS > 0]), [[true, true]]);
});
test('import', 'critical', 'records already stored in a broken shape are repaired at startup and the app works', async () => {
  const p = await device();
  await seed(p, { beans: [bean({ bagNotes: 'a, b', photoIds: 'x', components: 'no', varieties: { a: 1 } })], brews: [brew({ tasted: 'c', issues: 'sour', timing: null, attrs: 'x', bagMatch: [1], rating: 'abc' })] });
  for (const h of ['#/', '#/journal', '#/shelf', '#/bean/bean1', '#/insights', '#/settings']) { await go(p, h); assert.ok(await alive(p), h); }
  assert.deepStrictEqual(p.errors, []);
});
test('storage', 'high', 'a tab that will not let go never costs the sync key, and nothing hangs', async () => {
  const p = await device();
  await seed(p, { beans: [bean()] });
  await p.evaluate(() => window.Bloom.db.ls.set('sync', { url: 'http://localhost:9', key: 'k'.repeat(43), since: 0 }));
  const old = await p.context().newPage(); await old.goto(APP + 'manifest.webmanifest');
  await old.evaluate(() => new Promise(r => { const q = indexedDB.open('bloom-notebook'); q.onsuccess = () => { window.__db = q.result; r(); }; }));
  await p.evaluate(() => { window.__blocked = 0; window.__done = window.Bloom.db.eraseAll(() => window.__blocked++).then(() => 'erased'); });
  await sleep(2500);
  assert.equal(await p.evaluate(() => window.__blocked), 1, 'not told about the other tab');
  assert.ok(await p.evaluate(() => !!window.Bloom.db.ls.get('sync', null)), 'key wiped before the data was erased');
  assert.equal(await p.evaluate(() => Promise.race([window.Bloom.db.all('beans').then(() => 'ran', () => 'refused'), new Promise(r => setTimeout(() => r('hung'), 2000))])), 'refused');
  await old.close();
  assert.equal(await p.evaluate(() => window.__done), 'erased');
  assert.equal(await p.evaluate(() => window.Bloom.db.ls.get('sync', null)), null);
});
