/* Bloom analytics, diagnosis engine, discovery and the roaster-note composer. Pure functions over beans and brews. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const KB = () => window.KB;
  const C = () => B.calc;
  const MIN_N = 3;

  /* ---------- small helpers ---------- */
  const sum = a => a.reduce((s, x) => s + x, 0);
  const mean = a => (a.length ? sum(a) / a.length : null);
  const r1 = v => Math.round(v * 10) / 10;
  const quantile = (sorted, q) => { const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo); };
  const shrink = (vals, prior, k = 3) => (sum(vals) + prior * k) / (vals.length + k);
  const rated = brews => brews.filter(b => b.rating != null);
  const list = a => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const lc = s => String(s).toLowerCase();
  const mLabel = m => (KB().methods[m] || {}).label || m;

  let noteMap;
  function noteIndex() {
    if (noteMap && noteMap.kb === KB()) return noteMap;
    noteMap = new Map(); noteMap.kb = KB();
    KB().flavours.forEach(f => f.notes.forEach(n => noteMap.set(lc(n), { note: n, family: f.family, sub: f.sub, color: f.color })));
    Object.entries(KB().noteAliases || {}).forEach(([k, v]) => { const e = noteMap.get(lc(v)); if (e) noteMap.set(lc(k), e); });
    return noteMap;
  }
  const canon = text => { const t = String(text || '').trim(); const e = noteIndex().get(lc(t)); return e ? e.note : t; };
  /* a note's flavour family: exact or alias first, then the fuzzy step (calc.noteCanon), else a custom note in family Other */
  const familyOf = note => { const ix = noteIndex(); let e = ix.get(lc(note)); if (!e) { const c = C().noteCanon(note); e = c && ix.get(lc(c)); } return e || { note, family: 'Other', sub: 'Other', color: '#8A8178' }; };
  /* the owner's wording as a chip label: wheel wording when it matches exactly, otherwise as typed with a capital */
  const noteLabel = t => { t = String(t).trim(); const c = canon(t), o = c !== t ? c : t; return o.charAt(0).toUpperCase() + o.slice(1); };
  /* a typed or pasted string to separate, de-duplicated note labels */
  function parseNotes(text) { const seen = new Set(), out = []; C().splitNotes(text).forEach(x => { const l = noteLabel(x), k = lc(l); if (!seen.has(k)) { seen.add(k); out.push(l); } }); return out; }

  function ctx(beans, brews) {
    const map = new Map(beans.map(b => [b.id, b]));
    return { beans, brews, bean: id => map.get(id), rated: rated(brews), prior: mean(rated(brews).map(b => b.rating)) || 3.5 };
  }

  /* shrunk-mean leaderboard: one cup at five stars should not beat ten cups at 4.5.
     keyFn returns a key, a list of keys, or {key, w} entries. A blend cup counts toward every component, weighted by its share. */
  function board(c, keyFn) {
    const groups = new Map();
    c.rated.forEach(b => {
      const bean = c.bean(b.beanId); if (!bean) return;
      const per = new Map();
      [].concat(keyFn(bean, b) || []).forEach(k => { const e = typeof k === 'object' && k ? k : { key: k, w: 1 }; if (e.key) per.set(e.key, (per.get(e.key) || 0) + (e.w == null ? 1 : e.w)); });
      per.forEach((w, key) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ r: b.rating, w, blend: C().isBlend(bean) }); });
    });
    return [...groups].map(([key, v]) => { const sw = sum(v.map(x => x.w)), m = sum(v.map(x => x.r * x.w)) / sw;
      return { key, n: v.length, mean: m, score: (sum(v.map(x => x.r * x.w)) + c.prior * 3) / (sw + 3), blend: v.some(x => x.blend) }; }).sort((a, b) => b.score - a.score || b.n - a.n);
  }
  const tastedSet = b => new Set([...(b.tasted || []), ...Object.entries(b.bagMatch || {}).filter(e => e[1] === 'found').map(e => e[0])]);

  /* ---------- overview, favourites, notes ---------- */
  function overview(c) {
    const day = at => { const d = new Date(at); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); };
    const now = new Date(), month = c.brews.filter(b => { const d = new Date(b.at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
    const days = new Set(c.brews.map(b => b.at && day(b.at)));
    let streak = 0; const d = new Date();
    if (!days.has(day(d))) d.setDate(d.getDate() - 1);
    while (days.has(day(d))) { streak++; d.setDate(d.getDate() - 1); }
    return { cups: c.brews.length, bags: new Set(c.brews.map(b => b.beanId)).size, avg: mean(c.rated.map(b => b.rating)), month: month.length, streak };
  }
  const favourites = c => board(c, (bean) => bean.id).map(x => Object.assign(x, { bean: c.bean(x.key) }));

  function topNotes(c) {
    const w = new Map();
    c.rated.forEach(b => tastedSet(b).forEach(n => { const e = w.get(n) || { note: n, weight: 0, count: 0 }; e.weight += b.rating; e.count++; w.set(n, e); }));
    const notes = [...w.values()].map(e => Object.assign(e, { family: familyOf(e.note).family, color: familyOf(e.note).color })).sort((a, b) => b.weight - a.weight);
    const fam = new Map();
    notes.forEach(n => { const e = fam.get(n.family) || { family: n.family, color: n.color, weight: 0 }; e.weight += n.weight; fam.set(n.family, e); });
    return { notes, families: [...fam.values()].sort((a, b) => b.weight - a.weight) };
  }
  const leaders = {
    origins: c => board(c, bean => C().origins(bean).map(o => ({ key: o.country, w: o.share }))), processes: c => board(c, bean => C().origins(bean).map(o => ({ key: o.process, w: o.share }))), roasters: c => board(c, bean => bean.roaster),
    varieties: c => board(c, bean => C().origins(bean).flatMap(o => o.varieties.map(v => ({ key: v, w: o.share / o.varieties.length })))), roast: c => board(c, bean => bean.roastLevel).map(x => Object.assign(x, { key: (KB().roastLevels[x.key] || {}).label || x.key }))
  };

  /* ---------- sweet spots ---------- */
  // Under 30 s is a timer tapped by accident, not a brew: ignore it.
  const total = b => { const t = b.timing && (b.timing.totalS || b.timing.steepS); return t >= 30 ? t : null; };
  function metrics(method, grinder) {
    const fmtT = v => C().fmtTime(v);
    return [
      { id: 'grind', title: grinder ? 'Grind setting on ' + grinder : 'Grind (1 fine to 10 coarse)', get: b => (grinder ? (b.grind.grinder === grinder && b.grind.setting != null ? +b.grind.setting : null) : b.grind && b.grind.index), fmt: v => String(r1(v)), say: grinder ? null : v => lc(C().nearestDescriptor(v).label), unit: '', words: 'grind' },
      { id: 'ratio', title: 'Ratio (water per g of coffee)', get: b => b.ratio || (b.doseG && b.waterG / b.doseG), fmt: v => '1:' + r1(v), unit: '', words: 'ratio' },
      method === 'pourover' && { id: 'bloom', title: 'Bloom length (s)', get: b => { const v = b.timing && b.timing.bloomS; return v >= 10 && v <= 180 ? v : null; /* a mis-tapped lap is not a bloom */ }, fmt: v => Math.round(v) + ' s', unit: '', words: 'bloom' },
      { id: 'time', title: method === 'frenchpress' ? 'Steep time' : 'Total time', get: total, fmt: fmtT, unit: '', words: method === 'frenchpress' ? 'steep' : 'total time' },
      { id: 'temp', title: 'Water temperature (°C)', get: b => b.tempC, fmt: v => Math.round(v) + ' °C', unit: '', words: 'temperature' }
    ].filter(Boolean);
  }
  function sweetSpots(c, method, grinder) {
    const mine = c.rated.filter(b => b.method === method);
    return metrics(method, grinder).map(m => {
      const pts = mine.map(b => ({ x: m.get(b), y: b.rating, id: b.id })).filter(p => p.x != null && p.x > 0 && Number.isFinite(p.x));
      const out = { id: m.id, title: m.title, fmt: m.fmt, points: pts, n: pts.length };
      if (pts.length < MIN_N) return Object.assign(out, { need: MIN_N - pts.length });
      const ys = pts.map(p => p.y).sort((a, b) => a - b);
      if (ys[0] === ys[ys.length - 1]) return Object.assign(out, { takeaway: 'Every ' + mLabel(method).toLowerCase() + ' cup so far scored the same, so there is no pattern to find yet.' });
      const thr = quantile(ys, 0.75), top = pts.filter(p => p.y >= thr), xs = top.map(p => p.x);
      out.band = [Math.min(...xs), Math.max(...xs)];
      const say = m.say || m.fmt, lo = say(out.band[0]), hi = say(out.band[1]);
      out.takeaway = 'Your best ' + mLabel(method).toLowerCase() + ' cups used ' + (lo === hi ? 'a ' + m.words + ' of ' + lo : 'a ' + m.words + ' of ' + lo + ' to ' + hi) + (m.id === 'time' ? '.' : m.unit ? m.unit + '.' : '.');
      return out;
    });
  }
  function freshnessCurve(c) {
    const pts = c.rated.map(b => { const bean = c.bean(b.beanId); const d = bean && C().daysBetween(bean.roastDate, b.at); return d != null && d >= 0 ? { x: d, y: b.rating, id: b.id } : null; }).filter(Boolean);
    if (pts.length < MIN_N) return { points: pts, need: MIN_N - pts.length };
    const ys = pts.map(p => p.y).sort((a, b) => a - b), thr = quantile(ys, 0.75), top = pts.filter(p => p.y >= thr);
    const lo = Math.min(...top.map(p => p.x)), hi = Math.max(...top.map(p => p.x));
    return { points: pts, band: [lo, hi], takeaway: ys[0] === ys[ys.length - 1] ? 'No freshness pattern yet.' : 'Your best cups came ' + (lo === hi ? lo + ' days' : lo + ' to ' + hi + ' days') + ' after roast.' };
  }

  /* Bags that left the shelf as Tossed (stale, gone off, not liked), counted apart from Finished. The sentence only appears with two or more, and only claims what the roast dates support. */
  function tossLine(c) {
    const tossed = c.beans.filter(b => b.status === 'tossed'), n = tossed.length;
    const days = tossed.map(b => (b.endedAt ? C().daysBetween(b.roastDate, b.endedAt) : null)).filter(d => d != null && d >= 0);
    const out = { tossed: n, finished: c.beans.filter(b => b.status === 'finished').length, line: '' };
    if (n < 2) return out;
    const word = k => (k === 2 ? 'both' : 'all');
    const min = days.length ? Math.min(...days) : null, thr = min == null ? null : [60, 45, 30, 21, 14].find(x => min > x);
    if (days.length < 2) out.line = 'Tossed ' + n + ' bags.';
    else if (thr && days.length === n) out.line = 'Tossed ' + n + ' bags, ' + word(n) + ' past day ' + thr + '.';
    else if (thr) out.line = 'Tossed ' + n + ' bags. The ' + days.length + ' with roast dates were ' + word(days.length) + ' past day ' + thr + '.';
    else out.line = 'Tossed ' + n + ' bags, after ' + min + ' to ' + Math.max(...days) + ' days off roast.';
    return out;
  }

  /* ---------- issues, accuracy, palate ---------- */
  function issueStats(c) {
    const tally = new Map(), withs = new Map();
    const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    c.brews.forEach(b => (b.issues || []).forEach(id => {
      bump(tally, id); const w = withs.get(id) || new Map(); withs.set(id, w);
      (b.issues || []).filter(o => o !== id).forEach(o => bump(w, 'issue:' + o));
      bump(w, 'method:' + b.method);
      const t = total(b), tg = C().targetTotal(b.method);
      if (t && t < tg[0] * 0.9) bump(w, 'time:short'); else if (t && t > tg[1] * 1.1) bump(w, 'time:long');
    }));
    return [...tally].map(([id, count]) => {
      const it = KB().issues.find(i => i.id === id) || { label: id };
      const [top] = [...withs.get(id)].sort((a, b) => b[1] - a[1]);
      let note = '';
      if (top && top[1] >= 2) { const [k, v] = top[0].split(':'); note = k === 'issue' ? 'Often with ' + lc((KB().issues.find(i => i.id === v) || { label: v }).label) : k === 'method' ? 'Mostly in ' + lc(mLabel(v)) : v === 'short' ? 'Usually when the brew ran short' : 'Usually when the brew ran long'; }
      return { id, label: it.label, count, note };
    }).sort((a, b) => b.count - a.count);
  }
  function noteAccuracy(c) {
    const tally = (keyFn) => { const m = new Map(); c.brews.forEach(b => Object.entries(b.bagMatch || {}).forEach(([note, r]) => { [].concat(keyFn(b, note) || []).forEach(k => { const e = m.get(k) || { key: k, found: 0, n: 0 }; e.n++; if (r === 'found') e.found++; else if (r === 'faint') e.found += 0.5; m.set(k, e); }); })); return [...m.values()].map(e => Object.assign(e, { pct: Math.round(100 * e.found / e.n) })).sort((a, b) => b.pct - a.pct); };
    const byRoaster = tally(b => (c.bean(b.beanId) || {}).roaster), byMethod = tally(b => b.method);
    const overall = tally(() => 'all')[0];
    const cell = tally((b, note) => b.method + '|' + familyOf(note).family);
    const sentences = [];
    cell.filter(e => e.n >= 3).forEach(e => { const [m, fam] = e.key.split('|'); const fv = tally((b, note) => familyOf(note).family === fam && 'x').find(x => x.n); if (fv && fv.n >= 5 && Math.abs(e.pct - fv.pct) >= 20) sentences.push(mLabel(m) + ' finds ' + (e.pct < fv.pct ? 'fewer ' : 'more ') + lc(fam) + ' notes (' + e.pct + '% vs ' + fv.pct + '% overall).'); });
    return { overall, byRoaster, byMethod, sentences: sentences.slice(0, 3) };
  }
  function palate(c) {
    const keys = ['acidity', 'sweetness', 'body', 'bitterness', 'clarity', 'finish'];
    const withAttrs = c.rated.filter(b => b.attrs && keys.some(k => b.attrs[k]));
    if (withAttrs.length < MIN_N) return { need: MIN_N - withAttrs.length };
    const ys = withAttrs.map(b => b.rating).sort((a, b) => a - b), thr = Math.max(quantile(ys, 0.6), 4 <= ys[ys.length - 1] ? 4 : 0);
    const top = withAttrs.filter(b => b.rating >= thr);
    return { n: top.length, values: keys.map(k => ({ key: k, value: mean(top.map(b => b.attrs[k]).filter(Boolean)) || 0 })) };
  }

  /* ---------- discovery ---------- */
  const firstSentence = s => (String(s || '').match(/^.*?[.!?](\s|$)/) || [s || ''])[0].trim();
  function discovery(c) {
    const tried = new Set(c.beans.flatMap(b => C().origins(b).map(o => o.country))), triedP = new Set(c.beans.flatMap(b => C().origins(b).map(o => lc(o.process || ''))));
    const out = [], origins = KB().origins, top = leaders.origins(c).slice(0, 2);
    top.forEach(t => ((origins[t.key] || {}).neighbours || []).forEach(nb => {
      if (!tried.has(nb) && origins[nb] && !out.some(o => o.name === nb)) out.push({ type: 'origin', name: nb, reason: 'A neighbour of ' + t.key + ', which you rate ' + r1(t.mean) + '★. ' + firstSentence(origins[nb].primer), ask: 'Ask for ' + nb + ' lots' + (origins[nb].profile ? ' with ' + list(origins[nb].profile.slice(0, 3)).toLowerCase() : '') + '.' });
    }));
    Object.keys(origins).filter(k => !tried.has(k) && !out.some(o => o.name === k)).slice(0, Math.max(0, 3 - out.length)).forEach(k => out.push({ type: 'origin', name: k, reason: firstSentence(origins[k].primer), ask: origins[k].lookFor || 'Ask the barista what they have from ' + k + '.' }));
    Object.entries(KB().processes).filter(([p]) => !triedP.has(lc(p))).slice(0, 2).forEach(([p, v]) => out.push({ type: 'process', name: p, reason: 'You have not tried a ' + lc(p) + ' coffee yet. ' + (v.cupEffect || ''), ask: 'Ask for a ' + lc(p) + ' lot. ' + (v.brewTip || '') }));
    return out;
  }
  const hasOrigin = (bean, name) => C().origins(bean).some(o => o.country === name);
  const hasProcess = (bean, name) => C().origins(bean).some(o => o.process === name);
  function statsFor(c, test) {
    const beans = c.beans.filter(test), ids = new Set(beans.map(b => b.id)), cups = c.rated.filter(b => ids.has(b.beanId)), blends = new Set(beans.filter(C().isBlend).map(b => b.id));
    return { bags: ids.size, cups: c.brews.filter(b => ids.has(b.beanId)).length, mean: mean(cups.map(b => b.rating)), blendBags: blends.size, blendCups: c.brews.filter(b => blends.has(b.beanId)).length };
  }

  /* ---------- per-bag facts ---------- */
  function beanStats(bean, brews) {
    const mine = brews.filter(b => b.beanId === bean.id).sort((a, b) => b.at - a.at);
    const ratedMine = rated(mine), best = ratedMine.slice().sort((a, b) => b.rating - a.rating || b.at - a.at)[0] || null;
    const judged = mine.flatMap(b => Object.values(b.bagMatch || {}));
    return { brews: mine, cups: mine.length, avg: mean(ratedMine.map(b => b.rating)), best,
      remaining: bean.weightG ? Math.max(0, Math.round(bean.weightG - sum(mine.map(b => b.doseG || 0)))) : null,
      hit: judged.length ? Math.round(100 * (judged.filter(x => x === 'found').length + judged.filter(x => x === 'faint').length / 2) / judged.length) : null };
  }

  /* ---------- diagnosis ---------- */
  const DIR = { under: 'under', over: 'over', uneven: 'uneven', strength: 'strength', freshness: 'fresh' };
  const FLOW = { 'slow-drawdown': 1, clogged: 1, 'hard-press': 1, 'crust-wont-sink': 1, 'fast-drawdown': -1 };
  const VERDICT = { under: 'Under-extracted', over: 'Over-extracted', uneven: 'Uneven', balanced: 'Balanced', strength: 'Strength, not extraction', fresh: 'Freshness', unclear: 'No clear signal' };

  function diagnose(brew, bean, opts) {
    const kb = KB(), grinders = (opts && opts.grinders) || B.db.settings.get().grinders, label = mLabel(brew.method), ml = lc(label);
    const sc = { uneven: 0, under: 0, over: 0, strength: 0, fresh: 0 }, why = { uneven: [], under: [], over: [], strength: [], fresh: [] };
    const add = (k, pts, long, short) => { sc[k] += pts; why[k].push({ t: long, s: short || long }); };
    const a = brew.attrs || {}, t = total(brew), tg = C().targetTotal(brew.method), ratio = brew.ratio || (brew.doseG && brew.waterG / brew.doseG);
    const days = bean && bean.roastDate ? C().daysBetween(bean.roastDate, brew.at) : null;
    const light = bean && (bean.roastLevel === 'light' || bean.roastLevel === 'medium-light');
    let flow = 0, flowWord = '';

    (brew.issues || []).forEach(id => {
      const it = kb.issues.find(i => i.id === id); if (!it) return;
      if (FLOW[id]) { flow += FLOW[id]; flowWord = flowWord || lc(it.label); }
      if (DIR[it.direction]) add(DIR[it.direction], 2, 'You marked it ' + lc(it.label) + '.', lc(it.label));
    });
    if (a.acidity >= 4 && a.sweetness <= 2) add('under', 2, 'Sharp acidity with little sweetness is the classic under-extracted pairing.', 'sharp, not sweet');
    if (a.bitterness >= 4) add('over', 2, 'Bitterness scored ' + a.bitterness + ' out of 5, which points to over-extraction.', 'bitter');
    let timeDir = 0;
    if (t) {
      const span = C().fmtTime(tg[0]) + ' to ' + C().fmtTime(tg[1]);
      if (t < tg[0] * 0.9) { add('under', 1, 'The ' + (brew.method === 'frenchpress' ? 'steep' : 'brew') + ' took ' + C().fmtTime(t) + ', shorter than the ' + span + ' target.', 'short time ' + C().fmtTime(t) + ' vs ' + span + ' target'); timeDir = -1; }
      else if (t > tg[1] * 1.1) { add('over', 1, 'The ' + (brew.method === 'frenchpress' ? 'steep' : 'brew') + ' took ' + C().fmtTime(t) + ', longer than the ' + span + ' target.', 'long time ' + C().fmtTime(t) + ' vs ' + span + ' target'); timeDir = 1; }
    }
    if (ratio > 18.5) add('strength', 2, '1:' + r1(ratio) + ' is on the weak side. The recipe, not the extraction, is thinning the cup.', 'weak ratio');
    else if (ratio && ratio < 14.5) add('strength', 2, '1:' + r1(ratio) + ' is on the strong side. Strength is a ratio choice, not an extraction fault.', 'strong ratio');
    if (days != null && days >= 0) {
      if (days < 5) add('fresh', 1.5, 'Only ' + days + ' days off roast. Gas still in the beans blocks even extraction.', days + ' days off roast');
      else if (days > 45) add('fresh', light ? 2 : 1, days + ' days off roast is past the best, and ' + (light ? 'light roasts fade fast.' : 'aromatics are fading.'), days + ' days off roast');
    }
    if (light && brew.tempC && brew.tempC < 92 && brew.method !== 'frenchpress') add('under', 1, brew.tempC + ' °C is cool for a light roast, which wants hotter water.', 'cool water');
    const gi = brew.grind && brew.grind.index, def = C().n((kb.methods[brew.method] || {}).grindIndex, 5);
    if (gi != null && gi >= def + 1.5) add('under', 0.7, 'This grind is coarser than the usual for ' + ml + '.', 'coarse grind');
    if (gi != null && gi <= def - 1.5) add('over', 0.7, 'This grind is finer than the usual for ' + ml + '.', 'fine grind');

    let key = Object.entries(sc).sort((x, y) => y[1] - x[1])[0];
    key = key[1] >= 1.5 ? key[0] : null;
    if (sc.under >= 2 && sc.over >= 2) key = 'uneven';
    const verdict = key || ((brew.rating || 0) >= 3.5 ? 'balanced' : 'unclear');
    const reasons = (key === 'uneven' ? [...why.uneven, ...why.under, ...why.over] : key ? why[key] : []).map(r => r.t).slice(0, 4);
    const evidence = (key === 'uneven' ? [...why.under, ...why.over] : key ? why[key] : []).map(r => r.s).slice(0, 3);

    let grindDir = Math.sign(flow);
    if (verdict === 'under' || verdict === 'over') { const v = verdict === 'under' ? -1 : 1; grindDir = !grindDir || grindDir === v ? v : 0; }
    else if (!grindDir && timeDir && brew.method !== 'frenchpress') grindDir = -timeDir;
    const grindWhy = grindDir > 0 ? (flowWord ? 'it ran slow' : 'it tasted bitter') : grindDir < 0 ? (flowWord ? 'it ran fast' : 'it tasted sour') : '';

    /* next time: one change at a time. When the café ground the bag the grind is fixed, so the levers you control come first
       and the grind becomes "next bag, ask for ..." */
    const gr = brew.grind || {}, g = C().grinderByName(gr.grinder, grinders), fixed = gr.source !== 'home';
    const grindLine = dir => {
      const w = dir > 0 ? 'coarser' : 'finer';
      if (fixed) return 'Next bag, ask the café for one step ' + w + ' (' + C().askStep(gr, dir) + ').';
      if (!(gr.setting != null && g)) return 'Grind a notch ' + w + '.';
      const step = C().stepClicks(g), to = C().clamp(+gr.setting + dir * step, g.min, g.max);
      return 'Grind ' + (step === 1 ? 'one step ' : 'a step ') + w + ': ' + gr.setting + ' → ' + to + ' ' + (g.unit === 'clicks' ? 'clicks' : 'on the dial') + '.';
    };
    const order = (levers, grind) => (fixed ? [...levers, grind] : [grind, ...levers]).filter(Boolean);
    const dose = brew.doseG, water = brew.waterG, fp = brew.method === 'frenchpress', ap = brew.method === 'aeropress';
    const hotter = brew.tempC && brew.tempC < 97 ? 'Raise the water to ' + Math.min(98, brew.tempC + 2) + ' °C.' : null;
    const cooler = brew.tempC && brew.tempC > 88 ? 'Drop the water to ' + (brew.tempC - 2) + ' °C.' : null;
    let next, headline;
    if (verdict === 'under') {
      headline = 'This cup looks under-extracted. The water did not pull enough sweetness out of the coffee.';
      const longer = fp ? 'Steep a minute longer, to ' + C().fmtTime((t || 600) + 60) + '.' : ap ? 'Steep 30 seconds longer before you press.' : 'Pour a little slower and swirl once after the bloom, so the water stays in contact longer.';
      next = order([hotter, longer], grindLine(grindDir || -1));
    } else if (verdict === 'over') {
      headline = 'This cup looks over-extracted. Bitterness is covering the delicate notes.';
      const shorter = fp ? 'Shorten the steep by a minute, to ' + C().fmtTime(Math.max(180, (t || 600) - 60)) + '.' : ap ? 'Press 30 seconds sooner.' : 'Pour a little faster and skip the final swirl.';
      next = order([cooler, shorter], grindLine(grindDir || 1));
    } else if (verdict === 'uneven') {
      headline = 'Uneven extraction. Part of the coffee was pulled hard while another part was barely touched.';
      next = order([brew.method === 'pourover' ? 'Pour in slow, even circles and give the bed a gentle swirl after the last pour.' : fp ? 'Stir the crust gently, skim, and let it settle before you plunge.' : 'Stir for ten seconds, then press at a steady pace.',
        'Rinse the filter and level the bed before you start.'], flow ? grindLine(flow) : null);
    } else if (verdict === 'strength') {
      const weak = ratio > 16.7, nr = r1(weak ? Math.max(15, ratio - 1.5) : Math.min(17, ratio + 1.5));
      headline = 'This is about strength, not extraction. The recipe made the cup ' + (weak ? 'weaker' : 'stronger') + ' than you wanted.';
      next = ['Try 1:' + nr + (water ? ': ' + r1(water / nr) + ' g coffee for ' + water + ' g water.' : '.'), 'Keep the time the same so you can see the ratio change on its own.'];
    } else if (verdict === 'fresh') {
      const young = days != null && days < 5;
      headline = young ? 'Freshness is the story. The coffee is still degassing, so extraction runs patchy.' : 'Freshness is the story. The coffee is past its best and the aromatics are fading.';
      next = order([young ? 'Rest the bag a few more days, or bloom 45 to 60 seconds and swirl to release gas.' : 'Use it up soon and brew a little hotter to wake it up.'], flow ? grindLine(flow) : null);
    } else if (verdict === 'balanced') {
      headline = 'A balanced cup. Whatever you did here, keep it.';
      next = ['Save this recipe as your house version.', flow ? grindLine(flow) : null, 'To explore, change just one thing next time, such as water temperature.'].filter(Boolean);
    } else {
      headline = 'No clear extraction signal here, so the recipe is not the obvious suspect.';
      next = ['Taste it again as it cools. Flavours open up between 50 and 60 °C.', 'Then change one thing, starting with water temperature or pour speed.'];
    }
    if (next.length > 1 && verdict !== 'balanced' && verdict !== 'unclear') next.push('Change one thing at a time.');

    /* bag notes versus the cup */
    const notes = (bean && bean.bagNotes) || [], bm = brew.bagMatch || {};
    const found = notes.filter(n => bm[n] === 'found'), faint = notes.filter(n => bm[n] === 'faint'), missed = notes.filter(n => bm[n] === 'missed');
    let bagNotes = null;
    if (notes.length && (found.length + faint.length + missed.length)) {
      let text = 'You found ' + found.length + ' of ' + notes.length + ' notes' + (faint.length ? ' (' + faint.length + ' faint)' : '') + '.';
      if (missed.length) {
        const delicate = missed.some(n => /fruit|floral|berr|citrus|stone|flower/i.test(familyOf(n).family + ' ' + familyOf(n).sub));
        const miss = 'Missing ' + list(missed.map(lc)) + ' ';
        if (verdict === 'under') text += ' ' + miss + 'is consistent with under-extraction' + (evidence.length ? ': ' + list(evidence) + '. ' : '. ') + 'Under-extraction mutes sweetness' + (delicate ? ' and fruit.' : '.');
        else if (verdict === 'over') text += ' ' + miss + 'fits over-extraction' + (evidence.length ? ' (' + list(evidence) + ')' : '') + ': bitterness masks delicate notes.';
        else text += ' Nothing here points to extraction, so ' + list(missed.map(lc)) + (missed.length > 1 ? ' may be' : ' may be') + ' down to freshness' + (days != null ? ' (' + days + ' days off roast)' : '') + ', your water or palate calibration. Notes are a roaster’s shorthand, not a promise; try tasting it as it cools.';
      } else if (faint.length) text += ' The faint ones often open up as the cup cools.';
      else text += ' That is the recipe doing its job.';
      bagNotes = { found, faint, missed, text };
    }
    return { verdict, verdictLabel: VERDICT[verdict], headline, reasons, nextTime: next, fixed, bagNotes, grindDir, grindWhy, scores: sc };
  }


  /* extraction map: a simplified brew control chart. x is under (-1) to over (+1) extraction, y is weak (-1) to strong (+1), both read from the diagnosis evidence */
  function mapPoint(brew, dx) {
    const sc = (dx && dx.scores) || { under: 0, over: 0, uneven: 0 }, ratio = brew.ratio || (brew.doseG && brew.waterG / brew.doseG) || 16.7, iss = brew.issues || [], a = brew.attrs || {};
    let x = (sc.over - sc.under) / 3.5;
    if (a.bitterness >= 4) x += 0.15; if (a.sweetness >= 4 && a.bitterness <= 2) x *= 0.5;
    let y = (16.7 - ratio) / 3.2;
    if (iss.includes('weak')) y = Math.min(y - 0.3, -0.45);
    if (iss.includes('strong')) y = Math.max(y + 0.3, 0.45);
    if (a.body) y += (a.body - 3) * 0.06;
    const clip = v => Math.max(-0.92, Math.min(0.92, v));
    return { x: clip(x), y: clip(y), uneven: dx ? dx.verdict === 'uneven' || sc.uneven >= 2 : false };
  }

  /* the recipe behind your best-rated cups (optionally for one method or one bag): typical ratio, bloom, total time and temperature, plus what to ask the café for */
  function bestRecipe(c, o) {
    o = o || {};
    const pool = c.rated.filter(b => (!o.method || b.method === o.method) && (!o.beanId || b.beanId === o.beanId));
    if (!pool.length) return null;
    const max = Math.max(...pool.map(b => b.rating));
    let top = pool.filter(b => b.rating >= Math.max(max - 0.5, 4)); if (!top.length) top = pool.filter(b => b.rating === max);
    top = top.sort((a, b) => b.rating - a.rating || b.at - a.at).slice(0, 6);
    const med = arr => { const v = arr.filter(x => Number.isFinite(x) && x > 0).sort((x, y) => x - y); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
    const idx = top.map(b => b.grind && b.grind.index).filter(Number.isFinite), shop = top.map(b => b.grind).filter(g => g && g.source === 'shop' && g.setting != null);
    const sameSetting = shop.length === top.length && shop.every(g => g.setting === shop[0].setting && g.grinder === shop[0].grinder);
    const d = idx.length ? C().nearestDescriptor(mean(idx)) : null;
    return { n: top.length, avg: mean(top.map(b => b.rating)), cup: top[0],
      ratio: med(top.map(b => b.ratio || (b.doseG && b.waterG / b.doseG))), bloomS: med(top.map(b => { const v = b.timing && b.timing.bloomS; return v >= 10 && v <= 180 ? v : null; })),
      totalS: med(top.map(total)), tempC: med(top.map(b => b.tempC)), doseG: med(top.map(b => b.doseG)), waterG: med(top.map(b => b.waterG)),
      ask: sameSetting ? 'setting ' + shop[0].setting + (shop[0].grinder ? ' on the ' + shop[0].grinder.toLowerCase() : '') : d ? lc(d.label) + ', like ' + d.like.split(',')[0].trim() : null };
  }

  /* ---------- roaster note ---------- */
  function roasterNote(bean, brews, settings) {
    const st = beanStats(bean, brews), best = st.best, kb = KB();
    const lines = ['Hi ' + (bean.roaster || 'there') + ' team,', ''];
    const blend = C().isBlend(bean), comps = C().origins(bean);
    lines.push('I picked up your ' + bean.name + (blend ? ' (a blend of ' + list(comps.map(o => (o.process ? lc(o.process) + ' ' : '') + o.country)) + ')' : bean.country ? ' from ' + bean.country : '') + (!blend && bean.process ? ' (' + lc(bean.process) + ')' : '') + (bean.boughtFrom ? ' at ' + bean.boughtFrom : '') + ' and wanted to say thank you. ' +
      (st.cups ? 'I have brewed it ' + st.cups + (st.cups === 1 ? ' time' : ' times') + ' so far' + (st.avg ? ', averaging ' + r1(st.avg) + ' out of 5.' : '.') : 'I am about to brew it for the first time.'));
    if (best) {
      const d = new Date(best.at), g = best.grind || {}, gdesc = g.source === 'home' && g.setting != null ? 'ground at ' + g.setting + ' on my ' + g.grinder : 'ground by the café (' + lc(g.descriptor || (g.setting != null ? 'setting ' + g.setting : 'for pour over')) + ')';
      const fresh = bean.roastDate ? C().daysBetween(bean.roastDate, best.at) : null;
      lines.push('', 'My best cup (' + best.rating + ' stars) was a ' + lc(mLabel(best.method)) + ': ' + best.doseG + ' g of coffee to ' + best.waterG + ' g of water, ' + best.tempC + ' °C, ' + gdesc + (total(best) ? ', ' + C().fmtTime(total(best)) + ' total' : '') + (fresh != null ? ', about ' + fresh + ' days off roast' : '') + '. ' + d.toLocaleDateString('en-CA', { month: 'long', day: 'numeric' }) + ' was a good morning.');
      const tasted = [...tastedSet(best)];
      const bm = Object.entries(best.bagMatch || {});
      if (tasted.length) lines.push('I tasted ' + list(tasted.map(lc)) + '. ' + (bean.bagNotes.length ? 'Of the notes on your bag (' + list(bean.bagNotes.map(lc)) + '), I found ' + bm.filter(e => e[1] === 'found').length + (bm.some(e => e[1] === 'faint') ? ' plus ' + bm.filter(e => e[1] === 'faint').length + ' faint ones' : '') + '.' : ''));
      const a = best.attrs || {}, top = Object.entries(a).sort((x, y) => y[1] - x[1])[0];
      if (top && top[1] >= 4) lines.push('What stood out most was the ' + top[0] + '. It was ' + (top[0] === 'clarity' ? 'beautifully clean' : top[0] === 'sweetness' ? 'properly sweet' : top[0] === 'body' ? 'lovely and round' : top[0] === 'acidity' ? 'bright without being sharp' : 'really well done') + '.');
    }
    const missed = [...new Set(st.brews.flatMap(b => Object.entries(b.bagMatch || {}).filter(e => e[1] === 'missed').map(e => e[0])))];
    if (missed.length) lines.push('', 'The one thing I could not find was ' + list(missed.map(lc)) + ', though I am happy to believe that is my brewing. Any tips for coaxing it out?');
    const procQ = { washed: 'Was there a long cold soak before washing, and did the lot ferment in tanks or in water?', natural: 'How long did it dry on the beds, and how often was it turned?', honey: 'How much of the mucilage was left on, and how long did it dry?' };
    const q = procQ[lc(bean.process || '')] || (bean.process ? 'Could you tell me a little about how the ' + lc(bean.process) + ' process was handled?' : 'Could you tell me a little about how this lot was processed?');
    if (blend) lines.push('', 'I am curious about the blend. What does each of the ' + list(comps.map(o => o.country)) + ' lots bring to it, and do the proportions change from batch to batch?');
    else lines.push('', 'I am curious about this lot. ' + q + (bean.altitudeM ? ' It grows at around ' + bean.altitudeM + ' m, and I wonder how much of the character comes from the altitude.' : '') + (bean.station ? ' I would love to hear about ' + bean.station + '.' : ''));
    lines.push('', 'Thank you for the care that goes into these. I will be back for the next one' + (!blend && bean.region ? ' from ' + bean.region : '') + '.', '', 'Cheers,');
    return lines.join('\n');
  }

  /* ---------- per-bag memory: what this bag's rated pour overs say, and how the last change worked ---------- */
  const SLOWI = ['clogged', 'slow-drawdown', 'hard-press', 'crust-wont-sink'];
  /* 'slow', 'fast' or 'ok' for one cup: the time against the target (plus or minus 30 s) or the flow issues */
  function flowOf(brew) {
    const tg = C().targetTotal(brew.method || 'pourover'), t = total(brew), is = brew.issues || [];
    if ((t && t > tg[1] + 30) || is.some(i => SLOWI.includes(i))) return 'slow';
    if ((t && t < tg[0] - 30) || is.includes('fast-drawdown')) return 'fast';
    return 'ok';
  }
  function bagProfile(bean, method, brews) {
    method = method || 'pourover';
    if (!bean || method !== 'pourover') return null;
    brews = brews || (B.app && B.app.state.brews) || [];
    const cups = brews.filter(b => b.beanId === bean.id && b.method === method && b.rating != null && !b.pending).sort((a, b) => a.at - b.at);
    if (!cups.length) return null;
    const tg = C().targetTotal(method), mid = (tg[0] + tg[1]) / 2, off = b => { const t = total(b); return t ? Math.abs(t - mid) : null; };
    const closer = (a, b) => { const x = off(a), y = off(b); return x != null && y != null && x < y; };
    /* walk the adjusted cups in order: a cup that beat the one before it keeps its changes; one that did not has its primary change set aside */
    let base = [], failed = [], outcome = null;
    cups.forEach((c, i) => {
      if (!i || c.variant !== 'adjusted') return;
      const prev = cups[i - 1], improved = c.rating > prev.rating || (c.rating >= prev.rating && closer(c, prev)), adj = c.adjustments || [], had = base.map(a => a.k);
      let delta = adj.filter(a => !had.includes(a.k)); if (!delta.length) delta = adj;
      if (improved) base = adj.slice(); else { if (delta[0]) failed.push(delta[0].k); base = base.filter(a => !delta.some(d => d.k === a.k)); }
      if (i === cups.length - 1) outcome = { improved, cup: c, prev, delta };
    });
    const last = cups[cups.length - 1], lt = total(last), ts = cups.map(total).filter(Boolean).sort((a, b) => a - b), dx = diagnose(last, bean, {});
    const is = last.issues || [], lab = id => lc((KB().issues.find(i => i.id === id) || { label: id }).label), isFlow = id => SLOWI.includes(id) || id === 'fast-drawdown';
    const taste = { verdict: dx.verdict, verdictLabel: dx.verdictLabel, sour: is.includes('sour') || dx.verdict === 'under', bitter: is.includes('bitter') || is.includes('astringent'), strong: is.includes('strong'), weak: is.includes('weak'),
      uneven: dx.verdict === 'uneven' || is.some(i => ['channeling', 'uneven-bed', 'silty'].includes(i)) };
    const best = cups.reduce((a, b) => (b.rating >= a.rating ? b : a));
    const evidence = 'Last cup: ' + [lt ? C().fmtTime(lt) : '', is.filter(isFlow).map(lab).join(', '), is.filter(i => !isFlow(i)).map(lab).join(' + '), last.rating].filter(Boolean).join(', ');
    let outcomeText = '';
    if (outcome) {
      const a = outcome.prev, b = outcome.cup, ta = total(a), tb = total(b), noun = outcome.delta[0] ? C().leverNoun(outcome.delta[0]) : 'That change', bits = [];
      if (ta && tb && ta !== tb) bits.push('drawdown from ' + C().fmtTime(ta) + ' to ' + C().fmtTime(tb));
      if (a.rating !== b.rating) bits.push('the score from ' + a.rating + ' to ' + b.rating);
      outcomeText = (bits.length ? noun + ' ' + (outcome.improved ? 'brought ' : 'took ') + bits.join(' and ') + '.' : noun + ' left the cup where it was (' + b.rating + ').') + (outcome.improved ? ' Keeping it.' : ' Going back to the previous recipe.');
    }
    return { method, n: cups.length, last, lastTotalS: lt, medianTotalS: ts.length ? (ts.length % 2 ? ts[(ts.length - 1) / 2] : (ts[ts.length / 2 - 1] + ts[ts.length / 2]) / 2) : null, targetS: tg,
      flow: flowOf(last), taste, best, base, failed, outcome, outcomeText, evidence, fixed: (last.grind || {}).source !== 'home' };
  }
  /* the adjusted recipe for a bag's next pour over (or null), from the standard recipe for its roast */
  function bagAdvice(bean, method, brews, settings, waterG, brewer) {
    const profile = bagProfile(bean, method, brews); if (!profile) return { profile: null, ad: null };
    const base = C().standardBase(bean, method, brewer, settings || B.db.settings.get(), waterG);
    return { profile, ad: C().adapt(base, profile, bean) };
  }
  /* "Next time" for the diagnosis, from the same adapt logic as the Brew screen so advice never disagrees */
  function nextAdvice(bean, method, brews, settings, waterG, brewer) {
    const { profile, ad } = bagAdvice(bean, method, brews, settings, waterG, brewer);
    if (!profile) return null;
    const out = { outcome: profile.outcomeText || '', first: '', more: [] };
    if (!ad) return out;
    const lines = ad.changes.map(c => c.say);
    if (ad.mode === 'repeat') { out.first = 'Repeat your best recipe: ' + ad.summary + '.'; out.more = lines; }
    else { out.first = lines[0]; out.more = lines.slice(1); }
    if (ad.drawdown) out.more.push(ad.drawdown.text + '.');
    if (ad.nextBagNote) out.more.push(ad.nextBagNote);
    return out;
  }

  B.insights = { tossLine, MIN_N, mean, r1, quantile, shrink, canon, familyOf, noteLabel, parseNotes, flowOf, bagProfile, bagAdvice, nextAdvice, ctx, overview, favourites, topNotes, leaders, sweetSpots, freshnessCurve, issueStats, noteAccuracy, palate, discovery, bestRecipe, statsFor, hasOrigin, hasProcess, beanStats, diagnose, roasterNote, mapPoint, tastedSet, list, lc, mLabel, total };
})();
