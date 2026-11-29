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
  const A = (B.app = { state, ui: { insights: { board: 'origins', method: '', grinder: '', open: '' }, shelf: { q: '' }, journal: { method: '', bean: '' } } });
  B.acts = B.acts || {};
  const beanOf = id => state.beans.find(b => b.id === id);
  const off = b => b.status === 'finished' || b.status === 'tossed';
  const active = () => state.beans.filter(b => !off(b));
  const offAt = b => b.endedAt || 0;
  const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];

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
  async function load() { [state.beans, state.brews] = await Promise.all([db.all('beans'), db.all('brews')]); state.settings = db.settings.get(); }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    $('meta[name=theme-color]').content = dark ? '#EEE6D2' : '#1C1A15';
  }

  /* ---------- shared bits ---------- */
  const sq = (bean, cls = 'sq') => { const ph = bean && bean.photoIds && bean.photoIds[0]; return html`<span class="${cls} ${U.pat(U.bagPat(bean))}" ${ph ? raw('data-photo="' + ph + '" data-kind="thumb"') : ''}></span>`; };
  const flavDots = b => html`<span class="fdots" aria-hidden="true">${[...I().tastedSet(b)].slice(0, 4).map(n => html`<i class="${U.pat(U.notePat(n))}"></i>`)}</span>`;
  const dataLine = b => `${b.doseG} G · ${b.waterG} G · 1:${r1(b.ratio || b.waterG / b.doseG)}`;
  const entry = (b, o = {}) => {
    const bean = beanOf(b.beanId) || { name: b.beanName || 'House recipe' };
    return html`<button class="jrow" data-act="open-brew" data-v="${b.id}"><span class="jt">${o.date ? U.shortDate(b.at).toUpperCase() : U.clock24(b.at)}</span>
      <span class="jm"><b>${o.noBean ? '' : html`<i class="mi">${U.methodIcon(b.method)}</i>`}${o.noBean ? mLabel(b.method) : bean.name}</b><span class="data">${dataLine(b)}${(b.timing && (b.timing.totalS || b.timing.steepS)) ? ' · ' + C().fmtTime(b.timing.totalS || b.timing.steepS) : ''}</span></span>
      <span class="jr">${U.ratingDots(b.rating)}${flavDots(b)}</span></button>`;
  };
  /* Journal rows: swipe left (touch or drag) reveals a red Delete behind the row */
  const swipeEntry = b => html`<div class="swr" data-swipe><button class="swdel" data-act="brew-del" data-v="${b.id}" tabindex="-1" aria-label="Delete this cup">${icon('trash')}<span>Delete</span></button>${entry(b)}</div>`;
  const days = bean => { const f = C().freshness(bean); return f ? f.days : null; };
  const cartridge = bean => {
    if (!bean) return html`<button class="cart" data-act="bag-picker" aria-label="Choose a bag"><span class="sq house" aria-hidden="true"></span><span class="ct"><b>House recipe</b><span class="lbl">No bag picked</span></span><span class="cm">${U.icon('down')}</span></button>`;
    const d = days(bean);
    // Name gets the full width; roaster, day and the freshness meter sit beneath it.
    return html`<button class="cart" data-act="bag-picker" aria-label="Choose a bag, now ${bean.name}">${sq(bean)}<span class="ct"><b>${bean.name}</b>
      <span class="cmeta"><span class="lbl">${bean.roaster || 'No roaster'}</span><span class="lbl">${d != null ? 'DAY ' + d : 'NO ROAST DATE'}</span></span>${d != null ? U.freshMeter(d) : ''}</span>
      <span class="cm">${U.icon('down')}</span></button>`;
  };
  const emptyBlock = (art, text, actions) => html`<div class="empty">${art === 'mug' ? U.mug() : U.emptyArt(art)}<p>${text}</p><div class="stack">${actions}</div></div>`;

  /* ---------- Brew ---------- */
  const RATIOS = [19, 18, 17, 16.7, 16, 15, 14];
  const draftDefaults = { beanId: null, method: 'pourover', brewer: '', ml: 300, mode: null, ratio: null };
  let draft = Object.assign({}, draftDefaults, db.ls.get('last', null) || db.ls.get('draft', {}));
  if (draft.beanId === '') draft.beanId = null;
  draft.ml = clamp(+draft.ml || 300, 100, 1000);
  const saveDraft = () => db.ls.set('last', draft);
  function currentBean() {
    if (draft.beanId === 'none') return null;
    let b = beanOf(draft.beanId); if (!b || off(b)) { b = active()[0] || null; draft.beanId = b ? b.id : null; }
    return b;
  }
  function plan() {
    const bean = currentBean(), s = state.settings, method = draft.method, mode = draft.mode || s.volumeMode, roast = bean && bean.roastLevel;
    const ratio = draft.ratio != null ? draft.ratio : C().ratioFor(method, roast, s);
    const sol = C().solve({ method, ml: draft.ml, mode, ratio });
    return Object.assign(sol, { bean, method, mode, tempC: C().tempFor(method, roast, s), grind: C().suggestGrind({ bean, method, brews: state.brews, settings: s }), steps: C().recipe(method, sol.doseG, sol.waterG), defaultRatio: C().ratioFor(method, roast, s) });
  }
  function persona(p) {
    const bean = p.bean;
    if (!bean) return "No bag picked. Here's a solid house recipe.";
    const mine = state.brews.filter(b => b.beanId === bean.id && b.rating != null && b.method === p.method).sort((a, b) => b.at - a.at)[0];
    if (mine) {
      const dx = I().diagnose(mine, bean, { grinders: state.settings.grinders });
      if (dx.verdict === 'under') return 'Last cup ran sour. Try ' + Math.min(98, (mine.tempC || p.tempC) + 2) + ' °C this time.';
      if (dx.verdict === 'over') return 'Last cup ran bitter. Try ' + Math.max(85, (mine.tempC || p.tempC) - 2) + ' °C this time.';
      if (dx.verdict === 'uneven') return 'Last cup came out uneven. Pour in slow circles and swirl at the end.';
      if (mine.rating >= 4) return 'Last cup scored ' + mine.rating + '. Hold the recipe and change one thing at most.';
    }
    const d = days(bean), w = n => (n <= 20 ? WORDS[n] : String(n));
    if (d != null) {
      if (d < 0) return 'Roast date is in the future. Check the bag.';
      if (d < 5) return w(d) + (d === 1 ? ' day' : ' days') + ' off roast. Expect a lively bloom; give it 45 seconds.';
      if (d <= 30) return w(d) + ' days off roast. Right in the window.';
      if (d <= 45) return w(d) + ' days off roast. Starting to fade, so brew it soon.';
      return 'Day ' + d + '. Still coffee. Go a touch hotter to coax it.';
    }
    const pr0 = (bean.process || '').toLowerCase();
    if (pr0 === 'natural') return 'A natural. Expect fruit; keep the water just off the boil.';
    if (pr0 === 'washed') return 'A washed coffee. Clean and bright, so a finer grind brings out the sweetness.';
    return bean.name + '. Let’s brew.';
  }

  /* dial: 60 dots across a 300 degree sweep, 100 to 1000 ml */
  const ML = [100, 1000];
  function dialSvg(ml) {
    const f = (ml - ML[0]) / (ML[1] - ML[0]), c = 120, R = 104, a0 = -150, span = 300;
    const pos = a => { const t = (a - 90) * Math.PI / 180; return [c + R * Math.cos(t), c + R * Math.sin(t)]; };
    let g = '';
    for (let i = 0; i < 60; i++) { const a = a0 + i * span / 59, [x, y] = pos(a), on = i / 59 <= f + 0.0001; g += `<circle class="${on ? 'on' : 'off'}${i % 10 === 0 ? ' big' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 10 === 0 ? 3.4 : 2.6}"/>`; }
    const [ix, iy] = pos(a0 + f * span);
    g += `<circle class="ind" cx="${ix.toFixed(1)}" cy="${iy.toFixed(1)}" r="8"/><circle class="indc" cx="${ix.toFixed(1)}" cy="${iy.toFixed(1)}" r="2.5"/>`;
    g += `<text class="t" x="40" y="214" text-anchor="middle">100</text><text class="t" x="200" y="214" text-anchor="middle">1000</text>`;
    return `<svg viewBox="0 0 240 240" aria-hidden="true">${g}</svg>`;
  }
  const modeOf = () => draft.mode || state.settings.volumeMode;
  function dialHtml() {
    return html`<div class="dial" id="b-dial" role="slider" tabindex="0" aria-label="Volume in millilitres" aria-valuemin="100" aria-valuemax="1000" aria-valuenow="${draft.ml}" aria-valuetext="${draft.ml} millilitres of ${modeOf() === 'cup' ? 'coffee in the cup' : 'water'}">${raw(dialSvg(draft.ml))}<div class="dial-c"><span class="doto" id="b-ml">${draft.ml}</span><button class="dial-mode lbl" data-act="mode" aria-label="Toggle between water poured and coffee in the cup" id="b-mode">${raw('ML &middot; ' + (modeOf() === 'cup' ? 'IN CUP' : 'WATER'))}</button></div></div>`;
  }
  function setVol(ml, quiet) {
    ml = clamp(Math.round(ml), ML[0], ML[1]); if (ml === draft.ml && !quiet) return;
    const changed = ml !== draft.ml; draft.ml = ml;
    const d = $('#b-dial'); if (!d) return;
    d.querySelector('svg').outerHTML = dialSvg(ml); $('#b-ml').textContent = ml; d.setAttribute('aria-valuenow', ml);
    d.setAttribute('aria-valuetext', ml + ' millilitres of ' + (modeOf() === 'cup' ? 'coffee in the cup' : 'water'));
    $$('[data-act=vol-set]').forEach(b => b.setAttribute('aria-pressed', pr(+b.dataset.v === ml)));
    if (changed && ml % 10 === 0) haptic(4);
    brewOut();
  }
  function bindDial(root) {
    const d = $('#b-dial', root); if (!d) return;
    let drag = null;
    const fromEvent = e => {
      const r = d.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const ang = Math.atan2(dx, -dy) * 180 / Math.PI;
      const f = ang > 150 ? 1 : ang < -150 ? 0 : (ang + 150) / 300;
      return Math.round((ML[0] + f * (ML[1] - ML[0])) / 10) * 10;
    };
    d.addEventListener('pointerdown', e => {
      if (e.target.closest('[data-act=mode]')) return;
      const r = d.getBoundingClientRect(), dist = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      drag = dist < 62 ? { vert: true, y0: e.clientY, ml0: draft.ml } : { vert: false };
      d.setPointerCapture(e.pointerId); d.classList.add('drag');
      if (!drag.vert) setVol(fromEvent(e));
    });
    d.addEventListener('pointermove', e => { if (!drag) return; setVol(drag.vert ? Math.round((drag.ml0 + (drag.y0 - e.clientY) * 3) / 10) * 10 : fromEvent(e)); });
    const end = () => { drag = null; d.classList.remove('drag'); saveDraft(); };
    d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
    d.addEventListener('keydown', e => {
      const k = { ArrowUp: 10, ArrowRight: 10, ArrowDown: -10, ArrowLeft: -10, PageUp: 50, PageDown: -50 }[e.key];
      if (k) { e.preventDefault(); setVol(draft.ml + k); saveDraft(); } else if (e.key === 'Home') { e.preventDefault(); setVol(ML[0]); } else if (e.key === 'End') { e.preventDefault(); setVol(ML[1]); }
    });
  }

  /* recipe timeline: blocks proportional to time, cumulative weight above, bloom red, waits dotted */
  function timeline(p) {
    const steps = p.steps, tgt = C().targetTotal(p.method), end = Math.round((tgt[0] + tgt[1]) / 2), W = 360, L = 4, R = 4, y0 = 30, hh = 16;
    const segs = []; let prev = 0;
    steps.forEach((st, i) => {
      const next = steps[i + 1], to = st.toG, gapEnd = Math.min(next ? next.atS : end, end), gap = gapEnd - st.atS;
      if (st.atS >= end) return;
      if (to != null && to > prev) segs.push({ a: st.atS, b: st.atS + (p.method === 'pourover' ? gap : Math.min(gap, 15)), g: to, bloom: p.method === 'pourover' && i === 0 });
      if (to != null) prev = to;
    });
    const total = Math.max(end, ...segs.map(s => s.b)), X = t => L + t / total * (W - L - R);
    let g = '', lastX = -99;
    const pts = []; for (let x = X(0); x < X(total); x += 6) pts.push(x);
    g += pts.map(x => `<circle class="wait" cx="${x.toFixed(1)}" cy="${y0 + hh / 2}" r="1.5"/>`).join('');
    segs.forEach(s => {
      const x = X(s.a), w = Math.max(6, X(s.b) - X(s.a)), cx = clamp(x + w / 2, 16, W - 16);
      g += `<rect class="blk${s.bloom ? ' bloom' : ''}" x="${x.toFixed(1)}" y="${y0}" width="${w.toFixed(1)}" height="${hh}" rx="3"/><text class="t w" x="${cx.toFixed(1)}" y="${y0 - 8}" text-anchor="middle">${s.g}</text>`;
    });
    [...segs.map(s => s.a), total].forEach((t, i, arr) => {
      const x = X(t); if (x - lastX < 34) return; lastX = x;
      const anchor = i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle';
      g += `<text class="t" x="${(i === 0 ? L : i === arr.length - 1 ? W - R : x).toFixed(1)}" y="${y0 + hh + 18}" text-anchor="${anchor}">${C().fmtTime(t)}</text>`;
    });
    const desc = 'Recipe timeline: ' + segs.map(s => (s.bloom ? 'bloom' : 'pour') + ' to ' + s.g + ' grams at ' + C().fmtTime(s.a)).join(', ') + ', finishing around ' + C().fmtTime(total) + '.';
    return raw(`<svg class="chart tl" viewBox="0 0 ${W} 74" role="img" aria-label="${U.esc(desc)}">${g}</svg>`);
  }

  const scaleFirst = () => state.settings.timeOnScale !== false;
  /* recipe card helpers: steps stay open by default; Keep screen on holds a Wake Lock only while Brew is showing */
  let stepsOpen = true, keepOn = false, lock = null;
  const wakeOk = () => { try { return !!(navigator.wakeLock && navigator.wakeLock.request); } catch (e) { return false; } };
  async function holdLock() { if (!keepOn || !wakeOk() || lock) return; try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) { lock = null; } }
  function dropLock() { try { lock && lock.release(); } catch (e) { /* ignore */ } lock = null; }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (keepOn && current.name === '') holdLock(); } else dropLock(); });
  function brewView() {
    const m = KB().methods[draft.method];
    if (!m.brewers.includes(draft.brewer)) draft.brewer = m.brewers[0];
    const noBags = !state.beans.length;
    return html`<section class="hero-dots">
        <div id="b-cart"></div>
        <div class="personaw"><span id="b-mug"></span><p class="persona" id="b-persona"></p></div>
        ${state.beans.some(b => b.sample) ? html`<div class="samplebar"><span>These are sample bags, not yours.</span><button class="btn sm" data-act="remove-sample">Remove sample data</button></div>` : ''}
        ${noBags ? html`<div class="prompt"><button class="btn primary sm" data-act="add-bag">Add your first bag</button><button class="btn sm" data-act="load-sample">Try sample data</button></div>` : ''}
        <div class="seg methods" role="group" aria-label="Method">${Object.entries(KB().methods).map(([k, v]) => html`<button data-act="method" data-v="${k}" aria-pressed="${pr(k === draft.method)}">${U.methodIcon(k)}<span>${v.label}</span></button>`)}</div>
        <label class="brewer"><span class="sr">Brewer</span><select id="brewer">${m.brewers.map(b => html`<option ${b === draft.brewer ? raw('selected') : ''}>${b}</option>`)}</select>${U.icon('down')}</label>
      </section>
      <section class="sec tight"><div class="lbl">01 / VOLUME</div>${dialHtml()}
        <div class="chips center" role="group" aria-label="Quick volumes">${[250, 300, 350, 500].map(v => html`<button class="chip" data-act="vol-set" data-v="${v}" aria-pressed="${pr(v === draft.ml)}">${v}</button>`)}</div></section>
      <section class="sec"><div class="lbl">02 / DOSE</div>
        <div class="dose"><span class="doto" id="b-dose">0</span><span class="unit lbl">G</span></div>
        <div class="data dline" id="b-dline"></div>
        <div class="strength"><div class="srow"><span class="lbl">Lighter</span><span class="data" id="b-ratio"></span><span class="lbl">Stronger</span></div>
          ${U.detent({ key: 'strength', n: 7, index: 3, aria: 'Strength, lighter to stronger' })}
          <button class="tbtn" data-act="ratio-reset" id="ratio-reset" hidden>Reset strength</button></div></section>
      <section class="sec"><div class="lbl">03 / GRIND</div><div id="b-grind"></div></section>
      <section class="sec"><div class="lbl">04 / RECIPE</div>${wakeOk() ? html`<div class="setrow wl"><span id="wl-l"><b>Keep screen on</b><span class="small muted">Holds the screen awake while you brew.</span></span><button class="switch" role="switch" id="b-wl" aria-checked="${pr(keepOn)}" aria-labelledby="wl-l" data-act="keep-on"><i></i></button></div>` : ''}<div id="b-recipe"></div></section>
      <div class="actionbar">${scaleFirst() ? html`<button class="btn primary block" data-act="log">Log this brew</button><button class="tbtn" data-act="start">Use the in-app timer</button>` : html`<button class="btn primary block" data-act="start">${icon('play')} Start brew</button><button class="tbtn" data-act="log">Log without timer</button>`}</div>`;
  }
  function brewOut() {
    const p = plan(), g = p.grind;
    if (!$('#b-dose')) return;
    set($('#b-cart'), cartridge(p.bean)); U.lazy($('#b-cart'), scope);
    $('#b-persona').textContent = persona(p);
    set($('#b-mug'), p.bean ? '' : U.mug(true));
    $('#b-dose').textContent = p.doseG.toFixed(1);
    $('#b-dose').setAttribute('aria-label', p.doseG.toFixed(1) + ' grams of coffee');
    $('#b-dline').textContent = 'WATER ' + p.waterG + ' G · RATIO 1:' + p.ratio.toFixed(1) + ' · ' + p.tempC + ' °C';
    $('#b-ratio').textContent = '1:' + p.ratio.toFixed(1);
    const near = RATIOS.reduce((bi, r, i) => (Math.abs(r - p.ratio) < Math.abs(RATIOS[bi] - p.ratio) ? i : bi), 0);
    U.paintDetent($('.detent[data-d=strength]'), near);
    $('#ratio-reset').hidden = draft.ratio == null;
    const grindText = p.bean && p.bean.shopGrind ? 'Ground at the café: ' + C().shopText(p.bean.shopGrind).replace(/^for /, 'for ') + '.' : g.reason;
    set($('#b-grind'), html`<p class="grind">${grindText}</p>${g.ask ? html`<p class="grind next">${g.ask}</p>` : ''}${g.source !== 'shop' && g.clicks != null ? html`<p class="grind next">${g.clicks} ${g.grinder.unit === 'clicks' ? 'clicks' : 'on the dial'} at home.</p>` : ''}`);
    set($('#b-recipe'), html`${timeline(p)}<details class="steps" ${stepsOpen ? raw('open') : ''}><summary>${stepsOpen ? 'Hide steps' : 'Show steps'}</summary><ol>${p.steps.map(st => html`<li><time>${C().fmtTime(st.atS)}</time><span><b>${st.label}</b><br><span class="note-line">${st.note}</span></span><span class="w data">${st.toG ? st.toG + ' g' : ''}</span></li>`)}</ol>${KB().methods[p.method].tips ? html`<p class="note-line">${KB().methods[p.method].tips[0]}</p>` : ''}</details>`);
    const m = $('#b-mode'); if (m) m.innerHTML = 'ML &middot; ' + (p.mode === 'cup' ? 'IN CUP' : 'WATER');
    saveDraft();
  }
  function newBrew(p) {
    const grind = C().beanGrind(p.bean, state.settings);
    if (grind.index == null && p.grind.clicks != null && grind.source === 'home') { grind.setting = p.grind.clicks; grind.index = p.grind.index; }
    return { id: db.uid(), beanId: p.bean ? p.bean.id : '', at: Date.now(), method: p.method, brewer: draft.brewer, targetMl: draft.ml, volumeMode: p.mode, ratio: p.ratio, doseG: p.doseG, waterG: p.waterG, tempC: p.tempC,
      grind, timing: { bloomWaterG: p.bloomG, bloomS: 0, laps: [], totalS: 0, steepS: 0 }, rating: null, attrs: {}, tasted: [], bagMatch: {}, issues: [], comment: '' };
  }
  function openPicker() {
    const cur = currentBean();
    const row = b => html`<button class="pickrow" data-pick="${b.id}" aria-pressed="${pr(cur && cur.id === b.id)}">${sq(b)}<span class="ct"><b>${b.name}</b><span class="lbl">${b.roaster || 'No roaster'}</span></span><span class="cm">${days(b) != null ? html`${U.freshMeter(days(b))}<span class="lbl">DAY ${days(b)}</span>` : ''}</span></button>`;
    const s = sheet({ title: 'Choose a bag', body: html`${active().length ? '' : html`<div class="pickempty">${U.mug(true)}<p>No bags yet. Add the one you\u2019re drinking, or brew the house recipe.</p></div>`}<div class="picklist">${active().map(row)}<button class="pickrow" data-pick="none" aria-pressed="${pr(!cur)}"><span class="sq house" aria-hidden="true"></span><span class="ct"><b>No bag: house recipe</b><span class="lbl">Just the calculator</span></span></button></div><div class="stack pickadd"><button class="btn block" data-pick="add">${icon('plus')} Add a bag</button></div>`, cls: 'short' });
    s.el.addEventListener('click', e => {
      const t = e.target.closest('[data-pick]'); if (!t) return;
      const v = t.dataset.pick;
      if (v === 'add') { s.close(); setTimeout(() => B.rate.openBeanForm(null), 230); return; }
      draft.beanId = v; draft.ratio = null; saveDraft(); s.close(); haptic(6); brewOut();
    });
  }
  Object.assign(B.acts, {
    'bag-picker': openPicker,
    'keep-on': el => { keepOn = !keepOn; el.setAttribute('aria-checked', String(keepOn)); if (keepOn) holdLock(); else dropLock(); haptic(6); },
    'set-scale': el => { db.settings.set({ timeOnScale: el.dataset.v === 'true' }); state.settings = db.settings.get(); A.rerender(); },
    orig: el => { const on = el.getAttribute('aria-pressed') !== 'true'; el.setAttribute('aria-pressed', String(on)); $('#gallery').classList.toggle('orig', on); },
    method: el => { draft.method = el.dataset.v; draft.brewer = ''; draft.ratio = null; A.rerender(); },
    'vol-set': el => setVol(+el.dataset.v),
    mode: () => { draft.mode = modeOf() === 'water' ? 'cup' : 'water'; setVol(draft.ml, true); },
    'ratio-reset': () => { draft.ratio = null; brewOut(); },
    start: () => { const p = plan(), d = newBrew(p); haptic(6); B.rate.openTimer({ bean: p.bean, method: p.method, doseG: p.doseG, waterG: p.waterG, steps: p.steps, draft: d }); },
    log: () => A.rate(newBrew(plan()), true),
    'add-bag': () => B.rate.openBeanForm(null),
    'open-brew': el => A.rate(state.brews.find(b => b.id === el.dataset.v), false)
  });

  /* ---------- Shelf and bag detail ---------- */
  function shelfView() {
    if (!state.beans.length) return html`<h1 class="title">Shelf</h1>${emptyBlock('mug', 'Your shelf is empty. Add the bag you\u2019re drinking now.', html`<button class="btn primary" data-act="add-bag">Add a bag</button><button class="btn" data-act="load-sample">Try sample data</button>`)}`;
    const q = A.ui.shelf.q.toLowerCase(), hit = b => !q || [b.name, b.roaster, b.country, b.process, b.region].join(' ').toLowerCase().includes(q);
    const act = active().filter(hit), fin = state.beans.filter(b => off(b) && hit(b)).sort((a, c) => offAt(c) - offAt(a));
    const tile = b => { const d = days(b), ph = b.photoIds && b.photoIds[0];
      return html`<a class="tile ${U.pat(U.bagPat(b))}" href="#/bean/${b.id}" data-lp="${b.id}" ${ph ? raw('data-photo="' + ph + '" data-kind="thumb"') : ''}>
        <span class="t-top"><span class="plate lbl">${b.roaster || ''}</span>${b.favourite ? html`<span class="fav">${icon('heart')}</span>` : ''}</span>
        <span class="t-mid"><span class="plate t-origin">${b.country || b.name}</span><span class="plate t-sub">${[b.region, b.process].filter(Boolean).join(' · ') || (b.country ? b.name : '')}</span></span>
        <span class="t-bot">${d != null ? html`<span class="plate t-days"><span class="n">${d}</span><span class="lbl">DAYS</span></span>${U.fiveDots(U.freshLevel(d), 'Freshness ' + U.freshLevel(d) + ' out of 5')}` : html`<span class="lbl">NO ROAST DATE</span>`}</span></a>`; };
    return html`<div class="shelf-page"><div class="rowline"><h1 class="title">Shelf</h1></div>
      ${state.beans.some(b => b.sample) ? html`<div class="samplebar"><span>These are sample bags, not yours.</span><button class="btn sm" data-act="remove-sample">Remove sample data</button></div>` : ''}
      <input type="search" class="search" id="shelf-q" placeholder="SEARCH BAGS" aria-label="Search bags" value="${A.ui.shelf.q}">
      ${act.length ? html`<div class="shelf">${act.map(tile)}</div>` : html`<p class="muted">${q ? 'No bags match.' : 'No active bags. Add one with the plus button.'}</p>`}
      ${fin.length ? html`<section class="sec"><div class="lbl">OFF THE SHELF</div><div class="list">${fin.map(b => html`<a class="finrow" href="#/bean/${b.id}" data-lp="${b.id}">${sq(b)}<span class="ct"><b>${b.name}</b><span class="lbl">${b.roaster || ''}</span></span><span class="endcol"><span class="endtag ${b.status}">${b.status === 'tossed' ? 'TOSSED' : 'FINISHED'}</span>${b.endedAt ? html`<span class="lbl">${U.shortDate(b.endedAt).toUpperCase()}</span>` : ''}</span></a>`)}</div></section>` : ''}
      </div><button class="fab" data-act="add-bag" aria-label="Add a bag">${icon('plus')}</button>`;
  }
  const kvRow = (k, v) => html`<div class="kv"><span class="lbl">${k}</span><span>${v}</span></div>`;
  const textSec = (label, title, body, href) => html`<section class="sec"><div class="lbl">${label}</div><h3 class="h3">${title}</h3><p class="prose-p">${body}</p>${href ? html`<a class="tbtn" href="${href}">Read more</a>` : ''}</section>`;
  /* Finished / Tossed: how a bag leaves the shelf. Shown near the top of the bag page. */
  function statusBlock(bean) {
    if (off(bean)) {
      const tossed = bean.status === 'tossed', d = bean.endedAt ? U.shortDate(bean.endedAt).toUpperCase() : '';
      const at = bean.endedAt ? C().daysBetween(bean.roastDate, bean.endedAt) : null;
      return html`<div class="offbar"><span class="endtag ${bean.status}">${tossed ? 'TOSSED' : 'FINISHED'}</span><span class="lbl">${[d, at != null && at >= 0 ? 'DAY ' + at : ''].filter(Boolean).join(' · ')}</span>${bean.endNote ? html`<span class="small offnote">${bean.endNote}</span>` : ''}<button class="btn sm" data-act="bean-back" data-v="${bean.id}">Back on the shelf</button></div>`;
    }
    return html`<div class="grid2 endbtns"><button class="btn" data-act="bean-finish" data-v="${bean.id}">${icon('check')} Finished</button><button class="btn" data-act="bean-toss" data-v="${bean.id}">${icon('close')} Tossed</button></div>`;
  }
  function beanView(id) {
    const bean = beanOf(id); if (!bean) return emptyBlock('cup', 'That bag is gone.', html`<a class="btn primary" href="#/shelf">Back to the shelf</a>`);
    const st = I().beanStats(bean, state.brews), kb = KB(), o = kb.origins[bean.country], pro = kb.processes[bean.process];
    const fr = C().freshness(bean), b = st.best, bg = b && b.grind;
    const sg = bean.shopGrind ? C().shopText(bean.shopGrind) : '';
    const facts = [['Origin', [bean.country, bean.region].filter(Boolean).join(', ')], ['Producer', bean.producer], ['Station', bean.station], ['Varieties', (bean.varieties || []).join(', ')], ['Process', bean.process], ['Altitude', bean.altitudeM ? bean.altitudeM + ' m' : ''],
      ['Roast', (kb.roastLevels[bean.roastLevel] || {}).label], ['Roasted', bean.roastDate], ['Opened', bean.openedDate], ['Ground', sg ? 'At the café: ' + sg : ''], ['Bought', [bean.boughtFrom, bean.price ? '$' + bean.price : ''].filter(Boolean).join(', ')]].filter(f => f[1]);
    const hasPhoto = bean.photoIds && bean.photoIds.length;
    const rated = st.brews.filter(x => x.rating != null).slice().sort((a, c) => a.at - c.at);
    const t0 = rated.length ? rated[0].at : 0, t1 = rated.length ? rated[rated.length - 1].at : 1;
    const dfmt = v => U.shortDate(v);
    return html`<div class="bhero${hasPhoto ? ' photo' : ''}">
        ${hasPhoto ? html`<div class="gallery" id="gallery" aria-label="Photos">${bean.photoIds.map(p => html`<div class="gph pat p${U.bagPat(bean)}" data-photo="${p}" data-kind="full" role="img" aria-label="Photo of the bag, dithered"></div>`)}</div><button class="origbtn" data-act="orig" aria-pressed="false">Original</button>` : html`<span class="bgpat ${U.pat(U.bagPat(bean))}" aria-hidden="true"></span><span class="plate bh-origin">${bean.country}</span>`}
        <button class="iconbtn favbtn" data-act="bean-fav" data-v="${bean.id}" aria-pressed="${pr(bean.favourite)}" aria-label="Favourite">${icon('heart')}</button>
        <div class="bh-name"><span class="lbl">${bean.roaster} · ${U.PATNAMES[U.bagPat(bean)]}</span><h1 class="title">${bean.name}</h1></div></div>
      ${statusBlock(bean)}
      <div class="stats"><div><span class="doto">${fr ? fr.days : '-'}</span><span class="lbl">Days off roast</span></div><div><span class="doto">${st.remaining != null ? st.remaining : '-'}</span><span class="lbl">G left</span></div><div><span class="doto">${st.cups}</span><span class="lbl">${st.cups === 1 ? 'Cup' : 'Cups'}</span></div></div>
      ${fr ? html`<div class="fresh"><div class="lbl">FRESHNESS</div>${U.freshMeter(fr.days)}<div class="legend"><span class="key win"></span><span class="small">Peak window 7 to 30 days</span><span class="key now"></span><span class="small">Today</span></div></div>` : html`<p class="muted small">Add a roast date to track freshness.</p>`}
      ${(bean.bagNotes || []).length ? html`<div class="chips" aria-label="Bag notes">${bean.bagNotes.map(n => html`<span class="chip f static"><i class="${U.pat(U.notePat(n))}"></i>${n}</span>`)}</div>` : ''}
      <section class="sec"><div class="lbl">PROFILE</div><div class="kvs">${facts.map(f => kvRow(f[0], f[1]))}</div></section>
      ${b ? html`<section class="sec"><div class="lbl">BEST CUP SO FAR</div><div class="best"><div class="best-h">${U.ratingDots(b.rating)}<span class="doto-s">${b.rating}</span><span class="lbl">${mLabel(b.method)} · ${U.shortDate(b.at)}</span></div>
        <div class="data">${b.doseG} G → ${b.waterG} G · 1:${r1(b.ratio)} · ${b.tempC} °C${(b.timing.totalS) ? ' · ' + C().fmtTime(b.timing.totalS) : ''}${b.timing.bloomS ? ' · BLOOM ' + b.timing.bloomS + ' S' : ''}</div>
        ${bg ? html`<p class="small muted">${bg.source === 'home' && bg.setting != null ? bg.setting + ' on ' + bg.grinder : (bg.descriptor || 'Setting ' + bg.setting)}</p>` : ''}</div></section>` : ''}
      <section class="sec"><div class="lbl">YOUR CUPS · ${st.cups}</div>
        ${rated.length >= 2 ? html`<p class="takeaway">${st.avg ? 'Averaging ' + r1(st.avg) + ' out of 5 across ' + rated.length + ' rated cups.' : ''}</p>${U.dotPlot({ points: rated.map((x, i) => ({ x: x.at, y: x.rating, last: i === rated.length - 1 })), fmt: dfmt, xmin: t0 - 864e5, xmax: t1 + 864e5, title: 'Ratings over time', desc: 'Each dot is a cup of this bag. Your latest cup is red. Average ' + (st.avg ? r1(st.avg) : 'unknown') + ' out of 5.', h: 130, xticks: 3 })}` : ''}
        ${st.brews.length ? html`<div class="list">${st.brews.map(x => entry(x, { date: true, noBean: true }))}</div>` : html`<p class="muted">No cups yet. Brew this bag to start the story.</p>`}</section>
      ${st.hit != null ? html`<section class="sec"><div class="lbl">NOTE HIT RATE</div><div class="hitrow">${U.ring({ value: st.hit / 100, text: String(st.hit), unit: '%', label: 'Found', red: true })}<p>You find about ${st.hit}% of the notes the roaster lists on this coffee.</p></div></section>` : ''}
      ${o ? textSec('ORIGIN · ' + bean.country.toUpperCase(), bean.country, o.primer, '#/learn/o/' + encodeURIComponent(bean.country)) : ''}
      ${pro ? textSec('PROCESS', bean.process, pro.cupEffect + ' ' + pro.brewTip, '#/learn/p/' + encodeURIComponent(bean.process)) : ''}
      ${(bean.varieties || []).filter(v => kb.varieties[v]).map(v => textSec('VARIETY', v, kb.varieties[v].summary + ' ' + kb.varieties[v].cup))}
      <div class="stack acts"><button class="btn primary block" data-act="brew-this" data-v="${bean.id}">${icon('play')} Brew this</button><button class="btn block" data-act="bean-note" data-v="${bean.id}">${icon('mail')} Write to the roaster</button>
        <div class="grid2"><button class="btn" data-act="bean-edit" data-v="${bean.id}">${icon('edit')} Edit</button><button class="btn" data-act="bean-fav" data-v="${bean.id}" aria-pressed="${pr(bean.favourite)}">${icon('heart')} Favourite</button></div>
        <button class="btn danger block" data-act="bean-delete" data-v="${bean.id}">${icon('trash')} Delete bag</button></div>`;
  }
  Object.assign(B.acts, {
    'bean-edit': el => B.rate.openBeanForm(beanOf(el.dataset.v)),
    'bean-note': el => B.openRoasterNote(beanOf(el.dataset.v)),
    'brew-this': el => { draft.beanId = el.dataset.v; draft.ratio = null; saveDraft(); location.hash = '#/'; },
    'bean-fav': async el => { const b = beanOf(el.dataset.v); b.favourite = !b.favourite; b.updatedAt = Date.now(); await db.put('beans', b); A.rerender(); },
    'bean-finish': el => A.endBag(el.dataset.v, 'finished'),
    'bean-toss': el => A.tossSheet(el.dataset.v),
    'bean-back': el => A.endBag(el.dataset.v, 'active'),
    'bean-delete': el => A.deleteBagSheet(el.dataset.v)
  });
  A.endBag = async (id, status, note) => {
    const b = beanOf(id); if (!b) return; const prev = await A.setStatus(id, status, note); haptic(6); A.rerender();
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
        const snap = await A.removeBean(id, pick === 'keep'); location.hash = '#/shelf'; haptic(10); A.rerender();
        U.undoToast('Bag deleted.', async () => { await A.restoreBean(snap); A.rerender(); toast('Bag restored.'); });
      } });
    s.el.addEventListener('click', e => { const t = e.target.closest('[data-del]'); if (t) { pick = t.dataset.del; s.close(); } });
  };
  /* long-press a shelf tile (or an off-shelf row): quick actions */
  A.bagActions = id => {
    const b = beanOf(id); if (!b) return; let next = null;
    const items = off(b) ? [['open', 'Open'], ['back', 'Back on the shelf'], ['delete', 'Delete']] : [['open', 'Open'], ['finished', 'Finished'], ['tossed', 'Tossed'], ['delete', 'Delete']];
    const s = sheet({ title: b.name, cls: 'mini', body: html`<p class="lbl">${[b.roaster, off(b) ? b.status.toUpperCase() : ''].filter(Boolean).join(' · ')}</p><div class="stack">${items.map(([k, l]) => html`<button class="btn block ${k === 'delete' ? 'danger' : ''}" data-q="${k}">${l}</button>`)}</div>`,
      onClose: () => { if (!next) return; setTimeout(() => ({ open: () => { location.hash = '#/bean/' + id; }, finished: () => A.endBag(id, 'finished'), tossed: () => A.tossSheet(id), back: () => A.endBag(id, 'active'), delete: () => A.deleteBagSheet(id) })[next](), 0); } });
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
    const f = A.ui.journal, list = state.brews.filter(b => (!f.method || b.method === f.method) && (!f.bean || b.beanId === f.bean)).sort((a, b) => b.at - a.at);
    const usedBeans = state.beans.filter(b => state.brews.some(x => x.beanId === b.id));
    let day = '';
    return html`<h1 class="title">Journal</h1>
      <div class="chips scroll filters" role="group" aria-label="Filters"><button class="chip" data-act="j-all" aria-pressed="${pr(!f.method && !f.bean)}">All</button>${Object.entries(KB().methods).map(([k, v]) => html`<button class="chip" data-act="j-method" data-v="${k}" aria-pressed="${pr(f.method === k)}">${v.label}</button>`)}<span class="vr" aria-hidden="true"></span>${usedBeans.map(b => html`<button class="chip f" data-act="j-bean" data-v="${b.id}" aria-pressed="${pr(f.bean === b.id)}"><i class="${U.pat(U.bagPat(b))}"></i>${b.name}</button>`)}</div>
      ${list.length ? html`<div class="jlist">${list.map(b => { const k = U.monoDay(b.at), head = k !== day ? html`<div class="day lbl">${k}</div>` : ''; day = k; return html`${head}${swipeEntry(b)}`; })}</div>` : html`<p class="muted">Nothing matches those filters.</p>`}`;
  }
  Object.assign(B.acts, {
    'j-method': el => { A.ui.journal.method = A.ui.journal.method === el.dataset.v ? '' : el.dataset.v; A.rerender(); },
    'j-bean': el => { A.ui.journal.bean = A.ui.journal.bean === el.dataset.v ? '' : el.dataset.v; A.rerender(); },
    'j-all': () => { A.ui.journal.method = ''; A.ui.journal.bean = ''; A.rerender(); },
    'brew-del': async el => { await A.deleteBrewUndo(el.dataset.v); }
  });
  /* delete a cup now, with an Undo toast; the rating sheet's Delete button uses the same path */
  A.deleteBrewUndo = async id => {
    const snap = await A.removeBrew(id); haptic(10); A.rerender();
    U.undoToast('Cup deleted.', async () => { await A.restoreBrew(snap); A.rerender(); toast('Cup restored.'); });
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
  /* Install: one implementation for the top bar button and the Settings row. Shown whenever Bloom is not running installed. */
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
      ${canInstall() ? html`<button class="instrow" data-act="install">${icon('download')}<span class="ct"><b>Install Bloom</b><span class="small muted">Open it like any other app, even offline</span></span>${icon('chev')}</button>` : ''}
      <section class="sec"><div class="lbl">APPEARANCE</div><div class="seg three" role="group" aria-label="Theme">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => html`<button data-act="theme" data-v="${k}" aria-pressed="${pr(theme === k)}"><span>${l}</span></button>`)}</div></section>
      <section class="sec"><div class="lbl">BREW DEFAULTS</div>
        <div class="setrow"><span id="sc-l"><b>I time brews on my scale</b><span class="small muted">On: Log this brew is the main button and the in-app timer is the fallback.</span></span><button class="switch" role="switch" aria-checked="${pr(s.timeOnScale !== false)}" aria-labelledby="sc-l" data-act="set-scale" data-v="${s.timeOnScale !== false ? 'false' : 'true'}"><i></i></button></div>
        <div class="setrow"><span id="sw-l"><b>Volume is the coffee in the cup</b><span class="small muted">Off means the volume is the water you pour.</span></span><button class="switch" role="switch" aria-checked="${pr(s.volumeMode === 'cup')}" aria-labelledby="sw-l" data-act="set-mode" data-v="${s.volumeMode === 'cup' ? 'water' : 'cup'}"><i></i></button></div>
        ${Object.entries(KB().methods).map(([k, m]) => html`<div class="setrow two"><span class="lbl">${m.label}</span><label class="mini"><span class="lbl">Ratio 1:</span><input type="number" step="0.1" inputmode="decimal" data-set="methods.${k}.ratio" placeholder="${C().n(m.ratio, 16.7)}" value="${s.methods[k].ratio == null ? '' : s.methods[k].ratio}"></label><label class="mini"><span class="lbl">Temp °C</span><input type="number" inputmode="numeric" data-set="methods.${k}.tempC" placeholder="${C().n(m.tempC, 94)}" value="${s.methods[k].tempC == null ? '' : s.methods[k].tempC}"></label></div>`)}
        <p class="small muted">Roast level adjusts these for each bag.</p></section>
      <section class="sec"><div class="lbl">YOUR ROASTERS</div>${s.roasters.map((r, i) => html`<div class="setrow"><span><b>${r.name}</b><span class="small muted">${r.city}</span></span><button class="iconbtn" data-act="roaster-del" data-v="${i}" aria-label="Remove ${r.name}">${icon('close')}</button></div>`)}
        <div class="grid2 addrow"><input type="text" id="rs-name" placeholder="Roaster" aria-label="Roaster name"><input type="text" id="rs-city" placeholder="City" aria-label="City"></div><button class="btn block" data-act="roaster-add">Add roaster</button></section>
      <section class="sec"><details class="disc"><summary><span class="lbl">HOME GRINDER · OPTIONAL</span>${icon('down')}</summary>
        <p class="small muted">Bloom assumes the café grinds your beans. If you ever grind at home, pick your grinder and it will turn suggestions into clicks.</p>
        <label class="field"><span>Default grinder</span><select data-set="defaultGrinder">${s.grinders.map(g => html`<option ${g.name === s.defaultGrinder ? raw('selected') : ''}>${g.name}</option>`)}</select></label>
        ${s.grinders.map((g, i) => html`<div class="grid3" style="align-items:end"><label class="field"><span>Name</span><input type="text" value="${g.name}" data-g="${i}.name" aria-label="Name"></label><label class="field"><span>Finest</span><input type="number" value="${g.min}" data-g="${i}.min"></label><label class="field"><span>Coarsest</span><input type="number" value="${g.max}" data-g="${i}.max"></label></div>`)}
        <button class="btn sm" data-act="grinder-add">Add a grinder</button></details></section>
      <section class="sec"><div class="lbl">YOUR DATA</div><p class="small muted">Everything lives on this device unless you turn on Sync below.</p><div id="store-meter"></div><p class="small muted" id="store-info">Checking storage.</p>
        <div class="grid2"><button class="btn" data-act="export" data-v="photos">Export with photos</button><button class="btn" data-act="export" data-v="plain">Export without photos</button></div>
        <div class="stack"><button class="btn block" data-act="export-csv">Export brews as CSV</button><button class="btn block" data-act="import">Import a Bloom file</button></div><input type="file" id="import-file" accept="application/json,.json" hidden></section>
      ${B.syncUI ? B.syncUI.section() : ''}
      <section class="sec"><div class="lbl">SAMPLE NOTEBOOK</div><p class="small muted">Illustrative bags and cups so you can see every screen working. Clearly marked, easy to remove.</p>${hasSample ? html`<button class="btn block" data-act="remove-sample">Remove sample data</button>` : html`<button class="btn block" data-act="load-sample">Load sample notebook</button>`}</section>
      <section class="sec"><div class="lbl">DANGER ZONE</div><button class="btn danger block" data-act="erase">Erase everything</button></section>
      <p class="muted small foot">A notebook for curious brewers. Your data stays on this device unless you turn on Sync.</p>`;
  }
  async function afterSettings() {
    const i = await db.storageInfo(), el = $('#store-info'); if (!el) return;
    if (i.usage != null && i.quota) { const f = Math.min(1, Math.max(i.usage / i.quota, 0.02)); set($('#store-meter'), U.dotRow(30, k => (k < Math.round(f * 30) ? 'on' : 'off'), 'Storage used: ' + bytes(i.usage) + ' of ' + bytes(i.quota), { r: 3 })); }
    el.textContent = i.usage != null ? 'Using ' + bytes(i.usage) + ' of ' + bytes(i.quota) + '. Storage is ' + (i.persisted ? 'protected from automatic clean-up.' : 'not yet marked persistent; it will be after you save a bag or cup.') : 'Storage size is not reported by this browser.';
  }
  const csvCell = v => { const t = String(v == null ? '' : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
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
    'remove-sample': async () => { for (const b of state.brews.filter(x => x.sample)) await db.del('brews', b.id); for (const b of state.beans.filter(x => x.sample)) await db.del('beans', b.id); await reloadAll(); toast('Sample data removed.'); },
    erase: async () => {
      if (!(await B.ui.confirm({ title: 'Erase everything?', text: 'All bags, cups, photos and settings in Bloom will be deleted from this device.', ok: 'Continue' }))) return;
      if (!(await B.ui.confirm({ title: 'Really erase it all?', text: 'This cannot be undone. Export first if you want a copy.', ok: 'Erase everything' }))) return;
      await db.eraseAll(); location.hash = '#/'; location.reload();
    }
  });

  /* ---------- router ---------- */
  const TABS = [['', 'Brew', 'brew'], ['shelf', 'Shelf', 'shelf'], ['journal', 'Journal', 'journal'], ['insights', 'Insights', 'insights'], ['learn', 'Learn', 'learn']];
  let current = { name: '' };
  function topbar(name, parts) {
    lastTop = [name, parts]; let back = null, label = '';
    if (name === 'bean') { back = '#/shelf'; label = 'Bag'; }
    else if (name === 'settings') { back = '#/'; label = 'Settings'; }
    else if (name === 'learn' && parts.length) { back = parts[0] === 'o' ? '#/learn/origins' : parts[0] === 'p' ? '#/learn/processes' : '#/learn'; label = parts[0] === 'a' ? 'Article' : 'Learn'; }
    set($('#topbar'), html`${back ? html`<a class="iconbtn" href="${back}" aria-label="Back">${icon('back')}</a><span class="lbl bar-label">${label}</span>` : html`<span class="wordmark">BLOOM</span>`}<span class="grow"></span>${canInstall() ? html`<button class="instbtn" data-act="install" aria-label="Install Bloom">${icon('download')}<span>INSTALL</span></button>` : ''}<a class="iconbtn" id="gear" href="#/settings" aria-label="Settings">${icon('gear')}</a>`);
  }
  function render(keepScroll) {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent), name = parts[0] || '';
    if (name === 'add') { history.replaceState(null, '', '#/shelf'); route(); B.rate.openBeanForm(null); return; }
    const y = window.scrollY, main = $('#main');
    B.ui.release(scope);
    const views = { '': brewView, shelf: shelfView, journal: journalView, insights: B.views.insights, learn: () => B.views.learn(parts.slice(1)), bean: () => beanView(parts[1]), settings: settingsView };
    if (name !== '' && keepOn) { keepOn = false; dropLock(); }
    topbar(name, parts.slice(1));
    main.dataset.screen = views[name] ? name || 'brew' : 'brew';
    set(main, (views[name] || brewView)());
    const tab = ['bean'].includes(name) ? 'shelf' : name;
    $$('.tab').forEach(t => t.setAttribute('aria-current', t.dataset.tab === tab ? 'page' : 'false'));
    $('#app').classList.toggle('wide', name === 'insights');
    B.ui.lazy(main, scope);
    if (!name) { bindDial(main); brewOut(); }
    if (name === 'settings') afterSettings();
    if (name === 'learn' && !parts[1] && B.globe) B.globe.mount(main, scope);
    if (keepScroll) window.scrollTo(0, y); else if (name !== current.name || parts.join('/') !== current.path) window.scrollTo(0, 0);
    current = { name, path: parts.join('/') };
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
  document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('.steps')) { stepsOpen = e.target.open; const sm = e.target.querySelector('summary'); if (sm) sm.textContent = stepsOpen ? 'Hide steps' : 'Show steps'; } }, true);
  document.addEventListener('detent', e => {
    if (e.detail.key === 'strength') { draft.ratio = RATIOS[e.detail.index]; brewOut(); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'shelf-q') { A.ui.shelf.q = t.value; const pos = t.selectionStart; render(true); const n = $('#shelf-q'); n.focus(); n.setSelectionRange(pos, pos); }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'brewer') { draft.brewer = t.value; saveDraft(); }
    else if (t.dataset.set) {
      const path = t.dataset.set.split('.'), s = db.settings.get();
      if (path.length === 1) s[path[0]] = t.value; else s.methods[path[1]][path[2]] = t.value === '' ? null : +t.value;
      db.settings.set(s); state.settings = db.settings.get();
    } else if (t.dataset.g) {
      const [i, k] = t.dataset.g.split('.'), gs = state.settings.grinders; gs[+i][k] = k === 'name' ? t.value : +t.value; db.settings.set({ grinders: gs });
    } else if (t.id === 'import-file' && t.files[0]) {
      try { const res = await db.importAll(JSON.parse(await t.files[0].text())); await reloadAll(); toast('Imported: ' + res.added + ' new, ' + res.updated + ' updated, ' + res.skipped + ' unchanged.'); }
      catch (err) { toast(err.message || 'That file could not be imported.'); }
      t.value = '';
    }
  });

  /* ---------- boot ---------- */
  async function boot() {
    set($('#tabs'), html`${TABS.map(([h, l, k]) => html`<a class="tab" data-tab="${k}" href="#/${h}">${icon(k)}<span>${l}</span></a>`)}`);
    applyTheme(db.ls.get('theme', 'auto'));
    try { await load(); } catch (e) { set($('#main'), emptyBlock('cup', 'Bloom needs browser storage to keep your notebook. Try a normal (not private) window.', '')); return; }
    window.addEventListener('hashchange', route);
    route();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  boot();
})();
