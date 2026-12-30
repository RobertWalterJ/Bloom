// Bloom sync server: Cloudflare Worker + D1. Single user, first device claims the server.

const VERSION = '1.0.0';
const STORES = new Set(['beans', 'brews', 'photos', 'settings']);
const MAX_SYNC_BYTES = 2 * 1024 * 1024;
const MAX_CHANGES = 1000;
const PAGE_LIMIT = 500;
const MAX_RECORD_BYTES = 256 * 1024;
const MAX_PHOTO_BYTES = 1.9 * 1024 * 1024;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
// A timestamp this far ahead of the server clock is treated as wrong and set to now.
const SKEW_MS = 5 * 60 * 1000;
// The free D1 plan allows 50 queries per Worker invocation, and every statement in a batch counts.
// A sync uses a fixed handful plus one insert per CHUNK_BYTES of changes; anything that would pass the budget is refused before writing.
const QUERY_BUDGET = 40;
const CHUNK_BYTES = 900 * 1024;
const MAX_PAGE_BYTES = 4 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function originAllowed(origin) {
  if (!origin) return false;
  if (origin === 'https://robertwalterj.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function corsHeaders(origin) {
  if (!originAllowed(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Bean-Id',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors },
  });
}

async function sha256Hex(input) {
  const buf = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function base64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getMeta(env, k) {
  const row = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind(k).first();
  return row ? row.v : null;
}

async function authorize(request, env) {
  const stored = await getMeta(env, 'key_hash');
  const header = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  if (!stored || !m) throw new HttpError(401, 'unauthorized');
  const presented = await sha256Hex(m[1]);
  if (!constantTimeEqual(presented, stored)) throw new HttpError(401, 'unauthorized');
}

async function readJson(request, maxBytes) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > maxBytes) throw new HttpError(413, 'body too large');
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new HttpError(413, 'body too large');
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
}

const clampTime = (t, now) => (t > now + SKEW_MS ? now : t);

function validateChange(c, index, now) {
  const bad = (msg) => new HttpError(400, `change ${index}: ${msg}`);
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw bad('must be an object');
  if (typeof c.store !== 'string' || !STORES.has(c.store)) throw bad('invalid store');
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) throw bad('invalid id');
  if (typeof c.updatedAt !== 'number' || !Number.isFinite(c.updatedAt) || c.updatedAt < 0) throw bad('invalid updatedAt');
  if (c.store === 'settings' && c.id !== 'main') throw bad('settings id must be main');
  const deleted = c.deleted === true;
  if (c.deleted !== undefined && typeof c.deleted !== 'boolean') throw bad('deleted must be boolean');
  let data = null;
  if (!deleted) {
    if (!c.data || typeof c.data !== 'object' || Array.isArray(c.data)) throw bad('data must be an object');
    if (c.data.id !== undefined && c.data.id !== c.id) throw bad('data.id does not match id');
    data = JSON.stringify(c.data);
    if (data.length > MAX_RECORD_BYTES) throw bad('record too large');
  }
  return { store: c.store, id: c.id, updatedAt: clampTime(Math.floor(c.updatedAt), now), deleted: deleted ? 1 : 0, data };
}

// Changes are written many rows at a time from one JSON parameter, so the query count does not grow with the batch.
function chunkChanges(valid) {
  const enc = new TextEncoder();
  const chunks = [];
  let rows = [];
  let size = 0;
  valid.forEach((c, n) => {
    const row = JSON.stringify({ s: c.store, i: c.id, u: c.updatedAt, x: c.deleted, d: c.data, n });
    const bytes = enc.encode(row).length;
    if (rows.length && size + bytes > CHUNK_BYTES) {
      chunks.push('[' + rows.join(',') + ']');
      rows = [];
      size = 0;
    }
    rows.push(row);
    size += bytes;
  });
  if (rows.length) chunks.push('[' + rows.join(',') + ']');
  return chunks;
}

