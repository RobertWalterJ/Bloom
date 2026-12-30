'use strict';
const L = require('./lib');
const { assert, test, sleep, http, APP, WORKER, freshWorker, api, claim, ORIGIN, d1, sync, serverRecords, device, go, reload, seed, bean, brew, file, importFile, alive, connect, link, syncNow, syncKey } = L;

const rec = (store, id, updatedAt, extra) => ({ store, id, updatedAt, data: Object.assign({ id, updatedAt }, extra) });
const fresh = async () => { await freshWorker(); return claim(); };

test('worker', 'critical', 'every private route refuses a missing, forged or malformed key', async () => {
  const key = await fresh();
  for (const p of ['/sync', '/export', '/photos/a', '/nothing']) for (const h of [{}, { Authorization: 'Bearer ' }, { Authorization: 'Bearer ' + key.slice(0, -1) }, { Authorization: 'Basic ' + key }]) {
    const r = await api(p, { method: p === '/sync' ? 'POST' : 'GET', headers: h }); assert.equal(r.status, 401, p);
  }
});
test('worker', 'high', 'other origins get no CORS grant', async () => {
  await freshWorker();
  for (const o of ['https://evil.example', 'http://localhost.evil.example', 'https://robertwalterj.github.io.evil.example', 'null']) {
    const r = await api('/health', { headers: { Origin: o } }); assert.equal(r.headers.get('access-control-allow-origin'), null, o);
  }
});
test('worker', 'medium', 'a web page on another origin cannot claim an unclaimed server', async () => {
  await freshWorker();
  const r = await api('/claim', { method: 'POST', headers: { Origin: 'https://evil.example' } });
  assert.notEqual(r.status, 200, 'claimed from https://evil.example; the owner is now locked out');
});
test('worker', 'medium', 'an unclaimed server cannot be claimed once the setup window has closed', async () => {
  await freshWorker();
  d1("UPDATE meta SET v = '0' WHERE k = 'claim_until'");
  const r = await api('/claim', { method: 'POST', headers: { Origin: ORIGIN } });
  assert.equal(r.status, 403, 'claimed after the window closed');
  assert.equal((await (await api('/health')).json()).claimed, false);
});
test('worker', 'high', 'ten simultaneous claims give exactly one key', async () => {
  await freshWorker();
  const s = await Promise.all(Array.from({ length: 10 }, () => api('/claim', { method: 'POST', headers: { Origin: ORIGIN } }).then(r => r.status)));
  assert.equal(s.filter(x => x === 200).length, 1, s.join(','));
});
test('worker', 'medium', 'bad bodies, types, stores, ids and sizes are refused with 4xx', async () => {
  const key = await fresh(), now = Date.now();
  const bad = [rec('outbox', 'a', now), rec('beans', '../x', now), rec('beans', 'a b', now), rec('beans', 'a', -1), rec('beans', 'a', '5'), { store: 'beans', id: 'a', updatedAt: 1, data: [] }, { store: 'beans', id: 'a', updatedAt: 1, deleted: 'yes' }, rec('settings', 'x', now), rec('beans', 'a', now, { notes: 'x'.repeat(300000) }), null, 5];
  for (const c of bad) assert.equal((await sync(key, [c])).status, 400, JSON.stringify(c).slice(0, 60));
  assert.equal((await sync(key, Array.from({ length: 1001 }, (_, i) => rec('beans', 'i' + i, now)))).status, 413);
  for (const raw of ['{', 'null', '"x"']) assert.ok((await api('/sync', { method: 'POST', key, raw })).status < 500, raw);
  assert.equal((await api('/sync', { method: 'POST', key, raw: '{"since":0,"pad":"' + 'x'.repeat(2.2e6) + '"}' })).status, 413);
});
test('worker', 'low', 'deeply nested data is refused, not a 500', async () => {
  const key = await fresh();
  const raw = '{"since":0,"changes":[{"store":"beans","id":"d","updatedAt":1,"data":{"a":' + '['.repeat(100000) + ']'.repeat(100000) + '}}]}';
  const s = (await api('/sync', { method: 'POST', key, raw })).status;
  assert.ok(s < 500, 'status ' + s);
});
test('worker', 'high', 'a change stamped far in the future is rejected or clamped', async () => {
  const key = await fresh();
  await sync(key, [rec('beans', 'f', 9e15, { name: 'from a bad clock' })]);
  await sync(key, [rec('beans', 'f', Date.now(), { name: 'corrected' })]);
  assert.equal((await serverRecords(key))[0].data.name, 'corrected', 'the future record can never be replaced or deleted');
});
test('worker', 'high', 'an older write cannot resurrect a deleted record', async () => {
  const key = await fresh(), now = Date.now();
  await sync(key, [{ store: 'beans', id: 't', updatedAt: now, deleted: true }]);
  await sync(key, [rec('beans', 't', now - 1, { name: 'zombie' })]);
  assert.equal((await serverRecords(key))[0].deleted, true);
});
test('worker', 'low', 'photo uploads check magic bytes and are served with nosniff', async () => {
  const key = await fresh();
  const put = (type, bytes) => api('/photos/p', { method: 'PUT', key, raw: Buffer.from(bytes), headers: { 'Content-Type': type } }).then(r => r.status);
  assert.equal(await put('image/jpeg', '<html>'), 400); assert.equal(await put('text/html', '<html>'), 415); assert.equal(await put('image/png', [255, 216, 255]), 400);
  assert.equal(await put('image/jpeg', [255, 216, 255, 0]), 200);
  assert.equal((await api('/photos/p', { key })).headers.get('x-content-type-options'), 'nosniff');
});

