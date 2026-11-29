/* Bloom app: state, router, Brew, Shelf, bag detail, Journal and Settings screens. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, icon, set, $, $$, toast, sheet } = B.ui;
  const C = () => B.calc, I = () => B.insights, KB = () => window.KB, db = B.db;
  const pr = v => String(!!v);
  const r1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const mLabel = m => (KB().methods[m] || { label: m }).label;
  const state = { beans: [], brews: [], settings: db.settings.get() };
  const scope = { urls: [] };
  const A = (B.app = { state, ui: { insights: { board: 'origins', method: '', grinder: '' }, shelf: { q: '' }, journal: { method: '', bean: '' } } });
  B.acts = B.acts || {};
  const beanOf = id => state.beans.find(b => b.id === id);
  const active = () => state.beans.filter(b => b.status !== 'finished');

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
  A.rate = (brew, isNew) => B.rate.openRate(brew, isNew);
  async function load() { [state.beans, state.brews] = await Promise.all([db.all('beans'), db.all('brews')]); state.settings = db.settings.get(); }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    $('meta[name=theme-color]').content = dark ? '#141110' : '#F5F1EA';
  }

  /* ---------- shared bits ---------- */
  const cueHtml = (bean, at) => { const f = C().freshness(bean, at); return f ? html`<span class="cue ${f.cue}"><span class="dot" style="background:currentColor"></span>${f.text}, ${f.cue}</span>` : ''; };
  const photoBox = (bean, cls = 'ph') => html`<div class="${cls}" style="${B.ui.swatch(bean)}" ${bean.photoIds && bean.photoIds[0] ? raw('data-photo="' + bean.photoIds[0] + '" data-kind="thumb"') : ''}>${bean.photoIds && bean.photoIds[0] ? '' : bean.country || ''}</div>`;
  const noteDots = b => html`<div class="dots" aria-hidden="true">${[...I().tastedSet(b)].slice(0, 8).map(n => html`<i style="background:${I().familyOf(n).color}"></i>`)}</div>`;
  const entry = (b, showBean) => {
    const bean = beanOf(b.beanId) || { name: 'Deleted bag' };
    return html`<button class="entry" data-act="open-brew" data-v="${b.id}"><div><b>${showBean ? bean.name : mLabel(b.method) + (b.brewer && b.brewer !== mLabel(b.method) ? ' / ' + b.brewer : '')}</b>
      <div class="muted small">${showBean ? mLabel(b.method) + ' / ' : B.ui.shortDate(b.at) + ' / '}${b.doseG} g : ${b.waterG} g${(b.timing && (b.timing.totalS || b.timing.steepS)) ? ' / ' + C().fmtTime(b.timing.totalS || b.timing.steepS) : ''}</div>${noteDots(b)}</div><div class="stars-s">${b.rating != null ? b.rating + '★' : ''}</div></button>`;
  };
  const welcome = html`<div class="empty"><img class="mark" src="icons/favicon.svg" alt=""><h2>A notebook for curious brewers</h2><p class="muted">Keep your bags, dial in the dose, time the brew and learn what your palate loves. Everything stays on this phone.</p>
    <div class="stack"><button class="btn primary block" data-act="add-bag">Add your first bag</button><button class="btn block" data-act="load-sample">Explore with sample data</button></div></div>`;

  /* ---------- Brew ---------- */
  const draftDefaults = { beanId: '', method: 'pourover', brewer: '', ml: 300, mode: null, ratio: null };
  let draft = Object.assign({}, draftDefaults, db.ls.get('draft', {}));
  const saveDraft = () => db.ls.set('draft', draft);
  function currentBean() { let b = beanOf(draft.beanId); if (!b || b.status === 'finished') { b = active()[0]; draft.beanId = b ? b.id : ''; } return b; }
  function plan() {
    const bean = currentBean(), s = state.settings, method = draft.method, mode = draft.mode || s.volumeMode;
    const ratio = draft.ratio != null ? draft.ratio : C().ratioFor(method, bean.roastLevel, s);
    const sol = C().solve({ method, ml: draft.ml, mode, ratio });
    return Object.assign(sol, { bean, method, mode, tempC: C().tempFor(method, bean.roastLevel, s), grind: C().suggestGrind({ bean, method, brews: state.brews, settings: s }), steps: C().recipe(method, sol.doseG, sol.waterG), defaultRatio: C().ratioFor(method, bean.roastLevel, s) });
  }
  function brewView() {
    if (!state.beans.length) return welcome;
    if (!active().length) return html`<h2 class="page-h">What's in the cup today?</h2><div class="card"><p>All your bags are marked finished. Add a new one to brew.</p><button class="btn primary" data-act="add-bag">Add a bag</button></div>`;
    const bean = currentBean(), m = KB().methods[draft.method];
    if (!m.brewers.includes(draft.brewer)) draft.brewer = m.brewers[0];
    return html`<h2 class="page-h">What's in the cup today?</h2>
      <div class="bags" id="bags" role="group" aria-label="Choose a bag">${active().map(b => html`<button class="bagcard" data-act="pick-bean" data-v="${b.id}" aria-pressed="${pr(b.id === bean.id)}">${photoBox(b)}<div class="meta"><span class="small muted">${b.roaster}</span><b>${b.name}</b>${cueHtml(b)}</div></button>`)}
        <button class="bagcard" data-act="add-bag"><span class="add">${icon('plus')}<span>Add a bag</span></span></button></div>
      <div class="stack" style="margin-top:8px">
        <div class="seg" role="group" aria-label="Method">${Object.entries(KB().methods).map(([k, v]) => html`<button data-act="method" data-v="${k}" aria-pressed="${pr(k === draft.method)}">${v.label}</button>`)}</div>
        <label class="field" style="margin:0"><span>Brewer</span><select id="brewer">${m.brewers.map(b => html`<option ${b === draft.brewer ? raw('selected') : ''}>${b}</option>`)}</select></label>
        <section class="card"><div class="vol"><button class="step" data-act="vol" data-v="-25" aria-label="25 ml less">−</button><input id="vol" type="number" inputmode="numeric" min="50" max="2000" value="${draft.ml}" aria-label="Volume in millilitres"><span class="unit">ml</span><button class="step" data-act="vol" data-v="25" aria-label="25 ml more">+</button></div>
          <div class="chips" style="justify-content:center;margin:12px 0">${[200, 250, 300, 350, 500, 750].map(v => html`<button class="chip" data-act="vol-set" data-v="${v}" aria-pressed="${pr(v === draft.ml)}">${v}</button>`)}</div>
          <div class="seg" role="group" aria-label="Volume means"><button data-act="mode" data-v="water" aria-pressed="${pr((draft.mode || state.settings.volumeMode) === 'water')}">Water I pour</button><button data-act="mode" data-v="cup" aria-pressed="${pr((draft.mode || state.settings.volumeMode) === 'cup')}">Coffee in the cup</button></div></section>
        <section class="card"><div class="row spread"><span class="label" style="margin:0">Strength</span><span><b id="ratio-out"></b> <button class="btn quiet sm" data-act="ratio-reset" id="ratio-reset" style="min-height:44px;padding:0 8px">Reset</button></span></div>
          <input type="range" id="strength" min="0" max="60" step="1" aria-label="Strength, lighter to stronger"><div class="row spread small muted"><span>Lighter 1:19</span><span>Stronger 1:13</span></div></section>
        <div id="brew-out"></div></div>`;
  }
  function brewOut() {
    const p = plan(), s = state.settings;
    $('#ratio-out').textContent = '1:' + p.ratio.toFixed(1); $('#strength').value = Math.round((19 - p.ratio) * 10); $('#ratio-reset').hidden = draft.ratio == null;
    const g = p.grind;
    const grindMain = g.source === 'shop' && p.bean.shopGrind ? C().shopText(p.bean.shopGrind).replace(/^for /, '') : g.clicks != null ? g.clicks + (g.grinder.unit === 'clicks' ? ' clicks' : '') : g.descriptor.toLowerCase();
    set($('#brew-out'), html`<section class="card hero"><div class="eyebrow">Today's recipe</div><div class="big" style="margin-top:8px">${p.doseG.toFixed(1)}<small>g coffee</small></div><div class="big">${p.waterG}<small>g water</small></div>
        <div class="sub">${p.mode === 'cup' ? 'About ' + draft.ml + ' ml in the cup. ' : ''}1:${p.ratio.toFixed(1)} ratio</div>
        <div class="facts"><div><b>${p.bloomG ? p.bloomG + ' g' : 'None'}</b><span>bloom</span></div><div><b>${p.tempC} °C</b><span>water</span></div><div><b style="font-size:17px">${grindMain}</b><span>grind</span></div></div></section>
      <section class="card flat" style="margin-top:16px"><div class="label">Grind</div><p style="margin:0">${g.reason}</p>${g.ask ? html`<p style="margin:8px 0 0"><b>${g.ask}</b></p>` : ''}</section>
      <section class="card" style="margin-top:16px"><h3>Recipe</h3><ol class="steps">${p.steps.map(st => html`<li><time>${C().fmtTime(st.atS)}</time><span><b>${st.label}</b><br><span class="note-line">${st.note}</span></span><span class="w">${st.toG ? st.toG + ' g' : ''}</span></li>`)}</ol>
        <p class="note-line" style="margin:8px 0 0">${KB().methods[p.method].tips ? KB().methods[p.method].tips[0] : ''}</p></section>
      <div class="row" style="margin-top:16px"><button class="btn primary grow" data-act="start" style="min-height:56px">${icon('play')} Start brew</button><button class="btn grow" data-act="log" style="min-height:56px">Log a brew</button></div>`);
    saveDraft();
  }
  function newBrew(p) {
    const grind = C().beanGrind(p.bean, state.settings);
    if (grind.index == null && p.grind.clicks != null && grind.source === 'home') { grind.setting = p.grind.clicks; grind.index = p.grind.index; }
    return { id: db.uid(), beanId: p.bean.id, at: Date.now(), method: p.method, brewer: draft.brewer, targetMl: draft.ml, volumeMode: p.mode, ratio: p.ratio, doseG: p.doseG, waterG: p.waterG, tempC: p.tempC,
      grind, timing: { bloomWaterG: p.bloomG, bloomS: 0, laps: [], totalS: 0, steepS: 0 }, rating: null, attrs: {}, tasted: [], bagMatch: {}, issues: [], comment: '' };
  }
  Object.assign(B.acts, {
    'pick-bean': el => { draft.beanId = el.dataset.v; $$('[data-act=pick-bean]').forEach(b => b.setAttribute('aria-pressed', pr(b === el))); brewOut(); },
    method: el => { draft.method = el.dataset.v; draft.brewer = ''; draft.ratio = null; A.rerender(); },
    vol: el => { draft.ml = Math.max(50, Math.min(2000, (+draft.ml || 0) + +el.dataset.v)); syncVol(); },
    'vol-set': el => { draft.ml = +el.dataset.v; syncVol(); },
    mode: el => { draft.mode = el.dataset.v; $$('[data-act=mode]').forEach(b => b.setAttribute('aria-pressed', pr(b === el))); brewOut(); },
    'ratio-reset': () => { draft.ratio = null; brewOut(); },
    start: () => { const p = plan(), d = newBrew(p); B.rate.openTimer({ bean: p.bean, method: p.method, doseG: p.doseG, waterG: p.waterG, steps: p.steps, draft: d }); },
    log: () => A.rate(newBrew(plan()), true),
    'add-bag': () => B.rate.openBeanForm(null),
    'open-brew': el => A.rate(state.brews.find(b => b.id === el.dataset.v), false)
  });
  function syncVol() { $('#vol').value = draft.ml; $$('[data-act=vol-set]').forEach(b => b.setAttribute('aria-pressed', pr(+b.dataset.v === draft.ml))); brewOut(); }

  /* ---------- Shelf and bag detail ---------- */
  function shelfView() {
    if (!state.beans.length) return welcome;
    const q = A.ui.shelf.q.toLowerCase(), hit = b => !q || [b.name, b.roaster, b.country, b.process, b.region].join(' ').toLowerCase().includes(q);
    const card = b => html`<a class="bag" href="#/bean/${b.id}">${photoBox(b)}<div class="meta"><span class="small muted">${b.roaster}</span><b>${b.favourite ? html`<span class="fav">♥</span> ` : ''}${b.name}</b>${b.status === 'finished' ? html`<span class="small muted">Finished</span>` : cueHtml(b)}</div></a>`;
    const act = active().filter(hit), fin = state.beans.filter(b => b.status === 'finished' && hit(b));
    return html`<div class="row spread"><h2 class="page-h">Shelf</h2><button class="btn primary sm" data-act="add-bag">${icon('plus')} Add bag</button></div>
      <input type="search" class="search" id="shelf-q" placeholder="Search bags" aria-label="Search bags" value="${A.ui.shelf.q}">
      ${act.length ? html`<div class="shelf">${act.map(card)}</div>` : html`<p class="muted">${q ? 'No bags match.' : 'No active bags.'}</p>`}
      ${fin.length ? html`<details class="fold section" ${q ? raw('open') : ''}><summary>Finished (${fin.length})</summary><div class="shelf" style="margin-top:12px">${fin.map(card)}</div></details>` : ''}`;
  }
  function beanView(id) {
    const bean = beanOf(id); if (!bean) return html`<a class="back" href="#/shelf">${icon('back')} Shelf</a><p>That bag is gone.</p>`;
    const st = I().beanStats(bean, state.brews), kb = KB(), o = kb.origins[bean.country], pro = kb.processes[bean.process];
    const fr = C().freshness(bean), b = st.best, bg = b && b.grind;
    const sg = bean.shopGrind ? C().shopText(bean.shopGrind) : '';
    const facts = [['Origin', [bean.country, bean.region].filter(Boolean).join(', ')], ['Producer', bean.producer], ['Station', bean.station], ['Varieties', (bean.varieties || []).join(', ')], ['Process', bean.process], ['Altitude', bean.altitudeM ? bean.altitudeM + ' m' : ''],
      ['Roast', (kb.roastLevels[bean.roastLevel] || {}).label], ['Roasted', bean.roastDate], ['Opened', bean.openedDate], ['Ground', sg ? 'At the café: ' + sg : ''], ['Bought', [bean.boughtFrom, bean.price ? '$' + bean.price : ''].filter(Boolean).join(', ')]].filter(f => f[1]);
    const hasPhoto = bean.photoIds && bean.photoIds.length;
    return html`<a class="back" href="#/shelf">${icon('back')} Shelf</a>
      <div class="gallery" aria-label="Photos">${hasPhoto ? bean.photoIds.map(p => html`<div data-photo="${p}" data-kind="full" role="img" aria-label="Photo of the bag"></div>`) : html`<div style="${B.ui.swatch(bean)}">${bean.country}</div>`}</div>
      <div class="row spread" style="margin-top:16px"><div class="grow"><div class="eyebrow">${bean.roaster}</div><h2 class="page-h" style="margin:2px 0">${bean.name}</h2></div><button class="iconbtn" data-act="bean-fav" data-v="${bean.id}" aria-pressed="${pr(bean.favourite)}" aria-label="Favourite" style="color:${bean.favourite ? 'var(--accent)' : 'var(--muted)'}">${icon('heart')}</button></div>
      <div class="chips" style="margin:8px 0 16px">${(bean.bagNotes || []).map(n => html`<span class="chip" style="cursor:default"><span class="sw" style="background:${I().familyOf(n).color}"></span>${n}</span>`)}</div>
      <div class="card"><div class="stat4" style="grid-template-columns:repeat(3,1fr)"><div><b>${fr ? fr.days : '-'}</b><span>days off roast</span></div><div><b>${st.remaining != null ? '≈' + st.remaining : '-'}</b><span>g left</span></div><div><b>${st.cups}</b><span>${st.cups === 1 ? 'cup' : 'cups'}</span></div></div>${fr ? html`<p style="text-align:center;margin:12px 0 0">${cueHtml(bean)}</p>` : ''}</div>
      <section class="section"><h2>Profile</h2><div class="card"><dl class="kv">${facts.map(f => html`<dt>${f[0]}</dt><dd>${f[1]}</dd>`)}</dl></div></section>
      ${b ? html`<section class="section"><h2>Best cup so far</h2><div class="card good"><div class="row spread"><b>${b.rating}★ ${mLabel(b.method)}</b><span class="muted small">${B.ui.shortDate(b.at)}</span></div><p style="margin:8px 0 0">${b.doseG} g to ${b.waterG} g (1:${b.ratio}), ${b.tempC} °C${bg ? ', ' + (bg.source === 'home' && bg.setting != null ? bg.setting + ' on ' + bg.grinder : (bg.descriptor || 'setting ' + bg.setting)) : ''}${(b.timing.totalS) ? ', ' + C().fmtTime(b.timing.totalS) : ''}${b.timing.bloomS ? ', bloom ' + b.timing.bloomS + ' s' : ''}.</p>${st.hit != null ? html`<p class="muted small" style="margin:8px 0 0">You find about ${st.hit}% of the bag notes in this coffee.</p>` : ''}</div></section>` : ''}
      ${o || pro || (bean.varieties || []).some(v => kb.varieties[v]) ? html`<section class="section"><h2>About this coffee</h2><div class="stack">
        ${o ? html`<a class="card art" href="#/learn/o/${encodeURIComponent(bean.country)}"><div class="k">${bean.country}</div><p style="margin:4px 0 0">${o.primer}</p></a>` : ''}
        ${pro ? html`<a class="card art" href="#/learn/p/${encodeURIComponent(bean.process)}"><div class="k">${bean.process}</div><p style="margin:4px 0 0">${pro.cupEffect} ${pro.brewTip}</p></a>` : ''}
        ${(bean.varieties || []).filter(v => kb.varieties[v]).map(v => html`<div class="card"><div class="k" style="font-size:12px;color:var(--accent);font-weight:600;letter-spacing:.08em;text-transform:uppercase">${v}</div><p style="margin:4px 0 0">${kb.varieties[v].summary} ${kb.varieties[v].cup}</p></div>`)}</div></section>` : ''}
      <section class="section"><h2>Cups (${st.cups})</h2>${st.brews.length ? st.brews.map(x => entry(x, false)) : html`<p class="muted">No cups yet.</p>`}</section>
      <div class="stack" style="margin-top:24px"><button class="btn primary block" data-act="brew-this" data-v="${bean.id}">Brew this</button><button class="btn block" data-act="bean-note" data-v="${bean.id}">${icon('mail')} Write to the roaster</button>
        <div class="grid2"><button class="btn" data-act="bean-edit" data-v="${bean.id}">${icon('edit')} Edit</button><button class="btn" data-act="bean-finish" data-v="${bean.id}">${bean.status === 'finished' ? 'Reopen bag' : 'Mark finished'}</button></div>
        <button class="btn quiet danger block" data-act="bean-delete" data-v="${bean.id}">Delete this bag</button></div>`;
  }
  Object.assign(B.acts, {
    'bean-edit': el => B.rate.openBeanForm(beanOf(el.dataset.v)),
    'bean-note': el => B.openRoasterNote(beanOf(el.dataset.v)),
    'brew-this': el => { draft.beanId = el.dataset.v; saveDraft(); location.hash = '#/'; },
    'bean-fav': async el => { const b = beanOf(el.dataset.v); b.favourite = !b.favourite; b.updatedAt = Date.now(); await db.put('beans', b); A.rerender(); },
    'bean-finish': async el => { const b = beanOf(el.dataset.v); b.status = b.status === 'finished' ? 'active' : 'finished'; b.updatedAt = Date.now(); await db.put('beans', b); toast(b.status === 'finished' ? 'Marked finished.' : 'Back on the shelf.'); A.rerender(); },
    'bean-delete': async el => { const b = beanOf(el.dataset.v); if (await B.ui.confirm({ title: 'Delete ' + b.name + '?', text: 'This also deletes its cups and photos. It cannot be undone.', ok: 'Delete' })) { await A.deleteBean(b.id); location.hash = '#/shelf'; } }
  });

  /* ---------- Journal ---------- */
  function journalView() {
    if (!state.brews.length) return html`<h2 class="page-h">Journal</h2><div class="empty"><p class="muted">Your cups will collect here, newest first.</p><a class="btn primary" href="#/">Brew something</a></div>`;
    const f = A.ui.journal, list = state.brews.filter(b => (!f.method || b.method === f.method) && (!f.bean || b.beanId === f.bean)).sort((a, b) => b.at - a.at);
    let day = '';
    return html`<h2 class="page-h">Journal</h2>
      <div class="chips scroll" role="group" aria-label="Filter by method"><button class="chip" data-act="j-method" data-v="" aria-pressed="${pr(!f.method)}">All</button>${Object.entries(KB().methods).map(([k, v]) => html`<button class="chip" data-act="j-method" data-v="${k}" aria-pressed="${pr(f.method === k)}">${v.label}</button>`)}</div>
      <label class="field" style="margin-top:8px"><span class="sr">Bag</span><select id="j-bean"><option value="">All bags</option>${state.beans.map(b => html`<option value="${b.id}" ${f.bean === b.id ? raw('selected') : ''}>${b.name}</option>`)}</select></label>
      ${list.length ? list.map(b => { const k = B.ui.dayLabel(b.at), head = k !== day ? html`<div class="day">${k}</div>` : ''; day = k; return html`${head}${entry(b, true)}`; }) : html`<p class="muted">Nothing matches those filters.</p>`}`;
  }
  B.acts['j-method'] = el => { A.ui.journal.method = el.dataset.v; A.rerender(); };

  /* ---------- Settings ---------- */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (location.hash === '#/settings') A.rerender(); });
  const bytes = n => (n == null ? 'unknown' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' kB');
  function settingsView() {
    const s = state.settings, theme = db.ls.get('theme', 'auto'), hasSample = state.beans.some(b => b.sample) || state.brews.some(b => b.sample);
    return html`<a class="back" href="#/">${icon('back')} Back</a><h2 class="page-h">Settings</h2>
      <section class="section"><h2>Appearance</h2><div class="seg" role="group" aria-label="Theme">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => html`<button data-act="theme" data-v="${k}" aria-pressed="${pr(theme === k)}">${l}</button>`)}</div></section>
      <section class="section"><h2>Brew defaults</h2><div class="seg" role="group" aria-label="Volume means" style="margin-bottom:12px"><button data-act="set-mode" data-v="water" aria-pressed="${pr(s.volumeMode === 'water')}">Volume is water</button><button data-act="set-mode" data-v="cup" aria-pressed="${pr(s.volumeMode === 'cup')}">Volume is the cup</button></div>
        <div class="card stack">${Object.entries(KB().methods).map(([k, m]) => html`<div><div class="label">${m.label}</div><div class="grid2"><label class="field" style="margin:0"><span class="small">Ratio 1:</span><input type="number" step="0.1" inputmode="decimal" data-set="methods.${k}.ratio" placeholder="${C().n(m.ratio, 16.7)}" value="${s.methods[k].ratio == null ? '' : s.methods[k].ratio}"></label><label class="field" style="margin:0"><span class="small">Temp °C</span><input type="number" inputmode="numeric" data-set="methods.${k}.tempC" placeholder="${C().n(m.tempC, 94)}" value="${s.methods[k].tempC == null ? '' : s.methods[k].tempC}"></label></div></div>`)}<p class="muted small" style="margin:0">Roast level adjusts these for each bag.</p></div></section>
      <section class="section"><h2>Your roasters</h2><div class="card"><div class="list">${s.roasters.map((r, i) => html`<div class="row" style="padding:6px 0"><div class="grow"><b>${r.name}</b><div class="muted small">${r.city}</div></div><button class="iconbtn" data-act="roaster-del" data-v="${i}" aria-label="Remove ${r.name}">${icon('close')}</button></div>`)}</div>
        <div class="grid2" style="margin-top:12px"><input type="text" id="rs-name" placeholder="Roaster" aria-label="Roaster name"><input type="text" id="rs-city" placeholder="City" aria-label="City"></div><button class="btn block" data-act="roaster-add" style="margin-top:8px">Add roaster</button></div></section>
      <section class="section"><details class="card"><summary style="cursor:pointer;min-height:28px"><b>Home grinder</b> <span class="muted small">optional</span></summary>
        <p class="muted small">Bloom assumes the café grinds your beans. If you ever grind at home, pick your grinder and it will turn suggestions into clicks.</p>
        <label class="field"><span>Default grinder</span><select data-set="defaultGrinder">${s.grinders.map(g => html`<option ${g.name === s.defaultGrinder ? raw('selected') : ''}>${g.name}</option>`)}</select></label>
        ${s.grinders.map((g, i) => html`<div class="grid3" style="align-items:end"><label class="field"><span class="small">${g.name}</span><input type="text" value="${g.name}" data-g="${i}.name" aria-label="Name"></label><label class="field"><span class="small">Finest</span><input type="number" value="${g.min}" data-g="${i}.min"></label><label class="field"><span class="small">Coarsest</span><input type="number" value="${g.max}" data-g="${i}.max"></label></div>`)}
        <button class="btn sm" data-act="grinder-add">Add a grinder</button></details></section>
      <section class="section"><h2>Your data</h2><div class="card stack"><p class="muted" style="margin:0">Everything lives on this device. <span id="store-info">Checking storage.</span></p>
        <div class="grid2"><button class="btn" data-act="export" data-v="photos">Export with photos</button><button class="btn" data-act="export" data-v="plain">Export without photos</button></div>
        <button class="btn" data-act="export-csv">Export brews as CSV</button><button class="btn" data-act="import">Import a Bloom file</button><input type="file" id="import-file" accept="application/json,.json" hidden></div></section>
      <section class="section"><h2>Install</h2><div class="card">${installEvt ? html`<button class="btn primary block" data-act="install">Install Bloom</button>` : html`<p class="muted" style="margin:0">Use your browser menu and choose Add to Home screen or Install app. It works offline once installed.</p>`}</div></section>
      <section class="section"><h2>Sample notebook</h2><div class="card stack"><p class="muted" style="margin:0">Illustrative bags and cups so you can see every screen working. Clearly marked, easy to remove.</p>${hasSample ? html`<button class="btn" data-act="remove-sample">Remove sample data</button>` : html`<button class="btn" data-act="load-sample">Load sample notebook</button>`}</div></section>
      <section class="section"><h2>Danger zone</h2><button class="btn danger block" data-act="erase">Erase everything</button></section>
      <p class="muted small" style="text-align:center;margin-top:32px">A notebook for curious brewers. Your data stays on this device.</p>`;
  }
  async function afterSettings() {
    const i = await db.storageInfo(), el = $('#store-info'); if (!el) return;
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
    install: async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; A.rerender(); },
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
  function render(keepScroll) {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent), name = parts[0] || '';
    if (name === 'add') { history.replaceState(null, '', '#/shelf'); route(); B.rate.openBeanForm(null); return; }
    const y = window.scrollY, main = $('#main');
    B.ui.release(scope);
    const views = { '': brewView, shelf: shelfView, journal: journalView, insights: B.views.insights, learn: () => B.views.learn(parts.slice(1)), bean: () => beanView(parts[1]), settings: settingsView };
    set(main, (views[name] || brewView)());
    const tab = ['bean'].includes(name) ? 'shelf' : name;
    $$('.tab').forEach(t => t.setAttribute('aria-current', t.dataset.tab === tab ? 'page' : 'false'));
    $('#app').classList.toggle('wide', name === 'insights');
    B.ui.lazy(main, scope);
    if (name === '') { if (state.beans.length && active().length) brewOut(); }
    if (name === 'settings') afterSettings();
    if (keepScroll) window.scrollTo(0, y); else if (name !== current.name || parts.join('/') !== current.path) window.scrollTo(0, 0);
    current = { name, path: parts.join('/') };
  }
  const route = () => render(false);
  A.rerender = () => render(true);
  A.refresh = () => render(true);

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el || !B.acts[el.dataset.act]) return;
    if (el.closest('.sheet')) return; // sheets handle their own buttons
    B.acts[el.dataset.act](el, e);
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'vol') { draft.ml = Math.max(50, Math.min(2000, +t.value || 0)); $$('[data-act=vol-set]').forEach(b => b.setAttribute('aria-pressed', pr(+b.dataset.v === draft.ml))); if (draft.ml >= 50) brewOut(); }
    else if (t.id === 'strength') { draft.ratio = Math.round((19 - t.value / 10) * 10) / 10; brewOut(); }
    else if (t.id === 'shelf-q') { A.ui.shelf.q = t.value; const pos = t.selectionStart; render(true); const n = $('#shelf-q'); n.focus(); n.setSelectionRange(pos, pos); }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'brewer') { draft.brewer = t.value; saveDraft(); }
    else if (t.id === 'j-bean') { A.ui.journal.bean = t.value; A.rerender(); }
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
    set($('#gear'), icon('gear'));
    set($('#tabs'), html`${TABS.map(([h, l, k]) => html`<a class="tab" data-tab="${k}" href="#/${h}">${icon(k)}<span>${l}</span></a>`)}`);
    applyTheme(db.ls.get('theme', 'auto'));
    try { await load(); } catch (e) { set($('#main'), html`<div class="empty"><h2>Storage is unavailable</h2><p class="muted">Bloom needs browser storage to keep your notebook. Try a normal (not private) window.</p></div>`); return; }
    window.addEventListener('hashchange', route);
    route();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  boot();
})();
