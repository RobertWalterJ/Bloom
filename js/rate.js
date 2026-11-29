/* Bloom: guided timer, rating sheet with diagnosis card, and the add/edit bag sheet. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, icon, set, esc, $, $$, sheet, toast } = B.ui;
  const C = () => B.calc, I = () => B.insights, A = () => B.app, KB = () => window.KB;
  const clone = o => JSON.parse(JSON.stringify(o));
  const setPath = (o, path, v) => { const k = path.split('.'); const last = k.pop(); k.reduce((a, x) => (a[x] = a[x] || {}), o)[last] = v; };
  const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);
  const mLabel = m => KB().methods[m].label;

  /* ---------- stars with half steps ---------- */
  const STAR = '20,3 25,14 37,15.5 28,24 30.5,36 20,30 9.5,36 12,24 3,15.5 15,14';
  function starsHtml(v) {
    return html`<div class="stars" role="slider" tabindex="0" aria-label="Rating" aria-valuemin="0.5" aria-valuemax="5" aria-valuenow="${v || 0}" aria-valuetext="${v ? v + ' stars' : 'No rating yet'}">${[1, 2, 3, 4, 5].map(i => {
      const fill = v >= i ? 1 : v >= i - 0.5 ? 0.5 : 0;
      return html`<button type="button" tabindex="-1" data-star="${i}" aria-hidden="true"><svg viewBox="0 0 40 40"><defs><linearGradient id="hs${i}"><stop offset="50%" stop-color="var(--accent)"/><stop offset="50%" stop-color="transparent"/></linearGradient></defs><polygon class="${fill ? '' : 'star-e'}" points="${STAR}" style="${fill === 1 ? 'fill:var(--accent)' : fill ? 'fill:url(#hs' + i + ');stroke:var(--accent);stroke-width:1.6;stroke-linejoin:round' : ''}"/></svg></button>`;
    })}</div>`;
  }

  /* ---------- timer ---------- */
  function openTimer(plan) {
    const { bean, steps } = plan, tgt = C().targetTotal(plan.method), end = Math.round((tgt[0] + tgt[1]) / 2);
    const miles = steps.filter(s => s.lap);
    let running = false, started = false, base = 0, t0 = 0, laps = [], wake = null, last = -1, timer = null, discard = false;
    const clock = () => performance.now();
    const elapsed = () => (running ? base + (clock() - t0) / 1000 : base);
    const prev = i => (i > 0 ? steps[i - 1].toG || 0 : 0);
    const circ = 2 * Math.PI * 140;

    const s = sheet({ title: 'Brew timer', full: true, keep: () => started && !discard, onClose: () => { clearInterval(timer); releaseWake(); },
      body: html`<div class="timer">
        <div class="eyebrow">${bean.name} / ${mLabel(plan.method)} / ${plan.doseG} g to ${plan.waterG} g</div>
        <div class="ring"><svg viewBox="0 0 300 300" aria-hidden="true"><circle class="trk" cx="150" cy="150" r="140"/><circle class="prg" cx="150" cy="150" r="140" stroke-dasharray="${circ}" stroke-dashoffset="${circ}"/></svg>
          <div class="clock"><span id="t-clock" role="timer" aria-live="off">0:00</span><small>${plan.method === 'frenchpress' ? 'steep' : 'target'} ${C().fmtTime(tgt[0])} to ${C().fmtTime(tgt[1])}</small></div></div>
        <div><div class="now" id="t-now"></div><div class="next" id="t-goal" aria-live="polite"></div><div class="next small" id="t-next"></div></div>
        <div class="btns" id="t-btns"></div>
        <button class="btn quiet" data-a="manual">Skip the timer and log by hand</button>
      </div>` });

    function wakeOn() { try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; }).catch(() => {}); } catch (e) { /* ignore */ } }
    function releaseWake() { try { wake && wake.release(); } catch (e) { /* ignore */ } wake = null; }
    const stepIdx = e => steps.reduce((a, st, i) => (st.atS <= e ? i : a), 0);
    function buttons() {
      const done = laps.length >= miles.length;
      const lapBtn = html`<button class="btn primary" data-a="lap" ${done ? raw('disabled') : ''}>${done ? 'All laps recorded' : 'Lap: ' + miles[laps.length].lap}</button>`;
      set($('#t-btns', s.el), !started ? html`<button class="btn primary" data-a="start">Start</button>`
        : html`${lapBtn}<button class="btn" data-a="pause">${running ? 'Pause' : 'Resume'}</button><button class="btn ${done ? 'primary' : ''}" data-a="finish">Finish</button>`);
      if (started) { $('#t-btns', s.el).style.flexWrap = 'wrap'; $('#t-btns .btn', s.el).style.flexBasis = '100%'; }
    }
    function paint() {
      const e = elapsed(), i = stepIdx(e), st = steps[i], nx = steps[i + 1];
      $('#t-clock', s.el).textContent = C().fmtTime(e);
      $('.prg', s.el).style.strokeDashoffset = circ * (1 - Math.min(1, e / end));
      if (!started) { $('#t-now', s.el).textContent = 'Ready'; $('#t-goal', s.el).textContent = steps[0].label + ' to ' + steps[0].toG + ' g at 0:00'; $('#t-next', s.el).textContent = 'Tap start when the water meets the coffee.'; return; }
      $('#t-now', s.el).textContent = st.label;
      $('#t-goal', s.el).textContent = st.toG != null && st.toG > prev(i) ? 'Pour to ' + st.toG + ' g' : st.note;
      $('#t-next', s.el).textContent = nx ? 'Next at ' + C().fmtTime(nx.atS) + ': ' + nx.label + (nx.toG && nx.toG > st.toG ? ' to ' + nx.toG + ' g' : '') : 'Aim to finish by ' + C().fmtTime(tgt[1]) + '.';
      if (i !== last) { if (last >= 0 && navigator.vibrate) navigator.vibrate(60); last = i; }
    }
    function finish() {
      const e = Math.round(elapsed()); running = false; started = false; clearInterval(timer);
      const find = l => (laps.find(x => x.label === l) || {}).atS;
      const timing = { bloomWaterG: plan.method === 'pourover' ? Math.round(plan.doseG * 2) : 0, bloomS: plan.method === 'pourover' ? (find('Bloom ended') || 0) : 0, laps,
        totalS: laps.length ? laps[laps.length - 1].atS : e, steepS: plan.method === 'frenchpress' ? (find('Plunged') || e) : 0 };
      if (plan.method === 'frenchpress') timing.totalS = timing.steepS;
      s.close();
      setTimeout(() => A().rate(Object.assign({}, plan.draft, { timing, at: Date.now() }), true), 220);
    }
    s.el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'start') { started = running = true; t0 = clock(); base = 0; wakeOn(); timer = setInterval(paint, 200); buttons(); paint(); if (navigator.vibrate) navigator.vibrate(40); }
      else if (a === 'pause') { if (running) { base = elapsed(); running = false; releaseWake(); } else { t0 = clock(); running = true; wakeOn(); } buttons(); }
      else if (a === 'lap') { laps.push({ label: miles[laps.length].lap, atS: Math.round(elapsed()) }); if (navigator.vibrate) navigator.vibrate(30); buttons(); }
      else if (a === 'finish') finish();
      else if (a === 'manual') { discard = true; s.close(); setTimeout(() => A().rate(plan.draft, true), 220); }
    });
    buttons(); paint();
    return s;
  }

  /* ---------- rating sheet ---------- */
  function openRate(brew, isNew) {
    const S = A().state, bean = S.beans.find(b => b.id === brew.beanId) || { name: 'Unknown bag', bagNotes: [] };
    const d = clone(brew); d.attrs = d.attrs || {}; d.tasted = d.tasted || []; d.bagMatch = d.bagMatch || {}; d.issues = d.issues || []; d.timing = d.timing || {}; d.grind = d.grind || {};
    const ui = { fam: null, q: '' }, fp = d.method === 'frenchpress';
    const fams = []; KB().flavours.forEach(f => { let e = fams.find(x => x.family === f.family); if (!e) fams.push(e = { family: f.family, color: f.color, subs: [] }); e.subs.push(f); });
    const allNotes = [...new Set([...KB().flavours.flatMap(f => f.notes), ...Object.keys(KB().noteAliases || {})])];
    const attrNames = [['acidity', 'Acidity'], ['sweetness', 'Sweetness'], ['body', 'Body'], ['bitterness', 'Bitterness'], ['clarity', 'Clarity'], ['finish', 'Finish']];
    const groups = [['taste', 'Taste'], ['flow', 'Flow'], ['strength', 'Strength']];
    const grinders = S.settings.grinders;
    const noteChip = (n, extra = '') => { const f = I().familyOf(n); return html`<button type="button" class="chip" data-tn="${n}" aria-pressed="${String(d.tasted.includes(n))}"><span class="sw" style="background:${f.color}"></span>${n}${extra}</button>`; };

    const form = () => html`
      <p class="muted" style="margin-top:0">${bean.name}, ${mLabel(d.method).toLowerCase()}, ${d.doseG} g to ${d.waterG} g</p>
      <div class="card"><div class="label" style="text-align:center">How was the cup?</div>${starsHtml(d.rating)}</div>
      ${bean.bagNotes && bean.bagNotes.length ? html`<div class="section"><h2>Did you find the bag notes?</h2><div class="stack">${bean.bagNotes.map(n => html`<div class="row spread wrap"><span>${n}</span><div class="tri" role="group" aria-label="${n}">${['found', 'faint', 'missed'].map(v => html`<button type="button" class="${v}" data-bm="${n}|${v}" aria-pressed="${String(d.bagMatch[n] === v)}">${v[0].toUpperCase() + v.slice(1)}</button>`)}</div></div>`)}</div></div>` : ''}
      <div class="section"><h2>What else did you taste?</h2><div id="np-sel" class="chips"></div>
        <input type="search" id="nq" class="search" style="margin-top:12px" placeholder="Search notes or add your own" aria-label="Search tasting notes" value="${ui.q}" autocomplete="off">
        <div id="np-res"></div></div>
      <div class="section"><h2>Balance</h2><div class="stack">${attrNames.map(([k, l]) => html`<div class="attr"><label for="at-${k}">${l}</label><input type="range" id="at-${k}" min="1" max="5" step="1" data-attr="${k}" value="${d.attrs[k] || 3}" style="opacity:${d.attrs[k] ? 1 : .5}"><output id="ao-${k}">${d.attrs[k] || '-'}</output></div>`)}</div></div>
      <div class="section"><h2>Anything off?</h2>${groups.map(([g, l]) => html`<div class="label" style="margin-top:8px">${l}</div><div class="chips">${KB().issues.filter(x => x.group === g).map(x => html`<button type="button" class="chip accent" data-is="${x.id}" aria-pressed="${String(d.issues.includes(x.id))}">${x.label}</button>`)}</div>`)}</div>
      <div class="section"><h2>What you did</h2>
        <div class="grid3"><label class="field"><span>Coffee g</span><input type="number" inputmode="decimal" step="0.1" data-f="doseG" value="${d.doseG}"></label>
          <label class="field"><span>Water g</span><input type="number" inputmode="decimal" data-f="waterG" value="${d.waterG}"></label>
          <label class="field"><span>Temp °C</span><input type="number" inputmode="numeric" data-f="tempC" value="${d.tempC || ''}"></label></div>
        <div class="grid2">${d.method === 'pourover' ? html`<label class="field"><span>Bloom seconds</span><input type="number" inputmode="numeric" data-f="timing.bloomS" value="${d.timing.bloomS || ''}"></label>` : ''}
          <label class="field"><span>${fp ? 'Steep time' : 'Total time'} (m:ss)</span><input type="text" inputmode="numeric" data-time="1" placeholder="3:05" value="${(fp ? d.timing.steepS || d.timing.totalS : d.timing.totalS) ? C().fmtTime(fp ? d.timing.steepS || d.timing.totalS : d.timing.totalS) : ''}"></label></div>
        <div class="label">Grind</div>
        ${bean.shopGrind ? html`<p class="note-line">Ground at the café, as noted on the bag. Change it only if this cup was different.</p>` : ''}
        <div class="grid2"><label class="field"><span>Grinder</span><select data-f="grind.grinder"><option value="" ${d.grind.grinder ? '' : raw('selected')}>Not sure</option>${grinders.map(g => html`<option ${g.name === d.grind.grinder ? raw('selected') : ''}>${g.name}</option>`)}</select></label>
          <label class="field"><span>Setting</span><input type="number" inputmode="decimal" data-f="grind.setting" value="${d.grind.setting == null ? '' : d.grind.setting}"></label></div>
        <label class="field"><span>Or describe it</span><input type="text" list="dl-grind" data-f="grind.descriptor" placeholder="medium-fine, for pour over" value="${d.grind.descriptor || ''}"><datalist id="dl-grind">${KB().grindDescriptors.map(g => html`<option value="${g.label}">`)}${Object.keys(KB().methods).map(m => html`<option value="for ${mLabel(m).toLowerCase()}">`)}</datalist></label></div>
      <div class="section"><label class="field"><span>Comment</span><textarea data-f="comment" placeholder="Anything worth remembering">${d.comment || ''}</textarea></label></div>`;

    function pickerSel() { const e = $('#np-sel', s.el); if (e) set(e, d.tasted.length ? d.tasted.map(n => noteChip(n, raw(' ×'))) : html`<span class="muted small">Nothing added yet.</span>`); }
    function pickerRes() {
      const e = $('#np-res', s.el); if (!e) return; const q = ui.q.trim().toLowerCase();
      if (q) {
        const hits = [...new Set(allNotes.filter(n => n.toLowerCase().includes(q)).map(I().canon))].slice(0, 14);
        set(e, html`<div class="chips" style="margin-top:12px">${hits.map(n => noteChip(n))}${hits.some(h => h.toLowerCase() === q) ? '' : html`<button type="button" class="chip" data-custom="1">Add “${ui.q.trim()}”</button>`}</div>`);
      } else {
        const open = fams.find(f => f.family === ui.fam);
        set(e, html`<div class="chips" style="margin-top:12px">${fams.map(f => html`<button type="button" class="chip" data-fam="${f.family}" aria-pressed="${String(ui.fam === f.family)}"><span class="sw" style="background:${f.color}"></span>${f.family}</button>`)}</div>
          ${open ? html`<div class="card flat" style="margin-top:12px">${open.subs.map(sb => html`<div class="label" style="margin-top:4px">${sb.sub}</div><div class="chips" style="margin-bottom:8px">${sb.notes.map(n => noteChip(n))}</div>`)}</div>` : ''}`);
      }
    }
    const draw = () => { s.render(form()); pickerSel(); pickerRes(); };

    function sync() { // clean the draft into a saved brew
      d.doseG = num(d.doseG) || 0; d.waterG = num(d.waterG) || 0; d.tempC = num(d.tempC);
      d.ratio = d.doseG ? Math.round(d.waterG / d.doseG * 10) / 10 : d.ratio;
      const g = d.grind; g.setting = num(g.setting); g.descriptor = (g.descriptor || '').trim();
      const ng = C().normGrind(g, grinders); g.index = ng.index != null ? ng.index : g.index != null ? g.index : null;
      g.source = !g.grinder || C().isCafe(C().grinderByName(g.grinder, grinders)) ? 'shop' : 'home';
      d.bagMatch = Object.fromEntries(Object.entries(d.bagMatch).filter(([n, v]) => v && (bean.bagNotes || []).includes(n)));
      d.updatedAt = Date.now();
      if (!d.at) d.at = Date.now();
    }
    function showDx() {
      const dx = I().diagnose(d, bean, { grinders }), bn = dx.bagNotes;
      s.render(html`<div class="stack">
        <div class="card dx ${dx.verdict === 'balanced' ? 'good' : ''}"><div class="verdict ${dx.verdict}">${dx.verdictLabel}</div><h2>${dx.headline}</h2>
          ${dx.reasons.length ? html`<h3>Why</h3><ul>${dx.reasons.map(r => html`<li>${r}</li>`)}</ul>` : ''}
          <h3 style="margin-top:12px">Next time</h3><ul class="next-do">${dx.nextTime.map(r => html`<li>${r}</li>`)}</ul></div>
        ${bn ? html`<div class="card"><h3>The bag versus your cup</h3><div class="chips" style="margin:8px 0">${bn.found.map(n => html`<span class="pill found">${n}</span>`)}${bn.faint.map(n => html`<span class="pill faint">${n} (faint)</span>`)}${bn.missed.map(n => html`<span class="pill missed">${n} (missed)</span>`)}</div><p style="margin:0">${bn.text}</p></div>` : ''}
        <p class="muted small">Saved to your journal. Diagnosis is a guide, not a verdict: your palate gets the last word.</p></div>`);
      s.renderFooter(html`<button class="btn" data-a="edit">Edit cup</button><button class="btn primary" data-close>Done</button>`);
    }
    const footer = () => html`${isNew ? '' : html`<button class="btn danger" data-a="del" aria-label="Delete brew">${icon('trash')}</button>`}<button class="btn primary" data-a="save">Save and diagnose</button>`;

    const s = sheet({ title: isNew ? 'Rate this cup' : 'Edit cup', full: true, body: html``, footer: html``, onClose: () => A().refresh() });
    s.renderFooter(footer()); draw();

    s.el.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.star) { const r = t.getBoundingClientRect(), i = +t.dataset.star; d.rating = e.clientX - r.left < r.width / 2 ? i - 0.5 : i; set($('.stars', s.el).parentNode, html`<div class="label" style="text-align:center">How was the cup?</div>${starsHtml(d.rating)}`); }
      else if (t.dataset.bm) { const [n, v] = t.dataset.bm.split('|'); d.bagMatch[n] = d.bagMatch[n] === v ? null : v; draw(); }
      else if (t.dataset.tn) { const n = t.dataset.tn; d.tasted = d.tasted.includes(n) ? d.tasted.filter(x => x !== n) : [...d.tasted, n]; pickerSel(); pickerRes(); }
      else if (t.dataset.fam) { ui.fam = ui.fam === t.dataset.fam ? null : t.dataset.fam; pickerRes(); }
      else if (t.dataset.custom) { const n = I().canon(ui.q); if (!d.tasted.includes(n)) d.tasted.push(n); ui.q = ''; $('#nq', s.el).value = ''; pickerSel(); pickerRes(); }
      else if (t.dataset.is) { const id = t.dataset.is; d.issues = d.issues.includes(id) ? d.issues.filter(x => x !== id) : [...d.issues, id]; t.setAttribute('aria-pressed', d.issues.includes(id)); }
      else if (t.dataset.a === 'save') {
        if (!d.rating) { toast('Add a star rating first.'); return; }
        sync(); await A().saveBrew(d); isNew = false; showDx();
      } else if (t.dataset.a === 'edit') { s.renderFooter(footer()); draw(); }
      else if (t.dataset.a === 'del') { if (await B.ui.confirm({ title: 'Delete this cup?', text: 'It will be removed from your journal and insights.', ok: 'Delete' })) { await A().deleteBrew(d.id); s.close(); } }
    });
    s.el.addEventListener('keydown', e => { const st = e.target.closest('.stars'); if (!st || !/Arrow/.test(e.key)) return; e.preventDefault(); d.rating = Math.min(5, Math.max(0.5, (d.rating || 0) + (/Right|Up/.test(e.key) ? 0.5 : -0.5))); set(st.parentNode, html`<div class="label" style="text-align:center">How was the cup?</div>${starsHtml(d.rating)}`); $('.stars', s.el).focus(); });
    s.el.addEventListener('input', e => {
      const t = e.target;
      if (t.id === 'nq') { ui.q = t.value; pickerRes(); }
      else if (t.dataset.attr) { d.attrs[t.dataset.attr] = +t.value; t.style.opacity = 1; $('#ao-' + t.dataset.attr, s.el).textContent = t.value; }
      else if (t.dataset.f) setPath(d, t.dataset.f, t.type === 'number' ? (t.value === '' ? null : +t.value) : t.value);
      else if (t.dataset.time) { const v = C().parseTime(t.value); if (fp) d.timing.steepS = v || 0; d.timing.totalS = v || 0; }
    });
  }

  /* ---------- add / edit bag ---------- */
  const SHOP_FOR = { pourover: 'Pour over', frenchpress: 'French press', aeropress: 'AeroPress', drip: 'Drip machine', espresso: 'Espresso', chemex: 'Chemex' };
  function openBeanForm(bean) {
    const S = A().state, isNew = !bean, kb = KB();
    const d = bean ? clone(bean) : { id: B.db.uid(), createdAt: Date.now(), status: 'active', photoIds: [], varieties: [], bagNotes: [], favourite: false, roastLevel: '', shopGrind: null, openedDate: B.ui.dateStr() };
    let pending = [], removed = [];
    const kind = () => (d.shopGrind ? d.shopGrind.kind : 'none');
    const grinders = S.settings.grinders;
    const chipField = (key, label, list, ph) => html`<div class="field"><span>${label}</span><div class="chips" style="margin-bottom:8px" id="ch-${key}">${(d[key] || []).map(v => html`<button type="button" class="chip on" data-rm="${key}|${v}" aria-label="Remove ${v}">${v} ×</button>`)}</div><input type="text" list="dl-${key}" data-chip="${key}" placeholder="${ph}" autocomplete="off"><datalist id="dl-${key}">${list.map(v => html`<option value="${v}">`)}</datalist></div>`;
    const noteList = [...new Set([...kb.flavours.flatMap(f => f.notes), ...Object.keys(kb.noteAliases || {}).map(k => k[0].toUpperCase() + k.slice(1))])];
    const origin = () => kb.origins[d.country] || {};
    const sgBody = () => {
      const k = kind(), sg = d.shopGrind || {};
      if (k === 'numeric') return html`<div class="grid2"><label class="field"><span>Setting</span><input type="number" inputmode="decimal" data-sg="value" value="${sg.value == null ? '' : sg.value}"></label><label class="field"><span>Grinder</span><select data-sg="grinder">${grinders.map(g => html`<option ${g.name === (sg.grinder || 'Café grinder') ? raw('selected') : ''}>${g.name}</option>`)}</select></label></div>`;
      if (k === 'descriptor') return html`<label class="field"><span>Grind</span><select data-sg="value">${kb.grindDescriptors.map(g => html`<option value="${g.id}" ${g.id === sg.value ? raw('selected') : ''}>${g.label} (${g.like})</option>`)}</select></label>`;
      if (k === 'shop') return html`<label class="field"><span>Ground for</span><select data-sg="value">${Object.keys(kb.shopGrinds).map(m => html`<option value="${m}" ${m === sg.value ? raw('selected') : ''}>${SHOP_FOR[m] || m}</option>`)}</select></label>`;
      return html`<p class="note-line">Whole bean, or you will note the grind on each cup.</p>`;
    };
    const form = () => html`
      <div class="field"><span>Photos</span><div class="thumbs" id="thumbs"></div>
        <div class="row wrap" style="margin-top:10px"><button type="button" class="btn sm" data-a="cam">${icon('camera')} Take photo</button><button type="button" class="btn sm" data-a="gal">${icon('image')} From gallery</button></div>
        <input type="file" id="f-cam" accept="image/*" capture="environment" hidden><input type="file" id="f-gal" accept="image/*" multiple hidden></div>
      <div class="field"><span>Roaster</span><input type="text" list="dl-roasters" data-f="roaster" value="${d.roaster || ''}" autocomplete="off"><datalist id="dl-roasters">${S.settings.roasters.map(r => html`<option value="${r.name}">`)}</datalist>
        <div class="chips scroll" style="margin-top:8px" aria-label="Your roasters">${S.settings.roasters.map(r => html`<button type="button" class="chip" data-roaster="${r.name}" title="${r.city}">${r.name}</button>`)}</div></div>
      <label class="field"><span>Coffee name</span><input type="text" data-f="name" value="${d.name || ''}" placeholder="Ethiopia Guji (washed)"></label>
      <div class="grid2"><label class="field"><span>Country</span><input type="text" list="dl-country" data-f="country" value="${d.country || ''}"><datalist id="dl-country">${Object.keys(kb.origins).map(c => html`<option value="${c}">`)}</datalist></label>
        <label class="field"><span>Region</span><input type="text" list="dl-region" data-f="region" value="${d.region || ''}"><datalist id="dl-region">${(origin().subregions || []).map(c => html`<option value="${c}">`)}</datalist></label></div>
      <div class="grid2"><label class="field"><span>Producer</span><input type="text" data-f="producer" value="${d.producer || ''}"></label><label class="field"><span>Farm or washing station</span><input type="text" data-f="station" value="${d.station || ''}"></label></div>
      ${chipField('varieties', 'Varieties', Object.keys(kb.varieties), 'Add a variety')}
      <div class="grid2"><label class="field"><span>Process</span><select data-f="process"><option value="">Not sure</option>${Object.keys(kb.processes).map(p => html`<option ${p === d.process ? raw('selected') : ''}>${p}</option>`)}${d.process && !kb.processes[d.process] ? html`<option selected>${d.process}</option>` : ''}</select></label>
        <label class="field"><span>Altitude (m)</span><input type="number" inputmode="numeric" data-f="altitudeM" value="${d.altitudeM || ''}"></label></div>
      <div class="grid2"><label class="field"><span>Roast level</span><select data-f="roastLevel"><option value="">Not sure</option>${Object.entries(kb.roastLevels).map(([k, v]) => html`<option value="${k}" ${k === d.roastLevel ? raw('selected') : ''}>${v.label}</option>`)}</select></label>
        <label class="field"><span>Roast date</span><input type="date" data-f="roastDate" value="${d.roastDate || ''}"></label></div>
      <label class="field"><span>Opened</span><input type="date" data-f="openedDate" value="${d.openedDate || ''}"></label>
      ${chipField('bagNotes', 'Notes on the bag', noteList, 'Add a note, like peach')}
      <div class="grid3"><label class="field"><span>Weight g</span><input type="number" inputmode="numeric" data-f="weightG" value="${d.weightG || ''}"></label><label class="field"><span>Price</span><input type="number" inputmode="decimal" data-f="price" value="${d.price || ''}"></label><label class="field"><span>Bought at</span><input type="text" data-f="boughtFrom" value="${d.boughtFrom || ''}"></label></div>
      <div class="field"><span>How the café ground it</span><div class="seg" role="group" aria-label="Grind record">${[['none', 'Whole'], ['numeric', 'Setting'], ['descriptor', 'Describe'], ['shop', 'Ground for']].map(([k, l]) => html`<button type="button" data-sgk="${k}" aria-pressed="${String(kind() === k)}">${l}</button>`)}</div><div id="sg" style="margin-top:12px">${sgBody()}</div></div>
      <label class="field"><span>Notes</span><textarea data-f="notes">${d.notes || ''}</textarea></label>`;
    function thumbs() {
      const e = $('#thumbs', s.el);
      set(e, html`${d.photoIds.filter(id => !removed.includes(id)).map(id => html`<div class="thumb" data-photo="${id}" data-kind="thumb"><button type="button" data-rmp="${id}" aria-label="Remove photo">×</button></div>`)}${pending.map((p, i) => html`<div class="thumb" style="background-image:url(${p.url})"><button type="button" data-rmn="${i}" aria-label="Remove photo">×</button></div>`)}`);
      B.ui.lazy(e, s.scope);
    }
    const s = sheet({ title: isNew ? 'Add a bag' : 'Edit bag', full: true, body: form(), footer: html`<button class="btn primary" data-a="save">Save bag</button>`, onClose: () => A().refresh() });
    thumbs();
    const addChip = (key, val) => { val = key === 'bagNotes' ? I().canon(val) : val.trim(); if (!val || d[key].includes(val)) return; d[key].push(val); drawChips(key); };
    const drawChips = key => set($('#ch-' + key, s.el), (d[key] || []).map(v => html`<button type="button" class="chip on" data-rm="${key}|${v}" aria-label="Remove ${v}">${v} ×</button>`));

    s.el.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.a === 'cam') $('#f-cam', s.el).click(); else if (t.dataset.a === 'gal') $('#f-gal', s.el).click();
      else if (t.dataset.roaster) { d.roaster = t.dataset.roaster; $('[data-f=roaster]', s.el).value = d.roaster; }
      else if (t.dataset.rm) { const [k, v] = t.dataset.rm.split('|'); d[k] = d[k].filter(x => x !== v); drawChips(k); }
      else if (t.dataset.rmp) { removed.push(t.dataset.rmp); thumbs(); }
      else if (t.dataset.rmn) { const p = pending.splice(+t.dataset.rmn, 1)[0]; URL.revokeObjectURL(p.url); thumbs(); }
      else if (t.dataset.sgk) {
        const k = t.dataset.sgk;
        d.shopGrind = k === 'none' ? null : { kind: k, value: k === 'descriptor' ? kb.grindDescriptors[2].id : k === 'shop' ? 'pourover' : '', grinder: 'Café grinder' };
        $$('[data-sgk]', s.el).forEach(b => b.setAttribute('aria-pressed', b === t)); set($('#sg', s.el), sgBody());
      } else if (t.dataset.a === 'save') {
        if (!(d.name || '').trim()) { toast('Give the coffee a name first.'); return; }
        ['altitudeM', 'weightG', 'price'].forEach(k => { d[k] = num(d[k]); });
        if (d.shopGrind && d.shopGrind.kind === 'numeric') d.shopGrind.value = num(d.shopGrind.value);
        d.updatedAt = Date.now(); d.roaster = (d.roaster || '').trim();
        await A().saveBean(d, pending.map(p => p.rec), removed);
        pending.forEach(p => URL.revokeObjectURL(p.url)); pending = [];
        toast('Saved.'); s.close();
      }
    });
    s.el.addEventListener('change', async e => {
      const t = e.target;
      if (t.type === 'file') {
        for (const f of t.files) { try { const rec = await B.db.makePhoto(f, d.id); const url = URL.createObjectURL(rec.thumb); s.scope.urls.push(url); pending.push({ rec, url }); } catch (err) { toast('That photo could not be read.'); } }
        t.value = ''; thumbs();
      } else if (t.dataset.chip) { t.value.split(',').forEach(v => addChip(t.dataset.chip, v)); t.value = ''; }
      else if (t.dataset.f === 'country') { set($('#dl-region', s.el), html`${(origin().subregions || []).map(c => html`<option value="${c}">`)}`); }
    });
    s.el.addEventListener('keydown', e => { if (e.target.dataset.chip && (e.key === 'Enter' || e.key === ',')) { e.preventDefault(); e.target.value.split(',').forEach(v => addChip(e.target.dataset.chip, v)); e.target.value = ''; } });
    s.el.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.f) d[t.dataset.f] = t.value;
      else if (t.dataset.sg) { d.shopGrind[t.dataset.sg] = t.value; }
    });
  }

  B.rate = { openTimer, openRate, openBeanForm, starsHtml };
})();
