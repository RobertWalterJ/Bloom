/* Bloom maths: ratios, dose, recipes, grind normalisation and suggestions. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const KB = () => window.KB;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

  /* the knowledge base file is fixed, so its one unclear label is made clear here at load: "Dry clumps" is what the bloom failing to cover the bed looks like */
  try { const di = KB() && KB().issues && KB().issues.find(i => i.id === 'dry-clumps'); if (di) di.label = 'Bloom didn\'t cover the bed';
    const gi = KB() && KB().issues && KB().issues.find(i => i.id === 'gassy'); if (gi) gi.label = 'Lots of gas';
    if (KB() && KB().issues && !KB().issues.some(i => i.id === 'flat-bloom')) KB().issues.push({ id: 'flat-bloom', label: 'Barely bloomed', group: 'flow', direction: 'freshness', causes: ['Coffee is old and has little gas left', 'Roasted a long time ago or stored open', 'Water too cool to wake the bed'], fixes: ['Keep the bloom short, about 30 seconds', 'Use fresher coffee when you can', 'Brew a little hotter to make up for it'] }); } catch (e) { /* ignore */ }

  /* Canadian spelling in what the knowledge base shows (ids are left alone) */
  try { const walk = o => { Object.keys(o || {}).forEach(k => { const v = o[k]; if (k === 'id') return; if (typeof v === 'string') { if (/hanneling/.test(v) && !/^[a-z-]+$/.test(v)) o[k] = v.replace(/([Cc])hanneling/g, '$1hannelling'); else if (v === 'Channeling') o[k] = 'Channelling'; } else if (v && typeof v === 'object') walk(v); }); }; walk(KB()); } catch (e) { /* ignore */ }

  /* KB values may be a number, a "lo to hi" string or a [lo, hi] pair; always give back one number */
  function n(v, fallback) {
    if (typeof v === 'number') return v;
    if (Array.isArray(v)) { const a = v.map(n).filter(Number.isFinite); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : fallback; }
    if (typeof v === 'string') { const m = v.match(/(\d+(?:\.\d+)?)(?!.*\d)/); return m ? parseFloat(m[1]) : fallback; }
    return fallback;
  }
  const fmtTime = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function parseTime(str) {
    if (str == null || str === '') return null;
    const m = String(str).trim().match(/^(\d+)(?::(\d{1,2}))?$/);
    if (!m) return null;
    return m[2] == null ? +m[1] : +m[1] * 60 + +m[2];
  }
  const daysBetween = (dateStr, at) => {
    const p = String(dateStr || '').split('-').map(Number);
    if (p.length < 3 || p.some(isNaN)) return null;
    const a = new Date(p[0], p[1] - 1, p[2]), t = at ? new Date(at) : new Date();
    return Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - a) / 864e5);
  };

  /* ---------- coffee styles ----------
     A bag is specialty, mass market or one of the owner's own styles, so that two kinds of coffee never share one taste profile.
     The split is about how coffee is made and sold, never about who drinks it. Mass market keeps the stored id 'everyday'.
     The suggestion reads the brand and how traceable the bag is, never the price. A tapped style (styleAuto false) is the owner's and is never second-guessed. */
  const MASS = 'everyday';
  const STYLE_BASE = [{ id: 'specialty', name: 'Specialty' }, { id: MASS, name: 'Mass market' }];
  const HOUSE_ROASTERS = /^\s*(the\s+hub\b|hub\b|detour\b|hale\b|ethica\b)/i;
  /* store brands and national brands, matched at the start of the roaster or the coffee name */
  const STORE = "president'?s\\s+choice|pc\\b|no\\s+name\\b|kirkland\\b|compliments\\b|great\\s+value\\b|ikea\\b|loblaws?\\b|no\\s+frills\\b|costco\\b|walmart\\b|metro\\b|selection\\b|sobeys\\b|safeway\\b|irresistibles\\b|our\\s+finest\\b|life\\s+smart\\b";
  const NATIONAL = "tim\\s*horton'?s?|maxwell\\s+house|folgers|nabob|melitta|nescaf|van\\s+houtte|mc\\s*caf|hills\\s+bros|chock\\s+full|chase\\s*(&|and)\\s*sanborn|yuban|starbucks|lavazza|illy\\b|second\\s+cup\\b|seattle'?s\\s+best\\b|dunkin|eight\\s+o'?\\s*clock\\b|caf[eé]\\s+bustelo\\b";
  /* words a roaster might also use for a coffee: in a name they count only when no roaster is given */
  const PLAIN_WORDS = /^\s*(metro|selection|compliments|our\s+finest|great\s+value)\b/i;
  const brandRe = list => new RegExp('^\\s*(' + list + ')', 'i');
  const STORE_RE = brandRe(STORE), NATIONAL_RE = brandRe(NATIONAL);
  function styles(settings) {
    const s = settings || (B.db && B.db.settings.get()) || {};
    return STYLE_BASE.concat((s.styles || []).filter(x => x && x.id && x.name)).slice(0, 6);
  }
  const low = v => String(v || '').trim().toLowerCase().replace(/\u2019/g, '\'');
  function brandOf(bean) {
    const r = low(bean.roaster), name = low(bean.name);
    for (const t of [r, r && PLAIN_WORDS.test(name) ? '' : name]) {
      if (STORE_RE.test(t)) return 'Supermarket brand';
      if (NATIONAL_RE.test(t)) return 'National brand';
    }
    return null;
  }
  /* the details that trace a bag back to where it came from; a country on its own says too little */
  function details(bean) {
    const os = origins(bean), any = k => os.some(o => low(o[k]) !== '');
    return [['region', any('region')], ['producer', any('producer') || any('station')], ['process', any('process')],
      ['varieties', (bean.varieties || []).length > 0 || os.some(o => (o.varieties || []).length > 0)], ['roast date', !!bean.roastDate]].filter(x => x[1]).map(x => x[0]);
  }
  /* two details, or one with tasting notes (many supermarket bags print notes, so notes alone do not count) */
  const traceable = (bean, d = details(bean)) => d.length >= 2 || (d.length === 1 && (bean.bagNotes || []).length > 0);
  const cap = v => v.charAt(0).toUpperCase() + v.slice(1);
  /* the suggested style and, in a few words, why */
  function styleReason(bean, beans) {
    const out = (style, reason) => ({ style, reason });
    if (!bean) return out('specialty', '');
    const r = low(bean.roaster);
    if (HOUSE_ROASTERS.test(r)) return out('specialty', 'Specialty roaster');
    const brand = brandOf(bean);
    if (brand) return out(MASS, brand);
    /* a roaster counts as known from bags that stand on their own details or that the owner placed, never from earlier guesses */
    if (r && (beans || []).filter(b => b.id !== bean.id && b.style === 'specialty' && b.styleAuto !== true && low(b.roaster) === r && (b.styleAuto === false || traceable(b))).length >= 2) return out('specialty', 'Roaster you know');
    const d = details(bean), notes = (bean.bagNotes || []).length > 0;
    if (traceable(bean, d)) { const two = d.length >= 2 ? d.slice(0, 2) : [d[0], 'tasting notes']; return out('specialty', cap(two.join(' and '))); }
    if (d.length) return out(MASS, 'Only a ' + d[0].replace('varieties', 'variety') + ' listed');
    if (notes) return out(MASS, 'Only tasting notes');
    return out(MASS, origins(bean).some(o => low(o.country)) ? 'Only a country' : 'No origin or roast date');
  }
  const suggestStyle = (bean, beans) => styleReason(bean, beans).style;
  const styleOf = (bean, beans, settings) => (!bean ? null : bean.style && styles(settings).some(x => x.id === bean.style) ? bean.style : suggestStyle(bean, beans));
  const styleName = (id, settings) => (styles(settings).find(x => x.id === id) || { name: id || '' }).name;
  /* the name used in front of a noun: "mass-market cups" */
  const styleAdj = (id, settings) => (id === MASS ? 'mass-market' : styleName(id, settings).toLowerCase());

  /* grinders */
  const grinderByName = (name, grinders) => (grinders || []).find(g => g.name === name) || null;
  const clicksToIndex = (g, s) => clamp(1 + 9 * (s - g.min) / (g.max - g.min), 1, 10);
  const indexToClicks = (g, idx) => Math.round(clamp(g.min + (idx - 1) / 9 * (g.max - g.min), g.min, g.max));
  const stepClicks = g => Math.max(1, Math.round((g.max - g.min) / 20));
  const nearestDescriptor = idx => KB().grindDescriptors.reduce((a, d) => (Math.abs(d.index - idx) < Math.abs(a.index - idx) ? d : a));
  const descriptorIndex = v => {
    const s = String(v || '').toLowerCase().trim();
    const d = KB().grindDescriptors.find(x => x.id === s || x.label.toLowerCase() === s);
    return d ? d.index : null;
  };
  function shopKey(text) {
    const s = String(text || '').toLowerCase().replace(/[^a-z]/g, '');
    return Object.keys(KB().shopGrinds).find(k => s.includes(k)) || null;
  }
  /* index (1 to 10) of the grind the shop gave you, or null */
  function shopIndex(sg, grinders) {
    if (!sg) return null;
    if (sg.kind === 'numeric') {
      const g = grinderByName(sg.grinder, grinders) || grinderByName('Café grinder', grinders);
      return g && Number.isFinite(+sg.value) ? clicksToIndex(g, +sg.value) : null;
    }
    if (sg.kind === 'descriptor') return descriptorIndex(sg.value);
    const k = shopKey(sg.value);
    return k ? KB().shopGrinds[k] : null;
  }
  /* any grind object to {index, approx}; approx is true when we had to translate a descriptor or a shop phrase */
  function normGrind(gr, grinders) {
    if (!gr) return { index: null, approx: true };
    if (gr.setting != null && gr.setting !== '') {
      const g = grinderByName(gr.grinder, grinders);
      if (g) return { index: round(clicksToIndex(g, +gr.setting), 1), approx: false };
    }
    const d = descriptorIndex(gr.descriptor);
    if (d != null) return { index: d, approx: true };
    const k = shopKey(gr.descriptor);
    if (k) return { index: KB().shopGrinds[k], approx: true };
    return { index: Number.isFinite(gr.index) ? gr.index : null, approx: true };
  }

  /* ratio, temperature, dose */
  const methodOf = m => KB().methods[m];
  function ratioFor(method, roast, settings) {
    const set = settings && settings.methods && settings.methods[method] && settings.methods[method].ratio;
    const shift = n((KB().roastLevels[roast] || {}).ratioShift, 0);
    return round(clamp(n(set, n(methodOf(method).ratio, 16.7)) + shift, 13, 19), 1);
  }
  function tempFor(method, roast, settings) {
    const r = KB().roastLevels[roast];
    const set = settings && settings.methods && settings.methods[method] && settings.methods[method].tempC;
    const v = set != null && set !== '' && Number.isFinite(+set) ? +set : r ? n(r.tempC, n(methodOf(method).tempC, 94)) : n(methodOf(method).tempC, 94);
    return Math.round(clamp(v, 60, 100));
  }
  const retained = method => (method === 'frenchpress' ? 2.2 : 2.0);

  /* ---------- the bloom: enough water to wet every ground ----------
     Published guidance: Barista Hustle 2 to 3 x the dose (a smaller bloom can reduce filter clogging), Scott Rao 3 x, Cog's V60 about 2.5 x with a swirl.
     So the default is 3 x, rounded to 5 g, never under 2.5 x the dose and never over 20% of the water (but 2.5 x wins for a tiny brew).
     ctx: { method, mult } where mult (2.5 to 4) is a per-bag learned multiple. Steeped methods have no bloom. One function for solve, schedule, recipe, timer and adapt. */
  const BLOOM_MIN = 2.5, BLOOM_DEFAULT = 3, BLOOM_MAX = 4;
  function bloomWater(dose, water, ctx) {
    ctx = ctx || {};
    if (ctx.method && ctx.method !== 'pourover') return 0;
    dose = +dose; water = +water; if (!(dose > 0)) return 0;
    const mult = clamp(+ctx.mult || BLOOM_DEFAULT, BLOOM_MIN, BLOOM_MAX), lo = Math.ceil(dose * BLOOM_MIN - 1e-9), cap = water > 0 ? 0.2 * water : Infinity;
    let g = Math.round(dose * mult / 5) * 5;
    if (g > cap) { const c5 = Math.floor(cap / 5) * 5; g = c5 >= lo ? c5 : Math.floor(cap); }
    return Math.max(g, lo);
  }
  /* how: 'swirl' (default), 'settle' (swirl firmly, then let it settle: lots of gas) or 'stir' (gas and dry pockets together) */
  const bloomText = (g, how) => 'Pour ' + g + ' g, enough to wet every ground. ' + (how === 'settle' ? 'Swirl firmly, then let it settle.' : how === 'stir' ? 'Stir so no dry pockets remain, then let it settle.' : 'Swirl firmly (or stir) so no dry pockets remain.');
  /* the roast-age prior, before any report from the cup: fresh coffee holds CO2 that repels water, so it wants more water, a longer wait and firmer agitation;
     old coffee has little gas and needs a short bloom. Unknown roast date: the plain default. */
  function bloomPrior(bean, at) {
    const d = bean && bean.roastDate ? daysBetween(bean.roastDate, at || Date.now()) : null, base = { mult: BLOOM_DEFAULT, bloomS: 45, how: 'swirl', line: '', days: d, kind: 'default' };
    if (d == null || d < 0) return base;
    if (d < 7) return Object.assign(base, { mult: 3.5, bloomS: 60, how: 'settle', kind: 'fresh', line: 'Very fresh: expect a lively bloom.' });
    if (d > 30) return Object.assign(base, { bloomS: 35, kind: 'old', line: 'Little gas left, so a short bloom is enough.' });
    return base;
  }

  function solve({ method, ml, mode, ratio, bloomMult }) {
    let dose;
    if (mode === 'cup') dose = ml / (ratio - retained(method)); else dose = ml / ratio;
    dose = round(dose, 1);
    // In water mode the water is what was asked for; only the dose is rounded.
    const water = mode === 'cup' ? Math.round(dose * ratio) : Math.round(ml);
    return { doseG: dose, waterG: water, bloomG: bloomWater(dose, water, { method, mult: bloomMult }), ratio };
  }

  /* recipes: steps start at atS; toG is the cumulative scale reading to reach; lap is the milestone recorded on Lap.
     o is an optional pour plan for pour over ({pours: 2 to 4 rows counting the bloom, bloomS, swirl: 'none' | 'gentle' | 'standard'});
     without it the standard bloom plus two pours is used, so older cups and the timer never change. */
  /* one target window, from the knowledge base, for the schedule, the timer, the chips, Insights and the diagnosis */
  const targetTotal = method => ((methodOf(method) || {}).targetTotalS || [150, 210]).map(Number);
  const aimText = () => { const [lo, hi] = targetTotal('pourover'); return 'Aim to be done between ' + fmtTime(lo) + ' and ' + fmtTime(hi) + '.'; };
  function pourSteps(dose, water, o) {
    const n = Math.max(2, Math.min(4, +o.pours || 3)), bs = Math.round(o.bloomS || 45), bloom = bloomWater(dose, water, { method: 'pourover', mult: o.bloomMult }), sw = o.swirl || 'none';
    const out = [{ label: 'Bloom', atS: 0, toG: bloom, note: bloomText(bloom, o.bloomHow), lap: 'Bloom ended' }];
    const k = n - 1, gap = n === 2 ? 0 : 25, cum = n === 2 ? [water] : n === 3 ? [Math.round(water * 0.6), water] : [Math.round(water * 0.4), Math.round(water * 0.7), water];
    let at = bs;
    cum.forEach((g, i) => {
      const dur = k === 1 ? Math.max(60, Math.round(water / 6)) : Math.round((g - (i ? cum[i - 1] : bloom)) / 5);
      out.push({ label: 'Pour ' + (i + 2), atS: at, toG: g, note: (k === 1 ? 'Slow, centred circles, low and gentle, to ' : 'Small, slow circles to ') + g + ' g by ' + fmtTime(at + dur) + '.', lap: 'Pour ' + (i + 2) + ' done' });
      at += Math.max(gap, dur);
    });
    if (sw === 'standard') { out.push({ label: 'Swirl and drain', atS: at, toG: water, note: 'A gentle swirl levels the bed.' }); at += 30; }
    out.push({ label: 'Drawdown', atS: at, toG: null, note: o.endText ? o.endText + '.' : aimText(), lap: 'Drawdown done' });
    return out;
  }
  const customPlan = o => !!(o && ((o.pours && o.pours !== 3) || (o.swirl && o.swirl !== 'standard')));
  function recipe(method, dose, water, o) {
    const bloom = bloomWater(dose, water, { method: 'pourover', mult: o && o.bloomMult }), p1 = Math.max(bloom, Math.round(water * 0.6)), bs = Math.round((o && o.bloomS) || 45);
    if (method === 'frenchpress') return [
      { label: 'Add water', atS: 0, toG: water, note: 'Pour evenly, wet every ground, lid on without plunging.' },
      { label: 'Break crust', atS: 240, toG: water, note: 'Stir gently, then skim the foam and floating grounds.', lap: 'Crust broken' },
      { label: 'Settle', atS: 270, toG: water, note: 'Let it settle until about 9:00 to 12:00. Longer is rounder, shorter is brighter.' },
      { label: 'Plunge', atS: 600, toG: water, note: 'Press only to the top of the liquid. Do not push to the bottom.', lap: 'Plunged' },
      { label: 'Pour off', atS: 630, toG: null, note: 'Decant it all so it stops extracting.', lap: 'Poured' }
    ];
    if (method === 'aeropress') return [
      { label: 'Add water', atS: 0, toG: water, note: 'Pour in 10 seconds, fit the plunger to stop drips.' },
      { label: 'Swirl', atS: 120, toG: water, note: 'A gentle swirl settles the bed.', lap: 'Swirled' },
      { label: 'Press', atS: 150, toG: null, note: 'Take about 30 seconds. Stop at the hiss.', lap: 'Pressed' }
    ];
    // Any plan that changes the pours or the swirl is built by pourSteps, so a removed swirl never comes back in the table or the timer.
    if (method === 'pourover' && customPlan(o)) return pourSteps(dose, water, o);
    return [
      { label: 'Bloom', atS: 0, toG: bloom, note: bloomText(bloom, o && o.bloomHow), lap: 'Bloom ended' },
      { label: 'Swirl and wait', atS: Math.max(10, bs - 15), toG: bloom, note: 'Let the gas escape.' },
      { label: 'Pour 2', atS: bs, toG: p1, note: 'Slow circles, centre outward, to ' + p1 + ' g by ' + fmtTime(bs + 30) + '.', lap: 'Pour 2 done' },
      { label: 'Pour 3', atS: bs + 30, toG: water, note: 'Finish the water by ' + fmtTime(bs + 60) + '.', lap: 'Pour 3 done' },
      { label: 'Swirl and drain', atS: bs + 60, toG: water, note: 'A gentle swirl levels the bed.' },
      { label: 'Drawdown', atS: bs + 105, toG: null, note: aimText(), lap: 'Drawdown done' }
    ];
  }
  /* the schedule as a table for the Brew screen: one row per pour (or step) with the amount added, the running total on the scale and the wait
     until the next row. Built from recipe() so the timer and the table can never disagree. */
  function schedule(method, dose, water, o) {
    const st = recipe(method, dose, water, o);
    if (method === 'pourover') {
      const custom = customPlan(o), p = st.filter(x => x.toG != null && (x.label === 'Bloom' || /^Pour \d$/.test(x.label))).map(x => ({ label: x.label, atS: x.atS, to: x.toG }));
      /* the label after the last pour follows the timer: it names a swirl only when the timer has a final swirl step */
      const swirls = st.some(x => x.label === 'Swirl and drain');
      const rows = p.map((r, i) => ({ label: r.label, atS: r.atS, addG: r.to - (i ? p[i - 1].to : 0), toG: r.to, waitS: p[i + 1] ? p[i + 1].atS - r.atS : null, after: p[i + 1] ? '' : swirls ? 'swirl' : custom ? 'no swirl' : 'swirl' }));
      const [lo, hi] = targetTotal(method);
      return { rows, end: (o && o.endText) || 'Drawdown done by ' + fmtTime(lo) + ' to ' + fmtTime(hi), endS: [lo, hi] };
    }
    const rows = st.map((r, i) => ({ label: r.label, atS: r.atS, addG: i === 0 ? r.toG : null, toG: i === 0 ? r.toG : null, waitS: st[i + 1] ? st[i + 1].atS - r.atS : null, after: '' }));
    const last = st[st.length - 1].atS + (method === 'frenchpress' ? 30 : 30);
    return { rows, end: (method === 'frenchpress' ? 'Poured off by ' : 'Press done by ') + fmtTime(last), endS: [last, last] };
  }

  /* freshness cue from days off roast */
  function freshness(bean, at) {
    const days = daysBetween(bean && bean.roastDate, at);
    if (days == null || days < 0) return null;
    const light = bean.roastLevel === 'light' || bean.roastLevel === 'medium-light';
    const rest = light ? 7 : 4, peak = light ? 42 : 30;
    const cue = days < rest ? 'resting' : days <= peak ? 'peak' : 'fading';
    return { days, cue, text: days + (days === 1 ? ' day' : ' days') + ' off roast' };
  }

  /* "medium-fine to medium", or "setting 5 to 4": one step finer or coarser from a recorded grind, for asking at the café */
  function askStep(gr, dir) {
    if (gr && gr.setting != null && gr.setting !== '') { const to = Math.max(1, Math.min(10, +gr.setting + dir)); return 'setting ' + gr.setting + ' to ' + to; }
    const ds = KB().grindDescriptors.slice().sort((x, y) => x.index - y.index);
    const idx = gr && gr.index != null ? gr.index : 5, i = ds.indexOf(nearestDescriptor(idx)), j = clamp(i + dir, 0, ds.length - 1);
    return ds[i].label.toLowerCase() + ' to ' + ds[j].label.toLowerCase();
  }
  const SHOP_NAME = { pourover: 'pour over', frenchpress: 'French press', aeropress: 'AeroPress', drip: 'drip machine', coldbrew: 'cold brew' };
  const shopName = v => SHOP_NAME[shopKey(v) || String(v).toLowerCase()] || String(v).toLowerCase();
  const shopText = sg => (!sg ? '' : sg.kind === 'numeric' ? 'setting ' + sg.value : sg.kind === 'descriptor' ? String((KB().grindDescriptors.find(d => d.id === sg.value) || { label: sg.value }).label).toLowerCase() : 'for ' + shopName(sg.value));
  const isCafe = g => !g || g.name === 'Café grinder';

  /* grind suggestion for a bean and method. Beans are usually ground at the café, so the grind on the bag is the record
     and the suggestion says what was ground plus what to ask for next bag. A home grinder path remains for later. */
  function suggestGrind({ bean, method, brews, settings }) {
    const grinders = settings.grinders, g = grinderByName(settings.defaultGrinder, grinders) || grinders[0];
    const label = methodOf(method).label.toLowerCase();
    const out = i => ({ index: round(i, 1), clicks: g && !isCafe(g) ? indexToClicks(g, i) : null, grinder: g, descriptor: nearestDescriptor(i).label });
    const past = (brews || []).filter(b => bean && b.beanId === bean.id && b.method === method && b.rating != null && b.grind && b.grind.index != null)
      .sort((a, b) => b.rating - a.rating || b.at - a.at)[0];
    const dx = past ? B.insights.diagnose(past, bean, { grinders }) : null;
    const keep = past && (past.rating >= 4.5 || (past.rating >= 4 && !dx.grindDir));
    const dir = past && !keep ? dx.grindDir : 0;
    const shop = bean && shopIndex(bean.shopGrind, grinders);
    if (shop != null) {
      const gap = shop - n(methodOf(method).grindIndex, 5);
      const warn = Math.abs(gap) > 1.5 ? ' That is ' + (gap > 0 ? 'coarser' : 'finer') + ' than ideal for ' + label + ', so ' + (gap > 0 ? 'give it a little more time.' : 'shorten the contact time.') : '';
      const gr = { setting: bean.shopGrind.kind === 'numeric' ? bean.shopGrind.value : null, index: shop };
      const ask = dir ? 'Next bag, ask for one step ' + (dir > 0 ? 'coarser' : 'finer') + ' (' + askStep(gr, dir) + ').' : past && keep ? 'Next bag, ask for the same grind.' : '';
      return Object.assign(out(shop), { source: 'shop', fixed: true, approx: true, reason: 'Ground at the café: ' + shopText(bean.shopGrind) + '.' + warn, ask });
    }
    if (!isCafe(g) && g) {
      let target, clicks;
      const roast = bean && KB().roastLevels[bean.roastLevel];
      if (past) {
        const pg = grinderByName(past.grind.grinder, grinders), exact = pg && pg.name === g.name && past.grind.setting != null;
        if (exact) { clicks = clamp(+past.grind.setting + dir * stepClicks(g), g.min, g.max); target = clicksToIndex(g, clicks); }
        else target = clamp(past.grind.index + dir * 9 * stepClicks(g) / (g.max - g.min), 1, 10);
        const now = exact ? clicks : indexToClicks(g, target), unit = g.unit === 'clicks' ? ' clicks' : '';
        return Object.assign(out(target), { source: 'home', approx: !exact, clicks: now, reason: 'Last best cup ' + past.rating + '★ at ' + (exact ? past.grind.setting + unit : nearestDescriptor(past.grind.index).label.toLowerCase()) + '; ' + (dir ? dx.grindWhy + ', try ' + now + unit + '.' : 'keep it there.') });
      }
      target = clamp(n(methodOf(method).grindIndex, 5) + n(roast && roast.grindShift, 0), 1, 10);
      return Object.assign(out(target), { source: 'home', approx: true, reason: 'A good start for ' + label + (roast ? ', nudged for a ' + roast.label.toLowerCase() + ' roast.' : '.') });
    }
    /* no grind recorded for this bag: say what to ask for, using the best cups so far when there are some */
    const best = (brews || []).filter(b => b.method === method && b.rating >= 4 && b.grind && b.grind.index != null);
    const idx = best.length >= 2 ? best.reduce((s, b) => s + b.grind.index, 0) / best.length : clamp(n(methodOf(method).grindIndex, 5) + n(roast0(bean), 0), 1, 10);
    const d = nearestDescriptor(idx).label.toLowerCase();
    return Object.assign(out(idx), { source: 'shop', approx: true, reason: bean ? 'No grind recorded for this bag yet.' : 'House recipe, no bag picked.', ask: 'Ask the café for a ' + d + ' ' + label + ' grind' + (best.length >= 2 ? ', which is where your best cups have come from.' : '.') });
  }
  const roast0 = bean => (bean && KB().roastLevels[bean.roastLevel] || {}).grindShift;

  /* the grind record for a brew of this bean: the café's grind on the bag when there is one */
  function beanGrind(bean, settings) {
    const sg = bean && bean.shopGrind, gs = settings.grinders;
    if (sg) {
      const index = shopIndex(sg, gs);
      if (sg.kind === 'numeric') return { grinder: sg.grinder || 'Café grinder', setting: +sg.value, descriptor: '', source: 'shop', index };
      return { grinder: '', setting: null, descriptor: sg.kind === 'descriptor' ? (KB().grindDescriptors.find(d => d.id === sg.value) || { label: sg.value }).label : shopName(sg.value), source: 'shop', index };
    }
    return { grinder: settings.defaultGrinder, setting: null, descriptor: '', source: isCafe(grinderByName(settings.defaultGrinder, gs)) ? 'shop' : 'home', index: null };
  }

  /* ---------- blends: one accessor for every place that reads where a bag comes from ----------
     A single origin reads from the bean's own fields. A blend (bean.blend, bean.components) gives one entry per component, with the share
     normalised to 1 (equal when none is given; a missing share takes the average of the ones given). Top-level bean.country stays a readable
     summary of the blend ("Ethiopia + Honduras") for old code and exports. */
  const BLEND_SPLIT = /\s*[+\/&]\s*/;
  function origins(bean) {
    if (!bean) return [];
    const one = () => [{ country: bean.country || '', region: bean.region || '', producer: bean.producer || '', station: bean.station || '', process: bean.process || '', varieties: (bean.varieties || []).slice(), share: 1 }];
    const cs = bean.blend && Array.isArray(bean.components) ? bean.components.filter(c => c && (c.country || c.region || c.process)) : [];
    if (cs.length < 2) return one();
    const given = cs.map(c => (+c.share > 0 ? +c.share : 0)), have = given.filter(Boolean), avg = have.length ? have.reduce((a, b) => a + b, 0) / have.length : 1;
    const w = given.map(g => g || avg), tot = w.reduce((a, b) => a + b, 0);
    return cs.map((c, i) => ({ country: c.country || '', region: c.region || '', producer: c.producer || '', station: c.station || '', process: c.process || '', varieties: (c.varieties || []).slice(), share: w[i] / tot }));
  }
  const isBlend = bean => !!(bean && bean.blend && origins(bean).length > 1);
  const uniq = a => [...new Set(a.filter(Boolean))];
  /* "Ethiopia + Honduras" for a blend, the country for a single origin */
  const originText = bean => (isBlend(bean) ? uniq(origins(bean).map(o => o.country)).join(' + ') : (bean && bean.country) || '');
  const regionText = bean => (isBlend(bean) ? uniq(origins(bean).map(o => o.region)).join(' + ') : (bean && bean.region) || '');
  /* a legacy bean whose country reads "Ethiopia + Honduras" becomes a blend; null when it is not one */
  function parseBlend(bean, known) {
    if (!bean || bean.blend || bean.components || !/[+\/&]/.test(bean.country || '')) return null;
    const lookup = new Map(Object.keys(known || {}).map(k => [k.toLowerCase(), k]));
    const parts = String(bean.country).split(BLEND_SPLIT).map(x => x.trim()).filter(Boolean), names = parts.map(x => lookup.get(x.toLowerCase()));
    if (parts.length < 2 || names.some(x => !x)) return null;
    const split = v => { const a = String(v || '').split(BLEND_SPLIT).map(x => x.trim()).filter(Boolean); return a.length === parts.length ? a : null; };
    const reg = split(bean.region), pro = split(bean.process), prod = split(bean.producer), sta = split(bean.station), one = bean.process && !pro && !/[+\/&]/.test(bean.process) ? bean.process : '';
    return names.map((country, i) => ({ country, region: reg ? reg[i] : '', producer: prod ? prod[i] : '', station: sta ? sta[i] : '', process: pro ? pro[i] : one, varieties: [] }));
  }

  /* ---------- notes: a typed or pasted string becomes separate notes; the owner's wording maps to a flavour-wheel note ---------- */
  const NOTE_SEP = /\s*(?:[+,;&\/\r\n]+|\s+and\s+)\s*/i;
  const hasNoteSep = t => NOTE_SEP.test(String(t == null ? '' : t));
  /* split on + , ; & / and line breaks, trim, drop empties, de-duplicate ignoring case */
  function splitNotes(text) {
    const seen = new Set(), out = [];
    String(text == null ? '' : text).split(NOTE_SEP).forEach(x => { x = x.replace(/\s+/g, ' ').trim(); const k = x.toLowerCase(); if (!x || seen.has(k)) return; seen.add(k); out.push(x); });
    return out;
  }
  const stemW = w => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/(ch|sh|x|ss|s|o)es$/, '$1').replace(/([^s])s$/, '$1') : w);
  const stem = t => String(t || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(stemW).join(' ');
  /* head nouns that name a whole family when the exact note is not on the wheel ("Macadamia Nuts" is nutty, "Orange Marmalade" is orange) */
  const HEAD = { nut: 'Hazelnut', nutty: 'Hazelnut', marmalade: 'Orange', jam: 'Strawberry', chocolate: 'Milk chocolate', choc: 'Milk chocolate', cocoa: 'Cocoa powder', cacao: 'Cocoa nib', berry: 'Raspberry', fruit: 'Red apple', citrus: 'Orange',
    spice: 'Cinnamon', floral: 'Jasmine', flower: 'Jasmine', tea: 'Black tea', sugar: 'Brown sugar', syrup: 'Maple syrup', candy: 'Caramel', smoke: 'Smoky', wood: 'Cedar', herb: 'Herbal', wine: 'Winey', pie: 'Cinnamon', cake: 'Vanilla', cookie: 'Biscuit', bread: 'Toast', cereal: 'Malt' };
  let nIdx = null;
  function noteIdx() {
    if (nIdx && nIdx.kb === KB()) return nIdx;
    const m = new Map(), canon = new Set();
    KB().flavours.forEach(f => f.notes.forEach(n => { m.set(stem(n), n); canon.add(n); }));
    Object.entries(KB().noteAliases || {}).forEach(([k, v]) => { const c = [...canon].find(x => x.toLowerCase() === String(v).toLowerCase()); if (c) m.set(stem(k), c); });
    nIdx = { kb: KB(), m, canon, keys: [...m.keys()].sort((a, b) => b.length - a.length) };
    return nIdx;
  }
  /* the flavour-wheel note a label stands for, or null: exact or alias, then a wheel note inside the label ("Milk Chocolate with sea salt"),
     then the head noun ("Orange Marmalade" is Orange, "Macadamia Nuts" is a nut). Unknown labels stay custom. */
  function noteCanon(label) {
    const ix = noteIdx(), s = stem(label); if (!s) return null;
    if (ix.m.has(s)) return ix.m.get(s);
    const pad = ' ' + s + ' ', k = ix.keys.find(key => pad.includes(' ' + key + ' ')); if (k) return ix.m.get(k);
    const toks = s.split(' ');
    for (let i = toks.length - 1; i >= 0; i--) { const h = HEAD[toks[i]]; if (h && ix.canon.has(h)) return h; }
    return null;
  }

  /* ---------- the next cup learns from the last ----------
     adapt() reads a bag profile (insights.bagProfile) and returns ONE primary change and at most two supporting ones for the next pour over,
     each with a one-line reason, or null. These are evidence-based heuristics, not guarantees: they are always shown, never applied silently. */
  const r5 = v => Math.round(v / 5) * 5;
  const leverNoun = a => (a.k === 'pours' ? (a.v >= 4 ? 'More, shorter pours' : 'Gentler pours') : a.k === 'temp' ? (a.d < 0 ? 'The cooler water' : 'The hotter water') : a.k === 'ratio' ? (a.d > 0 ? 'The lighter ratio' : 'The stronger ratio') : 'That change');
  const mkPours = (v, bloomS, swirl) => (v >= 4
    ? { k: 'pours', v, bloomS, swirl, rule: 'longer', label: '4 short pours', say: 'Bloom for ' + bloomS + ' seconds, then three smaller pours with short waits.', why: 'The grind is fixed, so slow the water down with more, smaller pours and a longer bloom.' }
    : v === 3
      ? { k: 'pours', v, bloomS, swirl, rule: 'gentler', label: '3 gentle pours', say: 'Bloom, then two slow, low, centred pours. ' + (swirl === 'gentle' ? 'One gentle swirl after the bloom only.' : swirl === 'standard' ? 'Swirl gently at the end.' : 'No final swirl.'), why: 'Less agitation keeps fines from packing the filter. A big brew still needs two pours so the cone never overfills.' }
    : swirl === 'gentle'
      ? { k: 'pours', v, bloomS, swirl, rule: 'even', label: '2 gentle pours', say: 'Bloom, then one slow, centred pour. No final swirl.', why: 'A calm pour onto an even bed beats more pours onto an uneven one.' }
      : { k: 'pours', v, bloomS, swirl, rule: 'gentler', label: '2 gentle pours', say: 'Pour in two steps: bloom, then one slow, centred pour. No final swirl.', why: 'Less agitation keeps fines from packing the filter, and the grind is fixed, so this is the lever you control.' });
  /* advice never leaves 85 to 98 °C, and never moves against the direction asked for: if the range leaves no room, d is 0 and the lever is dropped */
  const mkTemp = (d, base, why) => { let to = clamp(base.tempC + d, 85, 98); if (d > 0 ? to <= base.tempC : to >= base.tempC) to = base.tempC; const dd = to - base.tempC;
    return { k: 'temp', v: to, d: dd, rule: dd < 0 ? 'cooler' : 'hotter', label: to + ' °C', say: (dd < 0 ? 'Drop the water to ' : 'Raise the water to ') + to + ' °C.', why: why || (dd < 0 ? 'The pour and ratio changes come first. A degree or two cooler then takes a little more edge off.' : 'The pour and ratio changes come first. A degree or two hotter then pulls a little more.') }; };
  const mkRatio = (d, base) => { let to = clamp(round(base.ratio + d, 1), 13, 19); if (d > 0 ? to <= base.ratio : to >= base.ratio) to = base.ratio; const dd = round(to - base.ratio, 1);
    return { k: 'ratio', v: to, d: dd, rule: 'ratio', label: '1:' + to.toFixed(1), say: 'Try 1:' + to.toFixed(1) + (dd > 0 ? ' for a lighter cup.' : ' for a stronger cup.'), why: 'Strength is a ratio choice. This changes it without touching extraction.' }; };
  /* a bloom multiple of the dose, 2.5 to 4. The grams come from bloomWater() on the brew itself, so this says the multiple, not a weight. */
  const mkBloom = (mult, why, x) => { x = x || {}; mult = clamp(round(mult, 2), BLOOM_MIN, BLOOM_MAX); const up = mult > BLOOM_DEFAULT, bs = x.bloomS || null, how = x.how || 'swirl';
    const tail = how === 'stir' ? ', stir, then let it settle.' : how === 'settle' ? ', swirl firmly, then let it settle.' : ', and swirl firmly.', secs = bs && bs !== 45 ? ' for ' + bs + ' seconds' : '';
    return { k: 'bloom', v: mult, bloomS: bs, how, rule: x.rule || (up ? 'bloom+' : 'bloom-'), label: mult + ' x bloom' + (bs && bs !== 45 ? ' · ' + bs + ' s' : ''),
      say: (x.flat ? 'Keep the bloom at ' + mult + ' times the coffee weight' + secs + ', and swirl firmly.' : up ? 'Bloom with ' + mult + ' times the coffee weight in water' + secs + tail.replace(/^, and /, ', and ') : 'Trim the bloom to ' + mult + ' times the coffee weight' + secs + ', and swirl firmly.').replace(/\.\.$/, '.'),
      why: why || (up ? 'Dry pockets mean part of the bed was never wetted. More bloom water wets every ground, and a firm swirl finishes the job.' : 'The bed was covered and the cup ran slow. A smaller bloom can reduce filter clogging, so this goes to the least that still wets every ground.') }; };
  const rebuild = (a, base) => (a.k === 'pours' ? mkPours(a.v, a.bloomS || 45, a.swirl || 'none') : a.k === 'temp' ? mkTemp(a.d, base) : a.k === 'ratio' ? mkRatio(a.d, base) : a.k === 'bloom' ? mkBloom(a.v, undefined, { bloomS: a.bloomS, how: a.how, rule: a.rule, flat: a.flat }) : null);

  /* the rules behind each kind of change, in plain words, for the Why sheet */
  const RULES = {
    longer: { title: 'Sour and thin means more contact', text: 'Sour, thin and a quick drawdown usually mean the water did not pull enough out. Under-extraction is fixed with more contact: more, smaller pours, a longer bloom, or a finer grind. Your grind is set at the café, so the pours and bloom are your first levers. Research from the UC Davis Coffee Center found that strength and extraction drive flavour, and that brew temperature had no appreciable effect once those were held equal, so temperature comes last.' },
    shorter: { title: 'Bitter and dry means less contact', text: 'Bitter, drying and a long drawdown usually mean too much was pulled out. Fewer and gentler pours and no final swirl ease off first. The grind is the café\'s call, so ask for a step coarser next bag.' },
    hotter: { title: 'Temperature is the smaller lever', text: 'UC Davis Coffee Center research found that strength and extraction drive flavour, while brew temperature had no appreciable effect at the same strength and extraction. Temperature moves only when your own cups point to it or the other levers are used up, and then by 1 or 2 °C.' },
    cooler: { title: 'Temperature is the smaller lever', text: 'UC Davis Coffee Center research found that strength and extraction drive flavour, while brew temperature had no appreciable effect at the same strength and extraction. Temperature moves only when your own cups point to it or the other levers are used up, and then by 1 or 2 °C.' },
    jar: { title: 'Your answer sets the strength', text: 'Too strong or too weak is the clearest thing a cup can tell you about strength, and strength is set by the ratio. It moves before anything else, and before any guess from the numbers. Strength and extraction drive flavour far more than brew temperature.' },
    gentler: { title: 'Gentler pours keep fines in place', text: 'Slow, low, centred pours stir up fewer fines, so the bed drains evenly and the filter clogs less. A big brew still needs two pours so the cone never overfills.' },
    even: { title: 'Sour and bitter together means uneven', text: 'When a cup is sour and bitter at once, some grounds were over-extracted while others were barely touched. Tasters also mix the two up, so do not chase either one. Fix evenness first: wet every ground in the bloom, swirl, and use fewer, gentler pours. Leave the temperature alone until the cups stop doing both.' },
    ratio: { title: 'Strength is a ratio choice', text: 'Strong or weak is about how much coffee is in the water, not how well it was extracted. Changing the ratio changes strength and leaves extraction nearly alone, so it is the clean fix for a cup that tastes balanced but too intense or too faint.' },
    'bloom+': { title: 'The bloom has to wet every ground', text: 'Common guidance is two to three times the coffee weight in the bloom, enough to saturate all the grounds, with a swirl or stir. If dry clumps survived, go bigger: 3.5 times, up to 4. A dry pocket does not extract, which makes the cup sour and uneven.' },
    'bloom-': { title: 'A smaller bloom can ease clogging', text: 'Barista Hustle notes a smaller bloom can reduce filter clogging. The floor is 2.5 times the coffee weight, with a firm swirl, because a bloom that leaves dry pockets is worse than a slow drawdown.' },
    gas: { title: 'Lots of gas needs more water and more time', text: 'Fresh coffee carries a lot of CO2, and the gas repels water. A vigorous bloom needs more water, a longer wait and firmer agitation before the whole bed is saturated, so the bloom goes up by half a dose and waits 60 seconds. Swirl firmly, then let it settle. If dry clumps showed up too, stir instead of swirling.' },
    flat: { title: 'A flat bloom needs only a short one', text: 'Older coffee has little gas left, so it barely rises. It still needs 2.5 to 3 times the dose to wet every ground, but a long wait does nothing, so the bloom shortens to about 30 seconds. If the bag is well past a month off roast, the coffee itself is losing freshness, and hotter water makes up some of it.' },
    fresh: { title: 'Roast age sets the bloom', text: 'Under a week off roast the coffee is gassy: 3.5 times the dose and 60 seconds. From a week to a month the plain 3 times and 45 seconds work. Past a month there is little gas, so 3 times and a short 35 seconds are enough. A cup you report as gassy or flat overrides this.' },
    tempTo: { title: 'Your own cups set the temperature', text: 'Cups brewed near this temperature scored higher than the others, so the recipe moves toward it. It is a pattern in your cups, not a law, and it is worth one more try before it sticks.' },
    palate: { title: 'Set to your usual strength', text: 'New bags start from a standard ratio. Your best cups landed near this strength, so the ratio moves a little toward it, never more than 0.7 either way. Tap Use the standard ratio to undo it.' }
  };

  /* the bloom lever from a bag's profile: bigger after dry clumps, smaller (never under 2.5 x) when the bed was covered and the cup ran slow */
  function bloomLever(p, bean) {
    const bl = p.bloom; if (!bl) return null;
    const pr = bloomPrior(bean, Date.now()), base = Math.max(BLOOM_DEFAULT, Math.round((bl.lastMult || pr.mult) * 2) / 2);
    if (bl.dry || bl.gassy) {
      const to = clamp(base + 0.5, bl.dry ? 3.5 : 3.5, BLOOM_MAX), how = bl.dry && bl.gassy ? 'stir' : bl.gassy ? 'settle' : 'swirl', bs = bl.gassy ? 60 : (bl.lastBloomS || pr.bloomS);
      const why = (bl.dry ? 'Your last cup of this bag had dry clumps, so the bloom did not cover the bed. ' : '') + (bl.gassy ? 'It also showed lots of gas: the CO2 repels water, so give it more water, 60 seconds, and ' + (how === 'stir' ? 'a stir, then let it settle. ' : 'a firm swirl, then let it settle. ') : '') + (to >= BLOOM_MAX ? 'This is the biggest bloom, 4 times the coffee.' : 'Give it ' + to + ' times the coffee weight.');
      return mkBloom(to, why.trim(), { bloomS: bs, how, rule: bl.gassy ? 'gas' : 'bloom+' });
    }
    if (bl.flat) return mkBloom(clamp(bl.lastMult || pr.mult, 2.5, 3), 'Your last cup barely bloomed, so there is little gas to wait out. Keep enough water to wet every ground and cut the wait to 30 seconds.', { bloomS: 30, rule: 'flat', flat: true });
    if (bl.hold) return mkBloom(bl.hold.mult, 'What you changed in the bloom worked, so it stays.', { bloomS: bl.hold.bloomS, how: bl.hold.how, rule: bl.hold.rule });
    return null;
  }

  /* Where a mass-market pour over starts: a little stronger, a little cooler, and a short gentle bloom, because little gas is left.
     A very fresh roast date still decides the bloom (bloomMult null), and anything set by hand in Settings stays. Dial-in works from this base. */
  function styleStart(bean, method, settings, beans) {
    if (!bean || method !== 'pourover' || styleOf(bean, beans, settings) !== MASS) return null;
    const roast = bean.roastLevel, set = (settings && settings.methods && settings.methods[method]) || {};
    const std = { ratio: ratioFor(method, roast, settings), tempC: tempFor(method, roast, settings) };
    const ratio = set.ratio == null ? round(clamp(std.ratio - 0.5, 13, 19), 1) : std.ratio;
    const tempC = set.tempC == null || set.tempC === '' ? Math.round(clamp(std.tempC - (roast === 'dark' || roast === 'medium-dark' ? 1 : 2), 85, 98)) : std.tempC;
    const fresh = bloomPrior(bean, Date.now()).kind === 'fresh';
    return { ratio, tempC, bloomMult: fresh ? null : BLOOM_MIN, bloomS: fresh ? null : 30, std };
  }
  /* "Use standard recipe", remembered per bag on this device */
  const standardOnly = id => !!((B.db && B.db.ls.get('stdrecipe', {})) || {})[id];
  /* the base recipe for a bag before any adjustment */
  function standardBase(bean, method, brewer, settings, waterG, beans) {
    const roast = bean && bean.roastLevel;
    const mm = bean && !standardOnly(bean.id) ? styleStart(bean, method, settings, beans || (B.app && B.app.state.beans)) : null;
    return { method, brewer: brewer || (methodOf(method).brewers || [])[0] || '', waterG: waterG || 300, ratio: mm ? mm.ratio : ratioFor(method, roast, settings), tempC: mm ? mm.tempC : tempFor(method, roast, settings), ratioLocked: false };
  }
  /* levers read straight from the multi-cup evidence (insights.evidence): each signal says which way to move, each lever keeps the finding that backs it */
  function evLevers(p, base, bean) {
    const ev = p.evid; if (!ev || !ev.signals || !ev.signals.length) return null;
    const out = [], big = base.waterG > 400, light = bean && (bean.roastLevel === 'light' || bean.roastLevel === 'medium-light');
    const add = (l, sg) => { if (l && (l.k === 'grind' || l.d == null || l.d) && !out.some(o => o.k === l.k)) { l.ev = sg.line; l.evConf = sg.conf; l.n = sg.n; if (!l.rule) l.rule = sg.kind; out.push(l); } };
    ev.signals.forEach(sg => {
      switch (sg.kind) {
        case 'longer': add(mkPours(4, 50, 'standard'), sg); add(mkTemp(light ? 2 : 1, base, 'Sour with a quick drawdown means less contact. Hotter water makes up some of it, because the grind is fixed.'), sg); if (!p.fixed) add({ k: 'grind', advice: true, rule: 'longer', label: 'grind', say: 'Grind a notch finer.', why: 'Sour and quick means under-extracted, and you set the grind yourself.' }, sg); break;
        case 'hotter': add(mkTemp(sg.d || 2, base, 'The cups that ran cooler were the sour ones, so a little more heat is the smallest fix.'), sg); break;
        case 'cooler': add(mkTemp(-(sg.d || 2), base, 'The cups that ran hotter were the bitter ones, so a little less heat is the smallest fix.'), sg); break;
        case 'shorter': add(mkPours(big ? 3 : 2, 45, 'none'), sg); add(mkTemp(-2, base, 'Bitter with a long drawdown means too much contact. Cooler water pulls less.'), sg); if (!p.fixed) add({ k: 'grind', advice: true, rule: 'shorter', label: 'grind', say: 'Grind a notch coarser.', why: 'Bitter and slow means over-extracted, and you set the grind yourself.' }, sg); break;
        case 'gentler': add(mkPours(big ? 3 : 2, 45, 'none'), sg); break;
        case 'even': add(mkPours(big ? 3 : 2, 45, 'gentle'), sg); add(mkBloom(Math.max(3.5, (p.bloom && p.bloom.lastMult) || 0), 'Uneven extraction often starts with a bloom that missed part of the bed. A bigger bloom and a firm swirl wet every ground.'), sg); break;
        case 'ratio': if (!base.ratioLocked) add(mkRatio(sg.d, base), sg); break;
        case 'tempTo': { const d = clamp(Math.round(sg.v) - base.tempC, -2, 2); if (d) add(mkTemp(d, base, 'Cups near ' + Math.round(sg.v) + ' °C scored higher than the others.'), sg); break; }
        case 'bloom': if ((sg.v || BLOOM_DEFAULT) !== BLOOM_DEFAULT || sg.s) add(mkBloom(sg.v || BLOOM_DEFAULT, undefined, { bloomS: sg.s }), sg); break;
        default: break;
      }
    });
    /* a temperature change the evidence did not point at itself goes behind every other lever */
    const later = l => (l.k === 'temp' && !['hotter', 'cooler', 'tempTo'].includes(l.rule) ? 1 : 0);
    return out.sort((a, b) => later(a) - later(b));
  }
  function leverList(p, base, bean) {
    const t = p.taste, out = [], over = (t.bitter ? 1 : 0) + (t.strong ? 1 : 0) + (t.flat ? 1 : 0) + (t.verdict === 'over' || t.verdict === 'uneven' ? 1 : 0), light = bean && (bean.roastLevel === 'light' || bean.roastLevel === 'medium-light');
    const bl = bloomLever(p, bean), dry = bl && (p.bloom.dry || p.bloom.gassy), ev = evLevers(p, base, bean), age = bean && bean.roastDate ? daysBetween(bean.roastDate, Date.now()) : null, oldFlat = p.bloom && p.bloom.flat && !dry && age != null && age > 30;
    /* "too strong" or "too weak" in his own words is direct evidence about the ratio, so it goes first */
    const said = !base.ratioLocked && t.jarStrength ? mkRatio(t.jarStrength > 0 ? 0.8 : -0.7, base) : null;
    if (said) { said.rule = 'jar'; said.why = 'You said the last cup was too ' + (t.jarStrength > 0 ? 'strong' : 'weak') + '. Strength is set by the ratio, so that moves first.'; }
    const first = said && said.d ? [said] : [];
    /* a bloom report with nothing else wrong is one change on its own */
    if (!first.length && bl && p.bloom.reported && p.flow === 'ok' && !t.sour && !t.bitter && !t.flat && !t.strong && !t.weak && !oldFlat) return [bl];
    const once = list => list.filter((l, i) => list.findIndex(o => o.k === l.k) === i);
    if (ev && ev.length) { const rest = ev.filter(l => l.k !== 'bloom' || !bl); return once(first.concat(bl ? [bl] : [], rest)); }
    out.push(...first);
    if (oldFlat) { out.push({ k: 'fresh', advice: true, rule: 'flat', label: 'freshness', say: 'This bag is ' + age + ' days off roast and losing freshness, so a flat bloom is expected.', why: 'Coffee loses its gas as it ages. Use it up soon, and brew a little hotter to make up for it.' }); if (t.sour) { const l = mkTemp(2, base, 'A flat bloom on old coffee with a sour cup means too little got out, so hotter water comes first.'); if (l.d) out.unshift(l); } }
    if (bl && dry) out.push(bl);
    /* contact and agitation come before temperature: flow first, then what he tasted */
    const gentle = () => mkPours(base.waterG > 400 ? 3 : 2, 45, 'none');
    if (p.flow === 'slow') {
      if (!p.fixed) out.push({ k: 'grind', advice: true, label: 'grind', say: 'Grind a notch coarser.', why: 'It ran slow, and you set the grind yourself.' });
      out.push(gentle());
    } else if (p.flow === 'fast') out.push(mkPours(4, 50, 'standard'));
    else if (t.uneven) out.push(mkPours(base.waterG > 400 ? 3 : 2, 45, 'gentle'));
    else if (t.sour && !over) out.push(mkPours(4, 50, 'standard'));
    else if (!t.sour && (t.bitter || t.flat)) out.push(gentle());
    if (bl && !dry) out.push(bl);
    if (!base.ratioLocked && !first.length && (t.strong || t.weak)) { const l = mkRatio(t.strong ? 0.8 : -0.7, base); if (l.d) out.push(l); }
    /* a slow cup with the bed covered: the smallest bloom that still wets every ground, with a firm swirl (a smaller bloom can reduce clogging) */
    if (p.flow === 'slow' && !bl && p.bloom && !p.bloom.dryRecent && !p.bloom.dry && !p.bloom.flat) out.push(mkBloom(2.5));
    /* temperature last, 1 or 2 degrees */
    let d = 0, why = '';
    if (t.sour && t.bitter && p.flow === 'ok') d = 0;
    else if (over) { d = -(over >= 2 ? 2 : 1); why = 'The pour and ratio changes come first. A degree or two cooler then pulls a little less.'; }
    else if (p.flow === 'fast') { d = t.sour ? 2 : 1; why = 'A fast drawdown with a fixed grind means less contact, so make up some of it with heat.'; }
    else if (t.sour) d = light ? 2 : 1;
    if (d) { const l = mkTemp(d, base, why || undefined); if (l.d) out.push(l); }
    return once(out);
  }
  /* "Next bag: ask the café for ...", when the café's grind limited what the recipe could fix */
  function nextBagNote(p, bean, brewer) {
    if (!p || !bean || !p.fixed || (p.method && p.method !== 'pourover')) return null;
    const grinders = (B.db && B.db.settings.get().grinders) || [], sg = bean.shopGrind, gr = (p.last && p.last.grind) || {};
    const idx = sg ? shopIndex(sg, grinders) : gr.index != null ? gr.index : null, pour = n(methodOf('pourover').grindIndex, 5);
    const ref = sg && sg.kind === 'numeric' ? { setting: sg.value, index: idx } : { index: idx };
    if (p.flow === 'slow') {
      if (idx != null && idx < pour - 0.5) return 'Next bag: ask the café for a ' + (brewer || 'V60') + ' / pour-over grind. This one was ground finer than that' + (sg ? ' (' + shopText(sg) + ')' : '') + '.';
      return 'Next bag: ask the café for one step coarser (' + askStep(ref, 1) + ').';
    }
    if (p.flow === 'fast') return 'Next bag: ask the café for one step finer (' + askStep(ref, -1) + ').';
    return null;
  }
  /* which change this is, so a failed one is never offered again: the lever and the direction it moved */
  const changeKey = a => a.k + ':' + (a.k === 'pours' ? a.v : a.k === 'bloom' ? (a.flat ? 'flat' : a.v >= BLOOM_DEFAULT ? '+' : '-') : a.d >= 0 ? '+' : '-');
  /* steps shrink as the cup gets closer: temperature 2 then 1 °C, ratio 0.8 then 0.4, bloom 0.5 then 0.25 x */
  function shrinkStep(l, base, p) {
    if (l.advice || !(p.close || (p.tried || []).includes(l.k))) return l;
    let out = l;
    if (l.k === 'temp' && Math.abs(l.d) > 1) out = mkTemp(Math.sign(l.d), base, l.why);
    else if (l.k === 'ratio' && Math.abs(l.d) > 0.4) out = mkRatio(Math.sign(l.d) * 0.4, base);
    else if (l.k === 'bloom' && !l.flat) { const from = (p.bloom && p.bloom.lastMult) || BLOOM_DEFAULT; if (Math.abs(l.v - from) > 0.25) out = mkBloom(from + Math.sign(l.v - from) * 0.25, l.why, { bloomS: l.bloomS, how: l.how, rule: l.rule }); }
    if (out !== l) { out.ev = l.ev; out.evConf = l.evConf; }
    return out;
  }
  /* the exact recipe of one cup, clamped to the safe ranges */
  function cupRecipe(c, base) {
    if (!c) return null;
    const dose = +c.doseG, water = +c.waterG, r = +c.ratio || (dose > 0 ? water / dose : 0), pp = c.pourPlan || {}, bw = +((c.timing || {}).bloomWaterG);
    const mult = +pp.bloomMult || (dose > 0 && bw > 0 ? Math.round(bw / dose * 4) / 4 : 0);
    return { ratio: r > 0 ? clamp(round(r, 1), 13, 19) : base.ratio, tempC: +c.tempC > 0 ? Math.round(clamp(+c.tempC, 85, 98)) : null,
      bloomMult: mult ? clamp(mult, BLOOM_MIN, BLOOM_MAX) : null, pours: pp.pours ? clamp(+pp.pours, 2, 4) : 3, bloomS: +pp.bloomS || null, swirl: pp.swirl || '', bloomHow: pp.bloomHow || '' };
  }
  const recipeText = r => '1:' + (+r.ratio).toFixed(1) + (r.tempC ? ', ' + r.tempC + ' °C' : '') + ', ' + (r.pours || 3) + ' pours';
  function recipeOpts(r) {
    const o = {};
    if (r.pours && r.pours !== 3) o.pours = r.pours;
    if (r.swirl && r.swirl !== 'standard') { o.swirl = r.swirl; o.pours = r.pours || 3; }
    if (r.bloomMult) o.bloomMult = r.bloomMult;
    if (r.bloomS) o.bloomS = r.bloomS;
    if (r.bloomHow) o.bloomHow = r.bloomHow;
    return Object.keys(o).length ? o : null;
  }
  /* One decision, one explanation. Every finding shown beside the recommendation is checked against the recipe it resolves to: either the recipe does what the
     finding points to, or one plain sentence says why it holds. r is the resolved recipe. */
  const SIG_LEVER = { ratio: 'ratio', tempTo: 'temp', hotter: 'temp', cooler: 'temp', bloom: 'bloom', longer: 'pours', shorter: 'pours', gentler: 'pours', even: 'pours', split: 'split' };
  function follows(sg, r, lastR, split) {
    switch (sg.kind) {
      case 'ratio': return sg.v != null ? Math.abs(r.ratio - sg.v) <= 0.3 : Math.sign(round(r.ratio - lastR.ratio, 1)) === Math.sign(sg.d);
      case 'tempTo': return Math.abs(r.tempC - sg.v) < 1.5;
      case 'hotter': return r.tempC > lastR.tempC;
      case 'cooler': return r.tempC < lastR.tempC;
      case 'bloom': return sg.s ? Math.abs(r.bloomS - sg.s) <= 7 : Math.abs(r.bloomMult - (sg.v || BLOOM_DEFAULT)) <= 0.25;
      case 'longer': return r.pours >= 4;
      case 'shorter': case 'gentler': return r.pours <= 2 || r.swirl === 'none' || r.swirl === 'gentle';
      case 'even': return r.pours <= 2 || r.bloomMult >= 3.5;
      case 'split': return !!split;
      default: return true;
    }
  }
  function holdWhy(sg, r, x) {
    const lever = SIG_LEVER[sg.kind], { p, base, mode, main, failed, locked } = x;
    if (lever === 'split') return 'Not splitting: this batch fits one cone.';
    const what = lever === 'ratio' ? '1:' + (+r.ratio).toFixed(1) : lever === 'temp' ? r.tempC + ' °C' : lever === 'bloom' ? 'the bloom' : 'the pours';
    const say = t => 'Holding ' + what + ': ' + t;
    if (lever === 'ratio' && base.ratioLocked) return say('you set the ratio by hand.');
    if (mode === 'confirm') {
      const target = sg.v != null && (lever === 'ratio' || lever === 'temp') ? sg.v : null;
      if (target != null) {
        const k = (p.cups || []).filter(c => (lever === 'ratio' ? Math.abs((+c.ratio || c.waterG / c.doseG) - target) <= 0.3 : Math.abs(c.tempC - target) < 1.5)).length;
        if (k < 3) return say((k ? 'only ' + k + (k === 1 ? ' cup' : ' cups') : 'no cup') + ' of this bag at ' + (lever === 'ratio' ? '1:' + round(target, 1) : Math.round(target) + ' °C') + ', too few to switch; repeat to confirm.');
      }
      return say('one good cup can be luck, so repeat to confirm first.');
    }
    if (mode === 'dialled') return say('you have scored this recipe well twice.');
    if (mode === 'repeat') return say('your best cup of this bag (' + (p.best || {}).rating + ') used it.');
    if (mode === 'settled') return say('it scored better when you went back and forth.');
    if (mode === 'drifting') return say('freshness comes first after a slip.');
    if (locked.includes(lever)) return say('you went back and forth on it, so it rests.');
    if (failed.some(k => k.startsWith(lever + ':'))) return say('a change there did not help on this bag.');
    if (main) return say('one change per cup, and ' + main.label + ' goes first.');
    return say('not enough in it to change yet.');
  }
  function adapt(base, p, bean, o) {
    if (!p || !base || base.method !== 'pourover' || (p.method && p.method !== 'pourover')) return null;
    o = o || {};
    const dial = p.dial || { state: 'exploring', cups: 0 };
    const failed = dial.state === 'drifting' ? [] : p.failed || [], locked = dial.state === 'drifting' ? [] : dial.locked || [];
    let kept = (p.base || []).map(a => rebuild(a, base)).filter(Boolean);
    let picked = [], mode = 'adjust', exact = null;
    const age = bean && bean.roastDate ? daysBetween(bean.roastDate, Date.now()) : null;
    const repeat = (cup, why) => { exact = cupRecipe(cup, base); picked = [{ k: 'repeat', role: 'repeat', label: 'repeat ' + recipeText(exact), say: 'Repeat ' + recipeText(exact) + '.', why }]; };
    /* the one change for this cup: never a failed one, never back against one that helped, pours only move once */
    const next = () => {
      const list = leverList(p, base, bean), advice = list.filter(l => l.advice);
      let main = null;
      for (let l of list) {
        if (l.advice || locked.includes(l.k)) continue;
        if (l.k === 'pours' && ((p.tried || []).includes('pours') || kept.some(b => b.k === 'pours'))) continue;
        l = shrinkStep(l, base, p);
        if ((l.k === 'temp' || l.k === 'ratio') && !l.d) continue;
        if (failed.includes(changeKey(l))) continue;
        const was = kept.find(b => b.k === l.k);
        if (was) { /* one more, smaller step the same way; never the other way */
          if (l.k !== 'temp' && l.k !== 'ratio') continue;
          if (Math.sign(l.d) !== Math.sign(was.d)) continue;
          const more = l.k === 'temp' ? mkTemp(was.d + Math.sign(was.d), base) : mkRatio(was.d + Math.sign(was.d) * 0.4, base);
          if (more.v === was.v) continue;
          kept = kept.filter(b => b !== was); main = more; break;
        }
        main = l; break;
      }
      return { main, advice };
    };
    if (dial.state === 'drifting' && dial.dialled) {
      mode = 'drifting'; exact = cupRecipe(dial.dialled, base);
      const bitter = p.taste.bitter, lastG = (p.last.grind || {}), wasG = (dial.dialled.grind || {});
      const newGrind = lastG.index != null && wasG.index != null && Math.abs(lastG.index - wasG.index) >= 0.5;
      picked = [{ k: 'fresh', role: 'advice', advice: true, rule: 'flat', label: 'freshness',
        say: age != null && age >= 0 ? 'This bag is ' + age + ' days off roast. Check freshness first.' : 'Check freshness first: how long has this bag been open?',
        why: newGrind ? 'This cup was also ground differently from your dialled-in one. Ask for the same grind as before.' : 'A dialled-in bag that slips has usually aged, or was ground differently.' }];
      let lever = bloomLever(p, bean);
      if (!lever && age != null && age > 30 && !bitter) { const t = mkTemp(1, Object.assign({}, base, { tempC: exact.tempC || base.tempC }), 'Older coffee gives up flavour more slowly, so one degree hotter makes up some of it.'); if (t.d) lever = t; }
      if (lever) { lever.role = 'primary'; picked.push(lever); }
      picked.push({ k: 'repeat', role: 'repeat', label: 'dialled-in recipe', say: (lever ? 'Otherwise keep ' : 'Repeat ') + recipeText(exact) + '.', why: 'It is the recipe you dialled in.' });
    } else if (dial.settle) {
      mode = 'settled'; repeat(dial.settle, 'You have gone back and forth between two recipes. This one scored better, so it stays.');
    } else if (dial.confirm) {
      mode = 'confirm'; repeat(dial.confirm, 'One good cup can be luck. Repeat this once to confirm.');
    } else if (dial.state === 'dialled' && dial.dialled) {
      mode = 'dialled'; repeat(dial.dialled, 'You have scored this recipe well twice. Keep it as it is.');
      if (o.tryOne) {
        const r = Object.assign({}, base, { tempC: exact.tempC || base.tempC, ratio: exact.ratio });
        const cand = [mkTemp(1, r), mkTemp(-1, r)].concat(base.ratioLocked ? [] : [mkRatio(0.4, r), mkRatio(-0.4, r)]).find(l => l.d && !failed.includes(changeKey(l)));
        if (cand) { mode = 'try'; cand.role = 'primary'; cand.why = 'You asked to try one thing. One small change, so the cup tells you whether it helped.'; picked = [cand, Object.assign(picked[0], { say: 'Keep the rest: ' + recipeText(exact) + '.' })]; }
      }
    } else if (p.best && p.best.rating >= 4) {
      mode = 'repeat'; repeat(p.best, 'It is the recipe that gave your best cup.');
    } else {
      const { main, advice } = next();
      kept.forEach(l => { l.role = 'kept'; });
      if (main) main.role = 'primary';
      advice.forEach(l => { l.role = 'advice'; });
      picked = (main ? [main] : []).concat(kept, advice);
      mode = kept.length && !(main) ? 'kept' : kept.length ? 'kept' : main ? 'adjust' : 'hold';
      if (!main && !kept.length) mode = 'hold';
    }
    const recs = picked.filter(l => !l.advice && l.k !== 'repeat');
    const pours = recs.find(l => l.k === 'pours'), temp = recs.find(l => l.k === 'temp'), ratio = recs.find(l => l.k === 'ratio'), bloom = recs.find(l => l.k === 'bloom');
    /* one bloom time in one set of advice: a bloom change sets the seconds the pours text quotes */
    if (pours && bloom && bloom.bloomS && pours.bloomS !== bloom.bloomS) Object.assign(pours, (({ say }) => ({ say, bloomS: bloom.bloomS }))(mkPours(pours.v, bloom.bloomS, pours.swirl)));
    let tempC = temp ? clamp(temp.v, 85, 98) : null, ratioNew = ratio ? clamp(ratio.v, 13, 19) : null, opts = null;
    if (exact) {
      if (tempC == null) tempC = exact.tempC;
      if (ratioNew == null && !base.ratioLocked) ratioNew = exact.ratio;
      opts = recipeOpts(Object.assign({}, exact, bloom ? { bloomMult: bloom.v, bloomS: bloom.bloomS || exact.bloomS, bloomHow: bloom.how } : {}));
    }
    const lastT = p.lastTotalS || 0;
    let dd = null;
    if (!exact && pours && lastT) {
      const same = p.last && p.last.variant === 'adjusted' && (p.last.adjustments || []).some(a => a.k === 'pours' && a.v === pours.v);
      if (same) dd = { likelyS: lastT, lastS: lastT, text: 'Drawdown about ' + fmtTime(lastT) + ' last time' };
      else { const likely = r5(lastT * (pours.v >= 4 ? 1.15 : 0.85)); dd = { likelyS: likely, lastS: lastT, text: 'Drawdown likely about ' + fmtTime(likely) + ' (last: ' + fmtTime(lastT) + ')' }; }
    }
    if (!exact && (pours || bloom)) opts = { pours: pours ? pours.v : undefined, bloomS: bloom && bloom.bloomS ? bloom.bloomS : pours ? pours.bloomS : undefined, swirl: pours ? pours.swirl : undefined, endText: dd ? 'Aim ' + targetTotal('pourover').map(fmtTime).join(' to ') + ' · likely about ' + fmtTime(dd.likelyS) : '', bloomMult: bloom ? bloom.v : undefined, bloomHow: bloom ? bloom.how : undefined };
    const split = (p.flow === 'slow' || (p.evid && p.evid.splitFlag)) && /v60/i.test(base.brewer || 'V60') && base.waterG > 400 ? base.waterG + ' g is a lot for one V60 cone. Brew two batches of about ' + Math.round(base.waterG / 2) + ' g, or step up to a larger 03 cone.' : null;
    const nb = nextBagNote(p, bean, base.brewer);
    const bits = []; if (p.flow === 'slow') bits.push('ran slow'); else if (p.flow === 'fast') bits.push('ran fast');
    if (p.taste.verdictLabel && p.taste.verdict !== 'unclear' && p.taste.verdict !== 'balanced') bits.push('read as ' + p.taste.verdictLabel.toLowerCase()); else if (p.taste.strong) bits.push('was strong'); else if (p.taste.weak) bits.push('was weak');
    const was = 'The last cup ' + (bits.length ? bits.join(' and ') : 'was close') + '. ';
    const headline = { repeat: 'Repeating your best cup of this bag' + (p.best ? ' (' + p.best.rating + ').' : '.'), confirm: 'Repeat this once to confirm.', dialled: 'Dialled in. Repeat the recipe exactly.',
      try: 'Dialled in. One thing to try.', drifting: 'This bag was dialled in and the last cup slipped.', settled: 'Settling on the better of two recipes.',
      hold: was + 'Keep the recipe.', kept: was + 'Keeping what helped' + (picked.some(l => l.role === 'primary') ? ', with one change.' : '.'), adjust: was + 'One change.' }[mode];
    if (split) picked.push({ k: 'split', role: 'advice', say: split, why: 'A big slow bed is the hardest thing for a V60 to drain.', advice: true });
    const changes = picked.map(l => ({ k: l.k, role: l.role || (l.advice ? 'advice' : 'primary'), label: l.label, say: l.say, rule: l.rule || '', ev: l.ev || '', evConf: l.evConf || '', why: l.role === 'kept' ? 'It helped last time, so it stays.' : l.why, advice: !!l.advice }));
    const adjustments = (exact && (mode === 'dialled' || mode === 'confirm' || mode === 'repeat' || mode === 'settled') ? ((dial.settle || dial.confirm || dial.dialled || p.best || {}).adjustments || []) : recs)
      .map(l => { const a = { k: l.k, v: l.v }; if (l.d != null) a.d = l.d; if (l.k === 'pours') { a.bloomS = l.bloomS; a.swirl = l.swirl; } if (l.k === 'bloom') { a.bloomS = l.bloomS; a.how = l.how; a.rule = l.rule; a.flat = l.flat || undefined; } return a; });
    const summary = mode === 'dialled' || mode === 'confirm' || mode === 'repeat' || mode === 'settled' ? (mode === 'confirm' ? 'Confirm ' : 'Repeat ') + recipeText(exact).replace(/, /g, ' · ')
      : mode === 'hold' ? 'Keep the recipe' : [pours && pours.label, bloom && bloom.label, ratio && ratio.label, temp && temp.label].filter(Boolean).join(' · ') || 'Check freshness';
    const resolved = { ratio: ratioNew != null ? ratioNew : base.ratio, tempC: tempC != null ? tempC : base.tempC, bloomMult: (opts && opts.bloomMult) || BLOOM_DEFAULT, bloomS: (opts && opts.bloomS) || 45, pours: (opts && opts.pours) || 3, swirl: (opts && opts.swirl) || '' };
    const lastR = cupRecipe(p.last, base) || resolved, main = picked.find(l => l.role === 'primary' && !l.advice), ctx = { p, base, mode, main, failed, locked };
    const explain = sg => (changes.some(c => !c.advice && c.ev && c.ev === sg.line) || follows(sg, resolved, Object.assign({}, lastR, { tempC: lastR.tempC || base.tempC }), split) ? '' : holdWhy(sg, resolved, ctx));
    const shown = p.evid && p.evid.use ? p.evid.signals.slice(0, 2) : [];
    const holdNote = [...new Set(shown.map(explain).filter(Boolean))].join(' ');
    return { variant: 'adjusted', mode, headline, changes, adjustments, opts, ratio: ratioNew, tempC, summary, dial, drawdown: dd, splitBatch: split, nextBagNote: nb, evidence: [p.evidence || '', holdNote].filter(Boolean).join(' '), holdNote, explain,
      basis: p.evid && p.evid.use ? 'cups' : 'single', conflict: !!(p.evid && p.evid.conflict && p.evid.use), outcome: p.outcomeText ? { text: p.outcomeText, improved: p.outcome && p.outcome.improved } : null };
  }

  B.calc = { origins, isBlend, originText, regionText, parseBlend, beanGrind, n, round, clamp, fmtTime, parseTime, daysBetween, grinderByName, clicksToIndex, indexToClicks, stepClicks, nearestDescriptor, descriptorIndex, shopIndex, shopKey,
    bloomWater, bloomText, bloomPrior, styles, suggestStyle, styleReason, styleOf, styleName, styleAdj, styleStart, RULES, changeKey, cupRecipe, recipeText, recipeOpts, shopName,
    normGrind, askStep, shopText, isCafe, ratioFor, tempFor, retained, solve, recipe, schedule, targetTotal, freshness, suggestGrind,
    hasNoteSep, splitNotes, noteCanon, standardBase, adapt, nextBagNote, leverNoun };
})();
