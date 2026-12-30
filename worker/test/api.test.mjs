// Integration tests. Expects a fresh local worker at BASE (default http://127.0.0.1:8787).
// Run through `npm test`, which resets local state and starts the worker for you.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ORIGIN = 'https://robertwalterj.github.io';
let KEY = '';

const call = (path, { method = 'GET', body, headers = {}, key = KEY, raw } = {}) =>
  fetch(BASE + path, {
    method,
    headers: {
      ...(key ? { Authorization: 'Bearer ' + key } : {}),
      ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: raw ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
const sync = async (body, opts) => {
  const r = await call('/sync', { method: 'POST', body, ...opts });
  return { status: r.status, json: await r.json() };
};
const rec = (store, id, updatedAt, extra = {}) => ({ store, id, updatedAt, data: { id, updatedAt, ...extra } });

test('health before claim', async () => {
  const r = await call('/health');
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.ok, true);
  assert.equal(j.claimed, false, 'worker must be fresh (use npm test)');
  assert.ok(j.version);
});

test('claim needs the app origin', async () => {
  assert.equal((await call('/claim', { method: 'POST' })).status, 403);
  assert.equal((await call('/claim', { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await (await call('/health')).json()).claimed, false);
});

test('claim returns key once, second claim is 409', async () => {
  const r = await call('/claim', { method: 'POST', headers: { Origin: ORIGIN } });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.ok(j.key && j.key.length >= 40);
  KEY = j.key;
  const r2 = await call('/claim', { method: 'POST', headers: { Origin: ORIGIN } });
  assert.equal(r2.status, 409);
  assert.deepEqual(await r2.json(), { error: 'claimed' });
  assert.equal((await (await call('/health')).json()).claimed, true);
});

test('auth: missing and wrong key give 401', async () => {
  assert.equal((await call('/sync', { method: 'POST', body: { since: 0, changes: [] }, key: '' })).status, 401);
  assert.equal((await call('/sync', { method: 'POST', body: { since: 0, changes: [] }, key: 'nope' })).status, 401);
  assert.equal((await call('/export', { key: 'nope' })).status, 401);
  assert.equal((await call('/photos/abc', { key: '' })).status, 401);
});

test('push 3 records then pull since 0', async () => {
  const push = await sync({
    since: 0,
    changes: [rec('beans', 'b1', 1000, { name: 'Ethiopia' }), rec('brews', 'r1', 1001, { beanId: 'b1' }), rec('settings', 'main', 1002, { units: 'g' })],
  });
  assert.equal(push.status, 200);
  assert.equal(push.json.seq, 3);
  const pull = await sync({ since: 0, changes: [] });
  assert.equal(pull.json.changes.length, 3);
  assert.deepEqual(pull.json.changes.map((c) => c.id), ['b1', 'r1', 'main']);
  assert.equal(pull.json.changes[0].data.name, 'Ethiopia');
  assert.equal(pull.json.more, false);
  assert.equal(pull.json.nextSince, 3);
  const none = await sync({ since: 3, changes: [] });
  assert.equal(none.json.changes.length, 0);
  assert.equal(none.json.nextSince, 3);
});

test('last write wins', async () => {
  const older = await sync({ since: 3, changes: [rec('beans', 'b1', 500, { name: 'OLD' })] });
  assert.equal(older.json.changes.length, 0, 'older write rejected');
  assert.equal(older.json.seq, 3);
  const equal = await sync({ since: 3, changes: [rec('beans', 'b1', 1000, { name: 'SAME' })] });
  assert.equal(equal.json.changes.length, 0, 'equal timestamp rejected');
  const newer = await sync({ since: 3, changes: [rec('beans', 'b1', 2000, { name: 'NEW' })] });
  assert.equal(newer.json.changes.length, 1);
  assert.equal(newer.json.changes[0].data.name, 'NEW');
  assert.equal(newer.json.seq, 4);
});

test('tombstone round trip', async () => {
  const del = await sync({ since: 4, changes: [{ store: 'brews', id: 'r1', updatedAt: 3000, deleted: true }] });
  assert.equal(del.json.changes.length, 1);
  const c = del.json.changes[0];
  assert.equal(c.deleted, true);
  assert.equal(c.updatedAt, 3000);
  const stale = await sync({ since: 0, changes: [rec('brews', 'r1', 2500, { beanId: 'b1' })] });
  assert.equal(stale.json.changes.find((x) => x.id === 'r1').deleted, true, 'older write cannot resurrect');
});

test('invalid input rejected', async () => {
  assert.equal((await sync({ since: 0, changes: [rec('nope', 'x', 1)] })).status, 400);
  assert.equal((await sync({ since: 0, changes: [{ store: 'beans', id: 'x', updatedAt: 'now', data: {} }] })).status, 400);
  assert.equal((await sync({ since: 0, changes: [rec('settings', 'other', 1)] })).status, 400);
  assert.equal((await sync({ since: 0, changes: 'x' })).status, 400);
  const r = await call('/sync', { method: 'POST', raw: '{bad' });
  assert.equal(r.status, 400);
  assert.ok((await r.json()).error);
  const big = Array.from({ length: 1001 }, (_, i) => rec('beans', 'm' + i, 1));
  assert.equal((await sync({ since: 0, changes: big })).status, 413);
  assert.equal((await call('/nowhere')).status, 404);
});

test('pagination over 600 records', async () => {
  const base = (await sync({ since: 0, changes: [] })).json.seq;
  const changes = Array.from({ length: 600 }, (_, i) => rec('beans', 'p' + i, 10000 + i, { n: i }));
  const push = await sync({ since: base, changes });
  assert.equal(push.status, 200);
  assert.equal(push.json.changes.length, 500);
  assert.equal(push.json.more, true);
  const p2 = await sync({ since: push.json.nextSince, changes: [] });
  assert.equal(p2.json.changes.length, 100);
  assert.equal(p2.json.more, false);
  assert.equal(p2.json.nextSince, base + 600);
  const ids = new Set([...push.json.changes, ...p2.json.changes].map((c) => c.id));
  assert.equal(ids.size, 600);
});

test('photos: put, get, delete, limits', async () => {
  const jpeg = new Uint8Array(2048);
  jpeg.set([0xff, 0xd8, 0xff, 0xe0]);
  for (let i = 4; i < jpeg.length; i++) jpeg[i] = i % 251;
  const put = await call('/photos/ph1', { method: 'PUT', raw: jpeg, headers: { 'Content-Type': 'image/jpeg', 'X-Bean-Id': 'b1' } });
  assert.equal(put.status, 200);
  const get = await call('/photos/ph1');
  assert.equal(get.status, 200);
  assert.equal(get.headers.get('content-type'), 'image/jpeg');
  assert.equal(get.headers.get('cache-control'), 'private, max-age=31536000, immutable');
  assert.deepEqual(new Uint8Array(await get.arrayBuffer()), jpeg);

  const big = new Uint8Array(2 * 1024 * 1024);
  big.set([0xff, 0xd8, 0xff]);
  assert.equal((await call('/photos/ph2', { method: 'PUT', raw: big, headers: { 'Content-Type': 'image/jpeg' } })).status, 413);
  assert.equal((await call('/photos/ph3', { method: 'PUT', raw: jpeg, headers: { 'Content-Type': 'text/plain' } })).status, 415);

  const near = new Uint8Array(1.8 * 1024 * 1024);
  near.set([0x89, 0x50, 0x4e, 0x47]);
  assert.equal((await call('/photos/ph4', { method: 'PUT', raw: near, headers: { 'Content-Type': 'image/png' } })).status, 200);
  assert.equal((await call('/photos/ph4')).status, 200);

  assert.equal((await call('/photos/ph1', { method: 'DELETE' })).status, 200);
  assert.equal((await call('/photos/ph1')).status, 404);
  await call('/photos/ph4', { method: 'DELETE' });
});

test('export returns records', async () => {
  const r = await call('/export');
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.ok(j.records.length >= 600);
  assert.ok(j.records.some((c) => c.deleted));
});

test('CORS preflight and origins', async () => {
  const ok = await fetch(BASE + '/sync', {
    method: 'OPTIONS',
    headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' },
  });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(ok.headers.get('access-control-allow-headers'), /Authorization/);
  assert.match(ok.headers.get('access-control-allow-headers'), /X-Bean-Id/);
  assert.match(ok.headers.get('access-control-allow-methods'), /PUT/);
  const local = await fetch(BASE + '/health', { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(local.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const evil = await fetch(BASE + '/sync', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const evilGet = await fetch(BASE + '/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(evilGet.headers.get('access-control-allow-origin'), null);
});

const allRecords = async () => (await (await call('/export')).json()).records;

test('a timestamp far in the future is set to server time and stays editable', async () => {
  const before = Date.now();
  await sync({ since: 0, changes: [rec('beans', 'fut', 9e15, { name: 'bad clock' })] });
  const stored = (await allRecords()).find((c) => c.id === 'fut');
  assert.ok(stored.updatedAt >= before && stored.updatedAt <= Date.now(), 'clamped to now: ' + stored.updatedAt);
  await new Promise((r) => setTimeout(r, 5));
  await sync({ since: 0, changes: [rec('beans', 'fut', Date.now(), { name: 'corrected' })] });
  assert.equal((await allRecords()).find((c) => c.id === 'fut').data.name, 'corrected');
  const slight = Date.now() + 60000;
  await sync({ since: 0, changes: [rec('beans', 'near', slight)] });
  assert.equal((await allRecords()).find((c) => c.id === 'near').updatedAt, slight, 'small skew is kept');
});

test('the query count stays under the free D1 cap, even for the largest batch', async () => {
  const now = Date.now();
  const big = await call('/sync', { method: 'POST', body: { since: 1e15, changes: Array.from({ length: 1000 }, (_, i) => rec('beans', 'q' + i, now)) } });
  assert.equal(big.status, 200);
  assert.ok(Number(big.headers.get('x-d1-queries')) <= 10, 'queries ' + big.headers.get('x-d1-queries'));
  // about 1.9 MB of records is split over several inserts in one transaction
  const heavy = await call('/sync', { method: 'POST', body: { since: 1e15, changes: Array.from({ length: 19 }, (_, i) => rec('beans', 'h' + i, now, { notes: 'x'.repeat(100000) })) } });
  assert.equal(heavy.status, 200);
  assert.ok(Number(heavy.headers.get('x-d1-queries')) <= 12);
  const all = await allRecords();
  assert.equal(all.filter((c) => c.id.startsWith('q') || /^h\d+$/.test(c.id)).length, 1019);
});

test('a batch with one bad change writes nothing', async () => {
  const r = await sync({ since: 0, changes: [rec('beans', 'partial1', Date.now()), rec('beans', 'bad id', Date.now())] });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /^change 1:/);
  assert.ok(!(await allRecords()).some((c) => c.id === 'partial1'));
});

test('a pull page is limited by size and still delivers everything', async () => {
  const now = Date.now();
  const start = (await sync({ since: 1e15, changes: [] })).json.seq;
  for (let k = 0; k < 4; k++) await sync({ since: 1e15, changes: Array.from({ length: 8 }, (_, i) => rec('beans', 'big' + k + '_' + i, now, { notes: 'y'.repeat(200000) })) });
  let since = start, seen = 0, pages = 0, more = true;
  while (more && pages < 10) {
    const p = (await sync({ since, changes: [] })).json;
    seen += p.changes.length; since = p.nextSince; more = p.more; pages++;
  }
  assert.equal(seen, 32);
  assert.ok(pages >= 2, 'pages ' + pages);
});

test('photos are served with nosniff', async () => {
  await call('/photos/sn', { method: 'PUT', raw: new Uint8Array([0xff, 0xd8, 0xff, 0]), headers: { 'Content-Type': 'image/jpeg' } });
  assert.equal((await call('/photos/sn')).headers.get('x-content-type-options'), 'nosniff');
});