async function handleSync(request, env) {
  const body = await readJson(request, MAX_SYNC_BYTES);
  if (!body || typeof body !== 'object') throw new HttpError(400, 'invalid body');
  const since = body.since === undefined ? 0 : body.since;
  if (typeof since !== 'number' || !Number.isFinite(since) || since < 0) throw new HttpError(400, 'invalid since');
  const changes = body.changes === undefined ? [] : body.changes;
  if (!Array.isArray(changes)) throw new HttpError(400, 'changes must be an array');
  if (changes.length > MAX_CHANGES) throw new HttpError(413, 'too many changes');
  const now = Date.now();
  const valid = changes.map((c, i) => validateChange(c, i, now));

  // auth (1) + seq read + page read; a write adds the seed, repair and seq update statements and one insert per chunk.
  let queries = 3;
  if (valid.length) {
    const chunks = chunkChanges(valid);
    queries += 3 + chunks.length;
    if (queries > QUERY_BUDGET) throw new HttpError(413, 'too many changes for one request');
    const stmts = [
      env.DB.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('seq', '0')"),
      // records already stuck in the future (bad clock, crafted file) become editable again
      env.DB.prepare('UPDATE records SET updated_at = ?1 WHERE updated_at > ?2').bind(now, now + SKEW_MS),
    ];
    for (const chunk of chunks) {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO records (store, id, updated_at, deleted, data, seq)
           SELECT json_extract(j.value, '$.s'), json_extract(j.value, '$.i'), json_extract(j.value, '$.u'),
                  json_extract(j.value, '$.x'), json_extract(j.value, '$.d'),
                  (SELECT CAST(v AS INTEGER) FROM meta WHERE k = 'seq') + json_extract(j.value, '$.n') + 1
           FROM json_each(?1) AS j WHERE true
           ON CONFLICT(store, id) DO UPDATE SET
             updated_at = excluded.updated_at, deleted = excluded.deleted,
             data = excluded.data, seq = excluded.seq
           WHERE excluded.updated_at > records.updated_at`
        ).bind(chunk)
      );
    }
    stmts.push(
      env.DB.prepare(
        "UPDATE meta SET v = CAST(MAX(CAST(v AS INTEGER), COALESCE((SELECT MAX(seq) FROM records), 0)) AS TEXT) WHERE k = 'seq'"
      )
    );
    await env.DB.batch(stmts);
  }

  const seq = Number((await getMeta(env, 'seq')) || 0);
  // A page stops at PAGE_LIMIT rows or about MAX_PAGE_BYTES of data, always with at least one row.
  const { results } = await env.DB.prepare(
    `SELECT store, id, updated_at, deleted, data, seq FROM (
       SELECT store, id, updated_at, deleted, data, seq,
              SUM(COALESCE(LENGTH(data), 0)) OVER (ORDER BY seq) - COALESCE(LENGTH(data), 0) AS before
       FROM records WHERE seq > ?1 ORDER BY seq ASC LIMIT ?2
     ) WHERE before < ?3 ORDER BY seq ASC`
  )
    .bind(Math.floor(since), PAGE_LIMIT, MAX_PAGE_BYTES)
    .all();
  const nextSince = results.length ? results[results.length - 1].seq : Math.max(Math.floor(since), seq);
  return { body: { seq, changes: results.map(rowToChange), more: results.length > 0 && nextSince < seq, nextSince }, queries };
}

function rowToChange(r) {
  return {
    store: r.store,
    id: r.id,
    updatedAt: clampTime(r.updated_at, Date.now()),
    deleted: !!r.deleted,
    data: r.data ? JSON.parse(r.data) : null,
  };
}

async function handlePhoto(request, env, id, cors) {
  if (!ID_RE.test(id)) throw new HttpError(400, 'invalid photo id');
  const method = request.method;
  if (method === 'PUT') {
    const mime = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (mime !== 'image/jpeg' && mime !== 'image/png') throw new HttpError(415, 'only image/jpeg or image/png');
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_PHOTO_BYTES) throw new HttpError(413, 'photo too large');
    const buf = await request.arrayBuffer();
    if (buf.byteLength === 0) throw new HttpError(400, 'empty body');
    if (buf.byteLength > MAX_PHOTO_BYTES) throw new HttpError(413, 'photo too large');
    const head = new Uint8Array(buf.slice(0, 4));
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    if ((mime === 'image/jpeg' && !isJpeg) || (mime === 'image/png' && !isPng)) {
      throw new HttpError(400, 'body does not match content type');
    }
    const beanId = (request.headers.get('X-Bean-Id') || '').slice(0, 64) || null;
    await env.DB.prepare(
      `INSERT INTO photos (id, bean_id, mime, bytes, size, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(id) DO UPDATE SET bean_id = excluded.bean_id, mime = excluded.mime,
         bytes = excluded.bytes, size = excluded.size, updated_at = excluded.updated_at`
    )
      .bind(id, beanId, mime, buf, buf.byteLength, Date.now())
      .run();
    return json({ ok: true, id, size: buf.byteLength }, 200, cors);
  }
  if (method === 'GET') {
    const row = await env.DB.prepare('SELECT mime, bytes FROM photos WHERE id = ?').bind(id).first();
    if (!row) throw new HttpError(404, 'not found');
    const bytes = row.bytes instanceof ArrayBuffer ? new Uint8Array(row.bytes) : Uint8Array.from(row.bytes);
    return new Response(bytes, {
      status: 200,
      headers: { 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', ...cors },
    });
  }
  if (method === 'DELETE') {
    await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(id).run();
    return json({ ok: true }, 200, cors);
  }
  throw new HttpError(405, 'method not allowed');
}

async function handleExport(env) {
  const { results } = await env.DB.prepare(
    'SELECT store, id, updated_at, deleted, data, seq FROM records ORDER BY seq ASC'
  ).all();
  const photos = await env.DB.prepare('SELECT id, bean_id, mime, size, updated_at FROM photos ORDER BY updated_at ASC').all();
  return {
    exportedAt: Date.now(),
    version: VERSION,
    seq: Number((await getMeta(env, 'seq')) || 0),
    records: results.map(rowToChange),
    photoFiles: photos.results.map((p) => ({ id: p.id, beanId: p.bean_id, mime: p.mime, size: p.size, updatedAt: p.updated_at })),
  };
}

async function route(request, env, cors) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;

  if (path === '/health' && method === 'GET') {
    const claimed = !!(await getMeta(env, 'key_hash'));
    return json({ ok: true, claimed, version: VERSION }, 200, cors);
  }
  if (path === '/claim') {
    if (method !== 'POST') throw new HttpError(405, 'method not allowed');
    // Only the app's own pages (and local development) may claim: another website must not be able to take an unclaimed server.
    if (!originAllowed(request.headers.get('Origin'))) throw new HttpError(403, 'origin not allowed');
    if (await getMeta(env, 'key_hash')) throw new HttpError(409, 'claimed');
    // And only for a short time after setup (or after the owner reopens it, see README). An Origin header can be forged outside a browser.
    const until = Number((await getMeta(env, 'claim_until')) || 0);
    if (!(Date.now() < until)) throw new HttpError(403, 'claim window closed');
    const key = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await sha256Hex(key);
    // Atomic: only the first insert succeeds.
    const res = await env.DB.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('key_hash', ?)").bind(hash).run();
    if (!res.meta || res.meta.changes !== 1) throw new HttpError(409, 'claimed');
    return json({ key }, 200, cors);
  }

  await authorize(request, env);

  if (path === '/sync') {
    if (method !== 'POST') throw new HttpError(405, 'method not allowed');
    const { body, queries } = await handleSync(request, env);
    return json(body, 200, { ...cors, 'X-D1-Queries': String(queries) });
  }
  if (path === '/export') {
    if (method !== 'GET') throw new HttpError(405, 'method not allowed');
    return json(await handleExport(env), 200, cors);
  }
  const pm = /^\/photos\/([^/]+)$/.exec(path);
  if (pm) return handlePhoto(request, env, decodeURIComponent(pm[1]), cors);
  throw new HttpError(404, 'not found');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const cors = corsHeaders(origin);
    if (request.method === 'OPTIONS') {
      if (origin && !originAllowed(origin)) return json({ error: 'origin not allowed' }, 403, {});
      return new Response(null, { status: 204, headers: cors });
    }
    try {
      return await route(request, env, cors);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status, cors);
      console.error('unhandled', e && e.message);
      return json({ error: 'internal error' }, 500, cors);
    }
  },
};
