/* Bloom: guided timer, rating sheet with extraction-map diagnosis, and the add/edit bag sheet. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, icon, set, esc, $, $$, sheet, toast, haptic } = B.ui;
  const C = () => B.calc, I = () => B.insights, A = () => B.app, KB = () => window.KB, U = B.ui;
  const clone = o => JSON.parse(JSON.stringify(o));
  const setPath = (o, path, v) => { const k = path.split('.'); const last = k.pop(); k.reduce((a, x) => (a[x] = a[x] || {}), o)[last] = v; };
  const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);
  const SND = () => B.sound || { play() {}, hold() {} };
  const mLabel = m => KB().methods[m].label;
  /* typed or pasted notes: a separator (+ , ; & / and, a line break) closes a note. While typing one character at a time the last fragment stays in the box;
     a paste, a fill or a trailing separator commits everything. Returns null when there is nothing to split. */
  function noteFeed(v, e) {
    if (!C().hasNoteSep(v)) return null;
    const typing = e && e.inputType === 'insertText' && e.data && e.data.length === 1, ends = /(?:[+,;&\/\r\n]\s*|\s+and\s+)$/i.test(v), parts = C().splitNotes(v);
    return !typing || ends ? { add: parts, rest: '' } : { add: parts.slice(0, -1), rest: parts[parts.length - 1] || '' };
  }

  /* ---------- score: five tactile dots, half steps by tapping the left half ---------- */
  function scoreHtml(v) {
    return html`<div class="score" id="r-score"><div class="cups" role="slider" tabindex="0" aria-label="Rating" aria-valuemin="0.5" aria-valuemax="5" aria-valuenow="${v || 0}" aria-valuetext="${v ? v + ' out of 5' : 'No rating yet'}">${[1, 2, 3, 4, 5].map(i => html`<span data-star="${i}" aria-hidden="true" class="${v >= i ? 'full' : v >= i - 0.5 ? 'half' : ''}"><i></i></span>`)}</div><span class="doto sc">${v ? v : '0'}</span></div>`;
  }

  /* ---------- timer: always the dark palette ---------- */
  function openTimer(plan) {
    const { bean, steps } = plan, tgt = C().targetTotal(plan.method), end = Math.round((tgt[0] + tgt[1]) / 2);
    const miles = steps.filter(s => s.lap);
    let running = false, started = false, base = 0, t0 = 0, laps = [], wake = null, last = -1, timer = null, discard = false, lit = -1;
    const clock = () => performance.now();
    const elapsed = () => (running ? base + (clock() - t0) / 1000 : base);
    const prev = i => (i > 0 ? steps[i - 1].toG || 0 : 0);
    const bound = new Set(steps.filter(s => s.atS > 0 && s.atS < end).map(s => Math.round(s.atS / end * 60) % 60));
    const dots = Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * 2 * Math.PI - Math.PI / 2, red = bound.has(i); return `<circle class="${red ? 'bd' : 'd'}" data-i="${i}" cx="${(150 + 138 * Math.cos(a)).toFixed(1)}" cy="${(150 + 138 * Math.sin(a)).toFixed(1)}" r="${red ? 5 : 3.2}"/>`; }).join('');

    const s = sheet({ title: 'Brew timer', full: true, cls: 'timer-sheet dk', keep: () => started && !discard, onClose: () => { clearInterval(timer); releaseWake(); SND().hold('timer', false); },
      body: html`<div class="timer">
        <div class="lbl t-eye">${bean ? bean.name : 'House recipe'} · ${mLabel(plan.method)} · ${plan.doseG} G → ${plan.waterG} G</div>
        <div class="tring"><svg viewBox="0 0 300 300" aria-hidden="true">${raw(dots)}</svg>
          <div class="tclock"><span id="t-clock" class="doto" role="timer" aria-live="off">0:00</span><span class="lbl">${plan.method === 'frenchpress' ? 'Steep' : 'Target'} ${C().fmtTime(tgt[0])} to ${C().fmtTime(tgt[1])}</span></div></div>
        <div class="tnow"><div class="lbl" id="t-now"></div><div class="tbig" id="t-goal" aria-live="polite"></div><div class="lbl tnext" id="t-next"></div></div>
        <div class="tbtns" id="t-btns"></div>
        <div class="trow2"><button class="tbtn" data-a="manual">Log without timer</button><button class="tbtn danger" data-a="discard" data-quiet>Discard</button></div>
      </div>` });

    function wakeOn() { try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; }).catch(() => {}); } catch (e) { /* ignore */ } }
    function releaseWake() { try { wake && wake.release(); } catch (e) { /* ignore */ } wake = null; }
    const stepIdx = e => steps.reduce((a, st, i) => (st.atS <= e ? i : a), 0);
    function buttons() {
      const done = laps.length >= miles.length;
      set($('#t-btns', s.el), !started ? html`<span class="tside"></span><button class="lapbtn" data-a="start" aria-label="Start the timer"><span>START</span></button><span class="tside"></span>`
        : html`<button class="tside tctl" data-a="pause" aria-label="${running ? 'Pause' : 'Resume'}">${icon(running ? 'pause' : 'play')}<span class="lbl">${running ? 'Pause' : 'Resume'}</span></button>
          <button class="lapbtn" data-a="lap" ${done ? raw('disabled') : ''} aria-label="${done ? 'All laps recorded' : 'Lap: ' + miles[laps.length].lap}"><span>${done ? 'DONE' : 'LAP'}</span></button>
          <button class="tside tctl ${done ? 'hot' : ''}" data-a="finish" data-quiet aria-label="Finish">${icon('stop')}<span class="lbl">Finish</span></button>`);
    }
    function paint() {
      const e = elapsed(), i = stepIdx(e), st = steps[i], nx = steps[i + 1];
      $('#t-clock', s.el).textContent = C().fmtTime(e);
      const n = Math.min(60, Math.floor(e / end * 60));
      if (n !== lit) { lit = n; $$('circle[data-i]', s.el).forEach(c => c.classList.toggle('on', +c.dataset.i < n)); }
      if (!started) { $('#t-now', s.el).textContent = 'Ready'; set($('#t-goal', s.el), html`${steps[0].label} to <span class="doto red">${steps[0].toG}</span> g`); $('#t-next', s.el).textContent = 'Tap start when the water meets the coffee.'; return; }
      $('#t-now', s.el).textContent = st.label;
      set($('#t-goal', s.el), st.toG != null && st.toG > prev(i) ? html`Pour to <span class="doto red">${st.toG}</span> g` : html`${st.note}`);
      $('#t-next', s.el).textContent = nx ? 'Next: ' + nx.label.toLowerCase() + ' at ' + C().fmtTime(nx.atS) + (nx.toG && nx.toG > st.toG ? ' to ' + nx.toG + ' g' : '') : 'Aim to finish by ' + C().fmtTime(tgt[1]);
      if (i !== last) { if (last >= 0) { haptic(30); SND().play('chime'); } last = i; }
    }
    function finish() {
      const e = Math.round(elapsed()); running = false; started = false; clearInterval(timer); SND().hold('timer', false); SND().play('finish');
      const find = l => (laps.find(x => x.label === l) || {}).atS;
      const timing = { bloomWaterG: plan.method === 'pourover' ? (plan.bloomG != null ? plan.bloomG : C().bloomWater(plan.doseG, plan.waterG, { method: 'pourover', mult: plan.pourOpts && plan.pourOpts.bloomMult })) : 0, bloomS: plan.method === 'pourover' ? (find('Bloom ended') || 0) : 0, laps,
        totalS: laps.length ? laps[laps.length - 1].atS : e, steepS: plan.method === 'frenchpress' ? (find('Plunged') || e) : 0 };
      if (plan.method === 'frenchpress') timing.totalS = timing.steepS;
      s.close();
      /* the timed brew is saved as pending straight away, so closing the follow-up never loses it */
      const brew = Object.assign({}, plan.draft, { timing, at: Date.now(), pending: true });
      const saved = A().saveBrew(brew).then(() => true, () => { toast('Could not save that brew. Storage may be full.'); return false; });
      setTimeout(() => saved.then(() => openQuick(brew)), 220);
    }
    s.el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'start') { started = running = true; t0 = clock(); base = 0; wakeOn(); SND().hold('timer', true); if (plan.method === 'pourover') SND().play('bloom'); timer = setInterval(paint, 200); buttons(); paint(); haptic(40); }
      else if (a === 'pause') { if (running) { base = elapsed(); running = false; releaseWake(); SND().hold('timer', false); } else { t0 = clock(); running = true; wakeOn(); SND().hold('timer', true); } buttons(); }
      else if (a === 'lap') { laps.push({ label: miles[laps.length].lap, atS: Math.round(elapsed()) }); haptic(30); buttons(); }
      else if (a === 'finish') finish();
      else if (a === 'discard') { discard = true; running = false; clearInterval(timer); s.close(); if (started) toast('Brew discarded. Nothing was saved.'); }
      else if (a === 'manual') {
        discard = true; s.close();
        const brew = Object.assign({}, plan.draft, { at: Date.now(), pending: true });
        A().saveBrew(brew).then(() => setTimeout(() => A().rate(brew, true), 220), () => toast('Could not save that brew. Storage may be full.'));
      }
    });
    buttons(); paint();
    return s;
  }

  /* ---------- extraction map: a simplified brew control chart ---------- */
  function extractionMap(dx, brew, prevPt) {
    const pt = I().mapPoint(brew, dx), S = 300, x0 = 40, y0 = 14, P = 244, cx = x0 + P / 2, cy = y0 + P / 2, h = P / 2;
    const X = v => cx + v * h, Y = v => cy - v * h;
    let g = '';
    for (let i = 0; i <= 15; i++) for (let j = 0; j <= 15; j++) g += `<circle class="gd" cx="${x0 + i * P / 15}" cy="${y0 + j * P / 15}" r="1"/>`;
    g += `<rect class="ideal" x="${X(-0.3)}" y="${Y(0.3)}" width="${0.6 * h}" height="${0.6 * h}" rx="2"/><text class="t" x="${cx}" y="${Y(0.3) - 5}" text-anchor="middle">IDEAL</text>`;
    g += `<line class="ax" x1="${x0}" x2="${x0 + P}" y1="${cy}" y2="${cy}"/><line class="ax" x1="${cx}" x2="${cx}" y1="${y0}" y2="${y0 + P}"/>`;
    if (prevPt) {
      const a = [X(prevPt.x), Y(prevPt.y)], b = [X(pt.x), Y(pt.y)], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      /* a thin arrow from the edge of the ring to just short of the dot; none when they all but coincide */
      if (len > 20) {
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, p = (v, w) => (b[0] - ux * v - uy * w).toFixed(1) + ' ' + (b[1] - uy * v + ux * w).toFixed(1);
        g += `<path class="arrow" d="M${(a[0] + ux * 6).toFixed(1)} ${(a[1] + uy * 6).toFixed(1)}L${p(10, 0)}M${p(16, 4)}L${p(10, 0)}L${p(16, -4)}"/>`;
      }
      /* a ring wide enough to show round the dot when both cups land in the same place */
      g += `<circle class="prev" cx="${a[0]}" cy="${a[1]}" r="${len < 10 ? 11 : 5}"/>`;
    }
    if (pt.uneven) g += Array.from({ length: 14 }, (_, k) => { const t = k / 14 * 2 * Math.PI; return `<circle class="jit" cx="${(X(pt.x) + 15 * Math.cos(t)).toFixed(1)}" cy="${(Y(pt.y) + 15 * Math.sin(t)).toFixed(1)}" r="1.6"/>`; }).join('');
    g += `<circle class="xdot" cx="${X(pt.x)}" cy="${Y(pt.y)}" r="7"/>`;
    g += `<text class="t" x="${x0}" y="${S - 8}" text-anchor="start">UNDER</text><text class="t" x="${cx}" y="${S - 8}" text-anchor="middle">EXTRACTION</text><text class="t" x="${x0 + P}" y="${S - 8}" text-anchor="end">OVER</text>`;
    g += `<text class="t" transform="translate(14 ${y0 + P}) rotate(-90)" text-anchor="start">WEAK</text><text class="t" transform="translate(14 ${cy}) rotate(-90)" text-anchor="middle">STRENGTH</text><text class="t" transform="translate(14 ${y0}) rotate(-90)" text-anchor="end">STRONG</text>`;
    const where = (pt.x < -0.3 ? 'on the under-extracted side' : pt.x > 0.3 ? 'on the over-extracted side' : 'near the middle for extraction') + ' and ' + (pt.y < -0.3 ? 'on the weak side' : pt.y > 0.3 ? 'on the strong side' : 'near the middle for strength');
    return html`<div class="inv xframe"><svg class="xmap" viewBox="0 0 ${S} ${S}" role="img" aria-label="Extraction map. Your cup sits ${where}.${prevPt ? ' The ring is your previous cup of this bag.' : ''}">${raw(g)}</svg></div>`;
  }

  /* ---------- times: typing digits auto-formats to m:ss (315 -> 3:15, 45 -> 0:45) ---------- */
  const digitsToTime = v => { const d = String(v || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 4); if (!d) return ''; return d.length <= 2 ? '0:' + d.padStart(2, '0') : d.slice(0, -2) + ':' + d.slice(-2); };
  const timeToS = t => { const m = /^(\d+):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  function totalChips(method) {
    const [lo, hi] = C().targetTotal(method), mid = (lo + hi) / 2, step = Math.max(15, Math.round((hi - lo) / 4 / 15) * 15);
    return [-2, -1, 0, 1, 2].map(k => Math.round((mid + k * step) / 15) * 15);
  }
  const SKIP_LAPS = ['Bloom ended', 'Drawdown done', 'Plunged', 'Poured', 'Pressed'];

  /* ---------- drafts: whatever is typed into a rating sheet is kept until it is saved, keyed by cup, through close, tap outside and reload ---------- */
  const DRAFT_KEYS = ['rating', 'bagMatch', 'issues', 'tasted', 'attrs', 'comment', 'timing', 'grind', 'doseG', 'waterG', 'tempC', 'jar', 'tastedCool'];
  const drafts = () => B.db.ls.get('rdraft', {}) || {};
  const dropDraft = id => { const m = drafts(); if (m[id]) { delete m[id]; B.db.ls.set('rdraft', m); } };
  /* returns { keep, done } for one sheet. d is the sheet's working copy; it is filled from a saved draft here. */
  function draftFor(d) {
    const id = d.id, rec = () => A().state.brews.find(b => b.id === id);
    const base = (rec() || d).updatedAt || 0, saved = drafts()[id];
    const snap = () => JSON.stringify(DRAFT_KEYS.map(k => d[k]));
    const start = snap(); let off = false;
    /* a draft older than a saved change (made on another device, say) is not put back */
    if (saved && saved.data && (base <= saved.base || (rec() || d).pending)) DRAFT_KEYS.forEach(k => { if (saved.data[k] !== undefined) d[k] = saved.data[k]; });
    const restored = snap() !== start;
    return {
      restored,
      keep() {
        if (off) return;
        const m = drafts();
        if (!m[id] && snap() === start) return;
        const data = {}; DRAFT_KEYS.forEach(k => { data[k] = d[k]; });
        m[id] = { base, at: Date.now(), data };
        Object.keys(m).sort((a, b) => m[b].at - m[a].at).slice(20).forEach(k => delete m[k]);
        B.db.ls.set('rdraft', m);
      },
      done() { off = true; dropDraft(id); },
      again() { off = false; }
    };
  }
  /* Call AFTER the sheet's own handlers are attached: listeners run in order, so the draft is written with the value just set. It is also written when the page
     is hidden or unloaded. Returns a function that writes once more and lets go of the page listeners (for the sheet's onClose). */
  function watch(el, draft) {
    ['click', 'input', 'change', 'keydown', 'detent'].forEach(k => el.addEventListener(k, () => draft.keep()));
    const flush = () => draft.keep();
    window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', flush);
    return () => { flush(); window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', flush); };
  }

  /* ---------- just about right: three one-tap rows, optional. Stored as jar: { strength, acidity, bitterness } with -1 too little, 0 just right, 1 too much ---------- */
  const JAR = [['strength', 'Strength', 'Too weak', 'Too strong'], ['acidity', 'Acidity', 'Too flat', 'Too sharp'], ['bitterness', 'Bitterness', 'Too little', 'Too bitter']];
  const jarRows = d => html`${JAR.map(([k, label, lo, hi]) => html`<div class="jarrow"><span class="lbl" aria-hidden="true">${label}</span><div class="tri" role="group" aria-label="${label}">${[[-1, lo], [0, 'Just right'], [1, hi]].map(([v, t]) => html`<button type="button" data-jar="${k}|${v}" aria-pressed="${String((d.jar || {})[k] === v)}">${t}</button>`)}</div></div>`)}`;
  /* a second tap on the chosen answer clears it */
  const setJar = (d, s, el) => { const [k, v] = s.split('|'), j = Object.assign({}, d.jar); if (j[k] === +v) delete j[k]; else j[k] = +v; if (Object.keys(j).length) d.jar = j; else delete d.jar; $$('[data-jar^="' + k + '|"]', el).forEach(b => b.setAttribute('aria-pressed', String((d.jar || {})[k] === +b.dataset.jar.split('|')[1]))); };
  /* open or closed is remembered; a cup that already has answers always shows them */
  const jarOpen = d => !!(d.jar || B.db.ls.get('jaropen', false));

  /* ---------- rating sheet ---------- */
  function openRate(brew, isNew, opts) {
    const S = A().state, bean = S.beans.find(b => b.id === brew.beanId) || { name: 'House recipe', bagNotes: [] };
    const d = clone(brew); d.attrs = d.attrs || {}; d.tasted = d.tasted || []; d.bagMatch = d.bagMatch || {}; d.issues = d.issues || []; d.timing = d.timing || {}; d.grind = d.grind || {};
    const ui = { fam: null, q: '' }, fp = d.method === 'frenchpress';
    d.timing.laps = d.timing.laps || [];
    const draft = opts && opts.dx ? null : draftFor(d);
    const totalNow = () => (fp ? d.timing.steepS || d.timing.totalS : d.timing.totalS) || 0;
    const lapList = C().recipe(d.method, d.doseG || 15, d.waterG || 250, d.pourPlan).filter(s => s.lap && !SKIP_LAPS.includes(s.lap));
    const OLD_LAP = { 'Pour 2 done': ['First pour done', 'Pour done'], 'Pour 3 done': ['Second pour done'] };
    d.timing.laps.forEach(x => { const now = lapList.find(l => (OLD_LAP[l.lap] || []).includes(x.label)); if (now) x.label = now.lap; });
    const lapNow = l => (d.timing.laps.find(x => x.label === l.lap) || {}).atS || 0;
    const fromTimer = d.timing.laps.length > 0;
    const fams = []; KB().flavours.forEach(f => { let e = fams.find(x => x.family === f.family); if (!e) fams.push(e = { family: f.family, subs: [] }); e.subs.push(f); });
    const allNotes = [...new Set([...KB().flavours.flatMap(f => f.notes), ...Object.keys(KB().noteAliases || {})])];
    const attrNames = [['acidity', 'Acidity'], ['sweetness', 'Sweetness'], ['body', 'Body'], ['bitterness', 'Bitterness'], ['clarity', 'Clarity'], ['finish', 'Finish']];
    const groups = [['taste', 'Taste'], ['flow', 'Flow'], ['strength', 'Strength']];
    const grinders = S.settings.grinders;
    const noteChip = n => html`<button type="button" class="chip f" data-tn="${n}" aria-pressed="${String(d.tasted.includes(n))}"><i class="${U.pat(U.notePat(n))}"></i>${n}</button>`;
    const bmRows = () => html`${bean.bagNotes.map(n => html`<div class="bmrow"><span class="bmn"><i class="${U.pat(U.notePat(n))}"></i>${n}</span><div class="tri" role="group" aria-label="${n}">${['found', 'faint', 'missed'].map(v => html`<button type="button" class="${v}" data-bm="${n}|${v}" aria-pressed="${String(d.bagMatch[n] === v)}">${v[0].toUpperCase() + v.slice(1)}</button>`)}</div></div>`)}`;

    const form = () => html`
      <p class="lbl rhead">${bean.name} · ${mLabel(d.method)} · ${d.doseG} G → ${d.waterG} G</p>
      <section class="rsec times" id="r-times"><div class="lbl">TIMES FROM YOUR SCALE${fromTimer ? html` <span class="tag">FROM THE TIMER</span>` : ''}</div>
        <div class="trow"><label class="tlab" for="t-total">${fp ? 'Steep finished' : d.method === 'aeropress' ? 'Press done' : 'Drawdown finished'}</label>
          <input id="t-total" class="tinput" type="text" inputmode="numeric" autocomplete="off" placeholder="0:00" data-time="1" aria-label="${fp ? 'Steep time' : 'Total time'} in minutes and seconds" value="${totalNow() ? C().fmtTime(totalNow()) : ''}"></div>
        <div class="chips" id="t-chips" role="group" aria-label="Quick total times">${totalChips(d.method).map(v => html`<button type="button" class="chip" data-tt="${v}" aria-pressed="${String(totalNow() === v)}">${C().fmtTime(v)}</button>`)}</div>
        ${d.method === 'pourover' ? html`<div class="trow bl"><span class="tlab">Bloom length</span><span class="data" id="t-bloom-v">${d.timing.bloomS ? d.timing.bloomS + ' s' : ''}</span></div>
          <div class="chips" id="b-chips" role="group" aria-label="Bloom length">${[30, 40, 45, 60].map(v => html`<button type="button" class="chip" data-bs="${v}" aria-pressed="${String(+d.timing.bloomS === v)}">${v} s</button>`)}<input class="custom" type="number" inputmode="numeric" placeholder="Other" aria-label="Custom bloom seconds" data-f="timing.bloomS" value="${d.timing.bloomS && ![30, 40, 45, 60].includes(+d.timing.bloomS) ? d.timing.bloomS : ''}"></div>
          <div class="chips qbloom" role="group" aria-label="How the bloom went">${bloomFxChips(d)}</div>` : ''}
        ${lapList.length ? html`<details class="disc" id="t-laps" ${lapList.some(l => lapNow(l)) ? raw('open') : ''}><summary><span class="lbl">ADD POUR TIMES</span>${icon('down')}</summary>${lapList.map((l, i) => html`<div class="trow"><label class="tlab" for="t-lap${i}">${l.lap.replace(/ done$/, '')} finished</label><input id="t-lap${i}" class="tinput sm" type="text" inputmode="numeric" autocomplete="off" placeholder="0:00" data-lap="${l.lap}" value="${lapNow(l) ? C().fmtTime(lapNow(l)) : ''}"></div>`)}</details>` : ''}</section>
      <section class="rsec"><div class="lbl">HOW MUCH YOU LIKED IT</div>${scoreHtml(d.rating)}</section>
      <details class="disc" id="r-jar" ${jarOpen(d) ? raw('open') : ''}><summary><span class="lbl">HOW WAS IT, EXACTLY?</span>${icon('down')}</summary><div class="jar">${jarRows(d)}</div></details>
      ${bean.bagNotes && bean.bagNotes.length ? html`<section class="rsec"><div class="lbl">BAG NOTES</div><div id="r-bm">${bmRows()}</div></section>` : ''}
      <section class="rsec"><div class="lbl">WHAT YOU TASTED</div><div id="np-sel" class="chips"></div>
        <input type="search" id="nq" class="search" placeholder="SEARCH NOTES OR ADD YOUR OWN" aria-label="Search tasting notes" value="${ui.q}" autocomplete="off">
        <div id="np-res"></div></section>
      <section class="rsec"><div class="lbl">THE CUP</div>${attrNames.map(([k, l]) => html`<div class="arow"><span class="lbl">${l}</span>${U.detent({ key: 'at-' + k, n: 5, index: d.attrs[k] ? d.attrs[k] - 1 : null, aria: l + ', 1 to 5' })}<span class="data" id="ao-${k}">${d.attrs[k] || '-'}</span></div>`)}<div class="chips coolrow"><button type="button" class="chip" data-cool="1" aria-pressed="${String(!!d.tastedCool)}">Tasted as it cooled</button></div></section>
      <section class="rsec"><div class="lbl">ANYTHING OFF?</div>${groups.map(([g, l]) => html`<div class="lbl sub">${l}</div><div class="chips">${KB().issues.filter(x => x.group === g && !(d.method === 'pourover' && BLOOM_FX.includes(x.id))).map(x => html`<button type="button" class="chip bad" data-is="${x.id}" aria-pressed="${String(d.issues.includes(x.id))}">${x.label}</button>`)}</div>`)}</section>
      <details class="disc" id="r-details"><summary><span class="lbl">BREW DETAILS</span>${icon('down')}</summary>
        <div class="grid3"><label class="field"><span>Coffee g</span><input type="number" inputmode="decimal" step="0.1" data-f="doseG" value="${d.doseG}"></label>
          <label class="field"><span>Water g</span><input type="number" inputmode="decimal" data-f="waterG" value="${d.waterG}"></label>
          <label class="field"><span>Temp °C</span><input type="number" inputmode="numeric" data-f="tempC" value="${d.tempC || ''}"></label></div>
        ${bean.shopGrind ? html`<p class="note-line">Ground at the café, as noted on the bag. Change it only if this cup was different.</p>` : ''}
        <div class="grid2"><label class="field"><span>Grinder</span><select data-f="grind.grinder"><option value="" ${d.grind.grinder ? '' : raw('selected')}>Not sure</option>${grinders.map(g => html`<option ${g.name === d.grind.grinder ? raw('selected') : ''}>${g.name}</option>`)}</select></label>
          <label class="field"><span>Setting</span><input type="number" inputmode="decimal" data-f="grind.setting" value="${d.grind.setting == null ? '' : d.grind.setting}"></label></div>
        <label class="field"><span>Or describe the grind</span><input type="text" list="dl-grind" data-f="grind.descriptor" placeholder="medium-fine, for pour over" value="${d.grind.descriptor || ''}"><datalist id="dl-grind">${KB().grindDescriptors.map(g => html`<option value="${g.label}">`)}${Object.keys(KB().methods).map(m => html`<option value="for ${mLabel(m).toLowerCase()}">`)}</datalist></label>
        <label class="field"><span>Comment</span><textarea data-f="comment" placeholder="Anything worth remembering">${d.comment || ''}</textarea></label></details>`;

    function pickerSel() { const e = $('#np-sel', s.el); if (e) set(e, d.tasted.length ? d.tasted.map(n => html`<button type="button" class="chip f" data-tn="${n}" aria-pressed="true" aria-label="Remove ${n}"><i class="${U.pat(U.notePat(n))}"></i>${n} ×</button>`) : html`<span class="small muted">Nothing added yet.</span>`); }
    function pickerRes() {
      const e = $('#np-res', s.el); if (!e) return; const q = ui.q.trim().toLowerCase();
      if (q) {
        const hits = [...new Set(allNotes.filter(n => n.toLowerCase().includes(q)).map(I().canon))].slice(0, 14);
        set(e, html`<div class="chips top">${hits.map(n => noteChip(n))}${hits.some(h => h.toLowerCase() === q) ? '' : html`<button type="button" class="chip" data-custom="1">Add “${ui.q.trim()}”</button>`}</div>`);
      } else {
        const open = fams.find(f => f.family === ui.fam);
        set(e, html`<div class="famgrid">${fams.map(f => html`<button type="button" class="fam ${U.pat(U.famPat(f.family))}" data-fam="${f.family}" aria-pressed="${String(ui.fam === f.family)}"><span class="plate">${f.family}</span></button>`)}</div>
          ${open ? html`<div class="notepanel">${open.subs.map(sb => html`<div class="lbl sub">${sb.sub}</div><div class="chips">${sb.notes.map(n => noteChip(n))}</div>`)}</div>` : ''}`);
      }
    }
    const paintScore = () => { const el = $('#r-score', s.el); el.outerHTML = scoreHtml(d.rating).s; };
    const addTasted = list => list.forEach(n => { if (!d.tasted.some(x => x.toLowerCase() === n.toLowerCase())) d.tasted.push(n); });

    function sync() { // clean the draft into a saved brew
      let fixed = false;
      const keep = (v, lo, hi) => { if (v == null) return v; const c = Math.min(hi, Math.max(lo, v)); if (c !== v) fixed = true; return c; };
      d.doseG = keep(num(d.doseG), 1, 100) || 0; d.waterG = keep(num(d.waterG), 20, 2000) || 0; d.tempC = keep(num(d.tempC), 50, 100);
      if (d.timing.totalS) d.timing.totalS = keep(d.timing.totalS, 0, 3600);
      if (fixed) toast('Some numbers were out of range and were corrected.');
      d.ratio = d.doseG ? Math.round(d.waterG / d.doseG * 10) / 10 : d.ratio;
      const g = d.grind; g.setting = num(g.setting); g.descriptor = (g.descriptor || '').trim();
      const ng = C().normGrind(g, grinders); g.index = ng.index != null ? ng.index : g.index != null ? g.index : null;
      g.source = !g.grinder || C().isCafe(C().grinderByName(g.grinder, grinders)) ? 'shop' : 'home';
      d.bagMatch = Object.fromEntries(Object.entries(d.bagMatch).filter(([n, v]) => v && (bean.bagNotes || []).includes(n)));
      d.timing.bloomS = d.method === 'pourover' ? num(d.timing.bloomS) || 0 : 0;
      d.updatedAt = Date.now(); if (d.pending) d.pending = false;
      if (!d.at) d.at = Date.now();
    }
    const setTitle = t => { const h = $('header h2', s.el); if (h) h.textContent = t; s.el.setAttribute('aria-label', t); };
    /* the after-rating answer, and nothing else: verdict, chart, the one thing Bloom does next time. The working sits behind Why. */
    let why = null;
    function showDx() {
      const dx = I().diagnose(d, bean, { grinders }), bn = dx.bagNotes;
      const prevB = S.brews.filter(b => b.beanId === d.beanId && b.id !== d.id && b.rating != null && !b.pending && b.at < d.at).sort((a, b) => b.at - a.at)[0];
      const prevPt = prevB ? I().mapPoint(prevB, I().diagnose(prevB, bean, { grinders })) : null;
      const flags = k => !!(B.db.ls.get(k, {}) || {})[bean.id];
      const nt = I().nextTime(bean, d.method, S.brews, S.settings, d.waterG, d.brewer, { std: flags('stdrecipe'), tryOne: flags('tryone') });
      const text = nt ? nt.text : dx.nextTime[0], reason = nt ? nt.reason : '', signal = (dx.roast || [])[0];
      why = () => {
        const ad = nt && nt.ad, outcome = nt && nt.profile.outcomeText;
        const also = ad ? ad.changes.filter(c => c.role === 'advice').map(c => c.say).concat(ad.drawdown ? [ad.drawdown.text + '.'] : [], ad.nextBagNote ? [ad.nextBagNote] : []) : dx.nextTime.slice(1);
        const rest = (dx.roast || []).slice(1);
        const more = also.filter(t => !reason.includes(t));
        A().openWhy(ad, html`<section class="whyr"><h3>This cup</h3><p class="prose-p">${dx.headline}</p>${dx.reasons.length ? html`<ul class="tight">${dx.reasons.map(r => html`<li>${r}</li>`)}</ul>` : ''}</section>
          ${ad && ad.evidence ? html`<p class="data basis">${ad.evidence}</p>` : ''}${outcome ? html`<p class="outcome">${outcome}</p>` : ''}
          ${more.length ? html`<div class="lbl sub">ALSO WORTH KNOWING</div><ul class="tight">${more.map(t => html`<li>${t}</li>`)}</ul>` : ''}
          ${rest.length ? html`<ul class="tight roastsig">${rest.map(r => html`<li>${r.line}</li>`)}</ul>` : ''}
          ${bn ? html`<div class="lbl sub">THE BAG VS YOUR CUP</div><div class="chips">${bn.found.map(n => html`<span class="chip f on static"><i class="${U.pat(U.notePat(n))}"></i>${n} · found</span>`)}${bn.faint.map(n => html`<span class="chip f static faintc"><i class="${U.pat(U.notePat(n))}"></i>${n} · faint</span>`)}${bn.missed.map(n => html`<span class="chip f static missc"><i class="${U.pat(U.notePat(n))}"></i>${n} · missed</span>`)}</div><p class="prose-p">${bn.text}</p>` : ''}
          <p class="small muted legend-l">The chart is a simplified brew control chart. Left is under-extracted, right is over-extracted, up is stronger. The dot is this cup${prevPt ? ', the ring is your previous cup of this bag' : ''}.</p>
          <p class="small muted">Saved to your journal. A guide, not a verdict: your taste gets the last word.</p>`);
      };
      s.render(html`<div class="dxv">
        <div class="verdict ${dx.verdict}">${dx.verdictLabel}</div><p class="headline">${dx.short}</p>
        ${extractionMap(dx, d, prevPt)}
        <div class="one"><span class="lbl">NEXT TIME</span><p>${text}</p>${reason ? html`<p class="onewhy">${reason}</p>` : ''}</div>
        ${signal ? html`<p class="roastsig">${signal.line}</p>` : ''}
        <button type="button" class="tbtn whybtn" data-a="why">Why?</button></div>`);
      setTitle('How it went');
      s.body.scrollTop = 0;
      s.renderFooter(html`<button class="btn" data-a="edit">Edit cup</button><button class="btn primary" data-close>Done</button>`);
    }
    const footer = () => html`${isNew ? '' : html`<button class="btn danger" data-a="del" data-quiet>${icon('trash')} Delete</button>`}<button class="btn primary" data-a="save" data-quiet>Save and diagnose</button>`;

    /* closing keeps a pending cup pending (and stops the follow-up opening by itself again) */
    let dr = draft, unwatch = null;
    const s = sheet({ title: isNew ? 'Rate this cup' : 'Edit cup', full: true, body: html``, footer: html``, onClose: () => { if (unwatch) unwatch(); A().dismissPending(d.id); A().refresh(); } });
    if (dr && dr.restored) toast('Your unsaved notes are back.');
    const draw = () => { s.render(form()); pickerSel(); pickerRes(); const j = $('#r-jar', s.el); if (j) j.addEventListener('toggle', () => B.db.ls.set('jaropen', j.open)); };
    if (opts && opts.dx) { sync(); showDx(); } else { s.renderFooter(footer()); draw(); }

    s.el.addEventListener('click', async e => {
      const t = e.target.closest('button, [data-star]'); if (!t) return;
      if (t.dataset.star) { const r = t.getBoundingClientRect(), i = +t.dataset.star; d.rating = e.clientX - r.left < r.width / 2 ? i - 0.5 : i; haptic(6); paintScore(); SND().play('score', d.rating); }
      else if (t.dataset.bm) { const [n, v] = t.dataset.bm.split('|'); d.bagMatch[n] = d.bagMatch[n] === v ? null : v; set($('#r-bm', s.el), bmRows()); }
      else if (t.dataset.jar) { setJar(d, t.dataset.jar, s.el); haptic(6); }
      else if (t.dataset.cool) { if (d.tastedCool) delete d.tastedCool; else d.tastedCool = true; t.setAttribute('aria-pressed', String(!!d.tastedCool)); haptic(6); }
      else if (t.dataset.tn) { const n = t.dataset.tn; d.tasted = d.tasted.includes(n) ? d.tasted.filter(x => x !== n) : [...d.tasted, n]; pickerSel(); pickerRes(); }
      else if (t.dataset.fam) { ui.fam = ui.fam === t.dataset.fam ? null : t.dataset.fam; pickerRes(); }
      else if (t.dataset.custom) { addTasted(I().parseNotes(ui.q)); ui.q = ''; $('#nq', s.el).value = ''; pickerSel(); pickerRes(); }
      else if (t.dataset.tt) { const v = +t.dataset.tt; setTotal(v); $('#t-total', s.el).value = C().fmtTime(v); haptic(6); }
      else if (t.dataset.bs) { d.timing.bloomS = +t.dataset.bs; const c = $('#b-chips .custom', s.el); if (c) c.value = ''; bloomChips(); haptic(6); }
      else if (t.dataset.is) { const id = t.dataset.is; d.issues = d.issues.includes(id) ? d.issues.filter(x => x !== id) : [...d.issues, id]; t.setAttribute('aria-pressed', d.issues.includes(id)); }
      else if (t.dataset.a === 'save') {
        if (!d.rating) { toast('Give the cup a score first.'); return; }
        sync(); try { await A().saveBrew(d); } catch (err) { toast('Could not save. Storage may be full.'); return; } if (dr) dr.done(); await A().afterRate(d); SND().play('cup'); isNew = false; showDx();
      } else if (t.dataset.a === 'why') { if (why) why(); }
      else if (t.dataset.a === 'edit') { setTitle('Edit cup'); s.renderFooter(footer()); draw(); dr = draftFor(d); }
      else if (t.dataset.a === 'del') { if (dr) { dr.done(); dr = null; } await A().deleteBrewUndo(d.id); s.close(); }
    });
    s.el.addEventListener('keydown', e => {
      const st = e.target.closest('.cups'); if (!st || !/Arrow/.test(e.key)) return; e.preventDefault();
      d.rating = Math.min(5, Math.max(0.5, (d.rating || 0) + (/Right|Up/.test(e.key) ? 0.5 : -0.5))); paintScore(); $('.cups', s.el).focus();
    });
    function setTotal(v) { d.timing.totalS = v; if (fp) d.timing.steepS = v; $$('#t-chips [data-tt]', s.el).forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.tt === v))); }
    function bloomChips() { const v = +d.timing.bloomS || 0; $$('#b-chips [data-bs]', s.el).forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.bs === v))); const o = $('#t-bloom-v', s.el); if (o) o.textContent = v ? v + ' s' : ''; }
    s.el.addEventListener('detent', e => { const k = e.detail.key.replace('at-', ''); d.attrs[k] = e.detail.index + 1; const o = $('#ao-' + k, s.el); if (o) o.textContent = d.attrs[k]; });
    s.el.addEventListener('input', e => {
      const t = e.target;
      if (t.id === 'nq') {
        const f = noteFeed(t.value, e);
        if (f) { addTasted(I().parseNotes(f.add.join('+'))); t.value = f.rest; pickerSel(); }
        ui.q = t.value; pickerRes();
      }
      else if (t.dataset.f) { setPath(d, t.dataset.f, t.type === 'number' ? (t.value === '' ? null : +t.value) : t.value); if (t.dataset.f === 'timing.bloomS') bloomChips(); }
      else if (t.dataset.time) { t.value = digitsToTime(t.value); const v = timeToS(t.value) || 0; setTotal(v); }
      else if (t.dataset.lap) {
        t.value = digitsToTime(t.value); const v = timeToS(t.value) || 0, l = d.timing.laps.filter(x => x.label !== t.dataset.lap);
        if (v) l.push({ label: t.dataset.lap, atS: v });
        d.timing.laps = l.sort((x, y) => x.atS - y.atS);
      } else if (t.dataset.f === 'timing.bloomS') { bloomChips(); }
    });
    unwatch = watch(s.el, { keep: () => { if (dr) dr.keep(); } });
  }

  /* ---------- quick follow-up: the few questions after a brew, on one screen ---------- */
  const QUICK_ISSUES = ['sour', 'bitter', 'weak', 'strong', 'clogged'];
  /* what the bloom did, as three chips beside the time: they feed the next cup's bloom (grams and wait) */
  const BLOOM_FX = ['gassy', 'flat-bloom', 'dry-clumps'];
  const bloomFxChips = (d, cls) => BLOOM_FX.map(id => KB().issues.find(x => x.id === id)).filter(Boolean).map(x => html`<button type="button" class="chip bad ${cls || ''}" data-is="${x.id}" aria-pressed="${String(d.issues.includes(x.id))}">${x.label}</button>`);
  const hmq = at => { const t = new Date(at); return t.getHours() + ':' + String(t.getMinutes()).padStart(2, '0'); };
  function openQuick(brew) {
    const S = A().state, bean = S.beans.find(b => b.id === brew.beanId) || { name: brew.beanName || 'House recipe', bagNotes: [] };
    const d = clone(brew); d.bagMatch = d.bagMatch || {}; d.issues = d.issues || []; d.timing = d.timing || {}; d.timing.laps = d.timing.laps || []; d.comment = d.comment || '';
    const draft = draftFor(d);
    const fp = d.method === 'frenchpress', notes = bean.bagNotes || [];
    let more = false, handled = false;
    /* the groups under score and time: each opens if you left it open last time, or if this cup already has an answer in it */
    const qopen = B.db.ls.get('qopen', {}) || {};
    const bloomN = () => d.issues.filter(x => BLOOM_FX.includes(x)).length, issueN = () => d.issues.filter(x => !(d.method === 'pourover' && BLOOM_FX.includes(x))).length;
    const counts = { bloom: bloomN, notes: () => Object.values(d.bagMatch).filter(Boolean).length, off: issueN, jar: () => Object.keys(d.jar || {}).length, line: () => (d.comment.trim() ? 1 : 0) };
    /* one line on each closed row: what was answered, else what is inside */
    const names = ids => ids.map(id => (KB().issues.find(x => x.id === id) || { label: id }).label).join(', ');
    const said = {
      bloom: () => (bloomN() ? names(d.issues.filter(x => BLOOM_FX.includes(x))) : 'gas, barely rose, dry'),
      notes: () => { const v = Object.values(d.bagMatch).filter(Boolean); return v.length ? v.filter(x => x === 'found').length + ' of ' + notes.length + ' found' : notes.join(', '); },
      off: () => (issueN() ? names(d.issues.filter(x => !(d.method === 'pourover' && BLOOM_FX.includes(x)))) : 'sour, bitter, weak, strong'),
      jar: () => { const v = JAR.filter(([k]) => (d.jar || {})[k] != null).map(([k, label, lo, hi]) => (d.jar[k] === 0 ? label + ' right' : d.jar[k] > 0 ? hi : lo)); return v.length ? v.join(', ') : 'strength, acidity, bitterness'; },
      line: () => d.comment.trim() || 'a note to yourself'
    };
    const group = (k, label, body, attr) => { const open = counts[k]() > 0 || !!(k === 'jar' ? B.db.ls.get('jaropen', false) : qopen[k]);
      return html`<details class="disc qg" data-qg="${k}" ${open ? raw('open') : ''}><summary ${attr || ''}><span class="lbl">${label}</span><span class="qn" data-qn="${k}">${said[k]()}</span>${icon('down')}</summary>${body}</details>`; };
    const paintCounts = () => $$('[data-qn]', s.el).forEach(e => { e.textContent = said[e.dataset.qn](); });
    /* half scores: say how the first three times, until one has been used */
    const halfSeen = +B.db.ls.get('halfhint', 0) || 0, hint = halfSeen < 3;
    if (hint) B.db.ls.set('halfhint', halfSeen + 1);
    const totalNow = () => (fp ? d.timing.steepS || d.timing.totalS : d.timing.totalS) || 0;
    const bmRows = () => html`${notes.map(n => html`<div class="bmrow"><span class="bmn"><i class="${U.pat(U.notePat(n))}"></i>${n}</span><div class="tri" role="group" aria-label="${n}">${['found', 'faint', 'missed'].map(v => html`<button type="button" class="${v}" data-bm="${n}|${v}" aria-pressed="${String(d.bagMatch[n] === v)}">${v[0].toUpperCase() + v.slice(1)}</button>`)}</div></div>`)}`;
    const issueChips = () => { const all = KB().issues, top = QUICK_ISSUES.map(id => all.find(x => x.id === id)).filter(Boolean), rest = all.filter(x => !QUICK_ISSUES.includes(x.id) && !(d.method === 'pourover' && BLOOM_FX.includes(x.id)));
      return html`${(more ? top.concat(rest) : top).map(x => html`<button type="button" class="chip bad" data-is="${x.id}" aria-pressed="${String(d.issues.includes(x.id))}">${x.label}</button>`)}<button type="button" class="chip" data-more="1" aria-expanded="${String(more)}">${more ? 'Fewer' : 'More'}</button>`; };
    const form = () => html`<p class="lbl rhead qbag">${bean.name}</p><p class="lbl rhead">${hmq(d.at)} · ${mLabel(d.method).toUpperCase()} · ${d.doseG} G → ${d.waterG} G</p>
      <section class="qsec${hint ? ' hinting' : ''}"><div class="lbl qlab"><span>HOW MUCH YOU LIKED IT</span>${hint ? html`<span class="halfhint">left half = ½</span>` : ''}</div>${scoreHtml(d.rating)}</section>
      <section class="qsec"><div class="lbl">TOTAL TIME FROM YOUR SCALE</div>
        <div class="trow"><label class="tlab" for="q-total">${fp ? 'Steep finished' : d.method === 'aeropress' ? 'Press done' : 'Drawdown finished'}</label><input id="q-total" class="tinput" type="text" inputmode="numeric" autocomplete="off" placeholder="0:00" aria-label="Total time in minutes and seconds" value="${totalNow() ? C().fmtTime(totalNow()) : ''}"></div>
        <div class="chips" id="q-chips" role="group" aria-label="Quick total times">${totalChips(d.method).map(v => html`<button type="button" class="chip" data-tt="${v}" aria-pressed="${String(totalNow() === v)}">${C().fmtTime(v)}</button>`)}</div>
        <button type="button" class="qhint" id="q-hint" data-hint="1" hidden></button></section>
      <div class="qgroups">
      ${d.method === 'pourover' ? group('bloom', 'BLOOM', html`<div class="chips qbloom" id="q-bloom" role="group" aria-label="How the bloom went">${bloomFxChips(d)}</div>`) : ''}
      ${notes.length ? group('notes', 'THE BAG’S NOTES', html`<div id="q-bm">${bmRows()}</div>`) : ''}
      ${group('off', 'ANYTHING OFF?', html`<div class="chips" id="q-is">${issueChips()}</div>`)}
      ${group('jar', 'HOW WAS IT, EXACTLY?', html`<div class="jar" id="q-jar">${jarRows(d)}</div>`, raw('data-jartoggle="1"'))}
      ${group('line', 'ONE LINE', html`<label class="field"><span>One line</span><input type="text" id="q-note" maxlength="140" autocomplete="off" placeholder="Anything worth remembering" value="${d.comment}"></label>`)}
      </div>`;
    const foot = html`<button class="btn primary block" data-a="save" data-quiet>Save</button><div class="qrow"><button class="tbtn" data-a="more">More detail</button><button class="tbtn" data-a="idk">I don’t remember</button><button class="tbtn danger" data-a="discard" data-quiet>Discard</button></div>`;
    let unwatch = null;
    const s = sheet({ title: 'How was it?', cls: 'quick', body: form(), footer: foot, onClose: () => { if (unwatch) unwatch(); if (!handled) A().dismissPending(brew.id); A().refresh(); } });
    /* toggle does not bubble: listen on each group, and remember what was left open (the exact rows share the full sheet's setting) */
    $$('[data-qg]', s.el).forEach(g => { let was = g.open; g.addEventListener('toggle', () => {
      if (g.open === was) return; was = g.open; const k = g.dataset.qg;
      if (k === 'jar') B.db.ls.set('jaropen', g.open); else { if (g.open) qopen[k] = 1; else delete qopen[k]; B.db.ls.set('qopen', qopen); }
      if (g.open) g.scrollIntoView({ block: 'nearest' });
    }); });
    const paintScore = () => { $('#r-score', s.el).outerHTML = scoreHtml(d.rating).s; };
    /* a pour over far off its target time offers the matching issue in one tap, never pre-selected */
    const paintHint = () => {
      const h = $('#q-hint', s.el), t = totalNow(), fl = d.method === 'pourover' && t ? I().flowOf({ method: d.method, timing: { totalS: t }, issues: [] }) : 'ok'; if (!h) return;
      const id = fl === 'slow' ? 'clogged' : 'fast-drawdown', on = d.issues.includes(id), name = d.brewer || (d.method === 'pourover' ? 'pour over' : mLabel(d.method));
      h.hidden = fl === 'ok'; if (fl === 'ok') delete h.dataset.is; else h.dataset.is = id; h.setAttribute('aria-pressed', String(on));
      h.textContent = fl === 'ok' ? '' : (fl === 'slow' ? 'Slow for a ' + name + '. ' : 'Fast for a ' + name + '. ') + (on ? (id === 'clogged' ? 'Clogged filter, marked.' : 'Fast drawdown, marked.') : (id === 'clogged' ? 'Clogged filter?' : 'Fast drawdown?'));
    };
    const tidy = () => { d.bagMatch = Object.fromEntries(Object.entries(d.bagMatch).filter(([n, v]) => v && notes.includes(n))); d.updatedAt = Date.now(); if (!d.at) d.at = Date.now(); };
    const setTotal = v => { d.timing.totalS = v; if (fp) d.timing.steepS = v; $$('#q-chips [data-tt]', s.el).forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.tt === v))); };
    const done = fn => { handled = true; s.close(); setTimeout(fn, 240); };
    s.el.addEventListener('click', async e => {
      const t = e.target.closest('button, [data-star]'); if (!t) return;
      if (t.dataset.star) { const r = t.getBoundingClientRect(), i = +t.dataset.star; d.rating = e.clientX - r.left < r.width / 2 ? i - 0.5 : i; if (d.rating % 1) B.db.ls.set('halfhint', 3); haptic(6); paintScore(); SND().play('score', d.rating); }
      else if (t.dataset.bm) { const [n, v] = t.dataset.bm.split('|'); d.bagMatch[n] = d.bagMatch[n] === v ? null : v; set($('#q-bm', s.el), bmRows()); }
      else if (t.dataset.is) { const id = t.dataset.is; d.issues = d.issues.includes(id) ? d.issues.filter(x => x !== id) : [...d.issues, id]; t.setAttribute('aria-pressed', d.issues.includes(id)); if (t.dataset.hint) set($('#q-is', s.el), issueChips()); paintHint(); }
      else if (t.dataset.more) { more = !more; set($('#q-is', s.el), issueChips()); }
      else if (t.dataset.jar) { setJar(d, t.dataset.jar, s.el); haptic(6); }
      else if (t.dataset.tt) { const v = +t.dataset.tt; setTotal(v); $('#q-total', s.el).value = C().fmtTime(v); haptic(6); paintHint(); }
      else if (t.dataset.a === 'save') {
        if (!d.rating) { toast('Give the cup a score first.'); return; }
        tidy(); d.pending = false; try { await A().saveBrew(d); } catch (err) { d.pending = true; toast('Could not save. Storage may be full.'); return; } draft.done(); await A().afterRate(d); SND().play('cup'); done(() => openRate(d, false, { dx: true }));
      } else if (t.dataset.a === 'idk') {
        tidy(); d.pending = false; d.rating = null; await A().saveBrew(d); draft.done(); done(() => toast('Logged without a rating.'));
      } else if (t.dataset.a === 'more') { tidy(); done(() => openRate(d, true)); }
      else if (t.dataset.a === 'discard') { done(() => A().deleteBrewUndo(d.id, 'Brew discarded.')); }
      paintCounts();
    });
    s.el.addEventListener('keydown', e => {
      const st = e.target.closest('.cups'); if (!st || !/Arrow/.test(e.key)) return; e.preventDefault();
      d.rating = Math.min(5, Math.max(0.5, (d.rating || 0) + (/Right|Up/.test(e.key) ? 0.5 : -0.5))); paintScore(); $('.cups', s.el).focus();
    });
    s.el.addEventListener('input', e => {
      const t = e.target;
      if (t.id === 'q-total') { t.value = digitsToTime(t.value); setTotal(timeToS(t.value) || 0); paintHint(); }
      else if (t.id === 'q-note') { d.comment = t.value; paintCounts(); }
    });
    paintHint();
    unwatch = watch(s.el, draft);
    return s;
  }

  /* one quiet line under the style chips: who chose, and if Bloom did, why */
  function styleBy(bean, chosen) {
    if (chosen) return html`<p class="styleby small muted">You chose this</p>`;
    const S = A().state, r = B.calc.styleReason(bean, S.beans);
    return html`<p class="styleby small muted">Suggested: ${B.calc.styleName(r.style, S.settings)} · ${r.reason}</p>`;
  }

  /* ---------- add / edit bag ---------- */
  const SHOP_FOR = { pourover: 'Pour over', frenchpress: 'French press', aeropress: 'AeroPress', drip: 'Drip machine', espresso: 'Espresso', chemex: 'Chemex' };
  function openBeanForm(bean, opts) {
    const S = A().state, isNew = !bean, kb = KB();
    const d = bean ? clone(bean) : { id: B.db.uid(), createdAt: Date.now(), status: 'active', photoIds: [], varieties: [], bagNotes: [], favourite: false, roastLevel: '', shopGrind: null, openedDate: B.ui.dateStr() };
    let pending = [], removed = [];
    const before = bean ? clone(bean) : null;
    /* The style is suggested from what is on a new bag until a chip is tapped. An existing bag keeps what it has; one whose style Bloom set
       follows the suggestion again once the details it rests on are edited. */
    let tapped = false;
    const rests = x => JSON.stringify([x.roaster, x.name, x.country, x.region, x.producer, x.station, x.process, x.roastDate].map(v => v || '')
      .concat([x.varieties || [], x.bagNotes || [], (x.components || []).map(c => [c.country, c.region, c.producer, c.station, c.process, c.varieties].map(v => v || ''))]));
    const follows = () => !tapped && (isNew || !d.style || (d.styleAuto === true && rests(d) !== rests(before)));
    const shown = () => Object.assign({}, d, { blend: mode === 'blend' });
    const suggest = () => B.calc.suggestStyle(shown(), S.beans);
    const styleNow = () => (follows() ? suggest() : B.calc.styleOf(d, S.beans, S.settings));
    const byLine = () => styleBy(shown(), tapped || d.styleAuto === false);
    const styleChips = () => { const cur = styleNow(); return html`${B.calc.styles(S.settings).map(x => html`<button type="button" class="chip" data-style="${x.id}" aria-pressed="${String(x.id === cur)}">${x.name}</button>`)}`; };
    const paintStyle = () => { const e = $('#f-style', s.el); if (e) { set(e, styleChips()); set($('#f-styleby', s.el), byLine()); } };
    const kind = () => (d.shopGrind ? d.shopGrind.kind : 'none');
    const grinders = S.settings.grinders;
    const chipField = (key, label, list, ph) => html`<div class="field"><span>${label}</span><div class="chips" style="margin-bottom:8px" id="ch-${key}">${(d[key] || []).map(v => html`<button type="button" class="chip on" data-rm="${key}|${v}" aria-label="Remove ${v}">${v} ×</button>`)}</div><input type="text" list="dl-${key}" data-chip="${key}" placeholder="${ph}" autocomplete="off"><datalist id="dl-${key}">${list.map(v => html`<option value="${v}">`)}</datalist></div>`;
    const noteList = [...new Set([...kb.flavours.flatMap(f => f.notes), ...Object.keys(kb.noteAliases || {}).map(k => k[0].toUpperCase() + k.slice(1))])];
    const origin = () => kb.origins[d.country] || {};
    /* single origin or blend. Blend components live in d.components; the single-origin fields are kept aside while editing a blend. */
    const C = () => B.calc;
    if (!Array.isArray(d.components)) d.components = [];
    let mode = C().isBlend(d) ? 'blend' : 'single', snap = null;
    const blank = () => ({ country: '', region: '', producer: '', station: '', process: '', varieties: [] });
    const SINGLE_KEYS = ['country', 'region', 'producer', 'station', 'process', 'varieties', 'altitudeM'];
    const regionsOf = c => ((kb.origins[c.country] || {}).subregions || []);
    const compCard = (c, i) => html`<div class="ccard" data-ci="${i}"><div class="chd"><span class="lbl">COMPONENT ${i + 1}</span>${d.components.length > 2 ? html`<button type="button" class="tbtn" data-rmc="${i}" aria-label="Remove component ${i + 1}">Remove</button>` : ''}</div>
        <div class="grid2"><label class="field"><span>Country</span><input type="text" list="dl-country" data-cf="${i}.country" value="${c.country || ''}" autocomplete="off"></label>
          <label class="field"><span>Region</span><input type="text" list="dl-region-${i}" data-cf="${i}.region" value="${c.region || ''}" autocomplete="off"><datalist id="dl-region-${i}">${regionsOf(c).map(r => html`<option value="${r}">`)}</datalist></label></div>
        <div class="grid2"><label class="field"><span>Process</span><select data-cf="${i}.process"><option value="">Not sure</option>${Object.keys(kb.processes).map(p => html`<option ${p === c.process ? raw('selected') : ''}>${p}</option>`)}${c.process && !kb.processes[c.process] ? html`<option selected>${c.process}</option>` : ''}</select></label>
          <label class="field"><span>Share %, optional</span><input type="number" inputmode="numeric" min="0" max="100" data-cf="${i}.share" value="${c.share || ''}"></label></div>
        <details class="disc sm"><summary><span class="lbl">PRODUCER, VARIETIES</span>${icon('down')}</summary><div class="grid2"><label class="field"><span>Producer</span><input type="text" data-cf="${i}.producer" value="${c.producer || ''}"></label><label class="field"><span>Farm or station</span><input type="text" data-cf="${i}.station" value="${c.station || ''}"></label></div>
          <label class="field"><span>Varieties, comma separated</span><input type="text" data-cf="${i}.varieties" value="${(c.varieties || []).join(', ')}"></label></details></div>`;
    const originBlock = () => (mode === 'blend'
      ? html`<datalist id="dl-country">${Object.keys(kb.origins).map(c => html`<option value="${c}">`)}</datalist>${d.components.map(compCard)}${d.components.length < 5 ? html`<button type="button" class="btn sm" data-a="addc">${icon('plus')} Add component</button>` : ''}`
      : html`<div class="grid2"><label class="field"><span>Country</span><input type="text" list="dl-country" data-f="country" value="${d.country || ''}"><datalist id="dl-country">${Object.keys(kb.origins).map(c => html`<option value="${c}">`)}</datalist></label>
        <label class="field"><span>Region</span><input type="text" list="dl-region" data-f="region" value="${d.region || ''}"><datalist id="dl-region">${(origin().subregions || []).map(c => html`<option value="${c}">`)}</datalist></label></div>
      <label class="field"><span>Process</span><select data-f="process"><option value="">Not sure</option>${Object.keys(kb.processes).map(p => html`<option ${p === d.process ? raw('selected') : ''}>${p}</option>`)}${d.process && !kb.processes[d.process] ? html`<option selected>${d.process}</option>` : ''}</select></label>`);
    /* the finer single-origin fields live under More details (blend components carry their own) */
    const originMore = () => (mode === 'blend' ? '' : html`<div class="grid2"><label class="field"><span>Producer</span><input type="text" data-f="producer" value="${d.producer || ''}"></label><label class="field"><span>Farm or washing station</span><input type="text" data-f="station" value="${d.station || ''}"></label></div>
      ${chipField('varieties', 'Varieties', Object.keys(kb.varieties), 'Add a variety')}
      <label class="field"><span>Altitude (m)</span><input type="number" inputmode="numeric" data-f="altitudeM" value="${d.altitudeM || ''}"></label>`);
    const setMode = m => {
      if (m === mode) return;
      if (m === 'blend') {
        snap = {}; SINGLE_KEYS.forEach(k => { snap[k] = d[k]; });
        if (d.components.length < 2) { const first = Object.assign(blank(), { country: d.country || '', region: d.region || '', producer: d.producer || '', station: d.station || '', process: d.process || '', varieties: (d.varieties || []).slice() }); d.components = [first, blank()]; }
      } else {
        const src = snap || d.components[0] || {}; SINGLE_KEYS.forEach(k => { if (src[k] !== undefined) d[k] = src[k]; });
        if (!Array.isArray(d.varieties)) d.varieties = [];
      }
      mode = m; $$('[data-ok]', s.el).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ok === m))); redrawOrigin();
    };
    const redrawOrigin = () => { set($('#origin-block', s.el), originBlock()); set($('#origin-more', s.el), originMore()); };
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
      <div class="field"><span id="rl">Roaster</span><input type="text" aria-labelledby="rl" maxlength="80" list="dl-roasters" data-f="roaster" value="${d.roaster || ''}" autocomplete="off"><datalist id="dl-roasters">${S.settings.roasters.map(r => html`<option value="${r.name}">`)}</datalist>
        <div class="chips scroll" style="margin-top:8px" aria-label="Your roasters">${S.settings.roasters.map(r => html`<button type="button" class="chip" data-roaster="${r.name}" title="${r.city}">${r.name}</button>`)}</div></div>
      <label class="field"><span>Coffee name</span><input type="text" maxlength="120" data-f="name" value="${d.name || ''}" placeholder="Ethiopia Guji (washed)"></label>
      <div class="field"><span>Origin</span><div class="seg ok" role="group" aria-label="Single origin or blend">${[['single', 'Single origin'], ['blend', 'Blend']].map(([k, l]) => html`<button type="button" data-ok="${k}" aria-pressed="${String(mode === k)}">${l}</button>`)}</div></div>
      <div id="origin-block">${originBlock()}</div>
      <div class="grid2"><label class="field"><span>Roast level</span><select data-f="roastLevel"><option value="">Not sure</option>${Object.entries(kb.roastLevels).map(([k, v]) => html`<option value="${k}" ${k === d.roastLevel ? raw('selected') : ''}>${v.label}</option>`)}</select></label>
        <label class="field"><span>Roast date</span><input type="date" data-f="roastDate" value="${d.roastDate || ''}"></label></div>
      ${chipField('bagNotes', 'Notes on the bag', noteList, 'Add a note, like peach')}
      <div class="field"><span>How the café ground it</span><div class="seg" role="group" aria-label="Grind record">${[['none', 'Whole'], ['numeric', 'Setting'], ['descriptor', 'Describe'], ['shop', 'Ground for']].map(([k, l]) => html`<button type="button" data-sgk="${k}" aria-pressed="${String(kind() === k)}">${l}</button>`)}</div><div id="sg" style="margin-top:12px">${sgBody()}</div></div>
      <div class="field"><span>Style</span><div class="chips" id="f-style" role="group" aria-label="Coffee style">${styleChips()}</div><div id="f-styleby">${byLine()}</div><button type="button" class="tbtn whatstyle" data-a="whatstyle">What’s the difference?</button></div>
      <details class="disc" id="f-more" ${opts && opts.more ? raw('open') : ''}><summary><span class="lbl">MORE DETAILS</span>${icon('down')}</summary>
      <div id="origin-more">${originMore()}</div>
      <label class="field"><span>Opened</span><input type="date" data-f="openedDate" value="${d.openedDate || ''}"></label>
      <div class="grid3"><label class="field"><span>Weight g</span><input type="number" inputmode="numeric" data-f="weightG" value="${d.weightG || ''}"></label><label class="field"><span>Price</span><input type="number" inputmode="decimal" data-f="price" value="${d.price || ''}"></label><label class="field"><span>Bought at</span><input type="text" data-f="boughtFrom" value="${d.boughtFrom || ''}"></label></div>
      <label class="field"><span>Next bag note</span><textarea data-f="nextBagNote" rows="2" placeholder="Next bag: ask the café for a V60 grind">${d.nextBagNote || ''}</textarea></label>
      <label class="field"><span>Notes</span><textarea data-f="notes">${d.notes || ''}</textarea></label></details>`;
    /* another tab may have saved this bag since the form opened: apply only what was changed here on top of what is stored now */
    async function mergeBag() {
      const cur = before && await B.db.get('beans', d.id);
      if (!cur) return Object.assign({}, d, { photoIds: d.photoIds.slice() });
      const norm = v => JSON.stringify(v === '' || v === undefined ? null : v), out = Object.assign({}, cur);
      new Set([...Object.keys(d), ...Object.keys(before)]).forEach(k => { if (k !== 'photoIds' && norm(d[k]) !== norm(before[k])) { if (d[k] === undefined) delete out[k]; else out[k] = d[k]; } });
      out.photoIds = (cur.photoIds || []).slice();
      return out;
    }
    function thumbs() {
      const e = $('#thumbs', s.el);
      set(e, html`${d.photoIds.filter(id => !removed.includes(id)).map(id => html`<div class="thumb pat p0" data-photo="${id}" data-kind="thumb"><button type="button" data-rmp="${id}" aria-label="Remove photo">×</button></div>`)}${pending.map((p, i) => html`<div class="thumb pat p0 has-photo" style="--m:url(${p.url})"><button type="button" data-rmn="${i}" aria-label="Remove photo">×</button></div>`)}`);
      B.ui.lazy(e, s.scope);
    }
    const s = sheet({ title: isNew ? 'Add a bag' : 'Edit bag', full: true, body: form(), footer: html`<button class="btn primary" data-a="save">Save bag</button>`, onClose: () => A().refresh() });
    thumbs();
    /* notes split on + , ; & / and line breaks into separate chips, de-duplicated ignoring case, keeping the owner's wording */
    const addChip = (key, val) => {
      const list = key === 'bagNotes' ? I().parseNotes(val) : [val.trim()];
      list.forEach(v => { if (v && !d[key].some(x => x.toLowerCase() === v.toLowerCase())) d[key].push(v); });
      drawChips(key);
    };
    const drawChips = key => { set($('#ch-' + key, s.el), html`${(d[key] || []).map(v => html`<button type="button" class="chip on" data-rm="${key}|${v}" aria-label="Remove ${v}">${v} ×</button>`)}`); paintStyle(); };

    s.el.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.ok) { setMode(t.dataset.ok); return; }
      if (t.dataset.rmc) { d.components.splice(+t.dataset.rmc, 1); redrawOrigin(); return; }
      if (t.dataset.a === 'addc') { if (d.components.length < 5) { d.components.push(blank()); redrawOrigin(); } return; }
      if (t.dataset.a === 'cam') $('#f-cam', s.el).click(); else if (t.dataset.a === 'gal') $('#f-gal', s.el).click();
      else if (t.dataset.a === 'whatstyle') B.reads.openSheet();
      else if (t.dataset.style) { d.style = t.dataset.style; tapped = true; paintStyle(); }
      else if (t.dataset.roaster) { d.roaster = t.dataset.roaster; $('[data-f=roaster]', s.el).value = d.roaster; paintStyle(); }
      else if (t.dataset.rm) { const [k, v] = t.dataset.rm.split('|'); d[k] = d[k].filter(x => x !== v); drawChips(k); }
      else if (t.dataset.rmp) { removed.push(t.dataset.rmp); thumbs(); }
      else if (t.dataset.rmn) { const p = pending.splice(+t.dataset.rmn, 1)[0]; URL.revokeObjectURL(p.url); thumbs(); }
      else if (t.dataset.sgk) {
        const k = t.dataset.sgk;
        d.shopGrind = k === 'none' ? null : { kind: k, value: k === 'descriptor' ? kb.grindDescriptors[2].id : k === 'shop' ? 'pourover' : '', grinder: 'Café grinder' };
        $$('[data-sgk]', s.el).forEach(b => b.setAttribute('aria-pressed', b === t)); set($('#sg', s.el), sgBody());
      } else if (t.dataset.a === 'save') {
        if (!(d.name || '').trim()) { toast('Give the coffee a name first.'); return; }
        if (d.roastDate && d.roastDate > B.ui.dateStr()) { toast('The roast date is in the future. Check it.'); return; }
        if (num(d.weightG) < 0 || num(d.price) < 0) { toast('Weight and price cannot be below zero.'); return; }
        if (mode === 'blend') {
          const cs = d.components.map(c => ({ country: (c.country || '').trim(), region: (c.region || '').trim(), producer: (c.producer || '').trim(), station: (c.station || '').trim(), process: c.process || '', varieties: (c.varieties || []).slice(), share: num(c.share) > 0 ? num(c.share) : null }));
          if (cs.length < 2 || cs.some(c => !c.country)) { toast('A blend needs a country for each component.'); return; }
          cs.forEach(c => { if (c.share == null) delete c.share; });
          const uniq = a => [...new Set(a.filter(Boolean))], procs = uniq(cs.map(c => c.process));
          d.blend = true; d.components = cs;
          d.country = uniq(cs.map(c => c.country)).join(' + '); d.region = uniq(cs.map(c => c.region)).join(' + ');
          d.process = procs.length === 1 && cs.every(c => c.process) ? procs[0] : ''; d.varieties = uniq(cs.flatMap(c => c.varieties));
          d.producer = ''; d.station = ''; d.altitudeM = null;
        } else { delete d.blend; delete d.components; }
        ['altitudeM', 'weightG', 'price'].forEach(k => { d[k] = num(d[k]); });
        if (d.shopGrind && d.shopGrind.kind === 'numeric') d.shopGrind.value = num(d.shopGrind.value);
        d.updatedAt = Date.now(); d.roaster = (d.roaster || '').trim();
        /* a bag still waiting for the re-check keeps no mark, so it stays on that list */
        if (tapped) d.styleAuto = false; else if (follows()) { d.style = suggest(); d.styleAuto = true; }
        d.nextBagNote = (d.nextBagNote || '').trim(); if (!d.nextBagNote) { delete d.nextBagNote; delete d.nextBagAuto; } else if (bean && d.nextBagNote !== (bean.nextBagNote || '')) delete d.nextBagAuto;
        delete d.sample; /* a bag you have edited is yours: it syncs and outlives Remove sample data */
        try { await A().saveBean(await mergeBag(), pending.map(p => p.rec), removed); }
        catch (err) { toast('Could not save. Storage may be full. Free some space or remove the photo.'); return; }
        pending.forEach(p => URL.revokeObjectURL(p.url)); pending = [];
        if (isNew) A().onBagAdded(d.id);
        toast('Saved.'); s.close();
      }
    });
    s.el.addEventListener('change', async e => {
      const t = e.target;
      if (t.type === 'file') {
        for (const f of t.files) { try { const rec = await B.db.makePhoto(f, d.id); const url = URL.createObjectURL(rec.dither); s.scope.urls.push(url); pending.push({ rec, url }); } catch (err) { toast('That photo could not be read.'); } }
        t.value = ''; thumbs();
      } else if (t.dataset.chip) { (t.dataset.chip === 'bagNotes' ? [t.value] : t.value.split(',')).forEach(v => addChip(t.dataset.chip, v)); t.value = ''; }
      else if (t.dataset.cf && /\.country$/.test(t.dataset.cf)) { const i = +t.dataset.cf.split('.')[0]; set($('#dl-region-' + i, s.el), html`${regionsOf(d.components[i]).map(r => html`<option value="${r}">`)}`); }
      else if (t.dataset.f === 'country') { set($('#dl-region', s.el), html`${(origin().subregions || []).map(c => html`<option value="${c}">`)}`); }
    });
    s.el.addEventListener('keydown', e => { if (e.target.dataset.chip && (e.key === 'Enter' || e.key === ',')) { e.preventDefault(); (e.target.dataset.chip === 'bagNotes' ? [e.target.value] : e.target.value.split(',')).forEach(v => addChip(e.target.dataset.chip, v)); e.target.value = ''; } });
    s.el.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.chip === 'bagNotes') { const f = noteFeed(t.value, e); if (f) { f.add.forEach(v => addChip('bagNotes', v)); t.value = f.rest; } }
      else if (t.dataset.f) d[t.dataset.f] = t.value;
      else if (t.dataset.cf) { const [i, k] = t.dataset.cf.split('.'), c = d.components[+i]; if (c) c[k] = k === 'varieties' ? t.value.split(',').map(x => x.trim()).filter(Boolean) : t.value; }
      else if (t.dataset.sg) { d.shopGrind[t.dataset.sg] = t.value; }
      paintStyle();
    });
  }

  B.rate = { openTimer, openRate, openQuick, openBeanForm, scoreHtml, styleBy };
})();