test('sync', 'critical', 'a record from the server cannot inject markup through photoIds', async () => {
  const key = await fresh(), evil = '"><img src=x onerror="window.__pwn=1">';
  await sync(key, [rec('beans', 'bean1', Date.now(), bean({ photoIds: [evil] }))]);
  const p = await device(); await link(p, key); await go(p, '#/shelf'); await sleep(500);
  assert.ok(!(await p.evaluate(() => !!window.__pwn || !!document.querySelector('img[onerror]'))), 'script ran from a synced record');
});
test('sync', 'critical', 'a malformed record from the server cannot stop the app from starting', async () => {
  const key = await fresh();
  await sync(key, [rec('beans', 'bean1', Date.now(), bean({ bagNotes: 'a, b' }))]);
  const p = await device(); await link(p, key).catch(() => {}); await reload(p);
  assert.ok(await alive(p), 'app shows the "needs browser storage" screen forever');
});
test('sync', 'high', 'a stale pending brew expiring on a second device does not erase the rating made on the first', async () => {
  await freshWorker();
  const a = await device(); await seed(a, { beans: [bean()] }); await connect(a);
  const at = Date.now() - 25 * 36e5;
  await a.evaluate(async b => window.Bloom.db.put('brews', b, { keep: true }), brew({ pending: true, rating: null, at, updatedAt: at }));
  await syncNow(a);
  const b = await device(); await link(b, await syncKey(a));
  await a.evaluate(async () => { const x = await window.Bloom.db.get('brews', 'brew1'); x.pending = false; x.rating = 4.5; x.comment = 'great'; await window.Bloom.db.put('brews', x); });
  await syncNow(a);
  await reload(b); await sleep(1800); await syncNow(b); await syncNow(a);
  const r = await a.evaluate(async () => window.Bloom.db.get('brews', 'brew1'));
  assert.equal(r.rating, 4.5, 'rating on device A is now ' + r.rating);
});
async function stillSyncs(p, key) {
  await p.evaluate(async b => window.Bloom.db.put('brews', b), brew({ id: 'after' }));
  const err = await syncNow(p);
  assert.ok((await serverRecords(key)).some(r => r.id === 'after'), 'nothing syncs any more: ' + err);
}
test('sync', 'high', 'one record the server refuses (odd id from an import) does not block all sync', async () => {
  await freshWorker(); const p = await device(); await connect(p);
  await importFile(p, file({ beans: [bean({ id: 'bag one.v2' })] }));
  await stillSyncs(p, await syncKey(p));
});
test('sync', 'medium', 'one oversized note (300k characters) does not block all sync', async () => {
  await freshWorker(); const p = await device(); await connect(p);
  await p.evaluate(async b => window.Bloom.db.put('beans', b), bean({ notes: 'x'.repeat(300000) }));
  await stillSyncs(p, await syncKey(p));
});
test('sync', 'high', 'a large backlog of non-Latin text is split under the server byte limit', async () => {
  await freshWorker(); const p = await device(); await connect(p);
  await p.evaluate(async () => window.Bloom.db.putMany('beans', Array.from({ length: 300 }, (_, i) => ({ id: 'j' + i, name: '珈琲', notes: 'こ'.repeat(3500), photoIds: [], bagNotes: [], status: 'active' }))));
  await stillSyncs(p, await syncKey(p));
});
test('sync', 'medium', 'a very detailed photo does not exceed the server photo limit and block sync', async () => {
  await freshWorker(); const p = await device(); await connect(p);
  const size = await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = c.height = 1600; const x = c.getContext('2d'), im = x.createImageData(1600, 1600);
    for (let i = 0; i < im.data.length; i++) im.data[i] = i % 4 === 3 ? 255 : Math.random() * 256; x.putImageData(im, 0, 0);
    const r = await window.Bloom.db.makePhoto(await new Promise(res => c.toBlob(res, 'image/png')), 'bean1'); await window.Bloom.db.put('photos', r); return r.blob.size;
  });
  assert.ok(size <= 1.9 * 1024 * 1024, 'stored photo is ' + size + ' bytes');
  await stillSyncs(p, await syncKey(p));
});
test('sync', 'high', 'after the database is cleared, one offline brew does not stop the history coming back', async () => {
  await freshWorker(); const p = await device(); await seed(p, { beans: [bean()] }); await connect(p);
  await p.evaluate(async b => window.Bloom.db.put('brews', b), brew()); await syncNow(p);
  await p.evaluate(async () => { await window.Bloom.db.clear('beans'); await window.Bloom.db.clear('brews'); await window.Bloom.db.put('brews', { id: 'offline1', beanId: '', method: 'pourover', at: Date.now(), doseG: 18, waterG: 300 }); });
  await syncNow(p);
  const n = await p.evaluate(async () => (await window.Bloom.db.all('beans')).length);
  assert.equal(n, 1, 'bags are not restored; only "Restore everything from server" would recover them');
});
test('sync', 'high', 'a wiped database (cursor kept) pulls everything back', async () => {
  await freshWorker(); const p = await device(); await seed(p, { beans: [bean()] }); await connect(p);
  await p.evaluate(async () => window.Bloom.db.clear('beans')); await syncNow(p);
  assert.equal(await p.evaluate(async () => (await window.Bloom.db.all('beans')).length), 1);
});
test('sync', 'high', 'deleting a bag on one device removes it on the other and it stays removed', async () => {
  await freshWorker(); const a = await device(); await seed(a, { beans: [bean()] }); await connect(a);
  const b = await device(); await link(b, await syncKey(a));
  await a.evaluate(() => window.Bloom.db.deleteBean('bean1')); await syncNow(a); await syncNow(b); await syncNow(a);
  for (const p of [a, b]) assert.equal(await p.evaluate(async () => (await window.Bloom.db.all('beans')).length), 0);
});
test('sync', 'high', 'the key is only ever sent to the configured server', async () => {
  await freshWorker(); const p = await device(); const hosts = new Set();
  p.context().on('request', r => { const h = r.headers(); if (h.authorization || /[?&]k=/.test(r.url())) hosts.add(new URL(r.url()).origin); });
  await seed(p, { beans: [bean()] }); await connect(p); await go(p, '#/settings'); await p.click('#sync-d > summary'); await p.click('[data-act=sync-link]'); await sleep(500);
  assert.deepStrictEqual([...hosts], [WORKER]);
});

