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

  /* IndexedDB */
  let opening;
  function open() {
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
      r.onsuccess = () => resolve(r.result);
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
    async eraseAll() {
      const d = await open(); d.close(); opening = null;
      await new Promise(res => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = r.onerror = r.onblocked = () => res(); });
      ls.wipe();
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
      const s = ls.get('settings', {}) || {};
      const methods = {};
      Object.keys(DEFAULTS.methods).forEach(m => { methods[m] = Object.assign({}, DEFAULTS.methods[m], (s.methods || {})[m]); });
      return Object.assign({}, DEFAULTS, s, { methods, grinders: s.grinders && s.grinders.length ? s.grinders : DEFAULTS.grinders, roasters: s.roasters || DEFAULTS.roasters });
    },
    set(patch) {
      ls.set('settings', Object.assign({}, ls.get('settings', {}), patch, { updatedAt: Date.now() }));
      if (tracking()) db.outboxMark('settings', 'main', false).then(poke).catch(() => {});
    }
  };

  /* photos: never keep originals. Long edge 1600 px (q .8) plus a 360 px thumbnail. */
  const toBlob = (c, q) => new Promise(res => c.toBlob(res, 'image/jpeg', q));
  async function scale(bmp, max, q) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await toBlob(c, q); c.width = c.height = 0;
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
  db.importAll = async function (data) {
    db.validate(data);
    const have = { beans: new Map((await db.all('beans')).map(x => [x.id, x])), brews: new Map((await db.all('brews')).map(x => [x.id, x])) };
    const photoIds = new Set((await db.all('photos')).map(p => p.id));
    const res = { added: 0, updated: 0, skipped: 0, photos: 0 };
    for (const p of data.photos || []) {
      if (photoIds.has(p.id) || !p.data) continue;
      const blob = await (await fetch(p.data)).blob();
      const full = await db.makePhoto(blob, p.beanId);
      await db.put('photos', Object.assign(full, { id: p.id, at: p.at || full.at }), { keep: true });
      photoIds.add(p.id); res.photos++;
    }
    const merge = async (store, list) => {
      const keep = [];
      for (const item of list) {
        const cur = have[store].get(item.id);
        if (!cur) { keep.push(item); res.added++; } else if ((item.updatedAt || 0) > (cur.updatedAt || 0)) { keep.push(item); res.updated++; } else res.skipped++;
      }
      await db.putMany(store, keep, { keep: true });
    };
    data.beans.forEach(b => { b.photoIds = (b.photoIds || []).filter(id => photoIds.has(id)); });
    await merge('beans', data.beans);
    await merge('brews', data.brews);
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
