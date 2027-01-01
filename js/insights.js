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

  /* Sample data is a demo, never a signal: once any real cup exists the sample bags and cups drop out of every number.
     A notebook that holds only the sample shows the sample, so "Try sample data" still demonstrates the screen. */
  function real(beans, brews) {
    beans = beans || []; brews = brews || [];
    if (!brews.some(b => !b.sample)) return { beans, brews, sample: brews.length > 0 };
    return { beans: beans.filter(b => !b.sample), brews: brews.filter(b => !b.sample), sample: false };
  }
  /* the analytics context: pending cups are not cups yet; unrated ones count as brewed but never feed a rating statistic */
  function ctx(beans, brews) {
    const r = real(beans, brews), bs = r.brews.filter(b => !b.pending), map = new Map(r.beans.map(b => [b.id, b]));
    return { beans: r.beans, brews: bs, sample: r.sample, bean: id => map.get(id), rated: rated(bs), prior: mean(rated(bs).map(b => b.rating)) || 3.5 };
  }

  /* A bag's coffee score: the mean of its best half of rated cups (at least 1, at most its top 3). Early dial-in cups do not count against the coffee. */
  const bagCoffee = rs => { const v = rs.slice().sort((a, b) => b - a), k = Math.min(3, Math.max(1, Math.ceil(v.length / 2))); return mean(v.slice(0, k)); };
  /* Leaderboard of coffees. Each bag counts once, at its coffee score, credited to every key by share (a blend counts toward each component).
     Shrunk toward the overall cup average with confidence capped at 3 cups per bag. n is cups, mean is the plain cup average, coffee the unshrunk bag score. */
  function board(c, keyFn) {
    const bags = new Map();
    c.rated.forEach(b => { const e = bags.get(b.beanId) || []; e.push(b); bags.set(b.beanId, e); });
    const groups = new Map();
    bags.forEach((cs, id) => {
      const bean = c.bean(id); if (!bean) return;
      const per = new Map();
      [].concat(keyFn(bean, cs[0]) || []).forEach(k => { const e = typeof k === 'object' && k ? k : { key: k, w: 1 }; if (e.key) per.set(e.key, (per.get(e.key) || 0) + (e.w == null ? 1 : e.w)); });
      const rs = cs.map(b => b.rating);
      per.forEach((w, key) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ w, n: rs.length, sum: sum(rs), coffee: bagCoffee(rs), blend: C().isBlend(bean) }); });
    });
    return [...groups].map(([key, v]) => { const sw = sum(v.map(x => x.w * x.n)), cw = sum(v.map(x => x.w * Math.min(x.n, 3))), cs = sum(v.map(x => x.w * Math.min(x.n, 3) * x.coffee));
      return { key, n: sum(v.map(x => x.n)), sw, mean: sum(v.map(x => x.w * x.sum)) / sw, coffee: cs / cw, score: (cs + c.prior * 3) / (cw + 3), blend: v.some(x => x.blend), thin: sum(v.map(x => x.n)) < 3 || sw < 2 }; })
      /* a thinly sampled item (under 3 cups, or under 2 cups' worth of share) is listed after every well-sampled one, however high it scores */
      .sort((a, b) => (a.thin ? 1 : 0) - (b.thin ? 1 : 0) || b.score - a.score || b.n - a.n);
  }
  const tastedSet = b => new Set([...(b.tasted || []), ...Object.entries(b.bagMatch || {}).filter(e => e[1] === 'found').map(e => e[0])]);

  /* ---------- coffee styles: specialty, mass market and the owner's own, each with its own profile and its own scale ---------- */
  /* a cached beanId to style lookup, so one pass over the cups reads the settings once */
  function styleMap(beans, settings) {
    const st = settings || B.db.settings.get(), byId = new Map((beans || []).map(b => [b.id, b])), m = new Map();
    return id => { if (!m.has(id)) { const b = byId.get(id); m.set(id, b ? C().styleOf(b, beans, st) : null); } return m.get(id); };
  }
  /* the styles that have at least one rated cup, in the order the owner sees them */
  function ratedStyles(c, settings) {
    const sm = styleMap(c.beans, settings), have = new Set(c.rated.map(b => sm(b.beanId)).filter(Boolean));
    return C().styles(settings).filter(s => have.has(s.id));
  }
  /* the analytics context narrowed to one style, with its own average as the yardstick: mass-market coffee is judged against mass-market coffee */
  function styleCtx(c, style, settings) {
    if (!style || style === 'all') return c;
    const sm = styleMap(c.beans, settings), beans = c.beans.filter(b => sm(b.id) === style), brews = c.brews.filter(b => sm(b.beanId) === style), rs = rated(brews);
    return { beans, brews, rated: rs, sample: c.sample, bean: c.bean, prior: mean(rs.map(b => b.rating)) || 3.5 };
  }
  /* the profile Brew uses for one bag: its own style's, or everything when that style has under 3 rated cups (and says so).
     With a single style in the notebook this is exactly the all-cups profile. */
  function styleProfile(brews, beans, bean, settings) {
    const all = palate(brews, beans, {});
    if (!bean) return all;
    const r = real(beans, brews), style = C().styleOf(bean, r.beans, settings), sm = styleMap(r.beans, settings);
    const cs = r.brews.filter(b => b.rating != null && !b.pending && sm(b.beanId)), mine = cs.filter(b => sm(b.beanId) === style).length;
    if (mine === cs.length) return Object.assign(all, { style });
    if (mine < MIN_N) return Object.assign(all, { style, fallback: true, conf: 'early', confLabel: 'early read' });
    return Object.assign(palate(brews, beans, { style, settings, min: MIN_N }), { style });
  }
  /* penalty analysis of the just-about-right answers: how far the average score drops when a thing is not just right.
     Needs 3 cups marked that way and 3 marked just right. One line per attribute, the costlier direction. */
  const PENALTY = [['strength', 'Too strong', 'Too weak'], ['acidity', 'Too sharp', 'Too flat'], ['bitterness', 'Too bitter', 'Too little bitterness']];
  function penalties(cups) {
    const out = [];
    PENALTY.forEach(([key, over, under]) => {
      const of = v => cups.filter(b => b.rating != null && b.jar && b.jar[key] === v).map(b => b.rating), right = of(0);
      if (right.length < MIN_N) return;
      const worst = [[1, over], [-1, under]].map(([v, label]) => { const g = of(v); return g.length >= MIN_N ? { key, dir: v, label, n: g.length, right: right.length, cost: mean(right) - mean(g) } : null; })
        .filter(x => x && x.cost >= 0.25).sort((a, b) => b.cost - a.cost)[0];
      if (worst) out.push(Object.assign(worst, { line: worst.label + ' costs you about ' + worst.cost.toFixed(1) + ' points (' + worst.n + ' cups, against ' + worst.right + ' just right)' }));
    });
    return out.sort((a, b) => b.cost - a.cost);
  }

  /* ---------- overview, favourites, notes ---------- */
  function overview(c) {
    const day = at => { const d = new Date(at); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); };
    const now = new Date(), month = c.rated.filter(b => { const d = new Date(b.at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
    const days = new Set(c.brews.map(b => b.at && day(b.at)));
    let streak = 0; const d = new Date();
    if (!days.has(day(d))) d.setDate(d.getDate() - 1);
    while (days.has(day(d))) { streak++; d.setDate(d.getDate() - 1); }
    /* every figure here is over rated cups, so "7 cups across 2 bags" and the average share one denominator (a blend is one bag, however many origins it has) */
    const per = new Map(); c.rated.forEach(b => { const e = per.get(b.beanId) || []; e.push(b.rating); per.set(b.beanId, e); });
    const bagsR = [...per].map(([id, rs]) => ({ bean: c.bean(id), n: rs.length, mean: mean(rs), max: Math.max(...rs) })).filter(x => x.bean);
    const byN = bagsR.slice().sort((a, b) => b.n - a.n || b.mean - a.mean);
    /* "the one you keep coming back to" needs repeat behaviour: the most-brewed bag, at least 3 cups, strictly ahead of the next */
    const most = byN[0] && byN[0].n >= 3 && (!byN[1] || byN[0].n > byN[1].n) ? byN[0] : null;
    /* the single highest-rated cup's bag, stated with its own cup count; none when every cup scored alike */
    const max = c.rated.length ? Math.max(...c.rated.map(b => b.rating)) : null, lo = c.rated.length ? Math.min(...c.rated.map(b => b.rating)) : null;
    const topBag = max != null && max > lo ? bagsR.filter(x => x.max === max).sort((a, b) => b.mean - a.mean || b.n - a.n)[0] : null;
    return { cups: c.rated.length, bags: per.size, brewed: c.brews.length, avg: mean(c.rated.map(b => b.rating)), max, month: month.length, streak, most, topBag };
  }
  const favourites = c => board(c, (bean) => bean.id).map(x => Object.assign(x, { bean: c.bean(x.key) }));

  /* what he tasted, by how many cups it turned up in (not by how well those cups scored: that is the palate's job) */
  function topNotes(c) {
    const w = new Map();
    c.rated.forEach(b => new Set([...tastedSet(b)].filter(n => !defectOf(n, c.bean(b.beanId))).map(canon)).forEach(k => { const e = w.get(k) || { note: k, count: 0, rsum: 0 }; e.count++; e.rsum += b.rating; w.set(k, e); }));
    const notes = [...w.values()].map(e => { const f = familyOf(e.note); return Object.assign(e, { weight: e.count, avg: e.rsum / e.count, family: f.family, color: f.color }); }).sort((a, b) => b.count - a.count || b.rsum - a.rsum);
    const fam = new Map();
    notes.forEach(n => { const e = fam.get(n.family) || { family: n.family, color: n.color, weight: 0 }; e.weight += n.count; fam.set(n.family, e); });
    return { notes, families: [...fam.values()].sort((a, b) => b.weight - a.weight), total: sum(notes.map(n => n.count)), cups: c.rated.filter(b => tastedSet(b).size).length };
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
  /* A recipe signature (ratio, temperature, bloom, pours, grind) and a dial-in step per cup: the step counts how many times a bag's recipe has changed so far.
     Roast age and dialling in both march forward with time, so a "freshness" read has to rule the step out before it is believed. */
  const recipeKey = b => { const v = cupVars(b, null); return [v.ratio ? Math.round(v.ratio * 2) / 2 : '', v.temp ? Math.round(v.temp / 2) * 2 : '', v.bloom || '', v.pours, v.grind != null ? Math.round(v.grind) : '', b.variant || ''].join('|'); };
  function dialSteps(cups) {
    const m = new Map(), last = new Map();
    cups.slice().sort((a, b) => a.at - b.at).forEach(b => { const k = recipeKey(b), l = last.get(b.beanId); const st = l ? l.step + (l.key === k ? 0 : 1) : 0; last.set(b.beanId, { key: k, step: st }); m.set(b.id, st); });
    return m;
  }
  function pearson(xs, ys) {
    const n = xs.length; if (n < 3) return null; const mx = mean(xs), my = mean(ys); let sxy = 0, sxx = 0, syy = 0;
    xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; });
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
  }
  function freshnessCurve(c) {
    const steps = dialSteps(c.rated);
    const pts = c.rated.map(b => { const bean = c.bean(b.beanId); const d = bean && C().daysBetween(bean.roastDate, b.at); return d != null && d >= 0 ? { x: d, y: b.rating, id: b.id, bag: b.beanId, step: steps.get(b.id), key: recipeKey(b) } : null; }).filter(Boolean);
    const bags = new Set(pts.map(p => p.bag)).size;
    if (pts.length < MIN_N) return { points: pts, need: MIN_N - pts.length, bags };
    const ys = pts.map(p => p.y).sort((a, b) => a - b), thr = quantile(ys, 0.75), top = pts.filter(p => p.y >= thr);
    const lo = Math.min(...top.map(p => p.x)), hi = Math.max(...top.map(p => p.x)), out = { points: pts, n: pts.length, bags, band: [lo, hi], status: 'tracking' };
    if (ys[0] === ys[ys.length - 1]) { out.status = 'flat'; out.takeaway = 'Every cup so far scored the same, so there is no freshness pattern yet.'; return out; }
    /* a claimed window needs at least 2 bags with 2 or more cups each inside it */
    const win = pts.filter(p => p.x >= lo && p.x <= hi), perBag = new Map(); win.forEach(p => perBag.set(p.bag, (perBag.get(p.bag) || 0) + 1));
    const bagsIn = [...perBag.values()].filter(k => k >= 2).length;
    if (bagsIn >= 2) { out.status = 'claim'; out.takeaway = 'Your best cups came ' + (lo === hi ? lo + ' days' : lo + ' to ' + hi + ' days') + ' after roast (' + win.length + ' cups across ' + bagsIn + ' bags).'; return out; }
    /* or compare inside one bag, using only cups brewed to the same recipe: then roast age is the only thing that moved */
    const groups = new Map(); pts.forEach(p => { const k = p.bag + '#' + p.key; (groups.get(k) || groups.set(k, []).get(k)).push(p); });
    let best = null;
    groups.forEach(g => { if (g.length < 4) return; const xs = g.map(p => p.x).sort((a, b) => a - b); if (xs[xs.length - 1] - xs[0] < 7) return; const cut = quantile(xs, 0.5), a = g.filter(p => p.x <= cut), b = g.filter(p => p.x > cut); if (a.length < 2 || b.length < 2) return; const d = mean(b.map(p => p.y)) - mean(a.map(p => p.y)); if (Math.abs(d) >= 0.5 && (!best || Math.abs(d) > Math.abs(best.d))) best = { d, cut, n: g.length, bag: g[0].bag }; });
    if (best) { const bean = c.bean(best.bag); out.status = 'within'; out.takeaway = 'On the same recipe, ' + (bean ? bean.name : 'one bag') + ' scored ' + Math.abs(best.d).toFixed(1) + (best.d < 0 ? ' lower' : ' higher') + ' past day ' + Math.round(best.cut) + ' (' + best.n + ' cups).'; return out; }
    out.takeaway = 'Too early to separate freshness from dialling in. Tracking.';
    return out;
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
    c.rated.forEach(b => (b.issues || []).forEach(id => {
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
  const delicate = note => /fruit|floral|berr|citrus|stone|flower/i.test(familyOf(note).family + ' ' + familyOf(note).sub);
  function noteAccuracy(c) {
    /* once any cup says it was tasted as it cooled, a delicate note missed in a cup tasted only hot counts half: it may simply not have shown yet */
    const cools = c.rated.some(b => b.tastedCool), hot = new Set();
    const tally = (keyFn) => { const m = new Map(); c.rated.forEach(b => Object.entries(b.bagMatch || {}).forEach(([note, r]) => { const soft = cools && !b.tastedCool && r === 'missed' && delicate(note); if (soft) hot.add(b.id + note); [].concat(keyFn(b, note) || []).forEach(k => { const e = m.get(k) || { key: k, found: 0, n: 0, w: 0 }; e.n++; e.w += soft ? 0.5 : 1; if (r === 'found') e.found++; else if (r === 'faint') e.found += 0.5; m.set(k, e); }); })); return [...m.values()].map(e => Object.assign(e, { pct: Math.round(100 * e.found / e.w) })).sort((a, b) => b.pct - a.pct); };
    const byRoaster = tally(b => (c.bean(b.beanId) || {}).roaster), byMethod = tally(b => b.method);
    const overall = tally(() => 'all')[0];
    const cell = tally((b, note) => b.method + '|' + familyOf(note).family);
    const sentences = [];
    cell.filter(e => e.n >= 3).forEach(e => { const [m, fam] = e.key.split('|'); const fv = tally((b, note) => familyOf(note).family === fam && 'x').find(x => x.n); if (fv && fv.n >= 5 && Math.abs(e.pct - fv.pct) >= 20) sentences.push(mLabel(m) + ' finds ' + (e.pct < fv.pct ? 'fewer ' : 'more ') + lc(fam) + ' notes (' + e.pct + '% vs ' + fv.pct + '% overall).'); });
    const judgedCups = c.rated.filter(b => Object.keys(b.bagMatch || {}).length).length;
    return { overall, byRoaster, byMethod, sentences: sentences.slice(0, 3), judgedCups, hotMissed: hot.size };
  }
  /* ---------- roast and freshness signals ----------
     Tasted notes that are not on the bag can point at the coffee, not the brew: stale (papery, cardboard, flat), roasty (ashy, smoky, burnt, rubbery)
     or underdeveloped (grassy, hay, peanut, vegetal). They are diagnostic, so they never count toward what he likes. A note the roaster printed is never a defect. */
  const DEFECTS = [
    { kind: 'stale', re: /\b(stale|papery|paper|cardboard|cardboardy|flat|muted|dull|dusty|musty|woody)\b/ },
    { kind: 'roasty', re: /\b(ashy|ash|ashtray|smoky|smoke|burnt|burned|charred|acrid|rubber|rubbery|tarry|carbon)\b/ },
    { kind: 'under', re: /\b(grassy|grass|hay|peanut|peanuts|peanutty|vegetal|underdeveloped)\b/ }
  ];
  function defectOf(note, bean) {
    const raw = lc(String(note).trim()); if (!raw) return null;
    if (bean && (bean.bagNotes || []).some(n => lc(n) === raw || lc(canon(n)) === lc(canon(note)))) return null;
    const c = lc(canon(note)), t = c !== raw && noteIndex().has(raw) ? c : raw;
    for (const d of DEFECTS) if (d.re.test(t)) return { kind: d.kind, word: lc(canon(note)) };
    return null;
  }
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const SIGNAL_TAIL = { stale: 'likely staleness, not your brew.', roasty: 'likely a roast that runs dark or over-developed, not your brew.', under: 'possibly an underdeveloped roast, not your brew.' };
  function signalLine(kind, words, days) {
    const w = cap(list(words)), on = days != null ? ' on day ' + days : '';
    if (kind === 'stale' && days != null && days < 21) return w + on + ': unusual this early. Check the roast date and how the bag was stored before blaming your brew.';
    return w + on + ': ' + SIGNAL_TAIL[kind];
  }
  /* the signals one cup logged: [{kind, words, days, line}] */
  function roastSignals(brew, bean) {
    const hits = {}; (brew.tasted || []).forEach(n => { const d = defectOf(n, bean); if (!d) return; const a = hits[d.kind] || (hits[d.kind] = []); if (!a.includes(d.word)) a.push(d.word); });
    const days = bean && bean.roastDate ? C().daysBetween(bean.roastDate, brew.at) : null, dd = days != null && days >= 0 ? days : null;
    return ['stale', 'roasty', 'under'].filter(k => hits[k]).map(k => ({ kind: k, words: hits[k], days: dd, line: signalLine(k, hits[k], dd) }));
  }
  /* across rated cups, per bag: how many cups carried each signal */
  function roastCheck(c) {
    const by = new Map();
    c.rated.forEach(b => { const bean = c.bean(b.beanId); if (!bean) return; const e = by.get(bean.id) || { bean, of: 0, hits: {} }; e.of++; roastSignals(b, bean).forEach(sg => { const h = e.hits[sg.kind] || (e.hits[sg.kind] = { words: [], cups: 0, days: [] }); h.cups++; sg.words.forEach(w => { if (!h.words.includes(w)) h.words.push(w); }); if (sg.days != null) h.days.push(sg.days); }); by.set(bean.id, e); });
    const out = [];
    by.forEach(e => ['stale', 'roasty', 'under'].forEach(k => { const h = e.hits[k]; if (!h) return; const lo = h.days.length ? Math.min(...h.days) : null, hi = h.days.length ? Math.max(...h.days) : null;
      const line = lo == null ? cap(list(h.words)) + ': ' + SIGNAL_TAIL[k] : lo === hi || (k === 'stale' && hi < 21) ? signalLine(k, h.words, lo === hi ? lo : hi) : cap(list(h.words)) + ' on days ' + lo + ' to ' + hi + ': ' + SIGNAL_TAIL[k];
      out.push({ bean: e.bean, kind: k, words: h.words, cups: h.cups, of: e.of, line }); }));
    return out.sort((a, b) => b.cups / b.of - a.cups / a.of || b.cups - a.cups);
  }

  /* ---------- palate: what the owner likes, from rated cups (see palate() further down) ---------- */

  /* ---------- discovery ---------- */
  const firstSentence = s => (String(s || '').match(/^.*?[.!?](\s|$)/) || [s || ''])[0].trim();
  function discovery(c, pal, own) {
    const tried = new Set(c.beans.flatMap(b => C().origins(b).map(o => o.country))), triedP = new Set(c.beans.flatMap(b => C().origins(b).map(o => lc(o.process || ''))));
    const out = [], origins = KB().origins, top = leaders.origins(own || c).filter(x => !x.thin).slice(0, 2), use = !!(pal && pal.ready);
    top.forEach(t => ((origins[t.key] || {}).neighbours || []).forEach(nb => {
      if (!tried.has(nb) && origins[nb] && !out.some(o => o.name === nb)) out.push({ type: 'origin', name: nb, nb: true, reason: 'A neighbour of ' + t.key + ', which you rate ' + r1(t.mean) + '★. ' + firstSentence(origins[nb].primer), ask: 'Ask for ' + nb + ' lots' + (origins[nb].profile ? ' with ' + list(origins[nb].profile.slice(0, 3)).toLowerCase() : '') + '.' });
    }));
    Object.keys(origins).filter(k => !tried.has(k) && !out.some(o => o.name === k)).slice(0, Math.max(0, (use ? 8 : 3) - out.length)).forEach(k => out.push({ type: 'origin', name: k, reason: firstSentence(origins[k].primer), ask: origins[k].lookFor || 'Ask the barista what they have from ' + k + '.' }));
    Object.entries(KB().processes).filter(([p]) => !triedP.has(lc(p))).slice(0, 2).forEach(([p, v]) => out.push({ type: 'process', name: p, reason: 'You have not tried a ' + lc(p) + ' coffee yet. ' + (v.cupEffect || ''), ask: 'Ask for a ' + lc(p) + ' lot. ' + (v.brewTip || '') }));
    if (!use) return out;
    /* rank by how the candidate's usual flavours line up with the families that score well in your cups; neighbours of your best origins get a small bump */
    const famLift = new Map(pal.families.map(f => [f.family, f.lift]));
    out.forEach(x => {
      const notes = x.type === 'origin' ? ((origins[x.name] || {}).profile || []) : ((KB().processes[x.name] || {}).notes || []);
      const fams = [...new Set(notes.map(n => familyOf(n).family))].filter(f => f !== 'Other'), lifts = fams.map(f => famLift.get(f)).filter(v => v != null);
      x.fit = (lifts.length ? mean(lifts) : 0) + (x.nb ? 0.15 : 0);
      const good = fams.filter(f => (famLift.get(f) || 0) > 0.1).map(f => lc(f).replace(/ & .*/, ''));
      if (good.length) { x.reason = 'Fits what you like: you score ' + list(good.slice(0, 2)) + ' notes well. ' + x.reason; x.palate = true; }
    });
    return out.sort((a, b) => (b.fit || 0) - (a.fit || 0)).slice(0, 5);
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
    const judged = ratedMine.flatMap(b => Object.values(b.bagMatch || {}));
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
    /* just-about-right answers are the owner's own reading, so they outrank anything inferred from the numbers */
    const jar = brew.jar || {};
    if (jar.strength) add('strength', 2.5, 'You said it was too ' + (jar.strength > 0 ? 'strong' : 'weak') + '.', 'too ' + (jar.strength > 0 ? 'strong' : 'weak'));
    else if (jar.strength !== 0 && ratio > 18.5) add('strength', 2, '1:' + r1(ratio) + ' is on the weak side. The recipe, not the extraction, is thinning the cup.', 'weak ratio');
    else if (jar.strength !== 0 && ratio && ratio < 14.5) add('strength', 2, '1:' + r1(ratio) + ' is on the strong side. Strength is a ratio choice, not an extraction fault.', 'strong ratio');
    if (jar.acidity === 1) add('under', 2, 'You said it was too sharp, which usually means under-extraction.', 'too sharp');
    else if (jar.acidity === -1) add('over', 1.5, 'You said it was too flat, which can mean the water pulled too much.', 'too flat');
    if (jar.bitterness === 1) add('over', 2, 'You said it was too bitter, which usually means over-extraction.', 'too bitter');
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
    const hotter = brew.tempC && brew.tempC < 97 ? 'Raise the water to ' + C().clamp(brew.tempC + 2, 85, 98) + ' °C.' : null;
    const cooler = brew.tempC && brew.tempC > 88 ? 'Drop the water to ' + C().clamp(brew.tempC - 2, 85, 98) + ' °C.' : null;
    let next, headline;
    if (verdict === 'under') {
      headline = 'This cup looks under-extracted. The water did not pull enough sweetness out of the coffee.';
      const longer = fp ? 'Steep a minute longer, to ' + C().fmtTime((t || 600) + 60) + '.' : ap ? 'Steep 30 seconds longer before you press.' : 'Pour a little slower and swirl once after the bloom, so the water stays in contact longer.';
      next = order([longer, hotter], grindLine(grindDir || -1));
    } else if (verdict === 'over') {
      headline = 'This cup looks over-extracted. Bitterness is covering the delicate notes.';
      const shorter = fp ? 'Shorten the steep by a minute, to ' + C().fmtTime(Math.max(180, (t || 600) - 60)) + '.' : ap ? 'Press 30 seconds sooner.' : 'Pour a little faster and skip the final swirl.';
      next = order([shorter, cooler], grindLine(grindDir || 1));
    } else if (verdict === 'uneven') {
      headline = 'Uneven extraction. Part of the coffee was pulled hard while another part was barely touched.';
      next = order([brew.method === 'pourover' ? 'Pour in slow, even circles and give the bed a gentle swirl after the last pour.' : fp ? 'Stir the crust gently, skim, and let it settle before you plunge.' : 'Stir for ten seconds, then press at a steady pace.',
        'Rinse the filter and level the bed before you start.'], flow ? grindLine(flow) : null);
    } else if (verdict === 'strength') {
      const weak = jar.strength ? jar.strength < 0 : ratio > 16.7, nr = r1(jar.strength ? C().clamp(ratio + (weak ? -0.8 : 0.8), 13, 19) : weak ? Math.max(15, ratio - 1.5) : Math.min(17, ratio + 1.5));
      headline = 'This is about strength, not extraction. The recipe made the cup ' + (weak ? 'weaker' : 'stronger') + ' than you wanted.';
      next = ['Try 1:' + nr + (water ? ': ' + r1(water / nr) + ' g coffee for ' + water + ' g water.' : '.'), 'Keep the time the same so you can see the ratio change on its own.'];
    } else if (verdict === 'fresh') {
      const young = days != null && days < 5;
      headline = young ? 'Freshness is the story. The coffee is still degassing, so extraction runs patchy.' : 'Freshness is the story. The coffee is past its best and the aromatics are fading.';
      next = order([young ? 'Rest the bag a few more days, or bloom 45 to 60 seconds and swirl to release gas.' : 'Use it up soon and brew a little hotter to wake it up.'], flow ? grindLine(flow) : null);
    } else if (verdict === 'balanced') {
      headline = 'A balanced cup. Whatever you did here, keep it.';
      next = ['Save this recipe as your house version.', flow ? grindLine(flow) : null, 'To explore, change just one thing next time, such as the ratio.'].filter(Boolean);
    } else {
      headline = 'No clear extraction signal here, so the recipe is not the obvious suspect.';
      next = ['Taste it again as it cools. Flavours open up between 50 and 60 °C.', 'Then change one thing, starting with the ratio or pour speed.'];
    }

    /* bag notes versus the cup */
    const notes = (bean && bean.bagNotes) || [], bm = brew.bagMatch || {};
    const found = notes.filter(n => bm[n] === 'found'), faint = notes.filter(n => bm[n] === 'faint'), missed = notes.filter(n => bm[n] === 'missed');
    let bagNotes = null;
    if (notes.length && (found.length + faint.length + missed.length)) {
      let text = 'You found ' + found.length + ' of ' + notes.length + ' notes' + (faint.length ? ' (' + faint.length + ' faint)' : '') + '.';
      if (missed.length) {
        const fine = missed.some(delicate), cool = fine && !brew.tastedCool ? ' Delicate notes often show only as the cup cools, so taste it cooler before ruling them out.' : '';
        const miss = 'Missing ' + list(missed.map(lc)) + ' ';
        if (verdict === 'under') text += ' ' + miss + 'is consistent with under-extraction' + (evidence.length ? ': ' + list(evidence) + '. ' : '. ') + 'Under-extraction mutes sweetness' + (fine ? ' and fruit.' : '.') + cool;
        else if (verdict === 'over') text += ' ' + miss + 'fits over-extraction' + (evidence.length ? ' (' + list(evidence) + ')' : '') + ': bitterness masks delicate notes.' + cool;
        else text += ' Nothing here points to extraction, so ' + list(missed.map(lc)) + (missed.length > 1 ? ' may be' : ' may be') + ' down to freshness' + (days != null ? ' (' + days + ' days off roast)' : '') + ', your water or palate calibration. Notes are a roaster’s shorthand, not a promise' + (brew.tastedCool ? '.' : '; try tasting it as it cools.');
      } else if (faint.length) text += ' The faint ones often open up as the cup cools.';
      else if (verdict === 'balanced') text += ' That is the recipe doing its job.';
      bagNotes = { found, faint, missed, text };
    }
    /* the one short line under the verdict on the after-rating sheet; the longer headline sits behind Why */
    const weakCup = jar.strength ? jar.strength < 0 : ratio > 16.7;
    const short = { under: 'Not quite enough came out of the coffee.', over: 'A bit too much came out of the coffee.', uneven: 'Part of the bed gave more than the rest.', strength: weakCup ? 'Weaker than you wanted.' : 'Stronger than you wanted.',
      fresh: days != null && days < 5 ? 'The coffee is still degassing.' : 'The coffee is past its best.', balanced: 'Keep what you did here.', unclear: 'The recipe is not the obvious suspect.' }[verdict];
    return { short, verdict, verdictLabel: VERDICT[verdict], headline, reasons, nextTime: next, fixed, bagNotes, grindDir, grindWhy, scores: sc, roast: roastSignals(brew, bean) };
  }


  /* extraction map: a simplified brew control chart. x is under (-1) to over (+1) extraction, y is weak (-1) to strong (+1), both read from the diagnosis evidence */
  function mapPoint(brew, dx) {
    const sc = (dx && dx.scores) || { under: 0, over: 0, uneven: 0 }, ratio = brew.ratio || (brew.doseG && brew.waterG / brew.doseG) || 16.7, iss = brew.issues || [], a = brew.attrs || {};
    let x = (sc.over - sc.under) / 3.5;
    if (a.bitterness >= 4) x += 0.15; if (a.sweetness >= 4 && a.bitterness <= 2) x *= 0.5;
    let y = (16.7 - ratio) / 3.2;
    if (iss.includes('weak')) y = Math.min(y - 0.3, -0.45);
    if (iss.includes('strong')) y = Math.max(y + 0.3, 0.45);
    const js = (brew.jar || {}).strength;
    if (js === -1) y = Math.min(y, -0.45); else if (js === 1) y = Math.max(y, 0.45);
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
    return { n: top.length, avg: mean(top.map(b => b.rating)), cup: top[0], beanIds: [...new Set(top.map(b => b.beanId))],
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

  /* ---------- evidence: patterns across many rated cups ----------
     Simple, explainable statistics, no black box. For each variable (time, temperature, ratio, bloom, pours, days off roast, roast, grind, batch) the cups are
     split into a lower and a higher group, then (a) the mean score of the two groups is compared, and (b) for each issue tag (sour, bitter, ...) the variable
     is compared between the cups that had the tag and those that did not. Needs 3 cups on each side, an effect big enough to matter, and a consistent
     direction (a weighted chance-of-superiority, 0.5 is a coin toss). Cups are weighted by recency with a half-life of 10 cups. */
  const HALF = 10, ROAST_ORDER = ['light', 'medium-light', 'medium', 'medium-dark', 'dark'];
  const EV_TAGS = ['sour', 'bitter', 'astringent', 'weak', 'strong', 'hollow', 'muted', 'clogged', 'slow-drawdown', 'fast-drawdown', 'dry-clumps', 'gassy', 'flat-bloom'];
  const TAG_NAME = { 'dry-clumps': 'dry-bloom', gassy: 'gassy-bloom', 'flat-bloom': 'flat-bloom', 'slow-drawdown': 'slow-drawdown', 'fast-drawdown': 'fast-drawdown', clogged: 'clogged' };
  const UNDER = ['sour', 'hollow', 'muted'], OVER = ['bitter', 'astringent'];
  const VARMIN = { time: 20, temp: 1.5, ratio: 0.6, bloom: 0.4, bloomS: 10, pours: 0.6, days: 5, roast: 0.8, grind: 0.7, batch: 40 };
  const r5s = v => Math.round(v / 5) * 5;
  const cupMult = b => { const pp = b.pourPlan, bw = b.timing && +b.timing.bloomWaterG, dose = +b.doseG; return pp && pp.bloomMult ? +pp.bloomMult : bw > 0 && dose > 0 ? Math.round(bw / dose * 10) / 10 : null; };
  function cupVars(b, bean) {
    const dose = +b.doseG, water = +b.waterG, pp = b.pourPlan, d = bean && bean.roastDate ? C().daysBetween(bean.roastDate, b.at) : null, ri = bean ? ROAST_ORDER.indexOf(bean.roastLevel) : -1;
    return { time: total(b), temp: b.tempC > 0 ? +b.tempC : null, ratio: b.ratio || (dose > 0 && water > 0 ? water / dose : null), bloom: cupMult(b), bloomS: (pp && pp.bloomS) || (b.timing && b.timing.bloomS >= 10 && b.timing.bloomS <= 180 ? b.timing.bloomS : null), pours: (pp && pp.pours) || 3, days: d != null && d >= 0 ? d : null,
      roast: ri >= 0 ? ri : null, grind: b.grind && b.grind.index != null && Number.isFinite(+b.grind.index) ? +b.grind.index : null, batch: water > 0 ? water : null };
  }
  const tagsOf = b => {
    const s = new Set(b.issues || []), j = b.jar || {};
    if (j.bitterness === 1 || (j.bitterness == null && b.attrs && b.attrs.bitterness >= 4)) s.add('bitter');
    if (j.acidity === 1) s.add('sour');
    if (j.strength === 1) { s.add('strong'); s.delete('weak'); } else if (j.strength === -1) { s.add('weak'); s.delete('strong'); }
    return s;
  };
  const wsum = a => a.reduce((s, x) => s + x.w, 0);
  const wmean = (a, f) => { const w = wsum(a); return w ? a.reduce((s, x) => s + f(x) * x.w, 0) / w : null; };
  /* weighted chance that a random A beats a random B (ties count half) */
  function wauc(a, b, f) { let num = 0, den = 0; a.forEach(x => b.forEach(y => { const w = x.w * y.w, u = f(x), v = f(y); den += w; num += w * (u > v ? 1 : u === v ? 0.5 : 0); })); return den ? num / den : 0.5; }
  /* the cut between a lower and a higher group, with at least 3 cups on each side and as close to the middle as the ties allow */
  function splitAt(vals) {
    const v = vals.slice().sort((a, b) => a - b), n = v.length; let best = null;
    for (let i = 0; i < n - 1; i++) { if (v[i] === v[i + 1]) continue; const lo = i + 1; if (lo < 3 || n - lo < 3) continue; if (!best || Math.abs(lo - n / 2) < Math.abs(best.lo - n / 2)) best = { t: (v[i] + v[i + 1]) / 2, lo }; }
    return best ? best.t : null;
  }
  const confOf = (nA, nB, auc) => { const tot = nA + nB, mn = Math.min(nA, nB); return tot >= 10 && mn >= 4 && auc >= 0.85 ? 'strong' : tot >= 6 && mn >= 3 && auc >= 0.75 ? 'moderate' : 'weak'; };
  const secs = d => { d = Math.abs(Math.round(d / 5) * 5); return d >= 90 ? C().fmtTime(d) : d + ' s'; };
  const g1 = v => String(Math.round(v * 10) / 10);
  /* a group of cups described by its mean for one variable, for "scored 0.8 higher at about 95 °C than at about 92 °C" */
  function phrase(vk, v) {
    switch (vk) {
      case 'time': return 'that ran about ' + C().fmtTime(r5s(v));
      case 'temp': return 'brewed at about ' + Math.round(v) + ' °C';
      case 'ratio': return 'at about 1:' + g1(v);
      case 'bloom': return 'with a bloom near ' + g1(v) + ' x the dose';
      case 'bloomS': return 'with a bloom wait near ' + Math.round(v) + ' s';
      case 'pours': return 'with ' + g1(v) + ' pours on average';
      case 'days': return 'brewed about ' + Math.round(v) + ' days off roast';
      case 'roast': return 'on ' + lc((KB().roastLevels[ROAST_ORDER[Math.round(v)]] || { label: 'this' }).label) + ' roasts';
      case 'grind': return 'ground ' + lc(C().nearestDescriptor(v).label);
      default: return 'in batches of about ' + Math.round(v) + ' g';
    }
  }
  function tagText(vk, name, d, nT, nAll, vT, vR) {
    const lo = d < 0, who = 'Your ' + name + ' cups ', cnt = ' (' + nT + ' of ' + nAll + ' cups)';
    switch (vk) {
      case 'time': return who + 'ran ' + secs(d) + (lo ? ' faster' : ' slower') + ' than the rest' + cnt;
      case 'temp': return who + 'were brewed ' + g1(Math.abs(d)) + ' °C ' + (lo ? 'cooler' : 'hotter') + ' than the rest' + cnt;
      case 'ratio': return who + 'used a ' + (lo ? 'stronger' : 'lighter') + ' ratio, 1:' + g1(vT) + ' against 1:' + g1(vR) + cnt;
      case 'bloom': return who + 'had a ' + (lo ? 'smaller' : 'bigger') + ' bloom, ' + g1(vT) + ' x against ' + g1(vR) + ' x' + cnt;
      case 'bloomS': return who + 'had a ' + (lo ? 'shorter' : 'longer') + ' bloom wait, ' + Math.round(vT) + ' s against ' + Math.round(vR) + ' s' + cnt;
      case 'pours': return who + 'used ' + (lo ? 'fewer' : 'more') + ' pours, ' + g1(vT) + ' against ' + g1(vR) + cnt;
      case 'days': return who + 'came ' + Math.round(Math.abs(d)) + ' days ' + (lo ? 'earlier' : 'later') + ' off roast than the rest' + cnt;
      case 'roast': return who + 'were on ' + (lo ? 'lighter' : 'darker') + ' roasts than the rest' + cnt;
      case 'grind': return who + 'were ground ' + (lo ? 'finer' : 'coarser') + ' than the rest' + cnt;
      default: return who + 'were ' + (lo ? 'smaller' : 'bigger') + ' batches, ' + Math.round(vT) + ' g against ' + Math.round(vR) + ' g' + cnt;
    }
  }
  const tagName = t => TAG_NAME[t] || lc((KB().issues.find(i => i.id === t) || { label: t }).label);

  function analyse(pool, scope, beanOf) {
    const n = pool.length; if (n < 6) return [];
    const steps = dialSteps(pool), rows = pool.map((b, i) => ({ b, w: Math.pow(0.5, (n - 1 - i) / HALF), score: b.rating, v: cupVars(b, beanOf(b.beanId)), tags: tagsOf(b), step: steps.get(b.id) })), out = [];
    Object.keys(VARMIN).forEach(vk => {
      const have = rows.filter(r => r.v[vk] != null && Number.isFinite(r.v[vk])); if (have.length < 6) return;
      const vals = have.map(r => r.v[vk]); if (Math.min(...vals) === Math.max(...vals)) return;
      /* roast age rises with time, and so does dialling in: when days off roast and the number of recipe changes move together, the age finding is really a dial-in finding, so skip it */
      if (vk === 'days') { const rr = pearson(have.map(r => r.v.days), have.map(r => r.step)); if (rr != null && Math.abs(rr) >= 0.6) return; }
      const t = splitAt(vals);
      if (t != null) {
        const hi = have.filter(r => r.v[vk] > t), lo = have.filter(r => r.v[vk] <= t), mh = wmean(hi, r => r.score), ml = wmean(lo, r => r.score), diff = mh - ml, vh = wmean(hi, r => r.v[vk]), vl = wmean(lo, r => r.v[vk]);
        const auc0 = wauc(hi, lo, r => r.score), auc = diff >= 0 ? auc0 : 1 - auc0;
        if (Math.abs(diff) >= 0.5 && auc >= 0.72 && vh - vl >= VARMIN[vk] && phrase(vk, vh) !== phrase(vk, vl)) {
          const hiBetter = diff > 0, nb = hiBetter ? hi.length : lo.length, nw = hiBetter ? lo.length : hi.length, vb = hiBetter ? vh : vl, vw = hiBetter ? vl : vh, conf = confOf(nb, nw, auc);
          out.push({ kind: 'score', varKey: vk, scope, n: have.length, nA: nb, nB: nw, diff: Math.abs(diff), auc, conf, better: hiBetter ? 'higher' : 'lower', vBetter: vb, vWorse: vw, mBetter: hiBetter ? mh : ml, mWorse: hiBetter ? ml : mh, nPool: n,
            text: 'Cups ' + phrase(vk, vb) + ' scored ' + Math.abs(diff).toFixed(1) + ' higher than cups ' + phrase(vk, vw) + ' (' + have.length + ' cups)' });
        }
      }
      EV_TAGS.forEach(tag => {
        if (vk === 'time' && ['clogged', 'slow-drawdown', 'fast-drawdown'].includes(tag)) return;
        const wt = have.filter(r => r.tags.has(tag)), wo = have.filter(r => !r.tags.has(tag)); if (wt.length < 3 || wo.length < 3) return;
        const mt = wmean(wt, r => r.v[vk]), mo = wmean(wo, r => r.v[vk]), d = mt - mo, auc0 = wauc(wt, wo, r => r.v[vk]), auc = d >= 0 ? auc0 : 1 - auc0;
        if (Math.abs(d) < VARMIN[vk] || auc < 0.72) return;
        out.push({ kind: 'tag', tag, varKey: vk, scope, n: have.length, nA: wt.length, nB: wo.length, diff: Math.abs(d), auc, conf: confOf(wt.length, wo.length, auc), dir: d > 0 ? 'higher' : 'lower', vTag: mt, vRest: mo, nPool: n,
          text: tagText(vk, tagName(tag), d, wt.length, have.length, mt, mo) });
      });
    });
    out.forEach(f => { f.rank = (f.auc - 0.5) * 2 * Math.min(1, f.n / 12) + (f.conf === 'strong' ? 0.3 : f.conf === 'moderate' ? 0.15 : 0) + (scope === 'bag' ? 0.1 : 0) + (f.kind === 'tag' ? 0.05 : 0); });
    return out.sort((a, b) => b.rank - a.rank);
  }

  /* which way a finding says to move, in the language of the extraction rules (insights/calc RULES), or null when it is only worth reading */
  function intent(f) {
    if (f.kind === 'tag') {
      const t = f.tag, hi = f.dir === 'higher', v = f.varKey;
      if (UNDER.includes(t)) { if (v === 'time' || v === 'pours') return hi ? null : { kind: 'longer' }; if (v === 'temp') return hi ? null : { kind: 'hotter', d: 2 }; if (v === 'ratio') return hi ? { kind: 'ratio', d: -0.7 } : null; if (v === 'batch') return hi ? { kind: 'split' } : null; }
      if (OVER.includes(t)) { if (v === 'time') return hi ? { kind: 'shorter' } : null; if (v === 'temp') return hi ? { kind: 'cooler', d: 2 } : null; if (v === 'pours') return hi ? { kind: 'gentler' } : null; if (v === 'ratio') return hi ? null : { kind: 'ratio', d: 0.7 }; }
      if (t === 'weak') { if (v === 'ratio') return hi ? { kind: 'ratio', d: -0.8 } : null; if (v === 'time') return hi ? null : { kind: 'longer' }; }
      if (t === 'strong') { if (v === 'ratio') return hi ? null : { kind: 'ratio', d: 0.7 }; if (v === 'time') return hi ? { kind: 'shorter' } : null; }
      if (t === 'clogged' || t === 'slow-drawdown') { if (v === 'pours') return hi ? { kind: 'gentler' } : null; if (v === 'batch') return hi ? { kind: 'split' } : null; if (v === 'bloom') return hi ? { kind: 'bloom', v: 2.5 } : null; }
      if (t === 'fast-drawdown' && v === 'pours') return hi ? null : { kind: 'longer' };
      if ((t === 'dry-clumps' || t === 'gassy') && v === 'bloom') return hi ? null : { kind: 'bloom', v: 3.5 };
      if (t === 'gassy' && v === 'bloomS') return hi ? null : { kind: 'bloom', v: 3.5, s: 60 };
      if (t === 'flat-bloom' && v === 'bloomS') return hi ? { kind: 'bloom', v: 3, s: 30 } : null;
      return null;
    }
    const up = f.better === 'higher', v = f.varKey;
    if (v === 'time') return { kind: up ? 'longer' : 'shorter' };
    if (v === 'temp') return { kind: 'tempTo', v: f.vBetter };
    if (v === 'ratio') return { kind: 'ratio', v: f.vBetter };
    if (v === 'bloom') return { kind: 'bloom', v: Math.min(4, Math.max(2.5, Math.round(f.vBetter * 2) / 2)) };
    if (v === 'bloomS') return { kind: 'bloom', v: 3, s: Math.max(30, Math.min(75, Math.round(f.vBetter / 5) * 5)) };
    if (v === 'pours') return { kind: up ? 'longer' : 'gentler' };
    if (v === 'batch') return up ? null : { kind: 'split' };
    return null;
  }
  const SAY = { longer: 'More contact: more, smaller pours, or hotter water.', shorter: 'Less contact: gentler pours and cooler water.', hotter: 'Hotter water.', cooler: 'Cooler water.', gentler: 'Gentler, fewer pours.', even: 'Fix evenness first: bigger bloom, a firm swirl, fewer and gentler pours.',
    ratio: 'Adjust the ratio.', tempTo: 'Move the water temperature toward your best cups.', bloom: 'Adjust the bloom.', split: 'Split the batch.' };

  /* the findings for a pour over bag (or all pour overs), and the changes they point to for the next cup.
     brews: all brews. o: { beanId, method, beans }. Returns { findings, top, signals, conflict, use, line, next, n, nBag, scope }. */
  function evidence(brews, o) {
    o = o || {}; const method = o.method || 'pourover', beans = o.beans || (B.app && B.app.state && B.app.state.beans) || [], beanOf = id => beans.find(x => x.id === id);
    const all = (brews || []).filter(b => b.rating != null && !b.pending && b.method === method).sort((a, b) => a.at - b.at), bag = o.beanId ? all.filter(b => b.beanId === o.beanId) : [];
    /* across bags, cups of the same style are the better evidence once there are enough of them to compare */
    const sm = styleMap(beans), style = o.beanId ? sm(o.beanId) : null, same = style ? all.filter(b => sm(b.beanId) === style) : [], pool = same.length >= 6 ? same : all;
    const out = { method, beanId: o.beanId || null, n: pool.length, nBag: bag.length, findings: [], top: [], signals: [], conflict: null, use: false, line: '', next: '', scope: 'none', splitFlag: false };
    if (pool.length < 4) return out;
    const fb = bag.length >= 6 ? analyse(bag, 'bag', beanOf) : [], fa = analyse(pool, 'all', beanOf), key = f => f.kind + f.varKey + (f.tag || '');
    out.findings = fb.concat(fa.filter(f => !fb.some(g => key(g) === key(f)))).sort((a, b) => b.rank - a.rank);
    out.top = out.findings.slice(0, 3); out.scope = fb.length ? 'bag' : fa.length ? 'all' : 'none';
    const last = (bag.length ? bag : pool)[(bag.length ? bag : pool).length - 1], lv = cupVars(last, beanOf(last.beanId)), lt = tagsOf(last), recent = (bag.length >= 4 ? bag : pool).slice(-8);
    /* sour and bitter in the same cups: uneven extraction, and tasters often mix the two up, so evenness comes first */
    const both = b => { const t = tagsOf(b); return t.has('sour') && (t.has('bitter') || t.has('astringent')); }, nBoth = recent.filter(both).length;
    if (nBoth >= 2 || (both(last) && recent.length >= 4)) out.conflict = { n: nBoth, of: recent.length };
    const applies = f => {
      if (f.kind === 'tag') { if (lt.has(f.tag)) return true; const v = lv[f.varKey]; return last.rating < 4 && v != null && Math.abs(v - f.vTag) < Math.abs(v - f.vRest); }
      const v = lv[f.varKey]; return last.rating < 4.5 && v != null && Math.abs(v - f.vWorse) < Math.abs(v - f.vBetter);
    };
    const seen = new Set(), sigs = [];
    out.findings.forEach(f => { const it = intent(f); if (!it || !applies(f) || seen.has(it.kind)) return; seen.add(it.kind); sigs.push(Object.assign({ say: SAY[it.kind] || '', line: f.text, conf: f.conf, n: f.nPool, rank: f.rank, finding: f }, it)); });
    let signals = sigs;
    if (out.conflict) {
      const keep = sigs.filter(s => ['ratio', 'bloom', 'split'].includes(s.kind));
      signals = [{ kind: 'even', say: SAY.even, line: 'Sour and bitter showed up together in ' + out.conflict.n + ' of your last ' + out.conflict.of + ' cups. That points to uneven extraction, and tasters often mix the two up', conf: out.conflict.n >= 3 ? 'moderate' : 'weak', n: out.conflict.of }].concat(keep);
    }
    out.signals = signals.slice(0, 3); out.splitFlag = out.signals.some(s => s.kind === 'split');
    out.use = out.signals.length > 0;
    if (out.use) { const nPool = Math.max(...out.signals.map(s => s.n || 0));
      /* name the pool when the cups behind a finding are not all from this bag */
      const pooled = new Set(pool.map(b => b.beanId)).size > 1 && out.signals.slice(0, 2).some(s => (s.finding ? s.finding.scope === 'all' : bag.length < 4));
      out.line = 'Based on ' + nPool + ' cups' + (pooled ? ' across your bags' : '') + ': ' + out.signals.slice(0, 2).map(s => s.line.replace(/\s*\(\d+ (of \d+ )?cups\)$/, '') + '.').join(' '); out.next = out.signals[0].say; }
    return out;
  }

  /* ---------- palate: what the owner likes ----------
     A preference model, not a progress report. From rated pour overs and other cups alike, recency-weighted (half-life 15 cups) and shrunk toward the overall average,
     so a few cups never make a strong claim. What he tasted (notes he typed, plus bag notes he found) says what the good cups were like; whether he found the roaster's notes is not used.
     Roast and freshness signals (papery, ashy, grassy...) are diagnostic and are left out. Blend cups are credited to each origin by share. */
  const PHALF = 15, ATTRS = ['acidity', 'sweetness', 'body', 'bitterness', 'clarity', 'finish'];
  const ATTR_ADJ = { acidity: 'bright', sweetness: 'sweet', body: 'full-bodied', clarity: 'clean', finish: 'long-finishing' };
  const FAM_WORD = { Fruity: 'fruity', Floral: 'floral', Sweet: 'sweet', 'Nutty & cocoa': 'nutty and cocoa', Spice: 'spiced', 'Sour & fermented': 'fermented', 'Green & vegetal': 'green', Roasted: 'toasty' };
  const SUB_WORD = { 'Other fruit': 'orchard fruit', 'Sugar-browning': 'caramelized sugar', 'Honey & syrup': 'honey', Acidity: 'bright acids', 'Winey & boozy': 'winey', 'Herbal & woody': 'herbal', Cereal: 'toasty grain', 'Tobacco & smoke': 'tobacco', Tea: 'tea', Nutty: 'nut', Cocoa: 'cocoa' };
  const DEMONYM = { Ethiopia: 'Ethiopian', Kenya: 'Kenyan', Rwanda: 'Rwandan', Burundi: 'Burundian', Uganda: 'Ugandan', Tanzania: 'Tanzanian', 'DR Congo': 'Congolese', Yemen: 'Yemeni', Colombia: 'Colombian', Ecuador: 'Ecuadorian', Peru: 'Peruvian', Bolivia: 'Bolivian', Brazil: 'Brazilian', 'Costa Rica': 'Costa Rican', Panama: 'Panamanian', Guatemala: 'Guatemalan', Honduras: 'Honduran', 'El Salvador': 'Salvadoran', Nicaragua: 'Nicaraguan', Mexico: 'Mexican', Indonesia: 'Indonesian', 'Papua New Guinea': 'Papua New Guinean', India: 'Indian', China: 'Chinese', Thailand: 'Thai' };
  const cups = k => k + (k === 1 ? ' cup' : ' cups'), bagsWord = k => k + (k === 1 ? ' bag' : ' bags');
  const MASS_ADJ = { 'Nutty & cocoa': 'chocolatey', Sweet: 'caramel-sweet', Roasted: 'roasty', Fruity: 'fruity', Floral: 'floral', Spice: 'spiced', 'Sour & fermented': 'tangy', 'Green & vegetal': 'fresh-tasting' };
  function palate(brews, beans, o) {
    o = o || {}; const rl = real(beans, brews); beans = rl.beans; brews = rl.brews;
    if (o.style && o.style !== 'all') { const sm = styleMap(beans, o.settings); brews = brews.filter(b => sm(b.beanId) === o.style); beans = beans.filter(b => sm(b.id) === o.style); }
    const min = o.min || 4;
    const beanOf = id => (beans || []).find(b => b.id === id), cs = (brews || []).filter(b => b.rating != null && !b.pending && (!o.method || b.method === o.method)).sort((a, b) => a.at - b.at), n = cs.length, nb = new Set(cs.map(b => b.beanId)).size;
    /* how much to trust it: cups and, just as much, how many different bags they came from (a bag counts once it has 2 cups) */
    const per2 = new Map(); cs.forEach(b => per2.set(b.beanId, (per2.get(b.beanId) || 0) + 1)); const nb2 = [...per2.values()].filter(k => k >= 2).length;
    const conf = n >= 12 && nb2 >= 3 ? 'firm' : n >= 6 && nb2 >= 2 ? 'fair' : 'early';
    const out = { n, bags: nb, conf, confLabel: conf === 'early' ? 'early read' : conf, need: Math.max(0, min - n), ready: n >= min, strength: null, attrs: [], families: [], subs: [], notes: [], origins: [], processes: [], roasts: [], roasters: [], sentence: '', lookFor: '', guide: [], less: '', top: [] };
    if (!n) return out;
    const rows = cs.map((b, i) => ({ b, w: Math.pow(0.5, (n - 1 - i) / PHALF), r: b.rating, bean: beanOf(b.beanId) }));
    const sorted = rows.map(x => x.r).sort((a, b) => a - b), thr = Math.max(quantile(sorted, 0.6), sorted[sorted.length - 1] >= 4 ? 4 : 0), top = rows.filter(x => x.r >= thr); out.top = top.map(x => x.b.id);
    /* Coffee-level preferences: each bag counts once, at the mean of its best half of cups (1 to 3 cups), so early dial-in cups do not count against the coffee.
       Its tasted notes are those of the same best cups. Brewing questions (strength, attributes) stay cup-level above. */
    const byBag = new Map(); cs.forEach(b => (byBag.get(b.beanId) || byBag.set(b.beanId, []).get(b.beanId)).push(b));
    const rank = { found: 3, faint: 2, missed: 1 };
    const bagRows = [...byBag].map(([id, list]) => { const best = list.slice().sort((a, b) => b.rating - a.rating || b.at - a.at).slice(0, Math.min(3, Math.max(1, Math.ceil(list.length / 2)))), bm = {};
      best.forEach(b => Object.entries(b.bagMatch || {}).forEach(([k, v]) => { if (!bm[k] || (rank[v] || 0) > rank[bm[k]]) bm[k] = v; }));
      return { id, n: list.length, r: mean(best.map(b => b.rating)), wt: Math.min(list.length, 3), bean: beanOf(id), b: { tasted: [...new Set(best.flatMap(b => b.tasted || []))], bagMatch: bm } }; }).filter(x => x.bean);
    const prior = bagRows.length ? sum(bagRows.map(x => x.wt * x.r)) / sum(bagRows.map(x => x.wt)) : wmean(rows, x => x.r); out.prior = prior;
    const bsorted = bagRows.map(x => x.r).sort((a, b) => a - b), bthr = bsorted.length ? (bsorted[bsorted.length - 1] >= 4 ? 4 : quantile(bsorted, 0.6)) : 0, topBags = new Set(bagRows.filter(x => x.r >= bthr).map(x => x.id));
    const topMean = topBags.size ? mean(bagRows.filter(x => topBags.has(x.id)).map(x => x.r)) : 0;
    /* a group of entries (one per bag): shrunk mean, lift over the average, coffee mean by share, cups, bags */
    const grp = ents => { const sw = ents.reduce((s, e) => s + e.w, 0), m = (ents.reduce((s, e) => s + e.w * e.r, 0) + prior * 3) / (sw + 3), sh = ents.reduce((s, e) => s + e.sh, 0); const tp = ents.filter(e => e.top); return { mean: m, lift: m - prior, n: ents.reduce((s, e) => s + e.cups, 0), avg: ents.reduce((s, e) => s + e.sh * e.r, 0) / sh, bags: ents.length, topN: tp.reduce((s, e) => s + e.cups, 0), topW: tp.reduce((s, e) => s + e.sh, 0) }; };
    const collect = fn => { const m = new Map(); bagRows.forEach(x => { const per = new Map(); fn(x).forEach(([k, wt]) => { if (k) per.set(k, (per.get(k) || 0) + wt); }); per.forEach((wt, k) => { const e = m.get(k) || []; e.push({ w: x.wt * wt, r: x.r, sh: wt, cups: x.n, top: topBags.has(x.id) }); m.set(k, e); }); }); return [...m].map(([key, e]) => Object.assign({ key }, grp(e))).sort((a, b) => b.lift - a.lift || b.n - a.n); };
    /* strength: the ratio band of the top pour overs, shrunk toward the 1:16.7 house ratio */
    const po = rows.filter(x => x.b.method === 'pourover' && (x.b.ratio || x.b.waterG / x.b.doseG)), rat = x => x.b.ratio || x.b.waterG / x.b.doseG;
    if (po.length >= 3) {
      const ps = po.map(x => x.r).sort((a, b) => a - b), pt = Math.max(quantile(ps, 0.6), ps[ps.length - 1] >= 4 ? 4 : 0), pTop = po.filter(x => x.r >= pt);
      if (pTop.length >= 2) {
        const sw = pTop.reduce((s, x) => s + x.w, 0), pref = (pTop.reduce((s, x) => s + x.w * rat(x), 0) + 16.7) / (sw + 1), rs = pTop.map(rat), half = v => Math.round(v * 2) / 2;
        out.strength = { ratio: Math.round(pref * 10) / 10, around: half(pref), band: [half(Math.min(...rs)), half(Math.max(...rs))], n: pTop.length, word: half(pref) >= 17 ? 'a lighter strength' : half(pref) <= 16 ? 'a fuller strength' : 'a middling strength' };
      }
    }
    /* body, acidity, sweetness...: the average rating of each in your top cups, pulled toward 3 */
    ATTRS.forEach(k => { const have = top.filter(x => x.b.attrs && x.b.attrs[k]); if (have.length) { const sw = have.reduce((s, x) => s + x.w, 0); out.attrs.push({ key: k, value: (have.reduce((s, x) => s + x.w * x.b.attrs[k], 0) + 3 * 1.5) / (sw + 1.5), n: have.length }); } });
    /* what he tasted: typed notes and bag notes he found count the same (1), a faint one half. Missed notes say nothing about taste. Roast and freshness signals are left out. */
    const noteW = x => { const m = new Map(); (x.b.tasted || []).forEach(t => m.set(canon(t), 1)); Object.entries(x.b.bagMatch || {}).forEach(([k, v]) => { const c = canon(k); if (v === 'found') m.set(c, 1); else if (v === 'faint' && !m.has(c)) m.set(c, 0.5); }); [...m.keys()].forEach(k => { if (defectOf(k, x.bean)) m.delete(k); }); return m; };
    const noteFam = (x, pick) => { const f = new Map(); noteW(x).forEach((wt, k) => { const e = familyOf(k), v = pick(e); if (v && e.family !== 'Other') f.set(v, Math.max(f.get(v) || 0, wt)); }); return [...f]; };
    out.notes = collect(x => [...noteW(x)]).filter(e => e.n >= 2);
    out.subs = collect(x => noteFam(x, e => e.sub)).filter(e => e.n >= 2);
    out.families = collect(x => noteFam(x, e => e.family)).filter(e => e.n >= 2).map(e => Object.assign(e, { family: e.key }));
    out.origins = collect(x => (x.bean ? C().origins(x.bean).map(o => [o.country, o.share]) : []));
    out.processes = collect(x => (x.bean ? C().origins(x.bean).map(o => [o.process, o.share]) : []));
    out.roasts = collect(x => (x.bean && x.bean.roastLevel ? [[x.bean.roastLevel, 1]] : []));
    out.roasters = collect(x => (x.bean && x.bean.roaster ? [[x.bean.roaster, 1]] : []));
    const rlab = k => (KB().roastLevels[k] || { label: k }).label;
    /* the sentence: what he scores highest, in plain words */
    /* "liked": present in at least 2 of his top-scoring cups and not scoring clearly below his average. Ordered by how much of his best cups it fills. */
    const good = a => a.filter(e => e.topN >= 2 && e.lift > -0.3).sort((x, y) => y.topW - x.topW || y.lift - x.lift), tp = good(out.processes)[0], to = good(out.origins)[0], tr = good(out.roasts)[0];
    const liked = (good(out.subs).length ? good(out.subs) : good(out.families)).slice(0, 2), isFam = !good(out.subs).length;
    const lw = liked.map(e => (isFam ? FAM_WORD[e.key] || lc(e.key) : SUB_WORD[e.key] || lc(e.key)));
    const strong = out.strength ? out.strength.word + ' (around 1:' + (out.strength.around % 1 ? out.strength.around.toFixed(1) : out.strength.around) + ')' : '';
    if (out.ready && topMean >= 3.5 && (tp || to || tr || lw.length)) {
      const demo = to ? DEMONYM[to.key] : null;
      out.sentence = 'You score ' + (tp ? lc(tp.key) + ' ' : '') + (demo ? demo + ' ' : '') + 'coffees' + (to && !demo ? ' from ' + to.key : '') + (lw.length ? ' with ' + list(lw) + ' notes' : '') + ' highest' + (tr ? ', in ' + lc(rlab(tr.key)) + ' roasts' : '') + (strong ? ', at ' + strong : '') + '.';
    } else if (out.ready && out.strength) out.sentence = 'Your best pour overs sit at ' + strong + '.';
    /* when every cup here is one style, the profile speaks that style's language */
    const vm = styleMap(beans, o.settings), voices = new Set(cs.map(b => vm(b.beanId))), voice = voices.size === 1 ? [...voices][0] : '';
    out.topFamily = good(out.families)[0] || null; out.topProcess = tp || null;
    /* WHAT TO LOOK FOR: what to read for on a bag or a menu, each with its n */
    const supp = e => cups(e.n) + (e.bags > 1 ? ', ' + bagsWord(e.bags) : ', one bag so far');
    const pick = a => good(a).slice(0, 3), g = [];
    const po1 = pick(out.origins), pp1 = pick(out.processes), pr1 = pick(out.roasts), prs = good(out.roasters).filter(e => e.n >= 2).slice(0, 2);
    if (po1.length) g.push({ k: 'ORIGINS', t: po1.map(e => e.key + ' (' + supp(e) + ')').join(', ') });
    if (pp1.length) g.push({ k: 'PROCESS', t: pp1.map(e => e.key + ' (' + supp(e) + ')').join(', ') });
    if (pr1.length) g.push({ k: 'ROAST', t: pr1.map(e => rlab(e.key) + ' (' + cups(e.n) + ')').join(', ') });
    const words = [...good(out.notes).slice(0, 3).map(e => lc(e.key)), ...(good(out.notes).length < 3 ? lw.filter(w => !good(out.notes).some(e => lc(e.key) === w)) : [])].slice(0, 4);
    if (words.length) g.push({ k: 'FLAVOURS', t: 'Look for ' + list(words) + ' on a bag or menu.' });
    if (prs.length) g.push({ k: 'ROASTERS', t: prs.map(e => e.key + ' (' + cups(e.n) + ')').join(', ') });
    const adj = out.attrs.filter(a => ATTR_ADJ[a.key] && a.value >= 3.6 && a.n >= 2).sort((a, b) => b.value - a.value).map(a => ATTR_ADJ[a.key]).slice(0, 3);
    if (adj.length) g.push({ k: 'IN THE CUP', t: cap(list(adj)) + ', going by your top cups.' });
    out.guide = topMean >= 3.5 ? g.slice(0, 5) : [];
    if (out.ready && topMean >= 3.5 && (voice === 'specialty' || voice === 'everyday')) {
      const either = a => a.join(' or '), st = out.strength, at = st ? ' (around 1:' + (st.around % 1 ? st.around.toFixed(1) : st.around) + ')' : '';
      if (voice === 'everyday') {
        const tops = bagRows.filter(x => topBags.has(x.id)), blends = tops.filter(x => C().isBlend(x.bean)).length * 2 > tops.length;
        const adj = [tr ? lc(rlab(tr.key)) : '', ...liked.slice(0, 1).map(e => MASS_ADJ[isFam ? e.key : familyOf(e.key).family] || '')].filter(Boolean).join(', ');
        const brewed = st ? (st.around <= 16 ? ' brewed a little stronger' : st.around >= 17.5 ? ' brewed a little lighter' : ' brewed at a middle strength') + at : '';
        out.sentence = 'Your mass-market sweet spot: ' + (adj ? adj + ' ' : '') + (blends ? 'blends' : 'coffees') + brewed + '.';
        const labels = [tr ? "'" + lc(rlab(tr.key)) + " roast'" : '', blends ? "'house blend'" : ''].filter(Boolean), notes = words.slice(0, 2);
        const parts = [labels.length ? either(labels) : '', notes.length ? 'notes of ' + either(notes) : ''].filter(Boolean);
        out.lookFor = parts.length ? 'Look for ' + parts.join(' and ') + '.' : '';
      } else {
        const bright = out.attrs.some(a => a.key === 'acidity' && a.value >= 3.6) || (out.topFamily && ['Fruity', 'Floral'].includes(out.topFamily.key));
        const demo = to ? DEMONYM[to.key] : null, what = [tp ? lc(tp.key) : '', demo || ''].filter(Boolean).join(' ');
        out.sentence = 'Your specialty sweet spot: ' + (bright ? 'bright' + (what ? ', ' : ' ') : '') + (what ? what + ' ' : '') + 'coffees' + (to && !demo ? ' from ' + to.key : '') + (lw.length ? ' with ' + list(lw) + ' notes' : '') + (tr ? ', in ' + lc(rlab(tr.key)) + ' roasts' : '') + (strong ? ', at ' + strong : '') + '.';
        const parts = [po1.length ? either(po1.slice(0, 2).map(e => e.key)) : '', tp ? 'the ' + lc(tp.key) + ' process' : '', words.length ? 'notes of ' + either(words.slice(0, 2)) : ''].filter(Boolean);
        out.lookFor = parts.length ? 'On the bag, look for ' + list(parts) + '.' : '';
      }
    }
    /* one line for what is less his thing: only with 3 or more cups and a clear gap below his average */
    const bad = [];
    const add = (arr, say) => arr.filter(e => e.n >= 3 && e.lift <= -0.3).forEach(e => bad.push({ lift: e.lift, t: say(e) + ' (' + cups(e.n) + ', averaging ' + r1(e.avg) + ')' }));
    add(out.processes, e => lc(e.key) + ' process coffees'); add(out.origins, e => 'coffees from ' + e.key); add(out.roasts, e => lc(rlab(e.key)) + ' roasts'); /* never the roaster: who sold it says nothing about taste (it has its one line in the buying guide) */
    if (bad.length) out.less = 'Less your thing: ' + bad.sort((a, b) => a.lift - b.lift)[0].t + '.';
    /* how well a bag suits this preference: the average lift of what is known about it (its notes' families, process, origin, roast) */
    out.fit = bean => {
      if (!out.ready || !bean) return null;
      const parts = [], fam = new Map(out.families.map(f => [f.family, f])), why = [];
      const fams = [...new Set((bean.bagNotes || []).map(nn => familyOf(nn).family))].filter(f => f !== 'Other' && fam.has(f));
      if (fams.length) { parts.push(mean(fams.map(f => fam.get(f).lift))); const best = fams.filter(f => fam.get(f).lift > 0.1).map(f => lc(f).replace(/ & .*/, '')); if (best.length) why.push(list(best.slice(0, 2)) + ' notes'); }
      const os = C().origins(bean), look = (arr, k) => arr.find(e => e.key === k && e.n >= 2);
      const pr = os.map(x => ({ e: look(out.processes, x.process), s: x.share })).filter(x => x.e), og = os.map(x => ({ e: look(out.origins, x.country), s: x.share })).filter(x => x.e), rr = look(out.roasts, bean.roastLevel);
      if (pr.length) { parts.push(mean(pr.map(x => x.e.lift))); if (pr.some(x => x.e.lift > 0.1)) why.push(lc(pr[0].e.key) + ' process'); }
      if (og.length) { parts.push(mean(og.map(x => x.e.lift))); if (og.some(x => x.e.lift > 0.1)) why.push(og[0].e.key); }
      if (rr) { parts.push(rr.lift); if (rr.lift > 0.1) why.push(lc((KB().roastLevels[rr.key] || { label: rr.key }).label) + ' roast'); }
      if (!parts.length) return null;
      return { score: mean(parts), parts: parts.length, why: why.length ? 'You score ' + list(why.slice(0, 3)) + ' well.' : '' };
    };
    return out;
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
  /* ---------- the dial-in model ----------
     exploring (nothing to compare yet, or the last change did not help), narrowing (getting better), dialled (a cup at 4 or more, confirmed by
     another within 0.5 on the same recipe), drifting (dialled, then a cup 1 or more below it). */
  const sigOf = b => recipeKey(Object.assign({}, b, { variant: '' }));
  function paramDiff(a, b) {
    const x = cupVars(a, null), y = cupVars(b, null), out = [];
    if (x.temp && y.temp && Math.abs(y.temp - x.temp) >= 1) out.push({ k: 'temp', d: y.temp - x.temp });
    if (x.ratio && y.ratio && Math.abs(y.ratio - x.ratio) >= 0.3) out.push({ k: 'ratio', d: y.ratio - x.ratio });
    if (x.bloom && y.bloom && Math.abs(y.bloom - x.bloom) >= 0.25) out.push({ k: 'bloom', v: y.bloom });
    if (x.pours !== y.pours) out.push({ k: 'pours', v: y.pours });
    return out;
  }
  function dialState(cups, closer) {
    const n = cups.length, out = { state: 'exploring', cups: n, step: n ? 1 : 0, dialled: null, confirm: null, settle: null, locked: [] };
    if (!n) return out;
    const sig = cups.map(sigOf), last = cups[n - 1], prev = cups[n - 2];
    const agrees = i => cups.some((c, j) => j !== i && sig[j] === sig[i] && Math.abs(c.rating - cups[i].rating) <= 0.5);
    cups.forEach((c, i) => { if (c.rating >= 4 && agrees(i) && (!out.dialled || c.rating >= out.dialled.rating)) out.dialled = c; });
    const d = out.dialled;
    const big = prev && last.rating - prev.rating >= 1 && sig[n - 1] !== sig[n - 2];
    if ((last.rating >= 4 || big) && !agrees(n - 1) && (!d || last.rating > d.rating)) out.confirm = last;
    /* A then B then A: the two recipes are the whole argument, so the better-scored one wins and that lever rests */
    for (let i = 2; i < n; i++) if (sig[i] === sig[i - 2] && sig[i] !== sig[i - 1]) {
      paramDiff(cups[i - 1], cups[i]).forEach(x => { if (!out.locked.includes(x.k)) out.locked.push(x.k); });
      if (i === n - 1 && !d) { const of = s => cups.filter((c, j) => sig[j] === s), a = of(sig[i]), b = of(sig[i - 1]), win = mean(a.map(c => c.rating)) >= mean(b.map(c => c.rating)) ? a : b; out.settle = win[win.length - 1]; out.confirm = null; }
    }
    const improving = prev && (last.rating > prev.rating || (last.rating >= prev.rating && closer && closer(last, prev)));
    if (d && last.rating <= d.rating - 1) { out.state = 'drifting'; out.step = 3; out.confirm = null; }
    else if (d && !out.confirm) { out.state = 'dialled'; out.step = 4; }
    else if (out.confirm) { out.state = 'narrowing'; out.step = 3; }
    else if (improving || out.settle) { out.state = 'narrowing'; out.step = 2; }
    return out;
  }
  /* the one-line summary used on Brew, the bag page and Insights */
  const STATE_WORD = { exploring: 'exploring', narrowing: 'narrowing', dialled: 'dialled in', drifting: 'drifting' };
  function dialLine(dial) {
    if (!dial || !dial.cups) return '';
    const cups = dial.cups + (dial.cups === 1 ? ' cup' : ' cups');
    if (dial.state === 'dialled') { const r = C().cupRecipe(dial.dialled, { ratio: 16.7 }); return 'Dialled in · repeat ' + C().recipeText(r); }
    return (dial.state === 'drifting' ? 'Drifting' : 'Dialling in') + ' · ' + cups + (dial.state === 'drifting' ? '' : ' · ' + STATE_WORD[dial.state]);
  }
  /* the dial-in state of a bag's pour overs, or null before the first rated cup */
  function bagDial(bean, brews) { const p = bagProfile(bean, 'pourover', brews); return p ? p.dial : null; }

  /* ---------- carry-over: where a new bag starts ---------- */
  const ROAST_NAME = r => lc((KB().roastLevels[r] || { label: r }).label);
  const rcups = brews => brews.filter(b => b.method === 'pourover' && b.rating != null && !b.pending).sort((a, b) => a.at - b.at);
  const goodCups = cs => { const top = Math.max(...cs.map(c => c.rating)); return cs.filter(c => c.rating >= Math.max(3.5, top - 0.5)); };
  const med = a => { const v = a.filter(x => Number.isFinite(x) && x > 0).sort((x, y) => x - y); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
  const recipeOf = c => C().cupRecipe(c, { ratio: 16.7 });
  /* per roast level, the temperature, ratio and bloom of his best cups; needs 2 or more bags at that level */
  function roastBands(beans, brews) {
    const r = real(beans, brews), all = rcups(r.brews), out = {};
    ROAST_ORDER.forEach(level => {
      const per = r.beans.filter(b => b.roastLevel === level).map(b => all.filter(c => c.beanId === b.id)).filter(cs => cs.length).map(goodCups).filter(cs => cs.length);
      if (per.length < 2) return;
      const rs = per.flat().map(recipeOf), band = k => { const v = rs.map(x => x[k]).filter(Boolean); return v.length ? { mid: med(v), lo: Math.min(...v), hi: Math.max(...v) } : null; };
      out[level] = { level, label: (KB().roastLevels[level] || {}).label || level, bags: per.length, cups: rs.length, temp: band('tempC'), ratio: band('ratio'), bloom: band('bloomMult') };
    });
    return out;
  }
  /* the best evidence for a bag that has no rated pour over yet: the same coffee again, then similar coffees, then his roast level */
  function startFrom(bean, beans, brews) {
    if (!bean) return null;
    const r = real(beans, brews), all = rcups(r.brews), cupsOf = id => all.filter(c => c.beanId === id);
    if (cupsOf(bean.id).length) return null;
    const norm = s => String(s || '').trim().toLowerCase(), others = r.beans.filter(b => b.id !== bean.id && cupsOf(b.id).length);
    const same = (a, b) => norm(a) !== '' && norm(a) === norm(b);
    /* similar coffees and roast-level priors come from the same style once it has a few cups of its own, so mass market never steers specialty */
    const sm = styleMap(r.beans), style = C().styleOf(bean, r.beans), own = all.filter(c => sm(c.beanId) === style).length >= MIN_N;
    const peers = own ? others.filter(b => sm(b.id) === style) : others;
    const origin = b => C().originText(b), month = at => new Date(at).toLocaleDateString('en-CA', { month: 'short' }).replace('.', '');
    /* (a) the same coffee, bought again */
    const again = others.filter(b => same(b.roaster, bean.roaster) && (same(b.name, bean.name) || (same(origin(b), origin(bean)) && same(b.process, bean.process))))
      .map(b => { const cs = cupsOf(b.id), dial = dialState(cs), best = cs.reduce((a, c) => (c.rating >= a.rating ? c : a)); return { b, dial, cup: dial.dialled || best, n: cs.length }; })
      .filter(x => x.cup.rating >= 3.5).sort((x, y) => (y.dial.dialled ? 1 : 0) - (x.dial.dialled ? 1 : 0) || y.cup.at - x.cup.at)[0];
    if (again) {
      const name = again.b.name.replace(/\s*\(.*\)\s*$/, ''), what = again.dial.dialled ? 'your dialled-in ' + name + ' recipe' : 'your best ' + name + ' cup';
      return { kind: 'same', line: 'Starting from ' + what + ' (' + month(again.cup.at) + ')', why: 'You have brewed this coffee before, so it starts where you left it.', recipe: recipeOf(again.cup), n: again.n, bags: 1 };
    }
    /* (b) similar coffees from his own history, at least 2 rated cups each */
    const like = peers.filter(b => cupsOf(b.id).length >= 2 && bean.roastLevel && b.roastLevel === bean.roastLevel && (same(b.roaster, bean.roaster) || (same(origin(b), origin(bean)) && same(b.process, bean.process))));
    const picks = like.map(b => cupsOf(b.id).reduce((a, c) => (c.rating >= a.rating ? c : a))).filter(c => c.rating >= 3);
    if (picks.length) {
      const rs = picks.map(recipeOf), sw = sum(picks.map(c => c.rating)), avg = k => { const v = rs.map((x, i) => [x[k], picks[i].rating]).filter(x => x[0]); return v.length ? sum(v.map(x => x[0] * x[1])) / sum(v.map(x => x[1])) : null; };
      const top = rs[picks.indexOf(picks.reduce((a, c) => (c.rating >= a.rating ? c : a)))];
      const t = avg('tempC'), m = avg('bloomMult');
      return { kind: 'similar', line: 'Starting from ' + picks.length + ' similar ' + (picks.length === 1 ? 'coffee' : 'coffees') + ' of yours', why: 'Same roast level and roaster, or same origin and process. The best cup of each, weighted by score (average ' + r1(sw / picks.length) + ').',
        recipe: { ratio: r1(avg('ratio') || 16.7), tempC: t ? Math.round(t) : null, bloomMult: m ? Math.round(m * 4) / 4 : null, pours: top.pours, bloomS: top.bloomS, swirl: top.swirl, bloomHow: top.bloomHow },
        n: sum(like.map(b => cupsOf(b.id).length)), bags: picks.length };
    }
    /* (c) what his best cups at this roast level share */
    const band = bean.roastLevel && roastBands(own ? r.beans.filter(b => sm(b.id) === style) : r.beans, r.brews)[bean.roastLevel];
    if (band) return { kind: 'roast', line: 'Starting from your ' + ROAST_NAME(bean.roastLevel) + ' roast cups (' + band.bags + ' bags)', why: 'The middle of the recipes behind your best ' + ROAST_NAME(bean.roastLevel) + ' roast cups.',
      recipe: { ratio: r1(band.ratio ? band.ratio.mid : 16.7), tempC: band.temp ? Math.round(band.temp.mid) : null, bloomMult: band.bloom ? Math.round(band.bloom.mid * 4) / 4 : null, pours: 3, bloomS: null, swirl: '' }, n: band.cups, bags: band.bags };
    return null;
  }

  function bagProfile(bean, method, brews) {
    method = method || 'pourover';
    if (!bean || method !== 'pourover') return null;
    brews = brews || (B.app && B.app.state.brews) || [];
    const cups = brews.filter(b => b.beanId === bean.id && b.method === method && b.rating != null && !b.pending).sort((a, b) => a.at - b.at);
    if (!cups.length) return null;
    const tg = C().targetTotal(method), mid = (tg[0] + tg[1]) / 2, off = b => { const t = total(b); return t ? Math.abs(t - mid) : null; };
    const closer = (a, b) => { const x = off(a), y = off(b); return x != null && y != null && x < y; };
    /* walk the cups in order: a change that made the cup better stays, one that did not is set aside and never offered again.
       A repeat of the same recipe is a confirmation, not a change, so it is never judged. */
    let base = [], failed = [], tried = [], outcome = null;
    const sameAdj = (a, b) => JSON.stringify(a.map(x => [x.k, x.v])) === JSON.stringify(b.map(x => [x.k, x.v]));
    cups.forEach((c, i) => {
      if (!i) return;
      const prev = cups[i - 1], improved = c.rating > prev.rating || (c.rating >= prev.rating && closer(c, prev));
      if (c.variant !== 'adjusted') {
        /* a change made by hand, one variable at a time, that clearly lost ground is a failed change too */
        const d = paramDiff(prev, c);
        if (d.length === 1 && c.rating <= prev.rating - 0.5) { failed.push(C().changeKey(d[0])); tried.push(d[0].k); }
        return;
      }
      const adj = c.adjustments || [], had = base.map(a => a.k);
      if (!adj.length || sameAdj(adj, prev.adjustments || [])) return;
      let delta = adj.filter(a => !had.includes(a.k)); if (!delta.length) delta = adj;
      delta.forEach(a => tried.push(a.k));
      if (improved) base = adj.slice(); else { if (delta[0]) failed.push(C().changeKey(delta[0])); base = base.filter(a => !delta.some(d => d.k === a.k)); }
      if (i === cups.length - 1) outcome = { improved, cup: c, prev, delta };
    });
    const dial = dialState(cups, closer);
    const last = cups[cups.length - 1], lt = total(last), ts = cups.map(total).filter(Boolean).sort((a, b) => a - b), dx = diagnose(last, bean, {});
    const is = last.issues || [], lab = id => lc((KB().issues.find(i => i.id === id) || { label: id }).label), isFlow = id => SLOWI.includes(id) || id === 'fast-drawdown';
    const jar = last.jar || {}, js = jar.strength != null;
    const taste = { verdict: dx.verdict, verdictLabel: dx.verdictLabel, sour: jar.acidity === 1 || is.includes('sour') || (dx.verdict === 'under' && jar.acidity !== 0), bitter: jar.bitterness === 1 || is.includes('bitter') || is.includes('astringent'),
      flat: jar.acidity === -1, jarStrength: jar.strength || 0, strong: js ? jar.strength === 1 : is.includes('strong'), weak: js ? jar.strength === -1 : is.includes('weak'),
      uneven: dx.verdict === 'uneven' || is.some(i => ['channeling', 'uneven-bed', 'silty'].includes(i)) };
    const best = cups.reduce((a, b) => (b.rating >= a.rating ? b : a));
    const lastLine = 'Last cup: ' + [lt ? C().fmtTime(lt) : '', is.filter(isFlow).map(lab).join(', '), is.filter(i => !isFlow(i)).map(lab).join(' + '), 'scored ' + last.rating].filter(Boolean).join(', ') + '.';
    /* the bloom: did the last cup flag it, and what multiple of the dose did it use */
    const lastMult = cupMult(last), dry = is.includes('dry-clumps'), gassy = is.includes('gassy'), flat = is.includes('flat-bloom') && !dry && !gassy, lastBloomS = (last.pourPlan && last.pourPlan.bloomS) || null;
    const rep = c => (c.issues || []).some(i => ['dry-clumps', 'gassy', 'flat-bloom'].includes(i)), repRecent = cups.slice(-3).some(rep), dryRecent = cups.slice(-3).some(c => (c.issues || []).includes('dry-clumps'));
    /* a report on this bag within the last three cups, followed by a clean cup that kept the changed bloom: keep it, so the prior does not undo it */
    const lp = last.pourPlan || {}, held = !dry && !gassy && !flat && repRecent && last.variant === 'adjusted' && (last.adjustments || []).find(a => a.k === 'bloom');
    const bloom = { lastMult, lastBloomS, dry, gassy, flat, dryRecent, reported: dry || gassy || flat, hold: held ? { mult: held.v, bloomS: held.bloomS, how: held.how, rule: held.rule } : null };
    /* multi-cup evidence first; with nothing to say across cups the advice rests on this cup alone, and says so */
    const evid = evidence(brews, { beanId: bean.id, method });
    const evidence_ = evid.use ? evid.line : (cups.length === 1 ? 'From this cup only. ' : 'No pattern across your cups yet. ') + lastLine;
    let outcomeText = '';
    if (outcome) {
      const a = outcome.prev, b = outcome.cup, ta = total(a), tb = total(b), noun = outcome.delta[0] ? C().leverNoun(outcome.delta[0]) : 'That change', bits = [];
      if (ta && tb && ta !== tb) bits.push('drawdown from ' + C().fmtTime(ta) + ' to ' + C().fmtTime(tb));
      if (a.rating !== b.rating) bits.push('the score from ' + a.rating + ' to ' + b.rating);
      outcomeText = (bits.length ? noun + ' ' + (outcome.improved ? 'brought ' : 'took ') + bits.join(' and ') + '.' : noun + ' left the cup where it was (' + b.rating + ').') + (outcome.improved ? ' Keeping it.' : ' Going back to the previous recipe.');
    }
    return { method, n: cups.length, cups, last, lastTotalS: lt, medianTotalS: ts.length ? (ts.length % 2 ? ts[(ts.length - 1) / 2] : (ts[ts.length / 2 - 1] + ts[ts.length / 2]) / 2) : null, targetS: tg,
      flow: flowOf(last), taste, best, base, failed, tried, close: last.rating >= 3.5, dial, outcome, outcomeText, evidence: evidence_, evid, bloom, fixed: (last.grind || {}).source !== 'home' };
  }
  /* the adjusted recipe for a bag's next pour over (or null), from the standard recipe for its roast */
  function bagAdvice(bean, method, brews, settings, waterG, brewer) {
    const profile = bagProfile(bean, method, brews); if (!profile) return { profile: null, ad: null };
    const base = C().standardBase(bean, method, brewer, settings || B.db.settings.get(), waterG);
    return { profile, ad: C().adapt(base, profile, bean) };
  }
  /* ---------- the after-rating answer: the one thing Bloom will do next time, decided by the same adapt() as Brew ---------- */
  const TASTE_TAGS = {
    sour: ['ran sour', c => has(c, 'sour') || (c.jar || {}).acidity === 1], bitter: ['ran bitter', c => has(c, 'bitter') || has(c, 'astringent') || (c.jar || {}).bitterness === 1],
    weak: ['tasted weak', c => has(c, 'weak') || (c.jar || {}).strength === -1], strong: ['tasted strong', c => has(c, 'strong') || (c.jar || {}).strength === 1],
    slow: ['ran slow', c => flowOf(c) === 'slow'], fast: ['ran fast', c => flowOf(c) === 'fast'],
    dry: ['had a dry patch in the bloom', c => has(c, 'dry-clumps')], gassy: ['had a gassy bloom', c => has(c, 'gassy')], flatb: ['barely bloomed', c => has(c, 'flat-bloom')]
  };
  const has = (c, id) => (c.issues || []).includes(id);
  const LEVER_TAGS = { ratio: ['weak', 'strong'], temp: ['sour', 'bitter', 'slow', 'fast'], pours: ['sour', 'bitter', 'slow', 'fast'], bloom: ['dry', 'gassy', 'flatb', 'sour'] };
  const COUNT_WORD = ['', '', 'two', 'three', 'four', 'five'];
  function becauseOf(cups, change) {
    for (const k of LEVER_TAGS[change.k] || []) {
      const [word, test] = TASTE_TAGS[k]; let n = 0;
      for (let i = cups.length - 1; i >= 0 && test(cups[i]); i--) n++;
      if (n) return n === 1 ? 'Your last cup ' + word + '.' : 'Your last ' + (COUNT_WORD[n] || n) + ' cups ' + word + '.';
    }
    return change.ev ? change.ev.replace(/\.?$/, '.') : firstSentence(change.why);
  }
  /* o: { std: the standard recipe is chosen for this bag, tryOne }. Null where Bloom does not adjust (no bag, not pour over, nothing rated). */
  function nextTime(bean, method, brews, settings, waterG, brewer, o) {
    o = o || {};
    if (!bean || !bean.id || method !== 'pourover') return null;
    const profile = bagProfile(bean, method, brews); if (!profile) return null;
    const ad = C().adapt(C().standardBase(bean, method, brewer, settings || B.db.settings.get(), waterG), profile, bean, { tryOne: !!o.tryOne });
    if (!ad) return null;
    const out = (text, reason) => ({ text, reason: reason || '', ad, profile });
    if (o.std) return out('Next time Bloom will use the standard recipe for this bag, as you chose.');
    const main = ad.changes.find(c => c.role === 'primary' && !c.advice), kept = ad.changes.filter(c => c.role === 'kept');
    if (['dialled', 'confirm', 'repeat', 'settled'].includes(ad.mode)) return out(ad.summary.replace(/^Confirm /, 'Repeat ') + '.', (ad.changes[0] || {}).why);
    /* a dialled-in bag that slipped: Brew goes back to the recipe that worked, so say that, with freshness as the thing to check */
    const back = ad.mode === 'drifting' && !main && ad.changes.find(c => c.role === 'repeat');
    if (back) return out(back.say, (ad.changes[0] || {}).say);
    if (ad.mode === 'hold') return out('Next time, brew it the same way once more.', ad.headline.replace(/\s*Keep the recipe\.$/, ''));
    if (main) {
      const what = main.k === 'bloom' ? 'use a ' + main.label.replace(' · ', ' for ').replace(/(\d+) s$/, '$1 seconds') : 'use ' + main.label;
      return out('Next time Bloom will ' + what + '.', ad.mode === 'try' ? main.why : becauseOf(profile.cups, main));
    }
    if (kept.length) return out('Next time Bloom will keep ' + list(kept.map(c => c.label)) + '.', 'It helped last time, so it stays.');
    const first = ad.changes[0] || {};
    return out(first.say || 'Next time, brew it the same way once more.', first.why);
  }

  /* ---------- in the shop: what to say, ask and order, from his own cups only ---------- */
  const SUB_MANY = { Berry: 'berries', Citrus: 'citrus', 'Stone fruit': 'stone fruit', 'Dried fruit': 'dried fruit', Tropical: 'tropical fruit', Floral: 'flowers', Spice: 'spice', Vanilla: 'vanilla' };
  const procName = p => lc(p).replace(/ process$/, '');
  /* processes that did well across 2 or more bags, best first */
  const goodProcesses = pal => pal.processes.filter(e => e.bags >= 2 && e.lift > -0.05 && e.mean >= 3.5).sort((a, b) => b.lift - a.lift);
  /* one or two plain sentences about what he likes: flavour first, recipe second, origins left to the detail rows */
  function tasteSummary(pal, best, voice) {
    if (!pal.ready) return pal.n ? pal.need + ' more rated ' + (pal.need === 1 ? 'cup' : 'cups') + ' and Bloom can say what you like.' : 'Rate a few cups and Bloom can say what you like.';
    const mass = voice === 'everyday', good = a => a.filter(e => e.topN >= 2 && e.lift > -0.3).sort((x, y) => y.topW - x.topW || y.lift - x.lift);
    const fam = good(pal.families)[0], subs = good(pal.subs).slice(0, 2), proc = goodProcesses(pal)[0];
    const bright = !mass && pal.attrs.some(a => a.key === 'acidity' && a.value >= 3.6 && a.n >= 2);
    const words = [bright ? 'bright' : '', fam ? (mass ? MASS_ADJ[fam.key] : FAM_WORD[fam.key]) || lc(fam.key) : ''].filter(Boolean);
    const detail = subs.map(e => SUB_MANY[e.key] || SUB_WORD[e.key] || lc(e.key));
    const sure = pal.conf !== 'early' && pal.prior >= 3.5;
    let one = '';
    if (words.length || detail.length) one = (sure ? 'You love ' : 'So far you lean towards ') + (words.length ? words.join(', ') + ' cups' + (detail.length ? ': ' + list(detail) : '') : list(detail)) + (proc ? ', and ' + procName(proc.key) + ' process coffees' : '') + '.';
    else if (proc) one = (sure ? 'You love ' : 'So far you lean towards ') + procName(proc.key) + ' process coffees.';
    else one = 'No flavour stands out above your average yet.';
    const two = best && best.ratio ? ' Your best cups are brewed around 1:' + (Math.round(best.ratio * 2) / 2) + (best.tempC ? ' at ' + Math.round(best.tempC) + ' °C' : '') + '.' : '';
    return one + two;
  }
  /* the café grind behind his best pour overs, in the shop's own words, with the number of cups */
  function shopGrind(c) {
    const cups = c.rated.filter(b => b.method === 'pourover'); if (!cups.length) return null;
    const words = b => {
      const bean = c.bean(b.beanId), g = b.grind || {};
      if (g.source === 'home') return '';
      const sg = bean && bean.shopGrind, own = String(g.descriptor || '').trim();
      let t = own || (sg ? C().shopText(sg) : g.setting != null ? 'setting ' + g.setting : '');
      t = t.replace(/^for /i, '').replace(/\bv60\b/i, 'V60');
      if (/^setting /.test(t) && b.brewer) t = b.brewer + ', ' + t;
      return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
    };
    for (const min of [4, 3.5]) {
      const by = new Map(); cups.filter(b => b.rating >= min).forEach(b => { const t = words(b); if (t) (by.get(t) || by.set(t, []).get(t)).push(b.rating); });
      const top = [...by].sort((a, b) => b[1].length - a[1].length || mean(b[1]) - mean(a[1]))[0];
      if (top) return { text: top[0], n: top[1].length };
    }
    return null;
  }
  /* 2 or 3 questions for the barista or roaster. Each appears only when his cups support it; two general ones stand in while there is little to go on. */
  function shopQuestions(pal, fresh, notes, grind) {
    const out = [];
    const proc = pal.ready ? goodProcesses(pal)[0] : null;
    if (proc && proc.lift > 0.05) { const p = procName(proc.key); out.push({ id: 'process', q: p === 'natural' || p === 'washed' ? 'Is it a natural or a washed?' : 'How was it processed?', why: p.charAt(0).toUpperCase() + p.slice(1) + ' process coffees have been your favourites (' + proc.bags + ' bags, averaging ' + r1(proc.avg) + ').' }); }
    if (fresh && fresh.status === 'claim' && fresh.band) { const [a, b] = fresh.band; out.push({ id: 'roast', q: 'When was it roasted?', why: 'Your best cups were ' + (a === b ? a : a + ' to ' + b) + ' days off roast.' }); }
    if (notes.length) out.push({ id: 'black', q: 'What does it taste like black?', why: 'You lean towards ' + list(notes.slice(0, 3).map(lc)) + '.' });
    if (out.length < 2 && grind) out.push({ id: 'grind', q: 'Can you grind it for a pour over?', why: 'Ask for “' + grind.text + '”.' });
    [{ id: 'roast', q: 'When was it roasted?', why: 'Most coffee is at its best in the first few weeks.' }, { id: 'black', q: 'What does it taste like black?', why: 'It tells you more than the label.' }]
      .forEach(g => { if (out.length < 2 && !out.some(x => x.id === g.id)) out.push(g); });
    return out.slice(0, 3);
  }
  /* recent bags by roaster, newest first: the "get the same again" list */
  function roasterList(c) {
    const by = new Map();
    c.beans.forEach(bean => {
      const cups = c.brews.filter(b => b.beanId === bean.id); if (!cups.length) return;
      const rs = cups.filter(b => b.rating != null).map(b => b.rating), at = Math.max(...cups.map(b => b.at));
      const name = String(bean.roaster || '').trim(), k = lc(name);
      const g = by.get(k) || by.set(k, { roaster: name || 'Roaster not noted', at: 0, bags: [] }).get(k);
      g.at = Math.max(g.at, at); g.bags.push({ bean, at, score: rs.length ? bagCoffee(rs) : null });
    });
    return [...by.values()].sort((a, b) => b.at - a.at).slice(0, 5).map(g => Object.assign(g, { bags: g.bags.sort((a, b) => b.at - a.at).slice(0, 3) }));
  }
  /* one thing to try, said by flavour. notes: the notes he rates highest. */
  function trySomething(disc, pal, notes) {
    if (!disc.length) return null;
    const kb = KB(), subOf = n => familyOf(n).sub, liked = new Set(notes.map(subOf));
    const usual = x => (x.type === 'origin' ? (kb.origins[x.name] || {}).profile : (kb.processes[x.name] || {}).notes) || [];
    const overlap = x => usual(x).filter(n => liked.has(subOf(n)));
    const x = pal ? disc.map((d, i) => ({ d, i, k: overlap(d).length })).sort((a, b) => b.k - a.k || a.i - b.i)[0].d : disc[0];
    const match = pal ? overlap(x) : [], flav = (match.length ? match : usual(x)).slice(0, 2).map(lc);
    const proc = pal && goodProcesses(pal)[0], o = kb.origins[x.name];
    const p = x.type === 'origin' && proc && ((o || {}).processes || []).some(q => procName(q) === procName(proc.key)) ? procName(proc.key) + ' ' : '';
    const what = x.type === 'process' ? 'a ' + procName(x.name) + ' process coffee' : DEMONYM[x.name] ? 'a ' + p + DEMONYM[x.name] : 'a ' + p + 'coffee from ' + x.name;
    const title = 'Try ' + what.replace(/^a (?=[AEIOU])/, 'an ');
    const why = flav.length ? (match.length ? 'Expect ' + list(flav) + ', like notes you rate highly.' : 'Something different: expect ' + list(flav) + '.') : firstSentence(x.reason);
    return { item: x, title, why };
  }

  B.insights = { nextTime, tasteSummary, shopGrind, shopQuestions, roasterList, trySomething, goodProcesses, intent, styleMap, ratedStyles, styleCtx, styleProfile, penalties, dialState, dialLine, bagDial, roastBands, startFrom, bagCoffee, real, defectOf, roastSignals, roastCheck, dialSteps, recipeKey, tossLine, MIN_N, mean, r1, quantile, shrink, canon, familyOf, noteLabel, parseNotes, flowOf, bagProfile, bagAdvice, evidence, cupVars, ctx, overview, favourites, topNotes, leaders, sweetSpots, freshnessCurve, issueStats, noteAccuracy, palate, discovery, bestRecipe, statsFor, hasOrigin, hasProcess, beanStats, diagnose, roasterNote, mapPoint, tastedSet, list, lc, mLabel, total };
})();
