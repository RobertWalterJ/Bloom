/* Bloom maths: ratios, dose, recipes, grind normalisation and suggestions. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const KB = () => window.KB;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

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
    return Math.round(r ? n(r.tempC, n(methodOf(method).tempC, 94)) : n(set, n(methodOf(method).tempC, 94)));
  }
  const retained = method => (method === 'frenchpress' ? 2.2 : 2.0);
  function solve({ method, ml, mode, ratio }) {
    let dose;
    if (mode === 'cup') dose = ml / (ratio - retained(method)); else dose = ml / ratio;
    dose = round(dose, 1);
    // In water mode the water is what was asked for; only the dose is rounded.
    const water = mode === 'cup' ? Math.round(dose * ratio) : Math.round(ml);
    return { doseG: dose, waterG: water, bloomG: method === 'pourover' ? Math.round(dose * 2) : 0, ratio };
  }

  /* recipes: steps start at atS; toG is the cumulative scale reading to reach; lap is the milestone recorded on Lap */
  function recipe(method, dose, water) {
    const bloom = Math.round(dose * 2), p1 = Math.round(water * 0.6);
    if (method === 'frenchpress') return [
      { label: 'Add all the water', atS: 0, toG: water, note: 'Pour evenly, wet every ground, lid on without plunging.' },
      { label: 'Break the crust', atS: 240, toG: water, note: 'Stir gently, then skim the foam and floating grounds.', lap: 'Crust broken' },
      { label: 'Wait', atS: 270, toG: water, note: 'Let it settle until about 9:00 to 12:00. Longer is rounder, shorter is brighter.' },
      { label: 'Plunge to the surface', atS: 600, toG: water, note: 'Press only to the top of the liquid. Do not push to the bottom.', lap: 'Plunged' },
      { label: 'Pour gently', atS: 630, toG: null, note: 'Decant it all so it stops extracting.', lap: 'Poured' }
    ];
    if (method === 'aeropress') return [
      { label: 'Add all the water', atS: 0, toG: water, note: 'Pour in 10 seconds, fit the plunger to stop drips.' },
      { label: 'Swirl', atS: 120, toG: water, note: 'A gentle swirl settles the bed.', lap: 'Swirled' },
      { label: 'Press gently', atS: 150, toG: null, note: 'Take about 30 seconds. Stop at the hiss.', lap: 'Pressed' }
    ];
    return [
      { label: 'Bloom', atS: 0, toG: bloom, note: 'Pour ' + bloom + ' g to wet every ground, then swirl.', lap: 'Bloom ended' },
      { label: 'Swirl and wait', atS: 30, toG: bloom, note: 'Let the gas escape.' },
      { label: 'First pour', atS: 45, toG: p1, note: 'Slow circles, centre outward, to ' + p1 + ' g by 1:15.', lap: 'First pour done' },
      { label: 'Second pour', atS: 75, toG: water, note: 'Finish the water by 1:45.', lap: 'Second pour done' },
      { label: 'Swirl and drain', atS: 105, toG: water, note: 'A gentle swirl levels the bed.' },
      { label: 'Drawdown', atS: 150, toG: null, note: 'Aim to be done between 3:00 and 3:30.', lap: 'Drawdown done' }
    ];
  }
  /* the schedule as a table for the Brew screen: one row per pour (or step) with the amount added, the running total on the scale and the wait
     until the next row. Built from recipe() so the timer and the table can never disagree. */
  function schedule(method, dose, water) {
    const st = recipe(method, dose, water);
    if (method === 'pourover') {
      const p = [{ label: 'Bloom', atS: st[0].atS, to: st[0].toG }, { label: 'Pour 2', atS: st[2].atS, to: st[2].toG }, { label: 'Pour 3', atS: st[3].atS, to: st[3].toG }];
      const rows = p.map((r, i) => ({ label: r.label, atS: r.atS, addG: r.to - (i ? p[i - 1].to : 0), toG: r.to, waitS: p[i + 1] ? p[i + 1].atS - r.atS : null, after: p[i + 1] ? '' : 'swirl' }));
      const [lo, hi] = [180, 210];
      return { rows, end: 'Drawdown done by ' + fmtTime(lo) + ' to ' + fmtTime(hi), endS: [lo, hi] };
    }
    const names = method === 'frenchpress' ? ['Add water', 'Break crust', 'Settle', 'Plunge', 'Pour off'] : ['Add water', 'Swirl', 'Press'];
    const rows = st.map((r, i) => ({ label: names[i], atS: r.atS, addG: i === 0 ? r.toG : null, toG: i === 0 ? r.toG : null, waitS: st[i + 1] ? st[i + 1].atS - r.atS : null, after: '' }));
    const last = st[st.length - 1].atS + (method === 'frenchpress' ? 30 : 30);
    return { rows, end: (method === 'frenchpress' ? 'Poured off by ' : 'Press done by ') + fmtTime(last), endS: [last, last] };
  }
  const targetTotal = method => (methodOf(method).targetTotalS || [180, 210]).map(Number);

  /* freshness cue from days off roast */
  function freshness(bean, at) {
    const days = daysBetween(bean && bean.roastDate, at);
    if (days == null) return null;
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
  const shopText = sg => (!sg ? '' : sg.kind === 'numeric' ? 'setting ' + sg.value : sg.kind === 'descriptor' ? String((KB().grindDescriptors.find(d => d.id === sg.value) || { label: sg.value }).label).toLowerCase() : 'for ' + String(sg.value).toLowerCase());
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
    return Object.assign(out(idx), { source: 'shop', approx: true, reason: 'No grind recorded for this bag yet.', ask: 'Ask the café for a ' + d + ' ' + label + ' grind' + (best.length >= 2 ? ', which is where your best cups have come from.' : '.') });
  }
  const roast0 = bean => (bean && KB().roastLevels[bean.roastLevel] || {}).grindShift;

  /* the grind record for a brew of this bean: the café's grind on the bag when there is one */
  function beanGrind(bean, settings) {
    const sg = bean && bean.shopGrind, gs = settings.grinders;
    if (sg) {
      const index = shopIndex(sg, gs);
      if (sg.kind === 'numeric') return { grinder: sg.grinder || 'Café grinder', setting: +sg.value, descriptor: '', source: 'shop', index };
      return { grinder: '', setting: null, descriptor: sg.kind === 'descriptor' ? (KB().grindDescriptors.find(d => d.id === sg.value) || { label: sg.value }).label : String(sg.value), source: 'shop', index };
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

  B.calc = { origins, isBlend, originText, regionText, parseBlend, beanGrind, n, round, clamp, fmtTime, parseTime, daysBetween, grinderByName, clicksToIndex, indexToClicks, stepClicks, nearestDescriptor, descriptorIndex, shopIndex, shopKey,
    normGrind, askStep, shopText, isCafe, ratioFor, tempFor, retained, solve, recipe, schedule, targetTotal, freshness, suggestGrind };
})();
