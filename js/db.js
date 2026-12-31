/* Bloom data layer: IndexedDB (beans, brews, photos), settings in localStorage. Every name carries the bloom prefix. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const DB_NAME = 'bloom-notebook';
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

  /* localStorage, always guarded and always prefixed */
  const ls = {
    get(key, fallback) { try { const v = localStorage.getItem('bloom:' + key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(key, val) { try { localStorage.setItem('bloom:' + key, JSON.stringify(val)); return true; } catch (e) { return false; } },
    del(key) { try { localStorage.removeItem('bloom:' + key); } catch (e) { /* ignore */ } },
    wipe() { try { Object.keys(localStorage).filter(k => k.startsWith('bloom:')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* ignore */ } }
  };

  /* ---------- record hygiene ----------
     Every record that arrives from outside (import, sync) and every stored record at startup is put into the shape the screens expect:
     arrays stay arrays, numbers are finite or null, strings are capped, ids are safe. Nothing here may throw. */
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  const SKEW = 5 * 60e3; /* a timestamp further ahead than this is a wrong clock or a crafted file */
  const okId = id => typeof id === 'string' && ID_RE.test(id);
  const hash = t => { let a = 2166136261, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) + c) >>> 0; } return a.toString(36) + b.toString(36); };
  const fixId = id => (okId(id) ? id : 'fix-' + hash(String(id)));
  const clampTime = t => (t > Date.now() + SKEW ? Date.now() : t);
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const text = (v, max) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '').slice(0, max);
  const numOrNull = v => (v === null || v === '' || typeof v === 'boolean' || typeof v === 'object' || !Number.isFinite(+v) ? null : +v);
  const texts = (v, max, len) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\n]/) : []).map(x => text(x, len).trim()).filter(Boolean).slice(0, max);
  /* apply fn to each listed field that is present; absent fields are left absent */
  const each = (o, keys, fn) => keys.split(' ').forEach(k => { if (o[k] !== undefined && o[k] !== null) o[k] = fn(o[k]); });
  function cleanGrind(g) {
    if (!isObj(g)) return {};
    each(g, 'grinder descriptor source kind', v => text(v, 200)); each(g, 'setting index', numOrNull);
    if (g.value !== undefined && g.value !== null && typeof g.value !== 'number') g.value = text(g.value, 200);
    return g;
  }
  const CLEAN = {
    beans(o) {
      o.name = text(o.name, 200);
      each(o, 'roaster country region producer station process boughtFrom beanName', v => text(v, 200));
      each(o, 'roastLevel roastDate openedDate', v => text(v, 40));
      if (o.style === 'massmarket') o.style = 'everyday'; /* mass market is stored as 'everyday' */
      if (o.style !== undefined && !(typeof o.style === 'string' && /^[a-z0-9-]{1,32}$/.test(o.style))) delete o.style;
      if (o.styleAuto !== undefined && typeof o.styleAuto !== 'boolean') delete o.styleAuto; /* true: Bloom set the style; false: the owner did */
      each(o, 'notes', v => text(v, 20000)); each(o, 'nextBagNote endNote', v => text(v, 2000));
      each(o, 'price weightG altitudeM createdAt updatedAt endedAt', numOrNull);
      each(o, 'price weightG', v => (v < 0 ? null : v));
      o.photoIds = (Array.isArray(o.photoIds) ? o.photoIds : []).filter(okId).slice(0, 50);
      o.varieties = texts(o.varieties, 30, 100); o.bagNotes = texts(o.bagNotes, 60, 200);
      if (o.components !== undefined) o.components = (Array.isArray(o.components) ? o.components : []).filter(isObj).slice(0, 5).map(c => {
        each(c, 'country region producer station process', v => text(v, 200)); each(c, 'share', numOrNull);
        if (c.varieties !== undefined) c.varieties = texts(c.varieties, 30, 100);
        return c;
      });
      if (o.status !== undefined && !['active', 'finished', 'tossed'].includes(o.status)) o.status = 'active';
      if (o.shopGrind !== undefined && o.shopGrind !== null) o.shopGrind = isObj(o.shopGrind) ? cleanGrind(o.shopGrind) : null;
    },
    brews(o) {
      o.beanId = o.beanId === '' || o.beanId == null ? '' : fixId(o.beanId);
      const methods = (window.KB && window.KB.methods) || {};
      if (!Object.prototype.hasOwnProperty.call(methods, o.method)) o.method = 'pourover';
      each(o, 'brewer volumeMode variant beanName beanRoaster', v => text(v, 200)); each(o, 'comment', v => text(v, 20000));
      each(o, 'at updatedAt doseG waterG ratio tempC targetMl', numOrNull);
      /* numbers no brew can have are pulled into range */
      each(o, 'doseG', v => Math.min(100, Math.max(0, v))); each(o, 'waterG', v => Math.min(3000, Math.max(0, v))); each(o, 'targetMl', v => Math.min(3000, Math.max(0, v)));
      if (o.tempC != null) o.tempC = o.tempC > 0 ? Math.min(100, Math.max(50, o.tempC)) : null;
      if (!o.at) o.at = o.updatedAt || Date.now();
      const r = numOrNull(o.rating); o.rating = r != null && r > 0 && r <= 5 ? r : null;
      o.tasted = texts(o.tasted, 60, 200); o.issues = texts(o.issues, 40, 60);
      /* just-about-right answers: -1 too little, 0 just right, 1 too much; anything else is dropped */
      if (o.jar !== undefined) { const j = {}; if (isObj(o.jar)) ['strength', 'acidity', 'bitterness'].forEach(k => { if ([-1, 0, 1].includes(o.jar[k])) j[k] = o.jar[k]; }); if (Object.keys(j).length) o.jar = j; else delete o.jar; }
      if (o.tastedCool !== undefined && o.tastedCool !== true) delete o.tastedCool;
      o.attrs = isObj(o.attrs) ? o.attrs : {}; Object.keys(o.attrs).forEach(k => { const v = numOrNull(o.attrs[k]); if (v == null) delete o.attrs[k]; else o.attrs[k] = v; });
      o.bagMatch = isObj(o.bagMatch) ? o.bagMatch : {}; Object.keys(o.bagMatch).forEach(k => { if (!['found', 'faint', 'missed'].includes(o.bagMatch[k])) delete o.bagMatch[k]; });
      o.grind = cleanGrind(o.grind);
      o.timing = isObj(o.timing) ? o.timing : {};
      each(o.timing, 'bloomWaterG bloomS totalS steepS', numOrNull);
      o.timing.laps = (Array.isArray(o.timing.laps) ? o.timing.laps : []).filter(isObj).slice(0, 20).map(l => ({ label: text(l.label, 80), atS: numOrNull(l.atS) || 0 }));
      if (o.adjustments !== undefined) o.adjustments = (Array.isArray(o.adjustments) ? o.adjustments : []).filter(isObj).slice(0, 20);
      if (o.pourPlan !== undefined && o.pourPlan !== null) {
        if (!isObj(o.pourPlan)) o.pourPlan = null;
        else { each(o.pourPlan, 'pours bloomS bloomMult', numOrNull); each(o.pourPlan, 'swirl endText bloomHow', v => text(v, 200)); Object.keys(o.pourPlan).forEach(k => { if (o.pourPlan[k] === null) delete o.pourPlan[k]; }); }
      }
    },
    photos(o) { o.beanId = o.beanId == null || o.beanId === '' ? o.beanId : fixId(o.beanId); each(o, 'w h at updatedAt', numOrNull); }
  };
  /* returns { rec, reason }: reason is '' when nothing had to change. rec is null only when the input is not a record at all. */
  function clean(store, input) {
    if (!isObj(input)) return { rec: null, reason: 'not a record' };
    const o = Object.assign({}, input), reasons = [];
    if (store !== 'photos') { try { Object.keys(o).forEach(k => { if (o[k] && typeof o[k] === 'object') o[k] = structuredClone(o[k]); }); } catch (e) { /* keep the shallow copy */ } }
    const before = store === 'photos' ? '' : JSON.stringify(o);
    if (!okId(o.id)) { o.id = fixId(o.id); reasons.push('unsafe id replaced'); }
    try { CLEAN[store](o); } catch (e) { return { rec: null, reason: 'could not be read' }; }
    if (o.updatedAt > Date.now() + SKEW) { o.updatedAt = Date.now(); reasons.push('date in the future corrected'); }
    if (!reasons.length && before && JSON.stringify(o) !== before) reasons.push('fields repaired');
    return { rec: o, reason: reasons.join(', ') };
  }
  function cleanSettings(s) {
    if (!isObj(s)) return {};
    const o = Object.assign({}, s);
    each(o, 'volumeMode defaultMethod defaultGrinder units', v => text(v, 200)); each(o, 'updatedAt', v => clampTime(numOrNull(v) || 0));
    if (o.roasters !== undefined) o.roasters = (Array.isArray(o.roasters) ? o.roasters : []).filter(isObj).slice(0, 100).map(r => ({ name: text(r.name, 200), city: text(r.city, 200) })).filter(r => r.name);
    if (o.styles !== undefined) o.styles = (Array.isArray(o.styles) ? o.styles : []).filter(isObj).map(x => ({ id: text(x.id, 32), name: text(x.name, 24).trim() }))
      .filter((x, i, a) => /^[a-z0-9-]{1,32}$/.test(x.id) && !['specialty', 'everyday', 'massmarket', 'all'].includes(x.id) && x.name && a.findIndex(y => y.id === x.id) === i).slice(0, 4);
    if (o.grinders !== undefined) o.grinders = (Array.isArray(o.grinders) ? o.grinders : []).filter(isObj).slice(0, 30).map(g => ({ name: text(g.name, 200), min: numOrNull(g.min) || 0, max: numOrNull(g.max) || 0, unit: text(g.unit, 20) || 'setting' }));
    if (o.methods !== undefined) { const m = {}; if (isObj(o.methods)) ['pourover', 'frenchpress', 'aeropress'].forEach(k => { if (isObj(o.methods[k])) { const within = (v, lo, hi) => (v == null ? null : Math.min(hi, Math.max(lo, v))); m[k] = { ratio: within(numOrNull(o.methods[k].ratio), 13, 19), tempC: within(numOrNull(o.methods[k].tempC), 80, 100) }; } }); o.methods = m; }
    return o;
  }

  /* IndexedDB */
  let opening, erasing = false;
  function open() {
    if (erasing) return Promise.reject(new Error('Bloom is erasing its data.'));
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 2);
      r.onupgradeneeded = () => {
        const d = r.result, has = n => d.objectStoreNames.contains(n);
        if (!has('beans')) d.createObjectStore('beans', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
        if (!has('brews')) { const br = d.createObjectStore('brews', { keyPath: 'id' }); br.createIndex('beanId', 'beanId'); br.createIndex('at', 'at'); }
        if (!has('photos')) d.createObjectStore('photos', { keyPath: 'id' }).createIndex('beanId', 'beanId');
        if (!has('outbox')) d.createObjectStore('outbox', { keyPath: 'key' }); /* v2: changes waiting to sync, incl. delete tombstones */
      };
      r.onsuccess = () => {
        const d = r.result;
        /* another tab is erasing (or upgrading) the database: let go of it at once, then start again */
        d.onversionchange = () => { d.close(); opening = null; setTimeout(() => location.reload(), 300); };
        resolve(d);
      };
      r.onerror = () => reject(r.error);
    });
    return opening;
  }
  function run(store, mode, fn) {
    return open().then(d => new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
      t.onerror = t.onabort = () => reject(t.error);
    }));
  }
  /* Sync outbox. Only records that sync (beans, brews, photos, settings) are tracked, never sample data, and only while this device is
     connected to a sync server. Deletes leave a tombstone entry. Writes with { silent: true } (pulled records, caches) are not tracked. */
  const SYNCED = { beans: 1, brews: 1, photos: 1 };
  const tracking = () => { const c = ls.get('sync', null); return !!(c && c.key); };
  const okey = (store, id) => store + ':' + id;
  const rev = () => Date.now() + '.' + Math.random().toString(36).slice(2, 7);
  const poke = () => { try { if (B.sync && B.sync.poke) B.sync.poke(); } catch (e) { /* ignore */ } };
  function multi(stores, mode, fn) {
    return open().then(d => new Promise((resolve, reject) => {
      const t = d.transaction(stores, mode);
      fn.apply(null, stores.map(n => t.objectStore(n)));
      t.oncomplete = () => resolve();
      t.onerror = t.onabort = () => reject(t.error);
    }));
  }
  function stamp(store, obj, opts) {
    if (!SYNCED[store] || opts.silent || obj.sample) return false;
    if (!opts.keep || !obj.updatedAt) obj.updatedAt = Date.now();
    obj.updatedAt = clampTime(obj.updatedAt);
    return tracking();
  }
  const entry = (store, o) => ({ key: okey(store, o.id), store, id: o.id, updatedAt: o.updatedAt || Date.now(), deleted: false, rev: rev() });

  const db = {
    uid, ls, open, tracking,
    /* outbox access for js/sync.js */
    outboxAll: () => run('outbox', 'readonly', s => s.getAll()),
    outboxDone: (list) => multi(['outbox'], 'readwrite', ob => list.forEach(e => {
      const g = ob.get(e.key); g.onsuccess = () => { if (g.result && g.result.rev === e.rev) ob.delete(e.key); };
    })),
    outboxClear: () => run('outbox', 'readwrite', s => s.clear()),
    outboxGet: (store, id) => run('outbox', 'readonly', s => s.get(okey(store, id))),
    outboxMark: (store, id, deleted) => run('outbox', 'readwrite', s => s.put({ key: okey(store, id), store, id, updatedAt: Date.now(), deleted: !!deleted, rev: rev() })),
    /* queue every real (non-sample) record, used at the first sync with a server */
    outboxDropIfOlder: (store, id, at) => multi(['outbox'], 'readwrite', ob => { const g = ob.get(okey(store, id)); g.onsuccess = () => { if (g.result && g.result.updatedAt <= at) ob.delete(okey(store, id)); }; }),
    async markAll(o) {
      for (const store of Object.keys(SYNCED)) {
        for (const r of await run(store, 'readonly', s => s.getAll())) {
          if (r.sample || (store === 'photos' && !r.blob)) continue;
          if (!r.updatedAt) { r.updatedAt = r.at || r.createdAt || Date.now(); await run(store, 'readwrite', s => s.put(r)); }
          await run('outbox', 'readwrite', s => s.put(entry(store, r)));
        }
      }
      if (!(o && o.settings === false) && ls.get('settings', null)) await db.outboxMark('settings', 'main', false);
    },
    all: store => run(store, 'readonly', s => s.getAll()),
    get: (store, id) => run(store, 'readonly', s => s.get(id)),
    byIndex: (store, index, key) => run(store, 'readonly', s => s.index(index).getAll(IDBKeyRange.only(key))),
    put(store, obj, opts) {
      opts = opts || {};
      const track = stamp(store, obj, opts);
      if (!track) return run(store, 'readwrite', s => s.put(obj));
      return multi([store, 'outbox'], 'readwrite', (s, ob) => { s.put(obj); ob.put(entry(store, obj)); }).then(poke);
    },
    putMany(store, list, opts) {
      opts = opts || {};
      let any = false; list.forEach(o => { if (stamp(store, o, opts)) any = true; });
      if (!any) return run(store, 'readwrite', s => { list.forEach(o => s.put(o)); });
      return multi([store, 'outbox'], 'readwrite', (s, ob) => list.forEach(o => { s.put(o); if (!o.sample) ob.put(entry(store, o)); })).then(poke);
    },
    /* delete a record; real records leave a tombstone for the server, sample data never does */
    del(store, id, opts) {
      opts = opts || {};
      if (!SYNCED[store]) return run(store, 'readwrite', s => s.delete(id));
      return multi([store, 'outbox'], 'readwrite', (s, ob) => {
        const g = s.get(id);
        g.onsuccess = () => {
          const rec = g.result; s.delete(id);
          if (opts.silent) { if (rec) { const k = ob.get(okey(store, id)); k.onsuccess = () => { if (k.result && k.result.updatedAt <= (opts.at || Infinity)) ob.delete(okey(store, id)); }; } return; }
          if (!rec) return;
          if (rec.sample || !tracking()) ob.delete(okey(store, id));
          else ob.put({ key: okey(store, id), store, id, updatedAt: Date.now(), deleted: true, rev: rev() });
        };
      }).then(() => { if (!opts.silent) poke(); });
    },
    clear: store => run(store, 'readwrite', s => s.clear()),
    async deleteBean(id) {
      const brews = await db.byIndex('brews', 'beanId', id);
      const photos = await run('photos', 'readonly', s => s.index('beanId').getAllKeys(id));
      await Promise.all([...brews.map(b => db.del('brews', b.id)), ...photos.map(p => db.del('photos', p)), db.del('beans', id)]);
    },
    /* Resolves only once the database is really gone; only then are the settings and the sync key removed.
       onBlocked is called when another tab will not let go: the erase finishes as soon as that tab is closed. */
    async eraseAll(onBlocked) {
      const d = await open(); d.close(); opening = null; erasing = true;
      try {
        await new Promise((res, rej) => {
          const r = indexedDB.deleteDatabase(DB_NAME);
          r.onsuccess = () => res(); r.onerror = () => rej(r.error);
          r.onblocked = () => { if (onBlocked) setTimeout(() => { if (r.readyState !== 'done') onBlocked(); }, 1500); };
        });
        ls.wipe();
      } finally { erasing = false; }
    },
    ID_RE, SKEW, fixId, clean, cleanSettings,
    /* startup: put stored records into shape. Runs record by record so one bad record cannot stop the rest. */
    async repair() {
      let n = 0;
      for (const store of ['photos', 'beans', 'brews']) {
        for (const rec of await run(store, 'readonly', s => s.getAll())) {
          try {
            const c = clean(store, rec);
            const moved = c.rec && c.rec.id !== rec.id;
            if (!c.rec) continue;
            const changed = moved || (store === 'photos' ? c.rec.beanId !== rec.beanId || c.rec.updatedAt !== rec.updatedAt : !!c.reason);
            if (!changed) continue;
            if (moved) { await run(store, 'readwrite', s => s.delete(rec.id)); await run('outbox', 'readwrite', s => s.delete(okey(store, rec.id))); await db.put(store, c.rec, { keep: true }); }
            else await db.put(store, c.rec, { silent: true });
            n++;
          } catch (e) { /* leave this record as it is */ }
        }
      }
      return n;
    }
  };

  /* settings */
  const DEFAULTS = {
    volumeMode: 'water', timeOnScale: true, defaultMethod: 'pourover', defaultGrinder: 'Café grinder', units: 'C',
    roasters: [{ name: 'The Hub', city: 'Hamilton ON' }, { name: 'Detour Coffee', city: 'Dundas ON' }, { name: 'Hale Coffee', city: 'Toronto ON' }, { name: 'Ethica Coffee', city: 'Toronto ON' }],
    grinders: [
      { name: 'Café grinder', min: 1, max: 10, unit: 'setting' },
      { name: 'Comandante C40', min: 0, max: 40, unit: 'clicks' },
      { name: 'Baratza Encore', min: 1, max: 40, unit: 'setting' }
    ],
    methods: { pourover: { ratio: null, tempC: null }, frenchpress: { ratio: null, tempC: null }, aeropress: { ratio: null, tempC: null } }
  };
  db.settings = {
    get() {
      const s = cleanSettings(ls.get('settings', {}));
      const methods = {};
      Object.keys(DEFAULTS.methods).forEach(m => { methods[m] = Object.assign({}, DEFAULTS.methods[m], (s.methods || {})[m]); });
      return Object.assign({}, DEFAULTS, s, { methods, grinders: s.grinders && s.grinders.length ? s.grinders : DEFAULTS.grinders, roasters: s.roasters || DEFAULTS.roasters });
    },
    set(patch) {
      ls.set('settings', Object.assign({}, cleanSettings(ls.get('settings', {})), patch, { updatedAt: Date.now() }));
      if (tracking()) db.outboxMark('settings', 'main', false).then(poke).catch(() => {});
    }
  };

  /* photos: never keep originals. Long edge 1600 px (q .8) plus a 360 px thumbnail. */
  const toBlob = (c, q) => new Promise(res => c.toBlob(res, 'image/jpeg', q));
  const MAX_PHOTO = 1800000; /* under the sync server's 1.9 MB */
  async function scale(bmp, max, q) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    let blob = await toBlob(c, q);
    for (let k2 = q - 0.15; blob.size > MAX_PHOTO && k2 > 0.2; k2 -= 0.15) blob = await toBlob(c, k2);
    c.width = c.height = 0;
    return { blob, w, h };
  }
  /* 1-bit Atkinson dither as a PNG mask: ink pixels opaque black, paper pixels transparent. Auto-levels first (2nd to 98th percentile). */
  async function dither(bmp, width) {
    const k = Math.min(1, width / bmp.width), w = Math.max(8, Math.round(bmp.width * k)), h = Math.max(8, Math.round(bmp.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h);
    const im = x.getImageData(0, 0, w, h), px = im.data, L = new Float32Array(w * h), hist = new Uint32Array(256);
    for (let i = 0; i < w * h; i++) { const v = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]; L[i] = v; hist[Math.min(255, v | 0)]++; }
    let acc = 0, lo = 0, hi = 255; const n = w * h;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.02) { lo = i; break; } }
    acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.02) { hi = i; break; } }
    if (hi - lo < 16) { lo = Math.max(0, lo - 8); hi = Math.min(255, hi + 8); }
    for (let i = 0; i < n; i++) L[i] = Math.max(0, Math.min(255, (L[i] - lo) / (hi - lo) * 255));
    const put = (xx, yy, e) => { if (xx >= 0 && xx < w && yy < h) L[yy * w + xx] += e; };
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const o = L[yy * w + xx], nv = o < 128 ? 0 : 255, e = (o - nv) / 8;
      put(xx + 1, yy, e); put(xx + 2, yy, e); put(xx - 1, yy + 1, e); put(xx, yy + 1, e); put(xx + 1, yy + 1, e); put(xx, yy + 2, e);
      const i = (yy * w + xx) * 4; px[i] = px[i + 1] = px[i + 2] = 0; px[i + 3] = nv === 0 ? 255 : 0;
    }
    x.putImageData(im, 0, 0);
    const blob = await new Promise(res => c.toBlob(res, 'image/png')); c.width = c.height = 0;
    return blob;
  }
  db.makePhoto = async function (file, beanId) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { bmp = await createImageBitmap(file); }
    const main = await scale(bmp, 1600, 0.8), thumb = await scale(bmp, 360, 0.75), dth = await dither(bmp, 180);
    bmp.close && bmp.close();
    return { id: uid(), beanId, blob: main.blob, thumb: thumb.blob, dither: dth, w: main.w, h: main.h, at: Date.now() };
  };
  /* thumbnail and dither for a photo whose compressed JPEG came from the sync server (the JPEG itself is kept as received) */
  db.derivePhoto = async function (blob) {
    const bmp = await createImageBitmap(blob), thumb = await scale(bmp, 360, 0.75), dth = await dither(bmp, 180);
    bmp.close && bmp.close();
    return { thumb: thumb.blob, dither: dth };
  };
  /* masks for photos saved before dithering, or the larger hero mask on first view; cached in the record */
  db.ensureDither = async function (rec, full) {
    const key = full ? 'ditherFull' : 'dither';
    if (rec[key]) return rec[key];
    const bmp = await createImageBitmap(full ? rec.blob : rec.thumb);
    rec[key] = await dither(bmp, full ? 480 : 180); bmp.close && bmp.close();
    try { await db.put('photos', rec, { silent: true }); } catch (e) { /* cache only */ }
    return rec[key];
  };
  db.persist = async function () {
    try { if (navigator.storage && navigator.storage.persist && !ls.get('persistAsked')) { ls.set('persistAsked', 1); return await navigator.storage.persist(); } } catch (e) { /* ignore */ }
    return false;
  };
  db.storageInfo = async function () {
    const out = { usage: null, quota: null, persisted: null };
    try {
      if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); out.usage = e.usage; out.quota = e.quota; }
      if (navigator.storage && navigator.storage.persisted) out.persisted = await navigator.storage.persisted();
    } catch (e) { /* ignore */ }
    return out;
  };

  /* export / import */
  const blobToData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
  db.exportAll = async function (withPhotos) {
    const [beans, brews] = await Promise.all([db.all('beans'), db.all('brews')]);
    const out = { app: 'bloom', version: 1, exportedAt: new Date().toISOString(), settings: db.settings.get(), beans, brews, photos: [] };
    if (withPhotos) {
      for (const p of (await db.all('photos')).filter(x => x.blob)) out.photos.push({ id: p.id, beanId: p.beanId, w: p.w, h: p.h, at: p.at, data: await blobToData(p.blob) });
    }
    return out;
  };
  db.validate = function (data) {
    if (!data || data.app !== 'bloom' || !Array.isArray(data.beans) || !Array.isArray(data.brews)) throw new Error('This does not look like a Bloom export.');
    data.beans.forEach(b => { if (!b || typeof b.id !== 'string' || typeof b.name !== 'string') throw new Error('A bag in the file is missing its id or name.'); });
    data.brews.forEach(b => { if (!b || typeof b.id !== 'string' || typeof b.beanId !== 'string' || !b.method) throw new Error('A brew in the file is missing its id, bag or method.'); });
  };
  /* The file's settings come back. What was changed here more recently than the export wins; roasters and grinders are merged by name.
     Theme, sound and the per-bag recipe switches belong to the device and are not part of a file. */
  function importSettings(from) {
    if (!isObj(from)) return;
    const f = cleanSettings(from), mine = cleanSettings(ls.get('settings', {})), stored = !!mine.updatedAt;
    delete f.updatedAt; delete f.id;
    const keepMine = stored && !(from.updatedAt > mine.updatedAt);
    const out = keepMine ? {} : Object.assign({}, f);
    ['roasters', 'grinders', 'styles'].forEach(k => {
      if (!f[k]) return;
      const have = stored && mine[k] ? mine[k] : [];
      const names = new Set(have.map(x => x.name.toLowerCase()));
      out[k] = have.concat(f[k].filter(x => !names.has(x.name.toLowerCase())));
    });
    if (Object.keys(out).length) db.settings.set(out);
  }
  db.importAll = async function (data) {
    db.validate(data);
    const have = { beans: new Map((await db.all('beans')).map(x => [x.id, x])), brews: new Map((await db.all('brews')).map(x => [x.id, x])) };
    const photoIds = new Set((await db.all('photos')).map(p => p.id));
    const res = { added: 0, updated: 0, skipped: 0, photos: 0, repaired: 0, badPhotos: 0 };
    const fresh = new Set();
    for (const p of Array.isArray(data.photos) ? data.photos : []) {
      if (!isObj(p) || !p.data) continue;
      const id = fixId(p.id);
      if (photoIds.has(id)) continue;
      try {
        if (typeof p.data !== 'string' || !/^data:image\//i.test(p.data)) throw new Error('not an embedded image');
        const blob = await (await fetch(p.data)).blob();
        const full = await db.makePhoto(blob, p.beanId ? fixId(p.beanId) : p.beanId);
        /* a JPEG that is already within Bloom's size is kept byte for byte, so export and import never degrade it */
        if (blob.type === 'image/jpeg' && blob.size <= MAX_PHOTO && Math.max(numOrNull(p.w) || 0, numOrNull(p.h) || 0) <= 1600 && Math.max(numOrNull(p.w) || 0, numOrNull(p.h) || 0) > 0) full.blob = blob;
        await db.put('photos', Object.assign(full, { id, at: numOrNull(p.at) || full.at }), { keep: true });
        photoIds.add(id); fresh.add(id); res.photos++;
      } catch (e) { if (e && e.name === 'QuotaExceededError') throw e; res.badPhotos++; }
    }
    const merge = async (store, list) => {
      const keep = [];
      for (const raw of list) {
        const c = clean(store, raw); if (!c.rec) { res.skipped++; continue; }
        const item = c.rec, cur = have[store].get(item.id);
        if (c.reason && c.reason !== 'fields repaired') res.repaired++;
        if (!cur) { keep.push(item); res.added++; } else if ((item.updatedAt || 0) > (cur.updatedAt || 0)) { keep.push(item); res.updated++; } else res.skipped++;
      }
      await db.putMany(store, keep, { keep: true });
    };
    const beans = data.beans.map(b => Object.assign({}, b, { photoIds: (Array.isArray(b.photoIds) ? b.photoIds : []).map(fixId).filter(id => photoIds.has(id)) }));
    await merge('beans', beans);
    /* photos that arrive after their bag (an export without photos imported first) are attached to it */
    for (const b of beans) {
      const cur = have.beans.get(fixId(b.id)); if (!cur) continue;
      const stored = await db.get('beans', cur.id); if (!stored) continue;
      const missing = b.photoIds.filter(id => fresh.has(id) && !(stored.photoIds || []).includes(id));
      if (missing.length) { stored.photoIds = (stored.photoIds || []).concat(missing); await db.put('beans', stored, { keep: true }); res.updated++; res.skipped = Math.max(0, res.skipped - 1); }
    }
    await merge('brews', data.brews);
    importSettings(data.settings);
    return res;
  };

  /* Sample notebook. ILLUSTRATIVE ONLY: the roasters are the user's own, but the coffees, bags and cups are made up.
     Every bag is ground at the café (shopGrind), so each brew carries that grind with source 'shop'. */
  db.sample = function () {
    const day = 864e5, now = Date.now();
    const iso = ago => { const d = new Date(now - ago * day); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const bean = (o, roastAgo) => Object.assign({ id: uid(), createdAt: now - (roastAgo + 2) * day, updatedAt: now, sample: true, status: 'active', photoIds: [], varieties: [], favourite: false,
      notes: 'Illustrative sample coffee.', roastDate: iso(roastAgo), openedDate: iso(roastAgo - 3), station: '', producer: '' }, o);
    const cafe = n => ({ kind: 'numeric', value: n, grinder: 'Café grinder' });
    const beans = [
      bean({ roaster: 'Hale Coffee', name: 'Ethiopia Guji (washed)', country: 'Ethiopia', region: 'Guji', varieties: ['Heirloom'], process: 'Washed', altitudeM: 2100, roastLevel: 'light',
        bagNotes: ['Jasmine', 'Peach', 'Bergamot'], weightG: 250, price: 24, boughtFrom: 'Hale Coffee', shopGrind: cafe(6), status: 'finished' }, 58),
      bean({ roaster: 'Hale Coffee', name: 'Ethiopia Guji (washed)', country: 'Ethiopia', region: 'Guji', varieties: ['Heirloom'], process: 'Washed', altitudeM: 2100, roastLevel: 'light',
        bagNotes: ['Jasmine', 'Peach', 'Bergamot'], weightG: 250, price: 24, boughtFrom: 'Hale Coffee', shopGrind: cafe(5), favourite: true }, 12),
      bean({ roaster: 'Detour Coffee', name: 'Kenya AA (washed)', country: 'Kenya', region: 'Nyeri', varieties: ['SL28'], process: 'Washed', altitudeM: 1850, roastLevel: 'medium-light',
        bagNotes: ['Blackcurrant', 'Grapefruit', 'Brown sugar'], weightG: 340, price: 27, boughtFrom: 'Detour Coffee', shopGrind: { kind: 'descriptor', value: 'medium-fine', grinder: '' } }, 20),
      bean({ roaster: 'The Hub', name: 'Colombia Huila (honey)', country: 'Colombia', region: 'Huila', varieties: ['Caturra'], process: 'Honey', altitudeM: 1700, roastLevel: 'medium',
        bagNotes: ['Red apple', 'Caramel', 'Cacao'], weightG: 340, price: 22, boughtFrom: 'The Hub', shopGrind: { kind: 'shop', value: 'pour over', grinder: '' } }, 14),
      bean({ roaster: 'Ethica Coffee', name: 'Brazil (natural)', country: 'Brazil', region: 'Cerrado', varieties: ['Yellow Bourbon'], process: 'Natural', altitudeM: 1100, roastLevel: 'medium',
        bagNotes: ['Caramel', 'Almond', 'Milk chocolate'], weightG: 340, price: 20, boughtFrom: 'Ethica Coffee', shopGrind: { kind: 'shop', value: 'French press', grinder: '' } }, 18)
    ];
    const T = 'found', F = 'faint', M = 'missed';
    // bean, daysAgo, method, brewer, dose, water, tempC, bloomS, totalS, rating, tasted, match (per bag note), issues, [acidity, sweetness, body, bitterness, clarity, finish], comment
    const rows = [
      [0, 52, 'pourover', 'V60', 15, 250, 94, 45, 150, 3, ['Lemon'], [M, F, M], ['sour', 'fast-drawdown'], [5, 2, 2, 1, 3, 2], 'Sharp and thin.'],
      [0, 48, 'pourover', 'V60', 15, 250, 96, 45, 170, 3.5, ['Peach', 'Lemon'], [F, T, M], [], [4, 3, 3, 2, 3, 3], ''],
      [0, 45, 'aeropress', 'AeroPress', 15, 225, 92, 0, 170, 3, ['Peach'], [M, T, F], ['sour'], [4, 2, 2, 1, 3, 2], ''],
      [0, 41, 'pourover', 'Kalita Wave', 15, 250, 95, 45, 160, 3, ['Lemon'], [M, F, M], ['sour'], [4, 2, 3, 1, 3, 2], ''],
      [1, 10, 'pourover', 'V60', 15, 250, 94, 45, 185, 4, ['Peach', 'Lemon', 'Honey'], [F, T, T], [], [4, 3, 3, 2, 4, 3], ''],
      [1, 8, 'pourover', 'V60', 15, 250, 95, 45, 195, 4.5, ['Jasmine', 'Peach', 'Bergamot', 'Honey'], [T, T, T], [], [4, 4, 3, 1, 5, 4], 'Tea-like and floral. The one.'],
      [1, 5, 'pourover', 'V60', 16, 260, 95, 50, 200, 4.5, ['Jasmine', 'Peach', 'Bergamot'], [T, T, T], [], [4, 4, 3, 1, 5, 4], ''],
      [1, 3, 'aeropress', 'AeroPress', 15, 225, 93, 0, 175, 4, ['Peach', 'Bergamot'], [F, T, T], [], [4, 3, 3, 2, 4, 3], ''],
      [2, 16, 'pourover', 'Kalita Wave', 16, 260, 95, 45, 225, 3.5, ['Grapefruit'], [F, T, F], ['astringent'], [3, 3, 3, 4, 3, 2], ''],
      [2, 11, 'pourover', 'Kalita Wave', 16, 260, 94, 45, 195, 4, ['Blackcurrant', 'Grapefruit'], [T, T, F], [], [5, 3, 3, 2, 4, 3], ''],
      [2, 6, 'aeropress', 'AeroPress', 15, 225, 93, 0, 175, 4.5, ['Blackcurrant', 'Brown sugar'], [T, T, T], [], [5, 4, 3, 2, 4, 4], 'Juicy. Loved it.'],
      [3, 13, 'pourover', 'V60', 18, 300, 93, 45, 205, 4, ['Red apple', 'Caramel'], [T, T, F], [], [3, 4, 3, 2, 4, 3], ''],
      [3, 4, 'aeropress', 'AeroPress', 16, 300, 92, 0, 180, 3, ['Caramel'], [M, T, M], ['weak'], [2, 3, 2, 1, 3, 2], 'Watery.'],
      [4, 9, 'frenchpress', 'French press', 30, 500, 94, 0, 540, 4.5, ['Caramel', 'Almond'], [T, T, F], [], [2, 5, 5, 2, 3, 4], 'Dessert in a cup.'],
      [4, 2, 'frenchpress', 'French press', 30, 500, 96, 0, 720, 3.5, ['Almond'], [M, T, M], ['silty'], [3, 3, 5, 4, 2, 3], '']
    ];
    const keyAttrs = ['acidity', 'sweetness', 'body', 'bitterness', 'clarity', 'finish'];
    const brews = rows.map(r => {
      const b = beans[r[0]], m = r[2], sg = b.shopGrind;
      const grind = sg.kind === 'numeric' ? { grinder: sg.grinder, setting: sg.value, descriptor: '', source: 'shop', index: sg.value }
        : { grinder: '', setting: null, descriptor: sg.value, source: 'shop', index: B.calc.shopIndex(sg, []) };
      return { id: uid(), beanId: b.id, at: now - r[1] * day + 8 * 36e5, updatedAt: now, method: m, brewer: r[3], targetMl: r[5], volumeMode: 'water', ratio: Math.round(r[5] / r[4] * 10) / 10,
        doseG: r[4], waterG: r[5], tempC: r[6], grind,
        timing: { bloomWaterG: m === 'pourover' ? r[4] * 2 : 0, bloomS: m === 'pourover' ? r[7] : 0, laps: [], totalS: r[8], steepS: m === 'frenchpress' ? r[8] : 0 },
        rating: r[9], attrs: Object.fromEntries(keyAttrs.map((k, i) => [k, r[13][i]])), tasted: r[10],
        bagMatch: Object.fromEntries(b.bagNotes.map((n, i) => [n, r[11][i]])), issues: r[12], comment: r[14], sample: true };
    });
    return { beans, brews };
  };

  B.db = db;
})();
