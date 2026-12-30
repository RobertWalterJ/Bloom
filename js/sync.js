/* Bloom sync client: optional backup and sync through the owner's own Cloudflare Worker (see worker/README.md).
   Local-first: IndexedDB stays the source of truth, sync only copies changes. Offline works exactly as before.
   Config lives in localStorage bloom:sync = { url, key, since, lastSyncAt, lastError }. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const db = B.db;
  const BIG = 9007199254740991; /* "since" for push-only calls, so the server returns nothing */
  /* 20 changes keeps even the older server (two queries a change) under the free D1 limit of 50 per request */
  const MAX_BATCH = 20, MAX_BYTES = 1500000, DEBOUNCE = 5000;
  /* the server's own limits, applied before sending */
  const MAX_RECORD = 256 * 1024, MAX_PHOTO = 1.9 * 1024 * 1024;
  const bytesOf = t => new TextEncoder().encode(t).length;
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
    closed: 'This server’s setup window has closed. Reopen it (see the server’s read-me), then connect again.',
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
      const code = res.status === 409 ? 'claimed' : msg === 'claim window closed' ? 'closed' : res.status >= 500 ? 'server' : 'request';
      const err = new SyncError(code, WORDS[code] || 'The server refused a request' + (msg ? ' (' + msg + ')' : '') + '.');
      err.status = res.status; err.detail = msg; throw err;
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
    if (s.state === 'synced') { const n = quarantined().length; return 'SYNCED ' + ago(s.lastSyncAt) + (n ? ' · ' + n + ' NOT SENT' : ''); }
    return s.state === 'idle' ? 'CONNECTED, NOT SYNCED YET' : '';
  }

  /* ---------- quarantine: a record the server will not take is set aside, listed in Settings, and tried again when it is next edited ---------- */
  const quarantine = () => db.ls.get('quarantine', {}) || {};
  const quarantined = () => Object.values(quarantine());
  async function setAside(e, reason) {
    const q = quarantine(), rec = e.store === 'settings' ? null : await db.get(e.store, e.id);
    const label = e.store === 'beans' ? 'Bag' : e.store === 'brews' ? 'Cup' : e.store === 'photos' ? 'Photo' : 'Settings';
    const name = e.store === 'beans' && rec ? String(rec.name || '').slice(0, 60) : e.store === 'brews' && rec && rec.at ? new Date(rec.at).toLocaleDateString('en-CA') : '';
    q[e.key] = { key: e.key, label, name, reason: String(reason).slice(0, 120), at: Date.now() };
    db.ls.set('quarantine', q);
    await db.outboxDone([e]);
  }
  function release(entries) {
    const q = quarantine(); let n = 0;
    entries.forEach(e => { if (q[e.key]) { delete q[e.key]; n++; } });
    if (n) db.ls.set('quarantine', q);
  }
  const refused = e => e.status === 400 || e.status === 413 || e.status === 415;

  /* ---------- push ---------- */
  const photoMeta = p => ({ id: p.id, beanId: p.beanId, w: p.w, h: p.h, at: p.at, updatedAt: p.updatedAt });
  const stampOf = t => (t > Date.now() + db.SKEW ? Date.now() : t);
  /* returns { ch } to send, { skip } to set aside, or null when there is nothing left to send */
  async function buildChange(e) {
    if (!db.ID_RE.test(e.id)) return e.deleted ? null : { skip: 'its id is not one the server accepts' };
    if (e.deleted) return { ch: { store: e.store, id: e.id, updatedAt: stampOf(e.updatedAt), deleted: true } };
    let data, updatedAt;
    if (e.store === 'settings') {
      const s = db.ls.get('settings', null); if (!s) return null;
      updatedAt = stampOf(s.updatedAt || e.updatedAt); data = Object.assign({}, s, { id: 'main', updatedAt });
    } else {
      const rec = await db.get(e.store, e.id);
      if (!rec || rec.sample) return null;
      updatedAt = stampOf(rec.updatedAt || e.updatedAt);
      if (e.store === 'photos') {
        if (!rec.blob) return null; /* placeholder for a photo still on the server */
        if (rec.blob.size > MAX_PHOTO) return { skip: 'the photo is larger than the server allows' };
        const bag = db.ID_RE.test(rec.beanId || '') ? rec.beanId : '';
        try {
          await http('/photos/' + encodeURIComponent(rec.id), { method: 'PUT', body: rec.blob, timeout: 90000,
            headers: { 'Content-Type': rec.blob.type || 'image/jpeg', 'X-Bean-Id': bag } });
        } catch (err) { if (refused(err)) return { skip: err.detail || 'the server refused the photo' }; throw err; }
        data = photoMeta(Object.assign({}, rec, { updatedAt }));
      } else data = Object.assign({}, rec, { updatedAt });
    }
    if (JSON.stringify(data).length > MAX_RECORD) return { skip: 'too large for the server (over 256 kB)' };
    return { ch: { store: e.store, id: e.id, updatedAt, data } };
  }
  /* send one batch; if the server refuses it, find the record at fault, set it aside and send the rest */
  async function send(items) {
    if (!items.length) return;
    try { await jpost('/sync', { since: BIG, changes: items.map(x => x.ch) }); }
    catch (err) {
      if (!refused(err)) throw err;
      if (items.length === 1) return setAside(items[0].e, err.detail || 'the server refused it');
      const m = /^change (\d+):\s*(.*)$/.exec(err.detail || '');
      if (m && items[+m[1]]) { await setAside(items[+m[1]].e, m[2]); return send(items.filter((x, i) => i !== +m[1])); }
      const half = Math.ceil(items.length / 2);
      await send(items.slice(0, half)); return send(items.slice(half));
    }
    for (const { e } of items) if (e.store === 'photos' && e.deleted) { try { await http('/photos/' + encodeURIComponent(e.id), { method: 'DELETE', raw: true }); } catch (x) { if (x.code === 'offline') throw x; } }
    release(items.map(x => x.e));
    await db.outboxDone(items.map(x => x.e));
  }
  async function push() {
    const entries = (await db.outboxAll()).filter(e => !(e.store === 'settings' && e.id !== 'main'));
    if (!entries.length) return 0;
    entries.sort((a, b) => (a.store === 'photos' ? 0 : 1) - (b.store === 'photos' ? 0 : 1) || a.updatedAt - b.updatedAt); /* photos first so records never point at missing images */
    let batch = [], empty = [], size = 0;
    for (const e of entries) {
      const b = await buildChange(e);
      if (!b) { empty.push(e); continue; }
      if (b.skip) { await setAside(e, b.skip); continue; }
      const n = bytesOf(JSON.stringify(b.ch)) + 1; /* the server counts UTF-8 bytes */
      if (batch.length >= MAX_BATCH || (batch.length && size + n > MAX_BYTES)) { await send(batch); batch = []; size = 0; }
      batch.push({ e, ch: b.ch }); size += n;
    }
    await send(batch);
    if (empty.length) { release(empty); await db.outboxDone(empty); }
    return entries.length;
  }

  /* ---------- pull ---------- */
  async function applyChange(c, touched) {
    if (!c || !['beans', 'brews', 'photos', 'settings'].includes(c.store) || !db.ID_RE.test(c.id)) return;
    const at = stampOf(Number(c.updatedAt) || 0);
    const local = c.store === 'settings' ? db.ls.get('settings', null) : await db.get(c.store, c.id);
    const have = local ? stampOf(local.updatedAt || 0) : -1;
    if (at <= have) return; /* local is newer or identical (our own echo) */
    if (!local && !c.deleted && c.store !== 'settings') { const gone = await db.outboxGet(c.store, c.id); if (gone && gone.deleted && gone.updatedAt >= at) return; } /* deleted here, not sent yet */
    if (c.store === 'settings') {
      if (c.deleted || !c.data) return;
      const d = db.cleanSettings(c.data); delete d.id; d.updatedAt = at;
      db.ls.set('settings', d); touched.settings = true; return;
    }
    if (c.deleted) { if (local) { await db.del(c.store, c.id, { silent: true, at }); touched[c.store] = true; } return; }
    const rec = db.clean(c.store, Object.assign({}, c.data, { id: c.id, updatedAt: at })).rec;
    if (!rec) return;
    if (c.store === 'photos') {
      /* keep any blobs we already hold; otherwise this is a placeholder fetched lazily */
      if (local) Object.assign(rec, { blob: local.blob, thumb: local.thumb, dither: local.dither, ditherFull: local.ditherFull });
      else { delete rec.blob; delete rec.thumb; delete rec.dither; delete rec.ditherFull; }
    }
    await db.put(c.store, rec, { silent: true }); touched[c.store] = true;
    await db.outboxDropIfOlder(c.store, c.id, at);
  }
  /* The cursor lives in localStorage and the notebook in IndexedDB, and a browser can clear one without the other.
     So each pull remembers a few records it left behind (the witnesses). If every remembered bag, or every remembered cup, has since
     vanished, the notebook was cleared, whatever has been logged since, and everything is pulled again. A needless full pull is harmless. */
  async function held() {
    const out = {};
    for (const store of ['beans', 'brews']) {
      const ids = (await db.all(store)).filter(r => !r.sample).map(r => r.id);
      out[store] = ids.length > 8 ? ids.slice(0, 4).concat(ids.slice(-4)) : ids;
    }
    return out;
  }
  async function cleared(seen) {
    if (!seen) return true; /* a cursor with no record of what it covered */
    for (const store of ['beans', 'brews']) {
      if (!(seen[store] || []).length) continue;
      const have = new Set((await db.all(store)).map(r => r.id));
      if (!seen[store].some(id => have.has(id))) return true;
    }
    return false;
  }
  async function pull() {
    const touched = {};
    let since = (cfg() || {}).since || 0;
    if (since > 0 && await cleared(cfg().seen)) { since = 0; save({ since: 0 }); }
    for (let guard = 0; guard < 500; guard++) {
      const r = await jpost('/sync', { since, changes: [] });
      for (const c of r.changes || []) {
        try { await applyChange(c, touched); }
        catch (e) { if (e && e.name === 'QuotaExceededError') throw e; console.warn('skipped a record from the server', e); }
      }
      since = r.nextSince != null ? r.nextSince : since;
      save({ since });
      if (!r.more) break;
    }
    save({ seen: await held() });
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
  const CANNOT_SAVE = 'This device cannot save the key. Free up some storage and try again.';
  async function firstSync(markOpts) {
    await db.markAll(markOpts);
    await syncNow();
  }
  async function connect(url) {
    const base = normUrl(url);
    let h;
    try { h = await (await http('/health', { cfg: { url: base } })).json(); } catch (e) { throw e.code === 'offline' ? new SyncError('offline', 'Could not reach that address. Check it and your connection.') : new SyncError('badurl', WORDS.badurl); }
    if (!h || h.ok !== true) throw new SyncError('badurl', WORDS.badurl);
    if (h.claimed) throw new SyncError('claimed', WORDS.claimed);
    /* a claim hands out the only copy of the key, so first make sure it can be stored */
    if (!db.ls.set('sync', cfg())) throw new SyncError('server', CANNOT_SAVE);
    const r = await http('/claim', { method: 'POST', cfg: { url: base } }).then(x => x.json());
    if (!r.key) throw new SyncError('server', WORDS.server);
    db.ls.set('sync', { url: base, key: r.key, since: 0, lastSyncAt: null, lastError: null });
    try { await firstSync(); }
    catch (e) { if (e.code === 'unauthorized') disconnect(); throw e; }
  }
  async function link(url, key) {
    const base = normUrl(url);
    if (!/^[A-Za-z0-9_-]{20,}$/.test(String(key || ''))) throw new SyncError('unauthorized', 'That link does not carry a valid key.');
    /* prove the new address and key before touching the connection this device already has */
    let probe;
    try { probe = await jpost('/sync', { since: BIG, changes: [] }, { url: base, key }); }
    catch (e) { throw e instanceof SyncError ? e : new SyncError('badurl', WORDS.badurl); }
    if (!probe || !Array.isArray(probe.changes)) throw new SyncError('badurl', WORDS.badurl);
    if (running) { try { await running; } catch (e) { /* the old connection's trouble */ } }
    const before = cfg(), mine = db.ls.get('settings', null);
    if (!db.ls.set('sync', { url: base, key, since: 0, lastSyncAt: null, lastError: null })) throw new SyncError('server', CANNOT_SAVE);
    db.ls.del('quarantine');
    /* the notebook already on the server decides the settings: ours are marked as never changed until it has answered */
    if (mine) db.ls.set('settings', Object.assign({}, mine, { updatedAt: 0 }));
    await db.outboxDropIfOlder('settings', 'main', Infinity);
    try {
      await firstSync({ settings: false });
      const now = db.ls.get('settings', null);
      if (now && now.updatedAt === 0) db.settings.set({}); /* the server had none: send ours */
    } catch (e) {
      if (e.code === 'unauthorized') {
        if (mine) db.ls.set('settings', mine);
        if (before) db.ls.set('sync', before); else disconnect();
        emit();
      }
      throw e;
    }
  }
  function disconnect() { clearTimeout(timer); clearTimeout(retryTimer); db.ls.del('sync'); db.ls.del('quarantine'); db.outboxClear().catch(() => {}); emit(); }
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
  B.sync = { quarantined, restoreAll, config: cfg, isConnected, status, statusLine, connect, link, disconnect, syncNow, poke, linkUrl, fetchPhoto, normUrl, WORDS };
})();