/* a second, hostile "server" */
async function evilServer(handler) {
  const got = [];
  const srv = http.createServer((q, s) => {
    s.setHeader('Access-Control-Allow-Origin', '*'); s.setHeader('Access-Control-Allow-Headers', '*'); s.setHeader('Access-Control-Allow-Methods', '*');
    if (q.method === 'OPTIONS') return s.end();
    let body = ''; q.on('data', d => (body += d)); q.on('end', () => { got.push(body); handler(q, s); });
  });
  await new Promise(r => srv.listen(0, r));
  return { url: 'http://localhost:' + srv.address().port, got, close: () => { srv.closeAllConnections(); srv.close(); } };
}
async function openLink(p, url, key) {
  await go(p, '#/link?u=' + encodeURIComponent(url) + '&k=' + key); await sleep(500);
  const text = await p.locator('.sheet').last().innerText();
  await p.click('.sheet [data-ok]'); await sleep(1500);
  return text;
}
test('link', 'high', 'a link that fails (bad key) leaves the existing sync connection in place', async () => {
  await freshWorker(); const p = await device(); await connect(p); const key = await syncKey(p);
  const evil = await evilServer((q, s) => { s.statusCode = 401; s.end('{}'); });
  try { await openLink(p, evil.url, 'A'.repeat(43)); } finally { evil.close(); }
  assert.equal(await syncKey(p), key, 'the only copy of the real key on this device is gone');
});
test('link', 'medium', 'the confirmation for a link says the notebook will be uploaded to that server', async () => {
  const p = await device(); await seed(p, { beans: [bean({ name: 'private bag' })] });
  const evil = await evilServer((q, s) => { s.setHeader('Content-Type', 'application/json'); s.end('{"changes":[],"more":false,"nextSince":0}'); });
  let text;
  try { text = await openLink(p, evil.url, 'A'.repeat(43)); } finally { evil.close(); }
  assert.match(text, /upload|sent|send|copied to/i, 'dialog: "' + text.replace(/\s+/g, ' ').slice(0, 150) + '" then ' + (evil.got.join('').includes('private bag') ? 'the whole notebook was posted to it' : 'nothing sent'));
});
test('link', 'medium', 'a full localStorage during Connect does not claim the server and lose the key', async () => {
  await freshWorker(); const p = await device();
  await p.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (k === 'bloom:sync') throw new DOMException('full', 'QuotaExceededError'); return set.apply(this, arguments); }; });
  await connect(p).catch(() => {});
  const claimed = (await (await api('/health')).json()).claimed;
  assert.ok(!claimed || await syncKey(p), 'server is claimed and nobody holds the key');
});

test('sync', 'high', 'a refused record is listed in Settings with a reason and the rest still syncs', async () => {
  await freshWorker(); const p = await device(); await connect(p);
  await p.evaluate(async b => window.Bloom.db.put('beans', b), bean({ name: 'Huge notes', notes: 'x'.repeat(300000) }));
  await p.evaluate(async b => window.Bloom.db.put('brews', b), brew({ id: 'ok1' })); await syncNow(p);
  await go(p, '#/settings');
  assert.match(await p.locator('#sync-sec').innerText(), /not sent[\s\S]*Huge notes[\s\S]*too large/i);
  assert.ok((await serverRecords(await syncKey(p))).some(r => r.id === 'ok1'));
});
