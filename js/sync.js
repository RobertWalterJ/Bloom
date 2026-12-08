/* Bloom sync client: optional backup and sync through the owner's own Cloudflare Worker (see worker/README.md).
   Local-first: IndexedDB stays the source of truth, sync only copies changes. Offline works exactly as before.
   Config lives in localStorage bloom:sync = { url, key, since, lastSyncAt, lastError }. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const db = B.db;
  const BIG = 9007199254740991; /* "since" for push-only calls, so the server returns nothing */
  const MAX_BATCH = 500, MAX_BYTES = 1500000, DEBOUNCE = 5000;
  const BACKOFF = [15000, 30000, 60000, 120000, 300000, 900000];

  const cfg = () => db.ls.get('sync', null);
  const save = patch => { const c = Object.assign({}, cfg() || {}, patch); db.ls.set('sync', c); return c; };
  const isConnected = () => { const c = cfg(); return !!(c && c.url && c.key); };
  const emit = () => { try { document.dispatchEvent(new CustomEvent('bloom-sync')); } catch (e) { /* ignore */ } };

  class SyncError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const WORDS = {
    offline: 'Offline. Changes will sync later.',
    badurl: 'That address did not answer like a Bloom server. Check it and try again.',
    claimed: 'This server is already linked to another device. Use Link another device on that one.',
    unauthorized: 'The server did not accept this device’s key. Disconnect and link it again.',
    server: 'The server had a problem. Bloom will try again.'
  };

  function normUrl(u) {
    u = String(u || '').trim().replace(/\/+$/, '');
    if (!u) throw new SyncError('badurl', 'Enter the address of your sync server.');
    if (!/^https?:\/\//i.test(u)) u = (/^(localhost|127\.0\.0\.1)(:|$)/.test(u) ? 'http://' : 'https://') + u;
    try { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, ''); } catch (e) { throw new SyncError('badurl', WORDS.badurl); }
  }

  async function http(path, o) {
    o = o || {};
    const c = o.cfg || cfg();
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), o.timeout || 30000);
    let res;
    try {
      res = await fetch(c.url + path, { method: o.method || 'GET', signal: ctl.signal, body: o.body,
        headers: Object.assign({}, c.key ? { Authorization: 'Bearer ' + c.key } : {}, o.headers || {}) });
    } catch (e) { throw new SyncError('offline', WORDS.offline); }
    finally { clearTimeout(timer); }
    if (res.status === 401) throw new SyncError('unauthorized', WORDS.unauthorized);
    if (!res.ok && !o.raw) {
      let msg = ''; try { msg = (await res.json()).error || ''; } catch (e) { /* ignore */ }
      const err = new SyncError(res.status === 409 ? 'claimed' : res.status >= 500 ? 'server' : 'request', res.status === 409 ? WORDS.claimed : (res.status >= 500 ? WORDS.server : 'The server refused a request' + (msg ? ' (' + msg + ')' : '') + '.'));
      err.status = res.status; throw err;
    }
    return res;
  }
  const jpost = (path, body, c) => http(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, cfg: c }).then(r => r.json());

  /* ---------- status ---------- */
  let running = null, again = false, timer = null, retryTimer = null, fails = 0, lastStart = 0;
  function status() {
    const c = cfg();
    if (!c || !c.key) return { state: 'off' };
    if (running) return { state: 'syncing', lastSyncAt: c.lastSyncAt };
    if (c.lastError) return { state: c.lastError.code === 'offline' ? 'offline' : 'error', message: c.lastError.message, lastSyncAt: c.lastSyncAt };
    if (!navigator.onLine) return { state: 'offline', message: WORDS.offline, lastSyncAt: c.lastSyncAt };
    return { state: c.lastSyncAt ? 'synced' : 'idle', lastSyncAt: c.lastSyncAt };
  }
  function ago(t) {
    if (!t) return '';
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 1) return 'JUST NOW';
    if (m < 60) return m + ' MIN AGO';
    const h = Math.floor(m / 60);
    if (h < 24) return h + (h === 1 ? ' HOUR AGO' : ' HOURS AGO');
    const d = Math.floor(h / 24); return d + (d === 1 ? ' DAY AGO' : ' DAYS AGO');
  }
  function statusLine() {
    const s = status();
    if (s.state === 'syncing') return 'SYNCING';
    if (s.state === 'offline') return 'OFFLINE, WILL SYNC LATER';
    if (s.state === 'error') return s.message;
    if (s.state === 'synced') return 'SYNCED ' + ago(s.lastSyncAt);
    return s.state === 'idle' ? 'CONNECTED, NOT SYNCED YET' : '';
  }

  /* ---------- push ---------- */
  const photoMeta = p => ({ id: p.id, beanId: p.beanId, w: p.w, h: p.h, at: p.at, updatedAt: p.updatedAt });
  async function buildChange(e) {
    if (e.deleted) return { store: e.store, id: e.id, updatedAt: e.updatedAt, deleted: true };
    if (e.store === 'settings') {
      const s = db.ls.get('settings', null); if (!s) return null;
      return { store: 'settings', id: 'main', updatedAt: s.updatedAt || e.updatedAt, data: Object.assign({}, s, { id: 'main' }) };
    }
    const rec = await db.get(e.store, e.id);
    if (!rec || rec.sample) return null;
    const updatedAt = rec.updatedAt || e.updatedAt;
    if (e.store === 'photos') {
      if (!rec.blob) return null; /* placeholder for a photo still on the server */
      await http('/photos/' + encodeURIComponent(rec.id), { method: 'PUT', body: rec.blob, timeout: 90000,
        headers: { 'Content-Type': rec.blob.type || 'image/jpeg', 'X-Bean-Id': rec.beanId || '' } });
      return { store: 'photos', id: rec.id, updatedAt, data: photoMeta(Object.assign({}, rec, { updatedAt })) };
    }
    return { store: e.store, id: e.id, updatedAt, data: Object.assign({}, rec, { updatedAt }) };
  }
  async function push() {
    const entries = (await db.outboxAll()).filter(e => !(e.store === 'settings' && e.id !== 'main'));
    if (!entries.length) return 0;
    entries.sort((a, b) => (a.store === 'photos' ? 0 : 1) - (b.store === 'photos' ? 0 : 1) || a.updatedAt - b.updatedAt); /* photos first so records never point at missing images */
    let batch = [], done = [], size = 0;
    const flush = async () => {
      if (!batch.length) { if (done.length) await db.outboxDone(done); done = []; return; }
      await jpost('/sync', { since: BIG, changes: batch });
      for (const d of done) if (d.store === 'photos' && d.deleted) { try { await http('/photos/' + encodeURIComponent(d.id), { method: 'DELETE', raw: true }); } catch (e) { if (e.code === 'offline') throw e; } }
      await db.outboxDone(done); batch = []; done = []; size = 0;
    };
    for (const e of entries) {
      const ch = await buildChange(e);
      if (!ch) { done.push(e); continue; }
      const n = JSON.stringify(ch).length;
      if (batch.length >= MAX_BATCH || (batch.length && size + n > MAX_BYTES)) await flush();
      batch.push(ch); done.push(e); size += n;
    }
    await flush();
    return entries.length;
  }

  /* ---------- pull ---------- */
  async function applyChange(c, touched) {
    const local = c.store === 'settings' ? db.ls.get('settings', null) : await db.get(c.store, c.id);
    const have = local ? (local.updatedAt || 0) : -1;
    if (c.updatedAt <= have) return; /* local is newer or identical (our own echo) */
    if (c.store === 'settings') {
      if (c.deleted || !c.data) return;
      const d = Object.assign({}, c.data); delete d.id; d.updatedAt = c.updatedAt;
      db.ls.set('settings', d); touched.settings = true; return;
    }
    if (c.deleted) { if (local) { await db.del(c.store, c.id, { silent: true, at: c.updatedAt }); touched[c.store] = true; } return; }
    const rec = Object.assign({}, c.data, { id: c.id, updatedAt: c.updatedAt });
    if (c.store === 'photos') {
      /* keep any blobs we already hold; otherwise this is a placeholder fetched lazily */
      if (local) Object.assign(rec, { blob: local.blob, thumb: local.thumb, dither: local.dither, ditherFull: local.ditherFull });
    }
    await db.put(c.store, rec, { silent: true }); touched[c.store] = true;
    await db.outboxDropIfOlder(c.store, c.id, c.updatedAt);
  }
  async function pull() {
    const touched = {};
    let since = (cfg() || {}).since || 0;
    // The cursor lives in localStorage and the notebook in IndexedDB, and a browser can clear one without the other.
    // If this device holds no real bags or cups but the cursor says it has pulled before, pull everything again.
    if (since > 0) {
      const [beans, brews] = await Promise.all([db.all('beans'), db.all('brews')]);
      if (!beans.some(b => !b.sample) && !brews.some(b => !b.sample)) { since = 0; save({ since: 0 }); }
    }
    for (let guard = 0; guard < 500; guard++) {
      const r = await jpost('/sync', { since, changes: [] });
      for (const c of r.changes || []) await applyChange(c, touched);
      since = r.nextSince != null ? r.nextSince : since;
      save({ since });
      if (!r.more) break;
    }
    return touched;
  }

  /* ---------- run ---------- */
  async function cycle() {
    const pushed = await push();
    const touched = await pull();
    save({ lastSyncAt: Date.now(), lastError: null });
    fails = 0;
    if (pushed && B.sound) B.sound.play('sync'); /* only when local changes went up */
    if (Object.keys(touched).length && B.app && B.app.afterSync) { try { await B.app.afterSync(touched); } catch (e) { /* ignore */ } }
  }
  function syncNow() {
    if (!isConnected()) return Promise.resolve(false);
    if (running) { again = true; return running; }
    clearTimeout(timer); clearTimeout(retryTimer);
    lastStart = Date.now();
    running = (async () => {
      await null; /* let `running` be assigned before anything can finish */
      emit();
      try {
        if (!navigator.onLine) throw new SyncError('offline', WORDS.offline);
        await cycle();
        return true;
      } catch (e) {
        const err = e instanceof SyncError ? e : new SyncError('server', WORDS.server);
        save({ lastError: { code: err.code, message: err.message, at: Date.now() } });
        if (err.code !== 'unauthorized') { retryTimer = setTimeout(() => syncNow(), BACKOFF[Math.min(fails, BACKOFF.length - 1)]); fails++; }
        throw err;
      } finally {
        running = null; emit();
        if (again) { again = false; setTimeout(() => syncNow().catch(() => {}), 300); }
      }
    })();
    return running;
  }
  const quiet = () => syncNow().catch(() => {});
  function poke() { if (!isConnected()) return; clearTimeout(timer); timer = setTimeout(quiet, DEBOUNCE); }

  /* ---------- connect, link, disconnect ---------- */
  async function firstSync(markOpts) {
    await db.markAll(markOpts);
    try { await syncNow(); }
    catch (e) { if (e.code === 'unauthorized') { disconnect(); } throw e; }
  }
  async function connect(url) {
    const base = normUrl(url);
    let h;
    try { h = await (await http('/health', { cfg: { url: base } })).json(); } catch (e) { throw e.code === 'offline' ? new SyncError('offline', 'Could not reach that address. Check it and your connection.') : new SyncError('badurl', WORDS.badurl); }
    if (!h || h.ok !== true) throw new SyncError('badurl', WORDS.badurl);
    if (h.claimed) throw new SyncError('claimed', WORDS.claimed);
    const r = await http('/claim', { method: 'POST', cfg: { url: base } }).then(x => x.json());
    if (!r.key) throw new SyncError('server', WORDS.server);
    db.ls.set('sync', { url: base, key: r.key, since: 0, lastSyncAt: null, lastError: null });
    await firstSync();
  }
  async function link(url, key) {
    const base = normUrl(url);
    if (!/^[A-Za-z0-9_-]{20,}$/.test(String(key || ''))) throw new SyncError('unauthorized', 'That link does not carry a valid key.');
    db.ls.set('sync', { url: base, key, since: 0, lastSyncAt: null, lastError: null });
    await firstSync({ settings: false }); /* the notebook already on the server decides the settings */
  }
  function disconnect() { clearTimeout(timer); clearTimeout(retryTimer); db.ls.del('sync'); db.outboxClear().catch(() => {}); emit(); }
  const linkUrl = () => {
    const c = cfg(); if (!c) return '';
    return location.origin + location.pathname + '#/link?u=' + encodeURIComponent(c.url) + '&k=' + encodeURIComponent(c.key);
  };

  /* ---------- photos from the server, fetched when a view first needs them ---------- */
  const inflight = new Map();
  function fetchPhoto(rec) {
    if (rec.blob) return Promise.resolve(rec);
    if (!isConnected() || !navigator.onLine) return Promise.resolve(null);
    if (inflight.has(rec.id)) return inflight.get(rec.id);
    const p = (async () => {
      try {
        const res = await http('/photos/' + encodeURIComponent(rec.id), { timeout: 60000 });
        const blob = await res.blob();
        const cur = (await db.get('photos', rec.id)) || rec; if (cur.blob) return cur;
        const d = await db.derivePhoto(blob);
        const full = Object.assign({}, cur, { blob, thumb: d.thumb, dither: d.dither });
        await db.put('photos', full, { silent: true });
        return full;
      } catch (e) { return null; } finally { inflight.delete(rec.id); }
    })();
    inflight.set(rec.id, p); return p;
  }

  /* ---------- triggers ---------- */
  window.addEventListener('online', () => { fails = 0; quiet(); });
  window.addEventListener('offline', emit);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && isConnected() && Date.now() - lastStart > 15000) quiet(); });
  setTimeout(() => { if (isConnected()) quiet(); }, 1500);

  async function restoreAll() { save({ since: 0 }); return syncNow(); }
  B.sync = { restoreAll, config: cfg, isConnected, status, statusLine, connect, link, disconnect, syncNow, poke, linkUrl, fetchPhoto, normUrl, WORDS };
})();
