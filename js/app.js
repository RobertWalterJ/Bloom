/* Bloom app: state, router, Brew, Shelf, bag detail, Journal and Settings screens. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, icon, set, $, $$, toast, sheet, haptic, clamp } = B.ui;
  const C = () => B.calc, I = () => B.insights, KB = () => window.KB, db = B.db, U = B.ui;
  const pr = v => String(!!v);
  const r1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const mLabel = m => (KB().methods[m] || { label: m }).label;
  const state = { beans: [], brews: [], settings: db.settings.get() };
  const scope = { urls: [] };
  const A = (B.app = { state, ui: { insights: { board: 'origins', method: '', grinder: '', open: '', scope: 'pourover', secs: {}, zoom: '' }, shelf: { q: '', off: false }, journal: { method: '', bean: '' }, settings: { more: false, lab: false, sync: false }, bag: { id: '' } } });
  B.acts = B.acts || {};
  const beanOf = id => state.beans.find(b => b.id === id);
  const off = b => b.status === 'finished' || b.status === 'tossed';
  const active = () => state.beans.filter(b => !off(b));
  const offAt = b => b.endedAt || 0;

  /* ---------- data ---------- */
  A.saveBrew = async d => {
    await db.put('brews', d);
    const i = state.brews.findIndex(b => b.id === d.id); if (i >= 0) state.brews[i] = d; else state.brews.push(d);
    db.persist();
  };
  A.deleteBrew = async id => { await db.del('brews', id); state.brews = state.brews.filter(b => b.id !== id); };
  A.saveBean = async (bean, newPhotos, removed) => {
    for (const p of newPhotos) { await db.put('photos', p); bean.photoIds.push(p.id); }
    for (const id of removed) { await db.del('photos', id); bean.photoIds = bean.photoIds.filter(x => x !== id); }
    await db.put('beans', bean);
    const i = state.beans.findIndex(b => b.id === bean.id); if (i >= 0) state.beans[i] = bean; else state.beans.push(bean);
    const name = (bean.roaster || '').trim();
    if (name && !state.settings.roasters.some(r => r.name.toLowerCase() === name.toLowerCase())) { state.settings.roasters.push({ name, city: '' }); db.settings.set({ roasters: state.settings.roasters }); }
    db.persist();
  };
  A.deleteBean = async id => { await db.deleteBean(id); state.beans = state.beans.filter(b => b.id !== id); state.brews = state.brews.filter(b => b.beanId !== id); };
  /* Removals return a snapshot so the Undo toast can put everything back (through db, so sync sees a fresh write). */
  A.removeBrew = async id => { const snap = structuredClone(state.brews.find(b => b.id === id)); await A.deleteBrew(id); return snap; };
  A.restoreBrew = snap => A.saveBrew(snap);
  A.removeBean = async (id, keepCups) => {
    const bean = beanOf(id), brews = state.brews.filter(b => b.beanId === id), photos = await db.byIndex('photos', 'beanId', id);
    const snap = { bean: structuredClone(bean), brews: structuredClone(brews), photos };
    if (!keepCups) { await A.deleteBean(id); return snap; }
    for (const b of brews) { b.beanName = bean.name; b.beanRoaster = bean.roaster || ''; await db.put('brews', b); }
    for (const p of photos) await db.del('photos', p.id);
    await db.del('beans', id); state.beans = state.beans.filter(b => b.id !== id);
    return snap;
  };
  A.restoreBean = async snap => {
    for (const p of snap.photos) await db.put('photos', p);
    await db.put('beans', snap.bean);
    state.beans = state.beans.filter(b => b.id !== snap.bean.id); state.beans.push(snap.bean);
    for (const b of snap.brews) { await db.put('brews', b); state.brews = state.brews.filter(x => x.id !== b.id); state.brews.push(b); }
    db.persist();
  };
  /* status: 'active' | 'finished' | 'tossed'. Returns what it replaced, for Undo. */
  A.setStatus = async (id, status, note) => {
    const b = beanOf(id), prev = { status: b.status, endedAt: b.endedAt, endNote: b.endNote };
    b.status = status;
    if (status === 'active') { delete b.endedAt; delete b.endNote; } else { b.endedAt = Date.now(); if (note) b.endNote = note; else delete b.endNote; }
    await db.put('beans', b); return prev;
  };
  A.restoreStatus = async (id, prev) => {
    const b = beanOf(id); if (!b) return;
    b.status = prev.status || 'active';
    ['endedAt', 'endNote'].forEach(k => { if (prev[k] != null) b[k] = prev[k]; else delete b[k]; });
    await db.put('beans', b); A.rerender();
  };
  A.rate = (brew, isNew) => B.rate.openRate(brew, isNew);
  /* A legacy bag whose country reads "Ethiopia + Honduras" becomes a blend once, saved through db so sync carries it. */
  async function migrateBlends() {
    for (const b of state.beans) {
      if (b.sample) continue;
      try {
        const comps = C().parseBlend(b, KB().origins); if (!comps) continue;
        b.blend = true; b.components = comps; await db.put('beans', b);
      } catch (e) { /* one odd bag never stops the app */ }
    }
  }
  /* A bag (or cup) whose notes were saved as one string, "Orange Marmalade + Macadamia Nuts + Milk Chocolate", becomes separate notes once.
     A cup's judgement of the combined note (bagMatch) is copied to each part. Saved through db so sync carries it. */
  async function migrateNotes() {
    const sep = C().hasNoteSep;
    for (const b of state.beans) {
      if (b.sample || !(b.bagNotes || []).some(sep)) continue;
      const map = {}, next = [];
      b.bagNotes.forEach(n => { const parts = sep(n) ? I().parseNotes(n) : [n]; if (sep(n)) map[n] = parts; parts.forEach(x => { if (!next.some(y => y.toLowerCase() === x.toLowerCase())) next.push(x); }); });
      b.bagNotes = next; await db.put('beans', b);
      for (const br of state.brews.filter(x => x.beanId === b.id && x.bagMatch)) {
        let ch = false;
        Object.entries(map).forEach(([old, parts]) => { if (old in br.bagMatch) { const v = br.bagMatch[old]; parts.forEach(x => { if (!(x in br.bagMatch)) br.bagMatch[x] = v; }); delete br.bagMatch[old]; ch = true; } });
        if (ch) await db.put('brews', br);
      }
    }
    for (const br of state.brews) {
      if (br.sample || !(br.tasted || []).some(sep)) continue;
      const next = []; br.tasted.forEach(n => I().parseNotes(n).forEach(x => { if (!next.some(y => y.toLowerCase() === x.toLowerCase())) next.push(x); }));
      br.tasted = next; await db.put('brews', br);
    }
  }
  /* Every bag gets a style, and a record of who chose it (styleAuto). Bags stored before v22 have none: where today's suggestion agrees they are
     marked as Bloom's quietly; where it differs they are left as they are until the owner answers the re-check. Saved through db with updatedAt
     kept, so this never overwrites a newer edit made elsewhere. */
  async function migrateStyles() {
    for (const b of state.beans) {
      if (b.sample || (b.style && typeof b.styleAuto === 'boolean')) continue;
      try {
        if (!b.style) { b.style = C().suggestStyle(b, state.beans); b.styleAuto = true; }
        else if (b.style !== 'specialty' && b.style !== 'everyday') b.styleAuto = false; /* only the owner can pick a style of their own */
        else if (C().suggestStyle(b, state.beans) === b.style) b.styleAuto = true;
        else continue;
        await db.put('beans', b, { keep: true });
      } catch (e) { /* one odd bag never stops the app */ }
    }
  }
  /* bags that may be in the wrong group: Bloom's or unknown choice, and today's suggestion differs */
  const styleDoubts = () => state.beans.filter(b => !b.sample && b.styleAuto !== false && (b.style === 'specialty' || b.style === 'everyday'))
    .map(b => ({ b, to: C().styleReason(b, state.beans) })).filter(x => x.to.style !== x.b.style);
  function openStyleCheck(list) {
    const name = id => C().styleName(id, state.settings);
    const s = sheet({ title: 'Check bag styles', cls: 'stylecheck', onClose: () => A.rerender(),
      body: html`<p class="lead">Bloom now sorts bags by how they’re made, not by price. These may be in the wrong group:</p><ul class="scheck">${list.map(({ b, to }) => html`<li><span class="ct"><b id="sck-${b.id}">${b.name}</b>${b.roaster ? html`<span class="lbl">${b.roaster}</span>` : ''}<span class="small">${name(b.style)} → ${name(to.style)}</span><span class="small muted">${to.reason}</span></span><button type="button" class="switch" role="switch" aria-checked="true" aria-labelledby="sck-${b.id}" data-id="${b.id}"><i></i></button></li>`)}</ul>`,
      footer: html`<button class="btn" data-a="keep">Keep as they are</button><button class="btn primary" data-a="update">Update</button>` });
    s.body.addEventListener('click', e => { const t = e.target.closest('.switch'); if (t) t.setAttribute('aria-checked', String(t.getAttribute('aria-checked') !== 'true')); });
    s.footer.addEventListener('click', async e => {
      const t = e.target.closest('[data-a]'); if (!t || s.busy) return; s.busy = true;
      const on = new Set(t.dataset.a === 'update' ? $$('.switch[aria-checked="true"]', s.body).map(x => x.dataset.id) : []);
      /* an answer is an edit, so it gets a new time and syncs */
      for (const { b, to } of list) {
        try {
          const cur = await db.get('beans', b.id); if (!cur) continue;
          if (on.has(b.id)) { cur.style = to.style; cur.styleAuto = true; } else cur.styleAuto = false;
          await db.put('beans', cur); Object.assign(b, cur);
        } catch (err) { toast('Could not save one bag. Try again from Settings.'); }
      }
      haptic(6); s.close();
    });
  }
  /* offered once, the next time Shelf or Insights opens; after that it lives in Settings */
  function offerStyleCheck(screen) {
    if ((screen !== 'shelf' && screen !== 'insights') || db.ls.get('stylecheck') || document.querySelector('.sheet:not(.closing)')) return;
    const list = styleDoubts(); if (!list.length) return;
    db.ls.set('stylecheck', 1); openStyleCheck(list);
  }
  async function load() { [state.beans, state.brews] = await Promise.all([db.all('beans'), db.all('brews')]); state.settings = db.settings.get();
    for (const m of [migrateBlends, migrateNotes, migrateStyles]) { try { await m(); } catch (e) { console.warn('migration skipped', e); } }
  }
  A.migrateNotes = migrateNotes;

  /* ---------- theme ---------- */
  function applyTheme(t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    $('meta[name=theme-color]').content = dark ? '#EEE6D2' : '#1C1A15';
  }

  /* ---------- shared bits ---------- */
  const sq = (bean, cls = 'sq') => { const ph = bean && bean.photoIds && bean.photoIds[0]; return html`<span class="${cls} ${U.bagPatCls(bean)}" ${ph ? html`data-photo="${ph}" data-kind="thumb"` : ''}></span>`; };
  const gOf = v => String(Math.round(v * 10) / 10);
  /* the recipe line of a cup: 18 g · 300 g · 3:15 */
  const recipeLine = b => { const t = b.timing && (b.timing.totalS || b.timing.steepS); return [gOf(b.doseG) + ' g', gOf(b.waterG) + ' g', t ? C().fmtTime(t) : ''].filter(Boolean).join(' · '); };
  /* a cup row leads with its score, then the bag and the recipe; the method icon appears only when it is not pour over */
  const entry = (b, o = {}) => {
    const bean = beanOf(b.beanId) || { name: b.beanName || 'House recipe' }, odd = b.method !== 'pourover';
    const lead = b.pending ? html`<span class="endtag pend">PENDING</span>` : b.rating == null ? html`<span class="endtag">NOT RATED</span>` : U.ratingDots(b.rating);
    return html`<button class="jrow" data-act="open-brew" data-v="${b.id}"><span class="jl">${lead}</span>
      <span class="jm"><b>${odd && !o.noBean ? html`<i class="mi">${U.methodIcon(b.method)}</i>` : ''}<span class="bn">${o.noBean ? mLabel(b.method) : bean.name}</span></b><span class="data">${recipeLine(b)}</span></span>
      <span class="jr"><span class="jt">${o.date ? U.shortDate(b.at).toUpperCase() : U.clock24(b.at)}</span>${b.pending ? html`<span class="rl">Rate</span>` : ''}</span></button>`;
  };
  /* Journal rows: swipe left (touch or drag) reveals a red Delete behind the row */
  const swipeEntry = b => html`<div class="swr" data-swipe><button class="swdel" data-act="brew-del" data-v="${b.id}" tabindex="-1" aria-label="Delete this cup">${icon('trash')}<span>Delete</span></button>${entry(b)}</div>`;
  const days = bean => { const f = C().freshness(bean); return f ? f.days : null; };
  const cartridge = bean => {
    if (!bean) return html`<button class="cart" data-act="bag-picker"><span class="sq house" aria-hidden="true"></span><span class="ct"><b>House recipe</b><span class="lbl">No bag picked</span><span class="sr">. Choose a bag</span></span><span class="cm">${U.icon('down')}</span></button>`;
    const d = days(bean), bl = C().isBlend(bean);
    // Name gets the full width; roaster and day sit beneath it. A blend adds its tag and origins.
    return html`<button class="cart" data-act="bag-picker">${sq(bean)}<span class="ct"><b>${bean.name}</b>
      <span class="cmeta"><span class="lbl">${bean.roaster || 'No roaster'}</span><span class="lbl">${d != null ? 'DAY ' + d : 'NO ROAST DATE'}</span></span>${bl ? html`<span class="cblend"><span class="endtag">BLEND</span><span class="lbl">${C().originText(bean)}</span></span>` : ''}<span class="sr">. Choose a bag</span></span>
      <span class="cm">${U.icon('down')}</span></button>`;
  };
  const emptyBlock = (art, text, actions) => html`<div class="empty">${art === 'mug' ? U.mug() : U.emptyArt(art)}<p>${text}</p><div class="stack">${actions}</div></div>`;

  /* ---------- Brew: the core loop. Pick the bag, set the cup, read the dose and pour schedule, tap Brewing now, rate later. ---------- */
  const RATIOS = [19, 18, 17, 16.7, 16, 15, 14];
  const draftDefaults = { beanId: null, method: state.settings.defaultMethod || 'pourover', brewer: '', ml: 300, ratio: null };
  let draft = Object.assign({}, draftDefaults, db.ls.get('last', null) || db.ls.get('draft', {}));
  if (draft.beanId === '') draft.beanId = null;
  if (!KB().methods[draft.method]) draft.method = 'pourover';
  const firstBrewer = m => (KB().methods[m].brewers || [])[0] || '';
  if (!KB().methods[draft.method].brewers.includes(draft.brewer)) draft.brewer = firstBrewer(draft.method);
  draft.ml = clamp(+draft.ml || 300, 100, 1000);
  const saveDraft = () => db.ls.set('last', draft);
  const hm = at => { const d = new Date(at); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
  /* last brewed first, then the newest bag */
  function byRecent(list) {
    const last = {}; state.brews.forEach(x => { if (x.at > (last[x.beanId] || 0)) last[x.beanId] = x.at; });
    return list.slice().sort((a, c) => (last[c.id] || 0) - (last[a.id] || 0) || (c.createdAt || 0) - (a.createdAt || 0));
  }
  const tryOn = id => !!(db.ls.get('tryone', {}) || {})[id];
  const setTry = (id, on) => { const m = db.ls.get('tryone', {}) || {}; if (on) m[id] = 1; else delete m[id]; db.ls.set('tryone', m); };
  function currentBean() {
    if (draft.beanId === 'none') return null;
    let b = beanOf(draft.beanId); if (!b || off(b)) { b = byRecent(active())[0] || null; draft.beanId = b ? b.id : null; }
    return b;
  }
  /* "Use standard recipe" is remembered per bag, per device */
  const stdOn = id => !!(db.ls.get('stdrecipe', {}) || {})[id];
  const setStd = (id, on) => { const m = db.ls.get('stdrecipe', {}) || {}; if (on) m[id] = 1; else delete m[id]; db.ls.set('stdrecipe', m); };
  /* the palate (what he scores highest) is cached until a cup or bag changes; it drives the strength suggestion and the bag tag */
  let palKey = '', palMap = new Map();
  const palOn = () => state.settings.usePalate !== false;
  /* one profile per style: the one for a bag's style, falling back to all cups while that style is thin */
  function palNow(bean) {
    const style = bean ? C().styleOf(bean, state.beans, state.settings) : '';
    const key = state.brews.length + '|' + state.beans.length + '|' + (state.settings.updatedAt || 0) + '|' + state.brews.reduce((m, b) => Math.max(m, b.updatedAt || b.at || 0), 0) + '|' + state.beans.reduce((m, b) => Math.max(m, b.updatedAt || 0), 0) + '|' + state.beans.map(b => b.style || '').join();
    if (key !== palKey) { palKey = key; palMap = new Map(); }
    if (!palMap.has(style)) palMap.set(style, I().styleProfile(state.brews, state.beans, bean, state.settings));
    return palMap.get(style);
  }
  /* per bag, per device: switch the palate nudge off for one bag */
  const palOffMap = () => db.ls.get('palateoff', {}) || {};
  const palOffFor = id => !!palOffMap()[id || 'none'];
  const setPalOff = (id, on) => { const m = palOffMap(); if (on) m[id || 'none'] = 1; else delete m[id || 'none']; db.ls.set('palateoff', m); };
  const fmtR = v => '1:' + (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));
  function plan() {
    const bean = currentBean(), s = state.settings, method = draft.method, mode = s.volumeMode, roast = bean && bean.roastLevel;
    /* a mass-market bag starts from its own base (calc.styleStart) unless the standard recipe was chosen for it */
    const mass = C().styleStart(bean, method, s, state.beans), mm = mass && !stdOn(bean.id) ? mass : null;
    let ratio = draft.ratio != null ? draft.ratio : mm ? mm.ratio : C().ratioFor(method, roast, s), tempC = mm ? mm.tempC : C().tempFor(method, roast, s), sol = C().solve({ method, ml: draft.ml, mode, ratio });
    const stdRatio = draft.ratio != null ? draft.ratio : C().ratioFor(method, roast, s);
    /* the next cup learns from the last: an adjusted recipe from this bag's own history, always shown, never silent */
    let ad = null, on = false, opts = null, pn = null, st = null;
    if (bean && method === 'pourover') {
      const prof = I().bagProfile(bean, method, state.brews);
      if (prof) ad = C().adapt({ method, brewer: draft.brewer || (KB().methods[method].brewers || [])[0] || '', waterG: sol.waterG, ratio, tempC, ratioLocked: draft.ratio != null }, prof, bean, { tryOne: tryOn(bean.id) });
      on = !!ad && ad.mode !== 'hold' && !stdOn(bean.id);
      if (on) {
        if (ad.ratio != null) { ratio = ad.ratio; sol = C().solve({ method, ml: draft.ml, mode, ratio }); }
        if (ad.tempC != null) tempC = ad.tempC;
        opts = ad.opts;
      }
    }
    /* a bag with no rated pour over starts from the best evidence there is: this coffee before, similar coffees, then this roast level */
    if (bean && method === 'pourover' && !ad) {
      st = I().startFrom(bean, state.beans, state.brews);
      if (st && !stdOn(bean.id)) {
        const r = Object.assign({}, st.recipe);
        if (C().bloomPrior(bean, Date.now()).kind !== 'default') { r.bloomMult = null; r.bloomS = null; r.bloomHow = ''; } /* bag age still decides the bloom */
        if (draft.ratio == null && r.ratio) { ratio = C().clamp(r.ratio, 13, 19); sol = C().solve({ method, ml: draft.ml, mode, ratio }); }
        if (r.tempC) tempC = C().clamp(r.tempC, 85, 98);
        opts = C().recipeOpts(r);
      }
    }
    /* a bag with no rated cups yet starts at your usual strength, a little (never more than 0.7), always shown and explained */
    const hist = bean && state.brews.some(b => b.beanId === bean.id && b.method === method && b.rating != null && !b.pending);
    if (method === 'pourover' && !st && draft.ratio == null && palOn() && !hist && !palOffFor(bean && bean.id)) {
      const pal = palNow(bean);
      /* a mass-market bag takes its strength only from mass-market cups, never from the all-cups early read */
      if (pal.ready && pal.strength && !(mass && pal.fallback)) {
        const d = Math.max(-0.7, Math.min(0.7, Math.round((pal.strength.around - stdRatio) * 10) / 10));
        if (Math.abs(d) >= 0.2) { pn = { from: stdRatio, to: Math.round((stdRatio + d) * 10) / 10, pref: pal.strength.around, n: pal.strength.n, band: pal.strength.band }; ratio = pn.to; sol = C().solve({ method, ml: draft.ml, mode, ratio }); }
        else if (mm) { ratio = stdRatio; sol = C().solve({ method, ml: draft.ml, mode, ratio }); } /* your own mass-market strength is the standard one */
      }
    }
    /* little gas is left in a mass-market bag: a short gentle bloom, unless a report or a very fresh roast date says otherwise */
    if (mm && mm.bloomMult && (!opts || opts.bloomMult == null)) opts = Object.assign({}, opts || {}, { bloomMult: mm.bloomMult, bloomS: (opts && opts.bloomS) || mm.bloomS });
    /* one line says why, only when there is no dial-in, starting point or taste line */
    let ms = null;
    if (mass && !ad && !st && !pn && !hist) {
      const stronger = (mm ? ratio : mass.ratio) < mass.std.ratio, cooler = mass.tempC < mass.std.tempC;
      const words = [stronger ? 'stronger' : '', cooler ? 'cooler' : ''].filter(Boolean).join(' and ');
      if (words || mass.bloomMult) ms = { on: !!mm, words: words || 'a short bloom', lead: words ? 'a little ' + words : 'with a short, gentle bloom', recipe: mass };
    }
    /* roast age sets the bloom before any report from this bag: fresh coffee gets more water and a longer wait, old coffee a short one (see calc.bloomPrior) */
    let bnote = '';
    if (method === 'pourover') {
      const pr = C().bloomPrior(bean, Date.now());
      if (pr.kind !== 'default') { bnote = pr.line; if (!opts || opts.bloomMult == null) opts = Object.assign({}, opts || {}, { bloomMult: pr.mult, bloomS: opts && opts.pours ? opts.bloomS : pr.bloomS, bloomHow: pr.how }); }
    }
    if (opts && opts.bloomMult != null) sol.bloomG = C().bloomWater(sol.doseG, sol.waterG, { method, mult: opts.bloomMult });
    const grind = C().suggestGrind({ bean, method, brews: state.brews, settings: s });
    let grindText = bean && bean.shopGrind ? 'Ground at the café: ' + C().shopText(bean.shopGrind) + '.' : grind.reason;
    const homeGrind = !grind.ask && grind.source !== 'shop' && grind.clicks != null;
    if (grind.ask) grindText += ' ' + grind.ask; else if (homeGrind) grindText += ' ' + grind.clicks + ' ' + (grind.grinder.unit === 'clicks' ? 'clicks' : 'on the dial') + ' at home.';
    return Object.assign(sol, { bean, method, mode, tempC, grind, grindText, homeGrind, steps: C().recipe(method, sol.doseG, sol.waterG, opts),
      schedule: C().schedule(method, sol.doseG, sol.waterG, opts), defaultRatio: pn ? pn.to : mm ? mm.ratio : C().ratioFor(method, roast, s), massStart: ms, adapt: ad, adaptOn: on, pourOpts: opts, palate: pn, start: st, startOn: !!st && !stdOn(bean.id), bnote });
  }

  /* pending brews: saved the moment Brewing now is tapped, rated later. Local flags (bloom:pdismiss) remember what has been dismissed:
     1 = the follow-up sheet was dismissed (a banner shows on Brew), 2 = the banner was dismissed too. */
  const PEND_MIN = 3 * 60e3, PEND_MAX = 24 * 36e5, MARGIN = 60e3, LOCK_CAP = 15 * 60e3;
  /* when the coffee should have finished draining: the later of the target window, this bag's usual time and the plan's own estimate, plus a minute */
  function dueMs(b) {
    let s = C().targetTotal(b.method)[1];
    const past = state.brews.filter(x => x.id !== b.id && x.beanId === b.beanId && x.method === b.method && !x.pending).sort((a, c) => c.at - a.at)
      .map(x => x.timing && (x.timing.totalS || x.timing.steepS)).filter(t => t >= 30).slice(0, 5).sort((a, c) => a - c);
    if (past.length) s = Math.max(s, past[Math.floor(past.length / 2)]);
    const est = /about (\d+):(\d\d)/.exec((b.pourPlan && b.pourPlan.endText) || ''); if (est) s = Math.max(s, +est[1] * 60 + +est[2]);
    return Math.max(PEND_MIN, Math.min(s, 1200) * 1000 + MARGIN);
  }
  const pendings = () => state.brews.filter(b => b.pending).sort((a, b) => b.at - a.at);
  const flags = () => db.ls.get('pdismiss', {}) || {};
  const flag = (id, v) => { const f = flags(); if (v == null) delete f[id]; else f[id] = v; Object.keys(f).forEach(k => { if (!state.brews.some(b => b.id === k)) delete f[k]; }); db.ls.set('pdismiss', f); };
  const livePending = () => pendings().find(b => !flags()[b.id]);
  const waitingPending = () => pendings().find(b => flags()[b.id] === 1);
  /* after 24 h an unanswered prompt gives up: the brew stays, unrated */
  async function expirePending() {
    /* Expiry is local only: no new updatedAt and nothing queued for sync, so a rating made on another device always wins. */
    for (const b of pendings()) if (Date.now() - b.at > PEND_MAX) { b.pending = false; await db.put('brews', b, { silent: true }); flag(b.id, null); }
  }
  A.dismissPending = id => { if (!flags()[id] && state.brews.some(b => b.id === id && b.pending)) flag(id, 1); };
  A.openQuick = (b, o) => B.rate.openQuick(b, o);
  A.currentBean = () => currentBean();
  /* a bag added from Brew is the bag about to be brewed */
  A.onBagAdded = id => { if (current.name === '') { draft.beanId = id; draft.ratio = null; saveDraft(); } };
  A.palNow = bean => palNow(bean); A.palOn = () => palOn();
  /* the follow-up opens by itself once, when the brew should have drained: on open, on coming back, or while the screen is still on */
  function maybePrompt() {
    if (document.querySelector('.sheet') || document.visibilityState === 'hidden') return;
    const b = pendings().find(x => !flags()[x.id] && Date.now() - x.at >= dueMs(x));
    if (b) { A.openQuick(b); if (B.sound) B.sound.play('ready'); }
  }
  A.maybePrompt = maybePrompt; A.expirePending = expirePending;

  /* the schedule: one row per pour with the amount, the running total on the scale and the wait until the next one */
  const waitText = s => (s == null ? '' : 'wait ' + (s < 60 ? s + ' s' : s % 60 === 0 ? s / 60 + ' min' : C().fmtTime(s)));
  const schedHtml = (sc, method) => html`<div class="sched"><div role="table" aria-label="Pour schedule">${sc.rows.map((r, i) => html`<div class="sr2${i === 0 && method === 'pourover' ? ' bl' : ''}" role="row"><time role="cell">${C().fmtTime(r.atS)}</time><b role="cell">${r.label}</b><span class="add" role="cell">${r.addG != null ? '+' + r.addG + ' g' : ''}</span><span class="tot" role="cell">${r.toG != null ? '→ ' + r.toG + ' g' : ''}</span><span class="wt" role="cell">${r.waitS != null ? waitText(r.waitS) : r.after}</span></div>`)}</div><div class="send">${sc.end}</div></div>`;
  const methodText = (method, brewer) => { const l = mLabel(method).toUpperCase(); return brewer && brewer.toUpperCase() !== l ? l + ' · ' + brewer.toUpperCase() : l; };
  /* a small dot meter of dial-in steps: exploring, narrowing, confirming, dialled in */
  const dialDots = d => html`<span class="dd" aria-hidden="true">${[1, 2, 3, 4].map(i => html`<i class="${i <= d.step ? 'on' : ''}"></i>`)}</span>`;
  /* the one visible line for a bag with history: where dial-in stands and what this cup changes; tapping it opens the reasons */
  const adjLine = (ad, on, name) => { const hold = ad.mode === 'hold', off = !on && !hold, d = ad.dial;
    const head = off ? 'STANDARD RECIPE · ADJUSTMENT OFF' : d.state === 'dialled' ? 'DIALLED IN' : d.state === 'drifting' ? 'DRIFTING · ' + d.cups + (d.cups === 1 ? ' CUP' : ' CUPS') : 'DIALLING IN · ' + d.cups + (d.cups === 1 ? ' CUP' : ' CUPS') + ' · ' + d.state.toUpperCase();
    const what = off ? 'Tap to see what it would change' : ad.summary;
    return html`<button class="adj${off ? ' off' : ''}" data-act="adapt-sheet"><span class="adjt"><span class="lbl">${head}${off ? '' : dialDots(d)}</span><span class="adjs">${what}</span><span class="sr">. ${off ? 'Adjustment for ' + name + ' is off. See it' : 'Adjusted for ' + name + '. See why'}</span></span>${icon('down')}</button>`; };
  const startLine = (st, on) => html`<button class="adj start${on ? '' : ' off'}" data-act="start-sheet"><span class="adjt"><span class="lbl">${on ? 'STARTING POINT' : 'STANDARD RECIPE'}</span><span class="adjs">${on ? st.line : 'Tap to see your starting point'}</span><span class="sr">. See why</span></span>${icon('down')}</button>`;
  /* the palate version of that line: shown only for a bag with no history, when the ratio has been nudged toward his usual strength */
  const palLine = pn => html`<button class="adj pal" data-act="palate-sheet"><span class="adjt"><span class="lbl">YOUR TASTE</span><span class="adjs">Set to your usual strength, ${fmtR(pn.to)}</span><span class="sr">. See why</span></span>${icon('down')}</button>`;
  /* one contextual line, in one slot, so the dose never moves: dial-in or starting point or your taste first, else a home-grinder setting, the bloom note, the grind */
  const infoLine = o => { const grind = o.grindText && (o.homeGrind || !o.bnote), text = grind ? o.grindText : o.bnote; return text ? html`<button class="ctxl" data-act="about-sheet"><span class="adjt"><span class="lbl">${grind ? 'GRIND' : 'BLOOM'}</span><span class="ctxt">${text}</span></span>${icon('down')}</button>` : ''; };
  const massLine = ms => html`<button class="adj start${ms.on ? '' : ' off'}" data-act="mass-sheet"><span class="adjt"><span class="lbl">${ms.on ? 'STARTING POINT' : 'STANDARD RECIPE'}</span><span class="adjs">${ms.on ? 'Mass-market start: ' + ms.words : 'Tap to see the mass-market start'}</span><span class="sr">. See why</span></span>${icon('down')}</button>`;
  const ctxLine = o => (o.adapt ? adjLine(o.adapt, o.adaptOn, o.beanName) : o.start ? startLine(o.start, o.startOn) : o.palate ? palLine(o.palate) : o.massStart ? massLine(o.massStart) : infoLine(o));
  const rcard = (o, ro) => html`<div class="rhdr">${ro ? html`<span class="mchip static">${methodText(o.method, o.brewer)}</span>` : html`<button class="mchip" data-act="method-sheet" aria-label="Method and brewer: ${methodText(o.method, o.brewer)}. Change">${methodText(o.method, o.brewer)}${icon('down')}</button>`}
      ${wakeOk() && !ro ? html`<button class="wk" id="b-wl" data-act="keep-on" aria-pressed="${pr(keepOn)}" aria-label="Stay on: keep the screen on">${icon('wake')}<span class="lbl">Stay on</span></button>` : ''}</div>
    ${ro ? '' : ctxLine(o)}
    <div class="rtop"><div class="dosew"><span class="lbl">DOSE</span><div class="dose"><span class="doto" id="b-dose" aria-label="${o.doseG.toFixed(1)} grams of coffee">${o.doseG.toFixed(1)}</span><span class="unit lbl">G</span></div></div>
      <div class="rmeta data"><span id="b-water">WATER ${o.waterG} G</span>${ro ? html`<span>1:${(+o.ratio).toFixed(1)}</span>` : html`<button class="rchip" id="b-ratio" data-act="ratio-sheet" aria-label="1:${(+o.ratio).toFixed(1)}, ratio. Change strength">1:${(+o.ratio).toFixed(1)}${icon('down')}</button>`}<span>${o.tempC} °C</span></div></div>
    ${schedHtml(o.schedule, o.method)}`;

  const scaleFirst = () => state.settings.timeOnScale !== false;
  /* the screen stays on while a brew is draining, or with Keep screen on; only while Brew is showing, and released once rated, dismissed or left */
  let keepOn = false, lock = null, locking = false, dueT = null, capT = null;
  const wakeOk = () => { try { return !!(navigator.wakeLock && navigator.wakeLock.request); } catch (e) { return false; } };
  const draining = () => { const b = livePending(); return !!b && Date.now() - b.at < dueMs(b) + LOCK_CAP; };
  const wantLock = () => document.visibilityState === 'visible' && current.name === '' && (keepOn || draining());
  function dropLock() { try { lock && lock.release(); } catch (e) { /* ignore */ } lock = null; }
  async function syncLock() {
    if (!wantLock()) { dropLock(); return; }
    if (!wakeOk() || lock || locking) return;
    locking = true;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) { lock = null; }
    locking = false;
    if (!wantLock()) dropLock();
  }
  /* while Brew stays open: open the follow-up when it is due, and let the screen sleep if nobody comes back */
  function armDue() {
    clearTimeout(dueT); clearTimeout(capT);
    const b = current.name === '' && livePending(); if (!b) return;
    const left = b.at + dueMs(b) - Date.now();
    if (left > 0) dueT = setTimeout(maybePrompt, left + 50);
    capT = setTimeout(syncLock, Math.max(0, left + LOCK_CAP) + 50);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncLock(); armClock();
      expirePending().then(() => { if (current.name === '' && pendings().length) A.rerender(); maybePrompt(); });
    } else { dropLock(); clearInterval(tickT); }
  });
  /* the live line while it brews: time since Brewing now and the step the schedule says you are on. Ticks once a second, only while it can be seen. */
  const BREW_MAX = 30 * 60, POUR_S = 30;
  let tickT = null;
  function paintClock() {
    const el = $('#b-el'), step = $('#b-step'); const b = step && state.brews.find(x => x.id === step.dataset.v); if (!el || !b) return false;
    const [lo, hi] = C().targetTotal(b.method), aim = 'aim ' + C().fmtTime(lo) + ' to ' + C().fmtTime(hi), done = b.timing && (b.timing.totalS || b.timing.steepS);
    if (done) { el.textContent = C().fmtTime(done); step.textContent = 'Timed. Ready to rate.'; return false; }
    const s = Math.max(0, Math.floor((Date.now() - b.at) / 1000)), rows = C().schedule(b.method, +b.doseG, +b.waterG, b.pourPlan).rows;
    el.textContent = s >= BREW_MAX ? C().fmtTime(BREW_MAX) + '+' : C().fmtTime(s);
    let i = 0; rows.forEach((r, k) => { if (r.atS <= s) i = k; });
    const r = rows[i], nx = rows[i + 1], what = r.label + (r.toG != null ? ' to ' + r.toG + ' g' : '');
    const line = nx ? what + ' · next at ' + C().fmtTime(nx.atS) : s < r.atS + POUR_S ? what : (b.method === 'pourover' ? 'Draining' : r.label) + ' · ' + aim;
    if (step.textContent !== line) step.textContent = line;
    return s < BREW_MAX;
  }
  function armClock() {
    clearInterval(tickT);
    if (current.name !== '' || document.visibilityState !== 'visible' || !paintClock()) return;
    tickT = setInterval(() => { if (!paintClock()) clearInterval(tickT); }, 1000);
  }
  function brewingView(b) {
    const bean = beanOf(b.beanId) || { name: b.beanName || 'House recipe' };
    const o = { method: b.method, brewer: b.brewer, doseG: +b.doseG, waterG: +b.waterG, ratio: b.ratio || b.waterG / b.doseG, tempC: b.tempC, schedule: C().schedule(b.method, +b.doseG, +b.waterG, b.pourPlan) };
    return html`<section class="hero-dots bw tight">
        <div class="brewing inv" id="b-brewing"><div class="lbl bl1"><span class="live">BREWING</span><span aria-hidden="true">·</span><span class="bn">${bean.name.replace(/\s*\(.*\)\s*$/, '').toUpperCase()}</span><span aria-hidden="true">·</span><span class="bs">STARTED ${hm(b.at)}</span></div>
          <div class="bclock"><span class="doto" id="b-el" role="timer" aria-live="off" aria-label="Time since Brewing now">0:00</span><p class="bstep" id="b-step" data-v="${b.id}"></p></div>
          <div class="grid2"><button class="btn primary" data-act="rate-now" data-v="${b.id}">Rate it now</button><button class="btn" data-act="pend-discard" data-v="${b.id}">Discard</button></div></div>
        <div class="rcard" id="b-card">${rcard(o, true)}</div>
      </section>`;
  }
  function brewView() {
    const live = livePending(); if (live) return brewingView(live);
    const noBags = !state.beans.length, wait = waitingPending();
    return html`<section class="hero-dots bw tight">
        ${state.beans.some(b => b.sample) ? html`<div class="samplebar"><span>Sample bags, not yours.</span><button class="btn sm" data-act="remove-sample">Remove</button></div>` : ''}
        ${noBags ? html`<div class="prompt">${U.mug(true)}<div class="stack"><button class="btn primary sm" data-act="add-bag">Add your first bag</button><button class="btn sm" data-act="load-sample">Try sample data</button></div></div>` : ''}
        <div id="b-cart"></div>
        <div class="amt" id="b-amt"><span class="lbl">CUP</span><div class="stepper"><button class="sqb" data-step="-10" aria-label="Less, 10 millilitres">${icon('minus')}</button><label class="mlv"><span class="sr">Cup size in millilitres</span><input id="b-ml-in" class="doto" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" value="${draft.ml}"><span class="lbl">ML</span></label><button class="sqb" data-step="10" aria-label="More, 10 millilitres">${icon('plus')}</button></div></div>
        <div class="chips amtchips" role="group" aria-label="Quick volumes">${[250, 300, 350, 500].map(v => html`<button class="chip" data-act="vol-set" data-v="${v}" aria-pressed="${pr(v === draft.ml)}">${v}</button>`)}</div>
        <div class="rcard" id="b-card"></div>
      </section>
      <div class="actionbar">${wait ? html`<div class="abrow"><span class="pbanner" id="b-banner"><button class="tbtn sm" data-act="rate-now" data-v="${wait.id}">Rate the ${hm(wait.at)} brew</button><button class="pbx" data-act="banner-dismiss" data-v="${wait.id}" aria-label="Dismiss the reminder to rate the ${hm(wait.at)} brew">${icon('close')}</button></span></div>` : ''}
        <div class="abmain"><button class="btn primary block" data-act="brewing-now">Brewing now</button>${scaleFirst() ? html`<button class="tbtn sm" data-act="start" aria-label="Use the in-app timer">Timer</button>` : ''}</div></div>`;
  }
  function setVol(ml) {
    ml = clamp(Math.round(ml), 100, 1000); if (ml === draft.ml) return;
    const prevMl = draft.ml; draft.ml = ml; const i = $('#b-ml-in'); if (i) i.value = ml;
    if (ml % 10 === 0) haptic(4);
    if (B.sound) B.sound.play('step', ml < prevMl ? -1 : 1);
    brewOut();
  }
  function brewOut() {
    if (!$('#b-amt')) return;
    const p = plan();
    set($('#b-cart'), cartridge(p.bean)); U.lazy($('#b-cart'), scope);
    const mi = $('#b-ml-in'); if (mi && document.activeElement !== mi) mi.value = draft.ml;
    $$('[data-act=vol-set]').forEach(b => b.setAttribute('aria-pressed', pr(+b.dataset.v === draft.ml)));
    set($('#b-card'), rcard({ method: p.method, brewer: draft.brewer, doseG: p.doseG, waterG: p.waterG, ratio: p.ratio, tempC: p.tempC, schedule: p.schedule, grindText: p.grindText, homeGrind: p.homeGrind, massStart: p.massStart, adapt: p.adapt, adaptOn: p.adaptOn, palate: p.palate, start: p.start, startOn: p.startOn, bnote: p.bnote, beanName: p.bean ? p.bean.name.replace(/\s*\(.*\)\s*$/, '') : '' }, false));
    saveDraft();
  }
  function newBrew(p) {
    const grind = C().beanGrind(p.bean, state.settings);
    if (grind.index == null && p.grind.clicks != null && grind.source === 'home') { grind.setting = p.grind.clicks; grind.index = p.grind.index; }
    return { id: db.uid(), beanId: p.bean ? p.bean.id : '', at: Date.now(), method: p.method, brewer: draft.brewer, targetMl: draft.ml, volumeMode: p.mode, ratio: p.ratio, doseG: p.doseG, waterG: p.waterG, tempC: p.tempC,
      grind, timing: { bloomWaterG: p.bloomG, bloomS: 0, laps: [], totalS: 0, steepS: 0 }, rating: null, attrs: {}, tasted: [], bagMatch: {}, issues: [], comment: '',
      variant: p.adaptOn ? 'adjusted' : 'standard', adjustments: p.adaptOn ? structuredClone(p.adapt.adjustments) : [], pourPlan: p.pourOpts ? { pours: p.pourOpts.pours, bloomS: p.pourOpts.bloomS, swirl: p.pourOpts.swirl, endText: p.pourOpts.endText || '', bloomMult: p.pourOpts.bloomMult, bloomHow: p.pourOpts.bloomHow } : null };
  }
  /* the one active bag that best fits the palate gets a small tag and a reason on tap or long-press; the list order never changes */
  function suitsBag() {
    if (!palOn()) return null;
    let best = null; active().forEach(b => { const pal = palNow(b), f = pal.ready && pal.fit(b); if (f && f.score >= 0.2 && f.why && (!best || f.score > best.f.score)) best = { bean: b, f }; });
    return best;
  }
  /* the same five dots as the Shelf tiles, with the day and one word */
  const freshCue = d => { const word = d < 7 ? 'FRESH' : d <= 30 ? 'PEAK' : 'OLDER'; return html`<span class="lbl">DAY ${d} · ${word}</span>${U.fiveDots(U.freshLevel(d), d + ' days off roast, ' + word.toLowerCase())}`; };
  function openPicker() {
    const cur = currentBean(), suit = suitsBag();
    const row = b => { const su = suit && suit.bean.id === b.id; return html`<button class="pickrow${su ? ' suits' : ''}" data-pick="${b.id}" aria-pressed="${pr(cur && cur.id === b.id)}">${sq(b)}<span class="ct"><b>${b.name}</b><span class="lbl">${[b.roaster || 'No roaster', C().isBlend(b) ? 'BLEND' : ''].filter(Boolean).join(' · ')}</span>${su ? html`<span class="suitl"><span class="endtag" data-info="1" role="button" tabindex="0" aria-label="Suits your taste. Why">SUITS YOUR TASTE<i aria-hidden="true">?</i></span></span><span class="small suitw" data-why-suit hidden>${suit.f.why} A tag only: your list stays as it is.</span>` : ''}</span><span class="cm">${days(b) != null ? freshCue(days(b)) : ''}</span></button>`; };
    const s = sheet({ title: 'Choose a bag', body: html`${active().length ? '' : html`<div class="pickempty">${U.mug(true)}<p>No bags yet. Add the one you’re drinking, or brew the house recipe.</p></div>`}<div class="picklist">${byRecent(active()).map(row)}<button class="pickrow" data-pick="none" aria-pressed="${pr(!cur)}"><span class="sq house" aria-hidden="true"></span><span class="ct"><b>No bag: house recipe</b><span class="lbl">Just the calculator</span></span></button></div><div class="stack pickadd"><button class="btn block" data-pick="add">${icon('plus')} Add a bag</button></div>`, cls: 'short' });
    const toggleWhy = r => { const w = $('[data-why-suit]', r); if (w) w.hidden = !w.hidden; };
    s.el.addEventListener('click', e => {
      if (e.target.closest('[data-info]')) { e.stopPropagation(); toggleWhy(e.target.closest('.pickrow')); return; }
      const t = e.target.closest('[data-pick]'); if (!t) return;
      if (lpFired) { lpFired = false; return; }
      const v = t.dataset.pick;
      if (v === 'add') { s.close(); setTimeout(() => B.rate.openBeanForm(null), 230); return; }
      draft.beanId = v; draft.ratio = null; saveDraft(); s.close(); haptic(6); brewOut();
    });
    /* long-press the tagged bag to read why, without picking it */
    let lpT = null, lpFired = false;
    s.el.addEventListener('pointerdown', e => { const r = e.target.closest('.pickrow.suits'); if (!r) return; lpFired = false; clearTimeout(lpT); lpT = setTimeout(() => { lpFired = true; toggleWhy(r); haptic(10); }, 500); });
    ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach(ev => s.el.addEventListener(ev, () => clearTimeout(lpT)));
  }
  /* method and brewer live in a sheet so the main screen stays about the cup */
  function openMethodSheet() {
    const body = () => { const m = KB().methods[draft.method]; return html`<div class="lbl sub">METHOD</div><div class="seg" role="group" aria-label="Method">${Object.entries(KB().methods).map(([k, v]) => html`<button data-m="${k}" aria-pressed="${pr(k === draft.method)}">${U.methodIcon(k)}<span>${v.label}</span></button>`)}</div>
      <div class="lbl sub">BREWER</div><div class="chips" role="group" aria-label="Brewer">${m.brewers.map(b => html`<button class="chip" data-br="${b}" aria-pressed="${pr(b === draft.brewer)}">${b}</button>`)}</div>
      <p class="note-line">${draft.method === 'pourover' ? 'Pour over is the default. The schedule adapts for steeped methods.' : 'Steeped method. The schedule shows the steep steps. Switch back to Pour over any time.'}</p>`; };
    if (!KB().methods[draft.method].brewers.includes(draft.brewer)) draft.brewer = KB().methods[draft.method].brewers[0];
    const s = sheet({ title: 'Method', body: body(), footer: html`<button class="btn primary" data-close>Done</button>`, cls: 'short', onClose: () => { saveDraft(); brewOut(); } });
    s.el.addEventListener('click', e => {
      const m = e.target.closest('[data-m]'), b = e.target.closest('[data-br]');
      if (m) { draft.method = m.dataset.m; draft.brewer = KB().methods[draft.method].brewers[0]; draft.ratio = null; haptic(6); s.render(body()); brewOut(); }
      else if (b) { draft.brewer = b.dataset.br; haptic(6); s.render(body()); brewOut(); }
    });
  }
  /* the adjusted recipe: each change with its one-line reason, the evidence, and the way back to the standard recipe */
  const aboutBody = p => html`${p.bnote ? html`<div class="lbl sub">BLOOM</div><p class="prose-p">${p.bnote}</p>` : ''}${p.grindText ? html`<div class="lbl sub">GRIND</div><p class="prose-p">${p.grindText}</p>` : ''}`;
  function openAboutSheet() {
    sheet({ title: 'About this brew', cls: 'short', body: aboutBody(plan()), footer: html`<button class="btn primary" data-close>Done</button>` });
  }
  const ROLE = { primary: 'MAIN CHANGE', kept: 'KEPT', repeat: 'REPEAT', advice: 'ALSO WORTH KNOWING' };
  /* a short sheet that says, in plain words, the rule behind each change. The after-rating sheet passes its own working as extra (and no ad where Bloom does not adjust). */
  function openWhy(ad, extra) {
    const R = C().RULES, kinds = ad ? [...new Set(ad.changes.filter(c => c.rule && R[c.rule]).map(c => c.rule))] : [];
    if (ad && ad.conflict && !kinds.includes('even')) kinds.unshift('even');
    if (ad && !kinds.length && !extra) kinds.push('longer');
    sheet({ title: extra ? 'Why' : 'Why these changes', cls: 'short', body: html`${extra || ''}${ad ? html`<p class="${extra ? 'prose-p' : 'lead'}">${ad.basis === 'cups' ? 'These come from patterns across your cups, matched to the usual extraction rules.' : 'This comes from your last cup alone, matched to the usual extraction rules, so it is a first guess.'}</p>
      ${kinds.map(k => html`<section class="whyr"><h3>${R[k].title}</h3><p class="prose-p">${R[k].text}</p></section>`)}
      <p class="note-line">One main change per cup, so the next cup tells you whether it helped. Anything marked KEPT already worked; a change that did not is not offered again.</p>` : ''}`, footer: html`<button class="btn primary" data-close>Done</button>` });
  }
  A.openWhy = openWhy;
  function openAdaptSheet() {
    const p = plan(), ad = p.adapt, bean = p.bean; if (!ad || !bean) return;
    const name = bean.name.replace(/\s*\(.*\)\s*$/, '');
    const body = () => html`<p class="lead">${stdOn(bean.id) ? 'The adjustment is off for this bag. This is what it would change.' : ad.headline}</p>
      ${ad.evidence ? html`<div class="lbl sub evh"><span>EVIDENCE</span><button class="tbtn" data-why="1">Why</button></div><p class="data adjev">${ad.evidence}</p>` : ''}
      ${ad.outcome ? html`<p class="outcome${ad.outcome.improved ? '' : ' worse'}">${ad.outcome.text}</p>` : ''}
      <p class="data adjtgt">${I().dialLine(ad.dial)}. Target ${C().fmtTime(C().targetTotal('pourover')[0])} to ${C().fmtTime(C().targetTotal('pourover')[1])}.</p>
      <div class="lbl sub">${ad.mode === 'dialled' || ad.mode === 'confirm' || ad.mode === 'repeat' || ad.mode === 'settled' ? 'WHAT TO BREW' : 'WHAT CHANGES'}</div>
      <ul class="adjl">${ad.changes.map(c => html`<li><span class="lbl">${ROLE[c.role] || ''}${c.evConf ? ' · ' + c.evConf.toUpperCase() : ''}</span><b>${c.say}</b><span class="small">${c.why}</span>${c.ev && ad.basis === 'cups' ? html`<span class="small evl">${c.ev}.</span>` : ''}</li>`)}</ul>
      ${ad.drawdown ? html`<p class="data adjdd">${ad.drawdown.text}</p>` : ''}
      ${ad.nextBagNote ? html`<div class="lbl sub">NEXT BAG</div><p class="prose-p">${ad.nextBagNote}</p>` : ''}${aboutBody(p)}
      <p class="note-line">Heuristics drawn from your own cups for ${name}, not a promise. The grind is whatever the café gave you, so the levers here are the ones you control.</p>`;
    const foot = () => html`<button class="btn" data-std="1">${stdOn(bean.id) ? 'Use the adjusted recipe' : 'Use standard recipe'}</button><button class="btn primary" data-close>Done</button>`;
    const extra = () => (ad.mode === 'dialled' ? html`<button class="tbtn" data-try="1">Try one thing</button>` : ad.mode === 'try' ? html`<button class="tbtn" data-try="0">Just repeat it</button>` : '');
    const s = sheet({ title: 'Adjusted for ' + name, body: html`${body()}${extra()}`, footer: foot(), cls: 'adjsheet' });
    s.el.addEventListener('click', e => { if (e.target.closest('[data-why]')) { openWhy(ad); return; } const t = e.target.closest('[data-try]'); if (t) { setTry(bean.id, t.dataset.try === '1'); haptic(6); s.close(); setTimeout(brewOut, 0); return; } if (e.target.closest('[data-std]')) { setStd(bean.id, !stdOn(bean.id)); haptic(6); s.close(); setTimeout(brewOut, 0); toast(stdOn(bean.id) ? 'Standard recipe for this bag.' : 'Adjusted recipe back on.'); } });
  }
  /* the strength a new bag starts at, and the way back to the standard ratio */
  function openPalateSheet() {
    const p = plan(), pn = p.palate, bean = p.bean, pal = palNow(bean); if (!pn) return;
    const styled = pal.style && I().ratedStyles(I().ctx(state.beans, state.brews), state.settings).some(x => x.id !== pal.style), sname = styled ? C().styleAdj(pal.style, state.settings) : '';
    const name = bean ? bean.name.replace(/\s*\(.*\)\s*$/, '') : 'the house recipe';
    const s = sheet({ title: 'Your usual strength', cls: 'short', body: html`<p class="lead">${name} has no rated cups yet, so it starts at ${fmtR(pn.to)} instead of the standard ${fmtR(pn.from)}.</p>
      <div class="lbl sub">WHY</div>${sname && pal.fallback ? html`<p class="small muted">Not enough ${sname} cups yet, so this uses all your cups. Treat it as an early read.</p>` : ''}<p class="prose-p">Your top-scoring ${sname && !pal.fallback ? sname + ' ' : ''}pour overs sit around ${fmtR(pn.pref)}${pn.band && pn.band[0] !== pn.band[1] ? ', between ' + fmtR(pn.band[0]) + ' and ' + fmtR(pn.band[1]) : ''} (${pn.n} cups). The ratio moves toward that, never more than 0.7 either way, until this bag has cups of its own.</p>
      ${C().styleStart(bean, 'pourover', state.settings, state.beans) && !stdOn(bean.id) ? html`<p class="small muted">It is also a mass-market bag, so the water starts a little cooler, with a short, gentle bloom.</p>` : ''}${pal.sentence ? html`<p class="small muted">${pal.sentence}</p>` : ''}<p class="note-line">${C().RULES.palate.text}</p>${aboutBody(p)}`, footer: html`<button class="btn" data-pal="off">Use the standard ratio</button><button class="btn primary" data-close>Done</button>` });
    s.el.addEventListener('click', e => { if (e.target.closest('[data-pal]')) { setPalOff(bean && bean.id, true); haptic(6); s.close(); setTimeout(brewOut, 0); toast('Standard ratio for this bag.'); } });
  }
  /* why a mass-market bag starts where it does, and the way back to the standard recipe */
  function openMassSheet() {
    const p = plan(), ms = p.massStart, bean = p.bean; if (!ms) return;
    const r = ms.recipe;
    const s = sheet({ title: 'Mass-market start', cls: 'short', body: html`<p class="lead">This bag starts ${ms.lead}.</p><p class="prose-p">Mass-market coffee is roasted and packed to keep, so little gas is usually left by the time you open it. A touch more coffee, slightly cooler water and a short, gentle bloom tend to give a full, smooth cup. Once you rate one, your own cups take over.</p>
      <div class="lbl sub">RECIPE</div><p class="data">1:${r.ratio.toFixed(1)}, ${r.tempC} °C${r.bloomMult ? ', bloom ' + r.bloomMult + ' x the coffee for ' + r.bloomS + ' seconds' : ''}</p>${aboutBody(p)}`,
      footer: html`<button class="btn" data-std="1">${ms.on ? 'Use standard recipe' : 'Use the mass-market start'}</button><button class="btn primary" data-close>Done</button>` });
    s.el.addEventListener('click', e => { if (e.target.closest('[data-std]')) { setStd(bean.id, ms.on); haptic(6); s.close(); setTimeout(brewOut, 0); toast(ms.on ? 'Standard recipe for this bag.' : 'Mass-market start back on.'); } });
  }
  /* where a new bag starts, and the way back to the standard recipe */
  function openStartSheet() {
    const p = plan(), st = p.start, bean = p.bean; if (!st || !bean) return;
    const r = st.recipe, on = !stdOn(bean.id);
    const s = sheet({ title: 'Starting point', cls: 'short', body: html`<p class="lead">${st.line}.</p><p class="prose-p">${st.why}</p>
      <div class="lbl sub">RECIPE</div><p class="data">${C().recipeText(r)}</p><p class="note-line">From ${st.n} rated ${st.n === 1 ? 'cup' : 'cups'} on ${st.bags} ${st.bags === 1 ? 'bag' : 'bags'}. The bag’s age still sets the bloom. Your own cups of this bag take over after the first one.</p>${aboutBody(p)}`,
      footer: html`<button class="btn" data-std="1">${on ? 'Use standard recipe' : 'Use this starting point'}</button><button class="btn primary" data-close>Done</button>` });
    s.el.addEventListener('click', e => { if (e.target.closest('[data-std]')) { setStd(bean.id, on); haptic(6); s.close(); setTimeout(brewOut, 0); toast(on ? 'Standard recipe for this bag.' : 'Starting point back on.'); } });
  }
  const saveFailed = () => toast('Could not save. Storage may be full.');
  window.addEventListener('unhandledrejection', e => { const r = e.reason; if (r && /Quota|Abort|Transaction/i.test(r.name || '')) saveFailed(); });
  /* once a cup is rated: keep the bag's "next bag" note current. An auto-written note is replaced; one the owner wrote or edited is left alone. */
  A.afterRate = async brew => {
    const bean = beanOf(brew.beanId); if (!bean || brew.rating == null) return;
    const prof = I().bagProfile(bean, brew.method, state.brews); if (!prof) return;
    const note = C().nextBagNote(prof, bean, brew.brewer || (KB().methods[brew.method].brewers || [])[0]);
    if (note && (!bean.nextBagNote || bean.nextBagAuto)) { if (bean.nextBagNote !== note) { bean.nextBagNote = note; bean.nextBagAuto = true; await db.put('beans', bean); } }
    else if (!note && bean.nextBagAuto && bean.nextBagNote) { delete bean.nextBagNote; delete bean.nextBagAuto; await db.put('beans', bean); }
  };
  /* strength: the detent scale lives here, not on the main screen */
  function openRatioSheet() {
    const nearIdx = r => RATIOS.reduce((bi, x, i) => (Math.abs(x - r) < Math.abs(RATIOS[bi] - r) ? i : bi), 0), p = plan();
    const s = sheet({ title: 'Strength', body: html`<p class="lead">Ratio is water to coffee. A smaller number brews stronger.</p><div class="strength"><div class="srow"><span class="lbl">Lighter</span><span class="data" id="rs-ratio">1:${p.ratio.toFixed(1)}</span><span class="lbl">Stronger</span></div>${U.detent({ key: 'strength', n: 7, index: nearIdx(p.ratio), aria: 'Strength, lighter to stronger' })}</div>
      <p class="note-line" id="rs-note"></p><button class="tbtn" id="ratio-reset" ${draft.ratio == null ? raw('hidden') : ''}>Reset to the recommended ratio</button>`, footer: html`<button class="btn primary" data-close>Done</button>`, cls: 'short', onClose: () => brewOut() });
    const paint = () => { const q = plan(); $('#rs-ratio', s.el).textContent = '1:' + q.ratio.toFixed(1); $('#rs-note', s.el).textContent = 'Recommended for this bag: 1:' + q.defaultRatio.toFixed(1) + '.'; $('#ratio-reset', s.el).hidden = draft.ratio == null; U.paintDetent($('.detent', s.el), nearIdx(q.ratio)); };
    paint();
    s.el.addEventListener('detent', () => setTimeout(paint, 0));
    s.el.addEventListener('click', e => { if (e.target.closest('#ratio-reset')) { draft.ratio = null; paint(); brewOut(); } });
  }
  Object.assign(B.acts, {
    'bag-picker': openPicker,
    'method-sheet': openMethodSheet,
    'ratio-sheet': openRatioSheet,
    'adapt-sheet': openAdaptSheet,
    'about-sheet': openAboutSheet, 'mass-sheet': openMassSheet,
    'palate-sheet': openPalateSheet,
    'set-palate': el => { db.settings.set({ usePalate: el.dataset.v === 'true' }); state.settings = db.settings.get(); A.rerender(); },
    'keep-on': el => { keepOn = !keepOn; B.sound && B.sound.hold('keep', keepOn); el.setAttribute('aria-pressed', String(keepOn)); syncLock(); haptic(6); },
    'start-sheet': openStartSheet,
    'set-scale': el => { db.settings.set({ timeOnScale: el.dataset.v === 'true' }); state.settings = db.settings.get(); A.rerender(); },
    'set-method': el => { db.settings.set({ defaultMethod: el.dataset.v }); state.settings = db.settings.get(); draft.method = el.dataset.v; draft.brewer = firstBrewer(el.dataset.v); draft.ratio = null; saveDraft(); A.rerender(); },
    orig: el => { const on = el.getAttribute('aria-pressed') !== 'true'; el.setAttribute('aria-pressed', String(on)); $('#gallery').classList.toggle('orig', on); },
    'vol-set': el => setVol(+el.dataset.v),
    'brewing-now': async () => { const b = newBrew(plan()); b.pending = true; try { await A.saveBrew(b); } catch (e) { saveFailed(); return; } if (b.beanId) setTry(b.beanId, false); haptic(6); A.rerender(); },
    'rate-now': el => { const b = state.brews.find(x => x.id === el.dataset.v); if (b) A.openQuick(b); },
    'pend-discard': el => A.deleteBrewUndo(el.dataset.v, 'Brew discarded.'),
    'banner-dismiss': el => { flag(el.dataset.v, 2); A.rerender(); },
    start: () => { const p = plan(), d = newBrew(p); if (d.beanId) setTry(d.beanId, false); haptic(6); B.rate.openTimer({ bean: p.bean, method: p.method, doseG: p.doseG, waterG: p.waterG, steps: p.steps, draft: d }); },
    'add-bag': () => B.rate.openBeanForm(null),
    'open-brew': el => { const b = state.brews.find(x => x.id === el.dataset.v); if (b && b.pending) A.openQuick(b); else A.rate(b, false); }
  });
  /* the cup size: the number is typeable; minus and plus step by 10 and repeat while held */
  (function amount() {
    let t = null, iv = null;
    const stop = () => { clearTimeout(t); clearInterval(iv); t = iv = null; };
    const step = d => setVol(Math.round((draft.ml + d) / 10) * 10);
    document.addEventListener('pointerdown', e => {
      const b = e.target.closest && e.target.closest('[data-step]'); if (!b) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const d = +b.dataset.step; stop(); step(d); t = setTimeout(() => { iv = setInterval(() => step(d), 90); }, 420);
    });
    ['pointerup', 'pointercancel'].forEach(k => document.addEventListener(k, stop)); window.addEventListener('blur', stop);
    document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('[data-step]')) e.preventDefault(); });
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-step]'); if (b && e.detail === 0) step(+b.dataset.step); });
    document.addEventListener('focusin', e => { if (e.target.id === 'b-ml-in') e.target.select(); });
    document.addEventListener('input', e => {
      if (e.target.id !== 'b-ml-in') return;
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
      const v = +e.target.value; if (v >= 100 && v <= 1000 && v !== draft.ml) { draft.ml = v; brewOut(); }
    });
    document.addEventListener('focusout', e => { if (e.target.id === 'b-ml-in') { const v = clamp(+e.target.value || draft.ml, 100, 1000); draft.ml = v; e.target.value = v; brewOut(); } });
    document.addEventListener('keydown', e => { if (e.target.id === 'b-ml-in' && e.key === 'Enter') e.target.blur(); });
  })();

  /* ---------- Shelf and bag detail ---------- */
  function shelfView() {
    if (!state.beans.length) return html`<h1 class="title">Shelf</h1>${emptyBlock('mug', 'Your shelf is empty. Add the bag you\u2019re drinking now.', html`<button class="btn primary" data-act="add-bag">Add a bag</button><button class="btn" data-act="load-sample">Try sample data</button>`)}`;
    const q = A.ui.shelf.q.toLowerCase(), hit = b => !q || [b.name, b.roaster, b.country, b.process, b.region, ...C().origins(b).flatMap(o => [o.country, o.region, o.process])].join(' ').toLowerCase().includes(q);
    const last = {}; state.brews.forEach(x => { if (x.at > (last[x.beanId] || 0)) last[x.beanId] = x.at; });
    const act = active().filter(hit).sort((a, c) => (last[c.id] || c.createdAt || 0) - (last[a.id] || a.createdAt || 0)), fin = state.beans.filter(b => off(b) && hit(b)).sort((a, c) => offAt(c) - offAt(a));
    /* one label plate per tile: name, roaster, then day and grams left. The photo gets the rest. */
    const tile = b => { const d = days(b), ph = b.photoIds && b.photoIds[0], bl = C().isBlend(b), left = I().beanStats(b, state.brews).remaining;
      return html`<a class="tile ${U.bagPatCls(b)}${bl ? ' blend' : ''}" href="#/bean/${b.id}" data-lp="${b.id}" ${ph ? html`data-photo="${ph}" data-kind="thumb"` : ''}>
        <span class="t-top">${b.favourite ? html`<span class="fav">${icon('heart')}</span>` : ''}</span>
        <span class="plate t-plate"><b class="t-name">${b.name}</b>${b.roaster ? html`<span class="lbl">${b.roaster}</span>` : ''}
          <span class="lbl">${[bl ? 'BLEND' : '', d != null ? 'DAY ' + d : 'NO ROAST DATE'].filter(Boolean).join(' · ')}${left != null ? html` · <span class="t-left" aria-label="About ${left} grams left">~${left} G</span>` : ''}</span></span></a>`; };
    return html`<div class="shelf-page"><div class="rowline"><h1 class="title">Shelf</h1></div>
      ${state.beans.some(b => b.sample) ? html`<div class="samplebar"><span>These are sample bags, not yours.</span><button class="btn sm" data-act="remove-sample">Remove sample data</button></div>` : ''}
      ${state.beans.length > 6 || q ? html`<input type="search" class="search" id="shelf-q" placeholder="SEARCH BAGS" aria-label="Search bags" value="${A.ui.shelf.q}">` : ''}
      ${act.length ? html`<div class="shelf">${act.map(tile)}</div>` : html`<p class="muted">${q ? 'No bags match.' : 'No active bags. Add one with the plus button.'}</p>`}
      ${fin.length ? html`<details class="disc off" id="off-d" ${A.ui.shelf.off || q ? raw('open') : ''}><summary><span class="lbl">OFF THE SHELF · ${fin.length}</span>${icon('down')}</summary><div class="list">${fin.map(b => html`<a class="finrow" href="#/bean/${b.id}" data-lp="${b.id}">${sq(b)}<span class="ct"><b>${b.name}</b><span class="lbl">${b.roaster || ''}</span></span><span class="endcol"><span class="endtag ${b.status}">${b.status === 'tossed' ? 'TOSSED' : 'FINISHED'}</span>${b.endedAt ? html`<span class="lbl">${U.shortDate(b.endedAt).toUpperCase()}</span>` : ''}</span></a>`)}</div></details>` : ''}
      </div><button class="fab" data-act="add-bag" aria-label="Add a bag">${icon('plus')}</button>`;
  }
  /* the two folds on a bag page stay as you left them while you are on that bag */
  const bagOpen = (id, k) => (A.ui.bag.id === id && A.ui.bag[k] ? raw('open') : '');
  const kvRow = (k, v) => html`<div class="kv"><span class="lbl">${k}</span><span>${v}</span></div>`;
  const textSec = (label, title, body, href) => html`<section class="sec"><div class="lbl">${label}</div><h3 class="h3">${title}</h3><p class="prose-p">${body}</p>${href ? html`<a class="tbtn" href="${href}">Read more</a>` : ''}</section>`;
  /* A bag that left the shelf says so at the top. For a bag on the shelf, Brew this leads and Finished / Tossed sit with the other actions at the foot. */
  function statusBlock(bean) {
    if (off(bean)) {
      const tossed = bean.status === 'tossed', d = bean.endedAt ? U.shortDate(bean.endedAt).toUpperCase() : '';
      const at = bean.endedAt ? C().daysBetween(bean.roastDate, bean.endedAt) : null;
      return html`<div class="offbar"><span class="endtag ${bean.status}">${tossed ? 'TOSSED' : 'FINISHED'}</span><span class="lbl">${[d, at != null && at >= 0 ? 'DAY ' + at : ''].filter(Boolean).join(' · ')}</span>${bean.endNote ? html`<span class="small offnote">${bean.endNote}</span>` : ''}<button class="btn sm" data-act="bean-back" data-v="${bean.id}">Back on the shelf</button></div>`;
    }
    return html`<button class="btn primary block leadbrew" data-act="brew-this" data-v="${bean.id}">${icon('play')} Brew this</button>`;
  }
  const endBtns = bean => (off(bean) ? '' : html`<div class="grid2 endbtns"><button class="btn" data-act="bean-finish" data-v="${bean.id}">${icon('check')} Finished</button><button class="btn" data-act="bean-toss" data-v="${bean.id}">${icon('close')} Tossed</button></div>`);
  /* the parts of a blend: one collapsible card per component with its origin and process notes from the knowledge base */
  function compList(bean) {
    const kb = KB(), cs = C().origins(bean), shown = (bean.components || []).some(c => +c.share > 0);
    return html`<section class="sec tight"><div class="lbl">WHAT’S IN IT · ${cs.length} COMPONENTS</div><div class="cmps">${cs.map((c, i) => {
      const o = kb.origins[c.country], pro = kb.processes[c.process], vs = (c.varieties || []).filter(v => kb.varieties[v]);
      const facts = [['Producer', c.producer], ['Station', c.station], ['Varieties', (c.varieties || []).join(', ')]].filter(f => f[1]);
      return html`<details class="disc cmp"><summary><span class="ct"><b>${[c.country, c.region].filter(Boolean).join(', ')}</b><span class="lbl">${[c.process, shown ? Math.round(c.share * 100) + '%' : ''].filter(Boolean).join(' · ') || 'COMPONENT ' + (i + 1)}</span></span>${icon('down')}</summary>
        ${facts.length ? html`<div class="kvs">${facts.map(f => kvRow(f[0], f[1]))}</div>` : ''}
        ${o ? html`<p class="prose-p">${o.primer}</p><a class="tbtn" href="#/learn/o/${encodeURIComponent(c.country)}">More on ${c.country}</a>` : ''}
        ${pro ? html`<div class="lbl sub">PROCESS · ${c.process.toUpperCase()}</div><p class="prose-p">${pro.cupEffect} ${pro.brewTip}</p>` : ''}
        ${vs.map(v => html`<div class="lbl sub">VARIETY · ${v.toUpperCase()}</div><p class="prose-p">${kb.varieties[v].summary} ${kb.varieties[v].cup}</p>`)}</details>`; })}</div></section>`;
  }
  function beanView(id) {
    const bean = beanOf(id); if (!bean) return emptyBlock('cup', 'That bag is gone.', html`<a class="btn primary" href="#/shelf">Back to the shelf</a>`);
    const st = I().beanStats(bean, state.brews), kb = KB(), bl = C().isBlend(bean), o = kb.origins[bean.country], pro = kb.processes[bean.process];
    const fr = C().freshness(bean), b = st.best, bg = b && b.grind;
    const sg = bean.shopGrind ? C().shopText(bean.shopGrind) : '';
    const facts = [bl ? ['Blend', C().originText(bean)] : ['Origin', [bean.country, bean.region].filter(Boolean).join(', ')], ['Producer', bl ? '' : bean.producer], ['Station', bl ? '' : bean.station], ['Varieties', bl ? '' : (bean.varieties || []).join(', ')], ['Process', bl ? '' : bean.process], ['Altitude', bean.altitudeM ? bean.altitudeM + ' m' : ''],
      ['Roast', (kb.roastLevels[bean.roastLevel] || {}).label], ['Roasted', bean.roastDate], ['Opened', bean.openedDate], ['Ground', sg ? 'At the café: ' + sg : ''], ['Bought', [bean.boughtFrom, bean.price ? '$' + bean.price : ''].filter(Boolean).join(', ')]].filter(f => f[1]);
    const hasPhoto = bean.photoIds && bean.photoIds.length;
    const rated = st.brews.filter(x => x.rating != null);
    return html`<div class="bhero${hasPhoto ? ' photo' : ''}">
        ${hasPhoto ? html`<div class="gallery" id="gallery" aria-label="Photos">${bean.photoIds.map(p => html`<div class="gph pat p${U.bagPat(bean)}" data-photo="${p}" data-kind="full" role="img" aria-label="Photo of the bag, dithered"></div>`)}</div><button class="origbtn" data-act="orig" aria-pressed="false">Original</button>` : html`<span class="bgpat ${U.bagPatCls(bean)}" aria-hidden="true"></span><span class="plate bh-origin">${C().originText(bean)}</span>`}
        <button class="iconbtn favbtn" data-act="bean-fav" data-v="${bean.id}" aria-pressed="${pr(bean.favourite)}" aria-label="Favourite">${icon('heart')}</button>
        <div class="bh-name"><span class="lbl">${[bean.roaster, bl ? 'BLEND' : ''].filter(Boolean).join(' · ')}</span><h1 class="title">${bean.name}</h1></div></div>
      ${statusBlock(bean)}
      <div class="stats"><div><span class="doto">${fr ? fr.days : '-'}</span><span class="lbl">Days off roast</span></div><div><span class="doto">${st.remaining != null ? st.remaining : '-'}</span><span class="lbl">G left</span></div><div><span class="doto">${st.cups}</span><span class="lbl">${st.cups === 1 ? 'Cup' : 'Cups'}</span></div></div>
      ${(bean.bagNotes || []).length ? html`<div class="chips bnotes" aria-label="Bag notes">${bean.bagNotes.map(n => html`<span class="chip f static"><i class="${U.pat(U.notePat(n))}"></i>${n}</span>`)}</div>` : ''}
      ${b ? html`<section class="sec tight"><div class="lbl">BEST CUP SO FAR</div><div class="best"><div class="best-h">${U.ratingDots(b.rating)}<span class="doto-s">${b.rating}</span><span class="lbl">${mLabel(b.method)} · ${U.shortDate(b.at)}</span></div>
        <div class="data">${b.doseG} G → ${b.waterG} G · 1:${r1(b.ratio)} · ${b.tempC} °C${(b.timing.totalS) ? ' · ' + C().fmtTime(b.timing.totalS) : ''}${b.timing.bloomS ? ' · BLOOM ' + b.timing.bloomS + ' S' : ''}</div>
        ${bg && (bg.descriptor || bg.setting != null) ? html`<p class="small muted">${bg.source === 'home' && bg.setting != null ? bg.setting + ' on ' + bg.grinder : (bg.descriptor || 'Setting ' + bg.setting)}</p>` : ''}</div></section>` : ''}
      ${(() => { const d = I().bagDial(bean, state.brews); return d ? html`<div class="dialsec"><div class="lbl">DIAL-IN ${dialDots(d)}</div><p class="data">${I().dialLine(d)}</p>${B.viz.dialStory(bean, state.brews)}</div>` : ''; })()}
      ${bean.nextBagNote ? html`<section class="sec tight nbn"><div class="lbl">NEXT BAG</div><p class="prose-p">${bean.nextBagNote}</p><button class="tbtn" data-act="bean-edit" data-v="${bean.id}" data-more="1">Edit note</button></section>` : ''}
      <div class="bfold">
      <details class="disc" data-bag="cups" ${bagOpen(bean.id, 'cups')}><summary><span class="lbl">YOUR CUPS · ${st.cups}</span>${icon('down')}</summary>
        ${rated.length >= 2 ? html`<p class="takeaway">Averaging ${r1(st.avg)} out of 5 across ${rated.length} rated cups.</p>` : ''}
        ${st.brews.length ? html`<div class="list">${st.brews.map(x => entry(x, { date: true, noBean: true }))}</div>` : html`<p class="muted">No cups yet. Brew this bag to start the story.</p>`}</details>
      <details class="disc" data-bag="more" ${bagOpen(bean.id, 'more')}><summary><span class="lbl">MORE ABOUT THIS COFFEE</span>${icon('down')}</summary>
      ${fr ? html`<div class="fresh"><div class="lbl">FRESHNESS</div>${U.freshMeter(fr.days)}<div class="legend"><span class="key win"></span><span class="small">Peak window 7 to 30 days</span><span class="key now"></span><span class="small">Today</span></div></div>` : html`<p class="muted small">Add a roast date to track freshness.</p>`}
      <section class="sec tight"><div class="lbl">PROFILE</div><div class="chips stylepick" role="group" aria-label="Coffee style">${C().styles(state.settings).map(x => html`<button class="chip" data-act="bean-style" data-v="${bean.id}" data-style="${x.id}" aria-pressed="${pr(C().styleOf(bean, state.beans, state.settings) === x.id)}">${x.name}</button>`)}</div>${B.rate.styleBy(bean, bean.styleAuto === false)}${B.reads.link()}<div class="kvs">${facts.map(f => kvRow(f[0], f[1]))}</div></section>
      ${st.hit != null ? html`<section class="sec tight"><div class="lbl">NOTE HIT RATE</div><div class="hitrow">${U.ring({ value: st.hit / 100, text: String(st.hit), unit: '%', label: 'Found', red: true })}<p>You find about ${st.hit}% of the notes the roaster lists on this coffee.</p></div></section>` : ''}
      ${bl ? compList(bean) : html`${o ? textSec('ORIGIN · ' + bean.country.toUpperCase(), bean.country, o.primer, '#/learn/o/' + encodeURIComponent(bean.country)) : ''}
      ${pro ? textSec('PROCESS', bean.process, pro.cupEffect + ' ' + pro.brewTip, '#/learn/p/' + encodeURIComponent(bean.process)) : ''}
      ${(bean.varieties || []).filter(v => kb.varieties[v]).map(v => textSec('VARIETY', v, kb.varieties[v].summary + ' ' + kb.varieties[v].cup))}`}
      </details></div>
      <div class="stack acts">${off(bean) ? html`<button class="btn primary block" data-act="brew-this" data-v="${bean.id}">${icon('play')} Brew this</button>` : ''}
        <div class="grid2"><button class="btn" data-act="bean-edit" data-v="${bean.id}">${icon('edit')} Edit</button><button class="btn" data-act="bean-note" data-v="${bean.id}">${icon('mail')} Write to roaster</button></div>
        ${endBtns(bean)}
        <button class="tbtn danger delbag" data-act="bean-delete" data-v="${bean.id}">Delete bag</button></div>`;
  }
  Object.assign(B.acts, {
    'bean-edit': el => B.rate.openBeanForm(beanOf(el.dataset.v), { more: !!el.dataset.more }),
    'bean-note': el => B.openRoasterNote(beanOf(el.dataset.v)),
    'brew-this': el => { draft.beanId = el.dataset.v; draft.ratio = null; saveDraft(); location.hash = '#/'; },
    'bean-fav': async el => { const b = beanOf(el.dataset.v); b.favourite = !b.favourite; b.updatedAt = Date.now(); await db.put('beans', b); A.rerender(); },
    'style-check': () => { const list = styleDoubts(); if (list.length) openStyleCheck(list); else toast('Nothing to change. Your bags look right.'); },
    'bean-style': async el => { const b = beanOf(el.dataset.v); if (b.style === el.dataset.style && b.styleAuto === false) return; b.style = el.dataset.style; b.styleAuto = false; delete b.sample; await db.put('beans', b); haptic(6); A.rerender(); },
    'bean-finish': el => A.endBag(el.dataset.v, 'finished'),
    'bean-toss': el => A.tossSheet(el.dataset.v),
    'bean-back': el => A.endBag(el.dataset.v, 'active'),
    'bean-delete': el => A.deleteBagSheet(el.dataset.v)
  });
  A.endBag = async (id, status, note) => {
    const b = beanOf(id); if (!b) return; const prev = await A.setStatus(id, status, note); haptic(6); if (B.sound && status !== 'active') B.sound.play(status === 'tossed' ? 'tossed' : 'finished'); A.rerender();
    U.undoToast(status === 'active' ? 'Back on the shelf.' : status === 'tossed' ? 'Tossed. It is off the shelf.' : 'Finished. It is off the shelf.', () => A.restoreStatus(id, prev));
  };
  /* Tossed asks for an optional one-line reason */
  A.tossSheet = id => {
    const b = beanOf(id); if (!b) return;
    const REASONS = ['Stale', 'Didn\u2019t like it', 'Spilled/damaged', 'Other'];
    const s = sheet({ title: 'Toss ' + b.name + '?', body: html`<p class="lead">It leaves the shelf. Its cups stay in your journal.</p><div class="lbl sub">WHY? OPTIONAL</div><div class="chips" role="group" aria-label="Reason">${REASONS.map(r => html`<button class="chip" data-reason="${r}" aria-pressed="false">${r}</button>`)}</div>
        <label class="field"><span>One line</span><input type="text" id="toss-note" maxlength="80" autocomplete="off" placeholder="Anything to remember"></label>`,
      footer: html`<button class="btn" data-close>Cancel</button><button class="btn primary" data-a="toss">Toss it</button>`, onClose: () => { if (go) A.endBag(id, 'tossed', note); } });
    let go = false, note = '';
    s.el.addEventListener('click', e => {
      const c = e.target.closest('[data-reason]');
      if (c) { const on = c.getAttribute('aria-pressed') !== 'true'; $$('[data-reason]', s.el).forEach(x => x.setAttribute('aria-pressed', 'false')); c.setAttribute('aria-pressed', String(on)); $('#toss-note', s.el).value = on ? c.dataset.reason : ''; return; }
      if (e.target.closest('[data-a=toss]')) { note = $('#toss-note', s.el).value.trim(); go = true; s.close(); }
    });
  };
  /* Delete a bag: say what goes with it, offer to keep the cups, then Undo for six seconds */
  A.deleteBagSheet = id => {
    const b = beanOf(id); if (!b) return;
    const n = state.brews.filter(x => x.beanId === id).length, ph = (b.photoIds || []).length;
    const photos = ph ? ph + (ph === 1 ? ' photo' : ' photos') : '';
    let pick = null;
    const s = sheet({ title: 'Delete ' + b.name + '?', body: html`<p class="lead">${n ? n + (n === 1 ? ' cup is' : ' cups are') + ' logged on this bag. ' : 'No cups are logged on this bag. '}${photos ? 'Its ' + photos + (ph === 1 ? ' goes' : ' go') + ' with it either way.' : ''}</p>
        <div class="stack">${n ? html`<button class="btn block" data-del="keep">Delete bag only, keep its ${n === 1 ? 'cup' : 'cups'}</button><button class="btn danger block" data-del="all">Delete bag and its ${n === 1 ? 'cup' : n + ' cups'}</button>` : html`<button class="btn danger block" data-del="all">Delete bag</button>`}<button class="btn block" data-close>Cancel</button></div>`,
      onClose: async () => {
        if (!pick) return;
        const snap = await A.removeBean(id, pick === 'keep'); location.hash = '#/shelf'; haptic(10); if (B.sound) B.sound.play('delete'); A.rerender();
        U.undoToast('Bag deleted.', async () => { await A.restoreBean(snap); A.rerender(); toast('Bag restored.'); });
      } });
    s.el.addEventListener('click', e => { const t = e.target.closest('[data-del]'); if (t) { pick = t.dataset.del; s.close(); } });
  };
  /* long-press a shelf tile (or an off-shelf row): quick actions */
  A.bagActions = id => {
    const b = beanOf(id); if (!b) return; let next = null;
    const items = (off(b) ? [['open', 'Open'], ['back', 'Back on the shelf'], ['delete', 'Delete']] : [['open', 'Open'], ['finished', 'Finished'], ['tossed', 'Tossed'], ['delete', 'Delete']]).concat([]);
    if (b.nextBagNote) items.splice(1, 0, ['note', 'Edit next bag note']);
    const s = sheet({ title: b.name, cls: 'mini', body: html`<p class="lbl">${[b.roaster, off(b) ? b.status.toUpperCase() : ''].filter(Boolean).join(' · ')}</p>${b.nextBagNote ? html`<p class="nbn-q"><span class="lbl">NEXT BAG</span>${b.nextBagNote}</p>` : ''}<div class="stack">${items.map(([k, l]) => html`<button class="btn block ${k === 'delete' ? 'danger' : ''}" data-q="${k}">${l}</button>`)}</div>`,
      onClose: () => { if (!next) return; setTimeout(() => ({ open: () => { location.hash = '#/bean/' + id; }, finished: () => A.endBag(id, 'finished'), tossed: () => A.tossSheet(id), back: () => A.endBag(id, 'active'), note: () => B.rate.openBeanForm(beanOf(id), { more: true }), delete: () => A.deleteBagSheet(id) })[next](), 0); } });
    s.el.addEventListener('click', e => { const t = e.target.closest('[data-q]'); if (t) { next = t.dataset.q; s.close(); } });
  };
  (function longPress() {
    let t = null, x0 = 0, y0 = 0, fired = false, el = null;
    const clear = () => { clearTimeout(t); t = null; };
    document.addEventListener('pointerdown', e => {
      const a = e.target.closest && e.target.closest('[data-lp]'); fired = false; if (!a || (e.pointerType === 'mouse' && e.button !== 0)) return;
      x0 = e.clientX; y0 = e.clientY; el = a; clear();
      t = setTimeout(() => { t = null; fired = true; haptic(12); A.bagActions(a.dataset.lp); }, 500);
    });
    document.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) clear(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => document.addEventListener(k, e => { if (k === 'pointerleave' && e.target !== document) return; clear(); }));
    document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('[data-lp]')) e.preventDefault(); });
    /* the click that follows a long press must not open the bag */
    document.addEventListener('click', e => { if (fired && e.target.closest && e.target.closest('[data-lp]')) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  })();

  /* ---------- Journal ---------- */
  function journalView() {
    if (!state.brews.length) return html`<h1 class="title">Journal</h1>${emptyBlock('mug', 'No cups logged yet. Your first brew starts on the Brew tab.', html`<a class="btn primary" href="#/">Start a brew</a>`)}`;
    const f = A.ui.journal, nonPour = state.brews.some(b => b.method !== 'pourover'), fm = nonPour ? f.method : '';
    const all = state.brews.filter(b => (!fm || b.method === fm) && (!f.bean || b.beanId === f.bean)).sort((a, b) => b.at - a.at), pend = all.filter(b => b.pending), rest = all.filter(b => !b.pending);
    const last = {}; state.brews.forEach(x => { if (x.at > (last[x.beanId] || 0)) last[x.beanId] = x.at; });
    const usedBeans = state.beans.filter(b => last[b.id]).sort((a, b) => (off(a) - off(b)) || last[b.id] - last[a.id]);
    const methods = Object.keys(KB().methods).filter(m => state.brews.some(b => b.method === m));
    let day = '';
    return html`<h1 class="title">Journal</h1>
      ${usedBeans.length > 1 || nonPour ? html`<div class="chips scroll filters" role="group" aria-label="Filters"><button class="chip" data-act="j-all" aria-pressed="${pr(!fm && !f.bean)}">All</button>${usedBeans.map(b => html`<button class="chip f" data-act="j-bean" data-v="${b.id}" aria-pressed="${pr(f.bean === b.id)}"><i class="${U.pat(U.bagPat(b))}"></i>${b.name}</button>`)}${nonPour ? html`<span class="vr" aria-hidden="true"></span>${methods.map(m => html`<button class="chip" data-act="j-method" data-v="${m}" aria-pressed="${pr(fm === m)}">${KB().methods[m].label}</button>`)}` : ''}</div>` : ''}
      ${all.length ? html`<div class="jlist">${pend.length ? html`<div class="day lbl pinned">TO RATE · ${pend.length}</div>${pend.map(swipeEntry)}` : ''}${rest.map(b => { const k = U.monoDay(b.at), head = k !== day ? html`<div class="day lbl">${k}</div>` : ''; day = k; return html`${head}${swipeEntry(b)}`; })}</div>` : html`<p class="muted">Nothing matches those filters.</p>`}`;
  }
  Object.assign(B.acts, {
    'j-method': el => { A.ui.journal.method = A.ui.journal.method === el.dataset.v ? '' : el.dataset.v; A.rerender(); },
    'j-bean': el => { A.ui.journal.bean = A.ui.journal.bean === el.dataset.v ? '' : el.dataset.v; A.rerender(); },
    'j-all': () => { A.ui.journal.method = ''; A.ui.journal.bean = ''; A.rerender(); },
    'brew-del': async el => { await A.deleteBrewUndo(el.dataset.v); }
  });
  /* delete a cup now, with an Undo toast; the rating sheet's Delete button uses the same path */
  A.deleteBrewUndo = async (id, msg) => {
    const snap = await A.removeBrew(id); haptic(10); if (B.sound) B.sound.play('delete'); A.rerender();
    U.undoToast(msg || 'Cup deleted.', async () => { await A.restoreBrew(snap); A.rerender(); toast(msg ? 'Brew restored.' : 'Cup restored.'); });
  };
  (function swipe() {
    let row = null, x0 = 0, y0 = 0, dx = 0, base = 0, moved = false, id = null, swipedAt = 0;
    const W = 96, main = () => $('#main');
    const set0 = (r, x, anim) => { r.style.transition = anim ? 'transform 140ms var(--ease)' : 'none'; r.style.transform = x ? 'translateX(' + x + 'px)' : ''; r.dataset.open = x ? '1' : ''; };
    const closeAll = except => $$('.swr .jrow', main()).forEach(r => { if (r !== except && r.dataset.open) set0(r, 0, true); });
    document.addEventListener('pointerdown', e => {
      const r = e.target.closest && e.target.closest('.swr .jrow');
      if (!r) { if (!(e.target.closest && e.target.closest('.swdel'))) closeAll(); return; }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      closeAll(r); row = r; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; base = r.dataset.open ? -W : 0; dx = 0; moved = false;
    });
    document.addEventListener('pointermove', e => {
      if (!row || e.pointerId !== id) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!moved) { if (Math.abs(mx) < 8 || Math.abs(mx) < Math.abs(my)) return; moved = true; try { row.setPointerCapture(id); } catch (err) { /* ignore */ } }
      dx = Math.max(-W - 24, Math.min(0, base + mx)); set0(row, dx, false); row.dataset.open = dx < -4 ? '1' : '';
    });
    const end = e => {
      if (!row || (e.pointerId !== id)) return;
      if (moved) { set0(row, dx < -W / 2 ? -W : 0, true); swipedAt = Date.now(); }
      row = null;
    };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    /* a drag must not count as a tap, and a tap on an open row just closes it */
    document.addEventListener('click', e => {
      const r = e.target.closest && e.target.closest('.swr .jrow'); if (!r) return;
      const justSwiped = Date.now() - swipedAt < 450;
      if (justSwiped || r.dataset.open) { e.stopPropagation(); e.preventDefault(); if (!justSwiped) set0(r, 0, true); }
    }, true);
  })();

  /* ---------- Settings ---------- */
  /* Install: one implementation, on the Settings row. A one-time hint points there while Bloom is not installed. */
  let installEvt = null, installed = false, lastTop = ['', []];
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const canInstall = () => !installed && !standalone();
  const refreshInstall = () => { topbar(lastTop[0], lastTop[1]); if (location.hash === '#/settings') A.rerender(); };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; refreshInstall(); });
  window.addEventListener('appinstalled', () => { installed = true; installEvt = null; refreshInstall(); toast('Bloom is installed.'); });
  try { matchMedia('(display-mode: standalone)').addEventListener('change', refreshInstall); } catch (e) { /* older browsers */ }
  function installSheet() {
    sheet({ title: 'Install Bloom', body: html`<p class="lead">Bloom opens like any other app and works offline.</p>
      <ol class="steps2"><li>In Chrome, tap the \u22EE menu.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap Install. Bloom lands on your home screen.</li></ol>
      <p class="small muted">Already installed? Open it from your home screen. This button hides there.</p>`, footer: html`<button class="btn primary" data-close>Got it</button>` });
  }
  const bytes = n => (n == null ? 'unknown' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' kB');
  function settingsView() {
    const s = state.settings, theme = db.ls.get('theme', 'auto'), hasSample = state.beans.some(b => b.sample) || state.brews.some(b => b.sample);
    return html`<h1 class="title">Settings</h1>
      ${B.syncUI ? B.syncUI.section() : ''}
      ${canInstall() ? html`<button class="instrow" data-act="install">${icon('download')}<span class="ct"><b>Install Bloom</b><span class="small muted">Open it like any other app, even offline</span></span>${icon('chev')}</button>` : ''}
      <section class="sec" id="set-look"><div class="lbl">APPEARANCE</div><div class="seg three" role="group" aria-label="Theme">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => html`<button data-act="theme" data-v="${k}" aria-pressed="${pr(theme === k)}"><span>${l}</span></button>`)}</div></section>
      ${B.sound ? B.sound.section() : ''}
      <section class="sec" id="set-method"><div class="lbl" id="dm-l">DEFAULT METHOD</div><div class="seg three" role="group" aria-labelledby="dm-l">${Object.entries(KB().methods).map(([k, m]) => html`<button data-act="set-method" data-v="${k}" aria-pressed="${pr((s.defaultMethod || 'pourover') === k)}"><span>${m.label}</span></button>`)}</div></section>
      <details class="disc more" id="more-d" ${A.ui.settings.more ? raw('open') : ''}><summary><span class="lbl">MORE</span>${icon('down')}</summary>
      ${B.listen ? B.listen.section() : ''}
      <section class="sec tight"><div class="lbl">BREW DEFAULTS</div>
        <div class="setrow"><span id="sc-l"><b>Show the in-app timer link</b><span class="small muted">A small Timer link beside Brewing now.</span></span><button class="switch" role="switch" aria-checked="${pr(s.timeOnScale !== false)}" aria-labelledby="sc-l" data-act="set-scale" data-v="${s.timeOnScale !== false ? 'false' : 'true'}"><i></i></button></div>
        <div class="setrow"><span id="sp-l"><b>Use my taste for suggestions</b><span class="small muted">Strength for new bags, the bag tag and Try next. Always shown.</span></span><button class="switch" role="switch" aria-checked="${pr(s.usePalate !== false)}" aria-labelledby="sp-l" data-act="set-palate" data-v="${s.usePalate !== false ? 'false' : 'true'}"><i></i></button></div>
        <div class="setrow"><span id="sw-l"><b>Volume is the coffee in the cup</b><span class="small muted">Off: the water you pour.</span></span><button class="switch" role="switch" aria-checked="${pr(s.volumeMode === 'cup')}" aria-labelledby="sw-l" data-act="set-mode" data-v="${s.volumeMode === 'cup' ? 'water' : 'cup'}"><i></i></button></div>
        ${Object.entries(KB().methods).map(([k, m]) => html`<div class="setrow two"><span class="lbl">${m.label}</span><label class="mini"><span class="lbl">Ratio 1:</span><input type="number" step="0.1" inputmode="decimal" data-set="methods.${k}.ratio" placeholder="${C().n(m.ratio, 16.7)}" value="${s.methods[k].ratio == null ? '' : s.methods[k].ratio}"></label><label class="mini"><span class="lbl">Temp °C</span><input type="number" inputmode="numeric" data-set="methods.${k}.tempC" placeholder="${C().n(m.tempC, 94)}" value="${s.methods[k].tempC == null ? '' : s.methods[k].tempC}"></label></div>`)}
        <p class="small muted">Leave a temperature blank to let the bag's roast level set it. Roast level also nudges the ratio.</p></section>
      <section class="sec tight"><div class="lbl">YOUR ROASTERS</div>${s.roasters.map((r, i) => html`<div class="setrow"><span><b>${r.name}</b><span class="small muted">${r.city}</span></span><button class="iconbtn" data-act="roaster-del" data-v="${i}" aria-label="Remove ${r.name}">${icon('close')}</button></div>`)}
        <div class="grid2 addrow"><input type="text" id="rs-name" placeholder="Roaster" aria-label="Roaster name"><input type="text" id="rs-city" placeholder="City" aria-label="City"></div><button class="btn block" data-act="roaster-add">Add roaster</button></section>
      <section class="sec tight" id="set-styles"><div class="lbl">COFFEE STYLES</div><p class="small muted">Each keeps its own taste profile.</p>${B.reads.link()}<button class="btn block" data-act="style-check">Check bag styles</button>
        ${(s.styles || []).map(x => html`<div class="setrow"><span><b>${x.name}</b></span><button class="iconbtn" data-act="style-del" data-v="${x.id}" aria-label="Remove style ${x.name}">${icon('close')}</button></div>`)}
        ${(s.styles || []).length < 4 ? html`<div class="grid2 addrow"><input type="text" id="st-name" maxlength="24" autocomplete="off" placeholder="Decaf, work…" aria-label="New style name"><button class="btn" data-act="style-add">Add style</button></div>` : ''}</section>
      <section class="sec tight"><details class="disc"><summary><span class="lbl">HOME GRINDER · OPTIONAL</span>${icon('down')}</summary>
        <p class="small muted">Only if you grind at home.</p>
        <label class="field"><span>Default grinder</span><select data-set="defaultGrinder">${s.grinders.map(g => html`<option ${g.name === s.defaultGrinder ? raw('selected') : ''}>${g.name}</option>`)}</select></label>
        ${s.grinders.map((g, i) => html`<div class="grid3" style="align-items:end"><label class="field"><span>Name</span><input type="text" value="${g.name}" data-g="${i}.name" aria-label="Name"></label><label class="field"><span>Finest</span><input type="number" value="${g.min}" data-g="${i}.min"></label><label class="field"><span>Coarsest</span><input type="number" value="${g.max}" data-g="${i}.max"></label></div>`)}
        <button class="btn sm" data-act="grinder-add">Add a grinder</button></details></section>
      <section class="sec tight"><div class="lbl">YOUR DATA</div><div id="store-meter"></div><p class="small muted" id="store-info">Checking storage.</p>
        <div class="grid2"><button class="btn" data-act="export" data-v="photos">Export with photos</button><button class="btn" data-act="export" data-v="plain">Export without photos</button></div>
        <div class="stack"><button class="btn block" data-act="export-csv">Export brews as CSV</button><button class="btn block" data-act="import">Import a Bloom file</button></div><input type="file" id="import-file" accept="application/json,.json" hidden></section>
      <section class="sec tight"><div class="lbl">SAMPLE NOTEBOOK</div>${hasSample ? html`<button class="btn block" data-act="remove-sample">Remove sample data</button>` : html`<button class="btn block" data-act="load-sample">Load sample notebook</button>`}</section>
      <section class="sec tight"><div class="lbl">DANGER ZONE</div><button class="btn danger block" data-act="erase">Erase everything</button></section></details>
      <p class="muted small foot">A notebook for curious brewers. Your data stays on this device unless you turn on Sync.</p>`;
  }
  async function afterSettings() {
    const i = await db.storageInfo(), el = $('#store-info'); if (!el) return;
    if (i.usage != null && i.quota) { const f = Math.min(1, Math.max(i.usage / i.quota, 0.02)); set($('#store-meter'), U.dotRow(30, k => (k < Math.round(f * 30) ? 'on' : 'off'), 'Storage used: ' + bytes(i.usage) + ' of ' + bytes(i.quota), { r: 3 })); }
    el.textContent = i.usage != null ? 'Using ' + bytes(i.usage) + ' of ' + bytes(i.quota) + '. Storage is ' + (i.persisted ? 'protected from automatic clean-up.' : 'not yet marked persistent; it will be after you save a bag or cup.') : 'Storage size is not reported by this browser.';
  }
  /* a cell of text that a spreadsheet would read as a formula gets a leading apostrophe */
  const csvCell = v => { let t = String(v == null ? '' : v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  async function deliver(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const reloadAll = async () => { await load(); A.rerender(); };
  Object.assign(B.acts, {
    theme: el => { db.ls.set('theme', el.dataset.v); applyTheme(el.dataset.v); A.rerender(); },
    'set-mode': el => { db.settings.set({ volumeMode: el.dataset.v }); state.settings = db.settings.get(); A.rerender(); },
    'roaster-add': () => { const n = $('#rs-name').value.trim(); if (!n) return; state.settings.roasters.push({ name: n, city: $('#rs-city').value.trim() }); db.settings.set({ roasters: state.settings.roasters }); A.rerender(); },
    'roaster-del': el => { state.settings.roasters.splice(+el.dataset.v, 1); db.settings.set({ roasters: state.settings.roasters }); A.rerender(); },
    'style-add': () => {
      const n = $('#st-name').value.trim().slice(0, 24); if (!n) return;
      const list = (state.settings.styles || []).slice(), id = 'c-' + (n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || db.uid().slice(0, 8)).slice(0, 28);
      if (C().styles(state.settings).some(x => x.id === id || x.name.toLowerCase() === n.toLowerCase())) { toast('That style is already there.'); return; }
      list.push({ id, name: n }); db.settings.set({ styles: list }); state.settings = db.settings.get(); A.rerender();
    },
    'style-del': el => { db.settings.set({ styles: (state.settings.styles || []).filter(x => x.id !== el.dataset.v) }); state.settings = db.settings.get(); A.rerender(); },
    'grinder-add': () => { state.settings.grinders.push({ name: 'My grinder', min: 1, max: 40, unit: 'setting' }); db.settings.set({ grinders: state.settings.grinders }); A.rerender(); },
    install: async () => {
      if (!installEvt) { installSheet(); return; }
      const e = installEvt; installEvt = null; /* a saved event can prompt only once */
      try { e.prompt(); await e.userChoice; } catch (err) { /* ignore */ }
      refreshInstall();
    },
    export: async el => { const data = await db.exportAll(el.dataset.v === 'photos'); await deliver(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'bloom-' + B.ui.dateStr() + '.json'); },
    'export-csv': async () => {
      const head = ['date', 'bag', 'roaster', 'method', 'brewer', 'coffee_g', 'water_g', 'ratio', 'temp_c', 'grind', 'bloom_s', 'total_s', 'rating', 'tasted', 'issues', 'comment'];
      const rows = state.brews.slice().sort((a, b) => a.at - b.at).map(b => { const bean = beanOf(b.beanId) || {}, g = b.grind || {}; return [new Date(b.at).toISOString(), bean.name, bean.roaster, b.method, b.brewer, b.doseG, b.waterG, b.ratio, b.tempC, g.setting != null ? g.setting : g.descriptor, b.timing && b.timing.bloomS, b.timing && b.timing.totalS, b.rating, (b.tasted || []).join('; '), (b.issues || []).join('; '), b.comment]; });
      await deliver(new Blob([[head, ...rows].map(r => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }), 'bloom-brews-' + B.ui.dateStr() + '.csv');
    },
    import: () => $('#import-file').click(),
    'load-sample': async () => { const s = db.sample(); await db.putMany('beans', s.beans); await db.putMany('brews', s.brews); await load(); toast('Sample notebook loaded.'); if (location.hash === '#/' || !location.hash) A.rerender(); else location.hash = '#/'; },
    'remove-sample': async () => {
      let kept = 0;
      for (const b of state.brews.filter(x => x.sample)) await db.del('brews', b.id);
      for (const bag of state.beans.filter(x => x.sample)) {
        /* a cup you brewed yourself on a sample bag is real: keep it and remember the bag's name on it */
        for (const c of state.brews.filter(x => !x.sample && x.beanId === bag.id)) { c.beanName = bag.name; c.beanRoaster = bag.roaster || ''; await db.put('brews', c); kept++; }
        for (const p of await db.byIndex('photos', 'beanId', bag.id)) await db.del('photos', p.id);
        await db.del('beans', bag.id);
      }
      await reloadAll();
      toast(kept ? 'Sample data removed. ' + (kept === 1 ? 'Your own cup stays' : 'Your ' + kept + ' own cups stay') + ' in the Journal with the bag name.' : 'Sample data removed.');
    },
    erase: async () => {
      if (!(await B.ui.confirm({ title: 'Erase everything?', text: 'All bags, cups, photos and settings in Bloom will be deleted from this device.', ok: 'Continue' }))) return;
      if (!(await B.ui.confirm({ title: 'Really erase it all?', text: 'This cannot be undone. Export first if you want a copy.', ok: 'Erase everything' }))) return;
      try { await db.eraseAll(() => toast('Close Bloom\u2019s other tabs to finish erasing.')); }
      catch (e) { toast('Nothing was erased. Close other Bloom tabs and try again.'); return; }
      location.hash = '#/'; location.reload();
    }
  });

  /* ---------- router ---------- */
  const TABS = [['', 'Brew', 'brew'], ['journal', 'Journal', 'journal'], ['shelf', 'Shelf', 'shelf'], ['insights', 'Insights', 'insights'], ['learn', 'Learn', 'learn']];
  let current = { name: '' };
  function topbar(name, parts) {
    lastTop = [name, parts]; let back = null, label = '';
    if (name === 'bean') { back = '#/shelf'; label = 'Bag'; }
    else if (name === 'settings') { back = '#/'; label = 'Settings'; }
    else if (name === 'learn' && parts.length) { back = parts[0] === 'o' ? '#/learn/origins' : parts[0] === 'p' ? '#/learn/processes' : '#/learn'; label = parts[0] === 'a' ? 'Article' : 'Learn'; }
    set($('#topbar'), html`${back ? html`<a class="iconbtn" href="${back}" aria-label="Back">${icon('back')}</a><span class="lbl bar-label">${label}</span>` : html`<span class="wordmark">BLOOM</span>`}<span class="grow"></span><a class="iconbtn" id="gear" href="#/settings" aria-label="Settings">${icon('gear')}</a>`);
  }
  function render(keepScroll) {
    const unesc = v => { try { return decodeURIComponent(v); } catch (e) { return v; } };
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(unesc);
    let name = parts[0] || '';
    if (name === 'add') { history.replaceState(null, '', '#/shelf'); route(); B.rate.openBeanForm(null); return; }
    const y = window.scrollY, main = $('#main');
    if (name === 'bean' && A.ui.bag.id !== parts[1]) A.ui.bag = { id: parts[1] };
    B.ui.release(scope);
    const views = { '': brewView, shelf: shelfView, journal: journalView, insights: B.views.insights, learn: () => B.views.learn(parts.slice(1)), bean: () => beanView(parts[1]), settings: settingsView };
    if (name !== '' && keepOn) { keepOn = false; B.sound && B.sound.hold('keep', false); }
    if (B.globe && !(name === 'learn' && !parts[1])) B.globe.unmount();
    topbar(name, parts.slice(1));
    if (!Object.prototype.hasOwnProperty.call(views, name)) name = '';
    main.dataset.screen = name || 'brew';
    try { set(main, (views[name] || brewView)()); }
    catch (e) { if (name === 'settings') throw e; set(main, problemView(e)); current = { name, path: parts.join('/') }; return; }
    const tab = ['bean'].includes(name) ? 'shelf' : name;
    $$('.tab').forEach(t => t.setAttribute('aria-current', t.dataset.tab === tab ? 'page' : 'false'));
    B.ui.lazy(main, scope);
    if (!name) { try { brewOut(); } catch (e) { set(main, problemView(e)); } }
    if (name === 'settings') afterSettings();
    if (name === 'learn' && !parts[1] && B.globe) B.globe.mount(main, scope);
    if (keepScroll) window.scrollTo(0, y); else if (name !== current.name || parts.join('/') !== current.path) window.scrollTo(0, 0);
    current = { name, path: parts.join('/') };
    syncLock(); armDue(); armClock(); U.placeToasts();
    if (!keepScroll) setTimeout(() => offerStyleCheck(current.name), 0);
  }
  /* something in the notebook could not be shown: say what, and keep the way out (export, Settings) open */
  function problemView(e) {
    console.warn(e);
    return emptyBlock('cup', 'Bloom could not show this screen. Your notebook is still on this device. Problem: ' + String((e && e.message) || e).slice(0, 200),
      html`<button class="btn primary" data-act="export" data-v="photos">Export your notebook</button><a class="btn" href="#/settings">Open Settings</a>`);
  }
  const route = () => render(false);
  A.rerender = () => render(true);
  /* called by js/sync.js after changes arrive from the server */
  A.afterSync = async () => { await load(); const a = document.activeElement; if (!(a && a.closest && a.closest('#main') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))) A.rerender(); };
  A.refresh = () => render(true);

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el || !B.acts[el.dataset.act]) return;
    if (el.closest('.sheet')) return; // sheets handle their own buttons
    B.acts[el.dataset.act](el, e);
  });
  /* the open or closed state of the two collapsible groups survives a re-render */
  document.addEventListener('toggle', e => { const d = e.target; if (d.id === 'off-d') A.ui.shelf.off = d.open; else if (d.id === 'more-d') A.ui.settings.more = d.open; else if (d.id === 'lab-d') A.ui.settings.lab = d.open; else if (d.id === 'sync-d') A.ui.settings.sync = d.open; else if (d.dataset && d.dataset.bag) A.ui.bag[d.dataset.bag] = d.open; else if (d.dataset && d.dataset.sec) A.ui.insights.secs[d.dataset.sec] = d.open; }, true);
  document.addEventListener('detent', e => {
    if (e.detail.key === 'strength') { draft.ratio = RATIOS[e.detail.index]; brewOut(); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'shelf-q') { A.ui.shelf.q = t.value; const pos = t.selectionStart; render(true); const n = $('#shelf-q'); n.focus(); n.setSelectionRange(pos, pos); }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.set) {
      const path = t.dataset.set.split('.'), s = db.settings.get();
      if (path.length === 1) s[path[0]] = t.value;
      else {
        const range = path[2] === 'ratio' ? [13, 19, 'Ratio is kept between 1:13 and 1:19.'] : [80, 100, 'Temperature is kept between 80 and 100 °C.'];
        let v = t.value === '' ? null : +t.value;
        if (v != null && !(v >= range[0] && v <= range[1])) { v = Number.isFinite(v) ? C().clamp(v, range[0], range[1]) : null; t.value = v == null ? '' : v; toast(range[2]); }
        s.methods[path[1]][path[2]] = v;
      }
      db.settings.set(s); state.settings = db.settings.get();
    } else if (t.dataset.g) {
      const [i, k] = t.dataset.g.split('.'), gs = state.settings.grinders; gs[+i][k] = k === 'name' ? t.value : +t.value; db.settings.set({ grinders: gs });
    } else if (t.id === 'import-file' && t.files[0]) {
      try {
        const res = await db.importAll(JSON.parse(await t.files[0].text())); await reloadAll(); toast('Imported: ' + res.added + ' new, ' + res.updated + ' updated, ' + res.skipped + ' unchanged.');
        if (res.repaired) toast(res.repaired + (res.repaired === 1 ? ' record was' : ' records were') + ' repaired: unsafe id or future date.');
        if (res.badPhotos) toast(res.badPhotos + (res.badPhotos === 1 ? ' photo' : ' photos') + ' could not be read and ' + (res.badPhotos === 1 ? 'was' : 'were') + ' skipped.');
      }
      catch (err) { toast(err.message || 'That file could not be imported.'); }
      t.value = '';
    }
  });

  /* ---------- boot ---------- */
  function installHint() {
    if (!canInstall() || db.ls.get('insthint') || document.querySelector('.sheet')) return;
    db.ls.set('insthint', 1); toast('Install Bloom from Settings to use it like an app.');
  }
  async function boot() {
    set($('#tabs'), html`${TABS.map(([h, l, k]) => html`<a class="tab" data-tab="${k}" href="#/${h}">${icon(k)}<span>${l}</span></a>`)}`);
    applyTheme(db.ls.get('theme', 'auto'));
    try { await db.open(); }
    catch (e) { set($('#main'), emptyBlock('cup', 'Bloom needs browser storage to keep your notebook. Try a normal (not private) window.', '')); return; }
    window.addEventListener('hashchange', route);
    let problem = null;
    try { await db.repair(); } catch (e) { console.warn('repair skipped', e); }
    try { await load(); await expirePending(); } catch (e) { problem = e; }
    if (problem && location.hash !== '#/settings') { topbar('', []); set($('#main'), problemView(problem)); }
    else { route(); maybePrompt(); installHint(); }
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  boot();
})();
