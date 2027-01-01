/* Bloom charts that explain rather than count: the taste map (two-ring sunburst of flavour families and notes), the flavour compass, and a bag's dial-in story.
   Hand-rolled SVG in the duotone language: ink, paper and 1-bit patterns. Uses only Bloom's own flavour taxonomy (kb.js). */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, esc } = B.ui;
  const I = () => B.insights, C = () => B.calc, KB = () => window.KB, U = () => B.ui;
  const MIN_CUPS = 3, MIN_BAGS = 3;
  let uid = 0;
  const f1 = v => Math.round(v * 10) / 10;
  const n1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const short = (t, n) => { t = String(t || '').replace(/\s*\(.*\)\s*$/, ''); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };

  /* ---------- taste map ---------- */
  const FAM_SHORT = { 'Nutty & cocoa': 'Nutty', 'Sour & fermented': 'Sour', 'Green & vegetal': 'Green' };
  /* each rated cup adds its score to every note on it (tasted, or a bag note marked found), so a note you taste in good cups takes more of the map */
  /* cups scored 3 or more, and never a roast or staleness signal: the map is about what you like to find */
  function taste(cups, beanOf) {
    const fams = new Map(); let n = 0, total = 0;
    cups.forEach(b => {
      if (b.rating == null || b.rating < 3) return;
      const bean = beanOf && beanOf(b.beanId), notes = [...I().tastedSet(b)].filter(x => !I().defectOf(x, bean)); if (!notes.length) return; n++;
      const seen = new Set();
      notes.forEach(raw0 => {
        const label = I().noteLabel(raw0), k = label.toLowerCase(); if (seen.has(k)) return; seen.add(k);
        const fam = I().familyOf(label).family, f = fams.get(fam) || fams.set(fam, { family: fam, w: 0, notes: new Map() }).get(fam);
        const e = f.notes.get(k) || f.notes.set(k, { note: label, w: 0, n: 0 }).get(k);
        e.w += b.rating; e.n++; f.w += b.rating; total += b.rating;
      });
    });
    const list = [...fams.values()].map(f => ({ family: f.family, w: f.w, pct: total ? Math.round(100 * f.w / total) : 0, notes: [...f.notes.values()].sort((a, b) => b.w - a.w) })).sort((a, b) => b.w - a.w);
    return { cups: n, total, families: list };
  }

  const at = (r, a) => [f1(180 + r * Math.sin(a)), f1(180 - r * Math.cos(a))];
  /* an annular sector from angle a to b (radians, clockwise from the top); a full turn is drawn as two halves */
  function arc(r0, r1, a, b) {
    if (b - a > Math.PI * 2 - 0.001) return arc(r0, r1, a, a + Math.PI) + arc(r0, r1, a + Math.PI, b - 0.001);
    const big = b - a > Math.PI ? 1 : 0, p = at(r1, a), q = at(r1, b), s = at(r0, b), t = at(r0, a);
    return 'M' + p + 'A' + r1 + ' ' + r1 + ' 0 ' + big + ' 1 ' + q + 'L' + s + 'A' + r0 + ' ' + r0 + ' 0 ' + big + ' 0 ' + t + 'Z';
  }
  const plate = (x, y, text) => { const w = text.length * 8.4 + 10; return `<g class="tp"><rect x="${f1(x - w / 2)}" y="${f1(y - 9)}" width="${f1(w)}" height="18" rx="2"/><text x="${x}" y="${f1(y + 4)}" text-anchor="middle">${esc(text)}</text></g>`; };
  /* a label that reads along the radius, the right way up on both sides */
  function radial(a, r, text) {
    const [x, y] = at(r, a), deg = a * 180 / Math.PI, rot = deg <= 180 ? deg - 90 : deg + 90, w = text.length * 7 + 6;
    return `<g class="tn" transform="translate(${x} ${y}) rotate(${f1(rot)})"><rect x="${f1(-w / 2)}" y="-8" width="${f1(w)}" height="16" rx="2"/><text y="4" text-anchor="middle">${esc(text)}</text></g>`;
  }
  function sunburst(t, zoom) {
    const id = 'tm' + (++uid), one = zoom && t.families.find(f => f.family === zoom), fams = one ? [one] : t.families, all = fams.reduce((s, f) => s + f.w, 0);
    let a = 0, g = '', labels = '';
    const defs = fams.map(f => U().svgPat(U().famPat(f.family), id + 'p' + U().famPat(f.family))).join('');
    fams.forEach(f => {
      const span = f.w / all * Math.PI * 2, fill = 'url(#' + id + 'p' + U().famPat(f.family) + ')', act = one ? '' : ` data-act="tm-zoom" data-v="${esc(f.family)}"`;
      g += `<path class="fa" data-fam="${esc(f.family)}" d="${arc(42, 92, a, a + span)}" fill="${fill}"${act}><title>${esc(f.family)} ${f.pct}%</title></path>`;
      let b = a;
      f.notes.forEach(x => {
        const s = x.w / f.w * span;
        g += `<path class="na" data-note="${esc(x.note)}" d="${arc(94, 176, b, b + s)}"${act}><title>${esc(x.note)}, ${plural(x.n, 'cup')}</title></path>`;
        if (s * 135 >= 17) labels += radial(b + s / 2, 135, short(x.note, 11));
        b += s;
      });
      if (!one && span >= 0.55) { const [x, y] = at(67, a + span / 2); labels += plate(x, y, FAM_SHORT[f.family] || f.family); }
      a += span;
    });
    if (one) labels += plate(180, 113, FAM_SHORT[one.family] || one.family);
    const centre = one ? `<g class="tc on" data-act="tm-zoom" data-v=""><circle cx="180" cy="180" r="40"/><text x="180" y="184" text-anchor="middle">ALL</text></g>` : `<g class="tc"><circle cx="180" cy="180" r="40"/><text x="180" y="178" text-anchor="middle">${t.cups}</text><text x="180" y="192" text-anchor="middle">${t.cups === 1 ? 'CUP' : 'CUPS'}</text></g>`;
    const desc = fams.map(f => f.family + ' ' + f.pct + '%: ' + f.notes.slice(0, 4).map(x => x.note).join(', ')).join('. ');
    return raw(`<svg class="tmap" viewBox="0 0 360 360" role="img" aria-label="Your taste map${one ? ', ' + esc(one.family) : ''}. ${esc(desc)}."><defs>${defs}</defs>${g}<g class="tlabels">${labels}</g>${centre}</svg>`);
  }
  /* the block's body: takeaway, map, then the same thing as buttons (the keyboard and screen reader path, and the legend) */
  function tasteMap(cups, zoom, beanOf) {
    const t = taste(cups, beanOf), one = zoom && t.families.find(f => f.family === zoom);
    if (t.cups < MIN_CUPS) return html`<p class="takeaway">${MIN_CUPS - t.cups} more rated ${MIN_CUPS - t.cups === 1 ? 'cup' : 'cups'} with tasting notes to draw your taste map.</p>${t.families.length ? html`<p class="small muted">So far: ${t.families.flatMap(f => f.notes.map(x => x.note)).join(', ')}.</p>` : ''}`;
    const lead = one ? one.notes[0] : t.families[0];
    const say = one ? 'Within ' + one.family.toLowerCase() + ', ' + lead.note.toLowerCase() + ' leads (' + plural(lead.n, 'cup') + ').'
      : lead.family + ' leads what you taste in your better cups: ' + lead.pct + '% of the map, from ' + plural(t.cups, 'cup') + ' with notes.';
    const chips = one ? html`<button type="button" class="chip" data-act="tm-zoom" data-v="">All families</button>${one.notes.map(x => html`<span class="chip static">${x.note} <span class="data">${x.n}</span></span>`)}`
      : t.families.map(f => html`<button type="button" class="chip f" data-act="tm-zoom" data-v="${f.family}" aria-label="${f.family} ${f.pct}%. Show its notes: ${f.notes.slice(0, 5).map(x => x.note).join(', ')}"><i class="${U().pat(U().famPat(f.family))}"></i>${f.family} <span class="data">${f.pct}%</span></button>`);
    return html`<p class="takeaway">${say}</p>${sunburst(t, one ? zoom : '')}<div class="chips tmlist" role="group" aria-label="Taste map as a list">${chips}</div>`;
  }

  /* ---------- flavour compass: fruit and flowers to the left, chocolate and nut to the right, liked more at the top. One dot per bag. ---------- */
  const SIDE = { Fruity: -1, Floral: -1, 'Sour & fermented': -1, Sweet: 1, 'Nutty & cocoa': 1, Spice: 1, Roasted: 1 };
  /* each note once per bag: the ones printed on it and the ones tasted. Roast and staleness signals never place a bag. */
  function compassPoints(c) {
    const by = new Map(); c.rated.forEach(b => (by.get(b.beanId) || by.set(b.beanId, []).get(b.beanId)).push(b));
    const pts = [];
    by.forEach((cs, id) => {
      const bean = c.bean(id); if (!bean) return;
      const notes = new Map();
      (bean.bagNotes || []).concat(cs.flatMap(b => [...I().tastedSet(b)].filter(n => !I().defectOf(n, bean)))).forEach(n => { const l = I().noteLabel(n); notes.set(l.toLowerCase(), l); });
      const sides = [...notes.values()].map(n => SIDE[I().familyOf(n).family]).filter(Boolean); if (!sides.length) return;
      pts.push({ id, name: bean.name, x: I().mean(sides), score: I().bagCoffee(cs.map(b => b.rating)), cups: cs.length, tossed: bean.status === 'tossed' });
    });
    return pts;
  }
  function compass(c) {
    const every = compassPoints(c), tossed = every.filter(p => p.tossed).length, pts = every.filter(p => !p.tossed);
    const off = tossed ? ' · ' + plural(tossed, 'tossed bag') + ' left off' : '';
    if (pts.length < MIN_BAGS) { const k = MIN_BAGS - pts.length; return html`<p class="takeaway">${k} more rated ${k === 1 ? 'bag' : 'bags'} with flavour notes to draw your compass.</p>${tossed ? html`<p class="small muted">Tossed bags are left off.</p>` : ''}`; }
    const cups = pts.reduce((s, p) => s + p.cups, 0), L = 30, R = 10, T = 12, H = 262, W = 360;
    let lo = Math.min(...pts.map(p => p.score)), hi = Math.max(...pts.map(p => p.score)); const pad = Math.max((hi - lo) * 0.2, 0.4); lo -= pad; hi += pad;
    const X = v => L + 16 + (v + 1) / 2 * (W - L - R - 32), Y = v => T + (hi - v) / (hi - lo) * (H - T - 14);
    const at0 = pts.map(p => ({ p, x: X(p.x), y: Y(p.score), r: 7 }));
    /* bags that would sit on each other are nudged apart, mostly sideways so that height still reads as liking */
    at0.sort((a, b) => b.p.score - a.p.score).forEach((d, i) => {
      const x0 = d.x, y0 = d.y, clear = (x, y) => x - d.r >= L + 2 && x + d.r <= W - R && y - d.r >= 0 && y + d.r <= H && at0.slice(0, i).every(o => Math.hypot(o.x - x, o.y - y) >= o.r + d.r + 2);
      const near = [];
      for (let dy = -24; dy <= 24; dy += 6) for (let dx = -48; dx <= 48; dx += 6) near.push([dx, dy, Math.abs(dx) + Math.abs(dy) * 2.5]);
      const spot = near.sort((a, b) => a[2] - b[2]).find(k => clear(x0 + k[0], y0 + k[1]));
      if (spot) { d.x = x0 + spot[0]; d.y = y0 + spot[1]; }
    });
    const best = Math.max(...pts.map(p => p.score)), sweet = at0.filter(d => d.p.score >= best - 0.4);
    const sx0 = Math.max(L, Math.min(...sweet.map(d => d.x)) - 18), sx1 = Math.min(W - R, Math.max(...sweet.map(d => d.x)) + 18), sy0 = Math.max(0, Math.min(...sweet.map(d => d.y)) - 18), sy1 = Math.min(H, Math.max(...sweet.map(d => d.y)) + 18);
    let g = `<rect class="zone" x="${f1(sx0)}" y="${f1(sy0)}" width="${f1(sx1 - sx0)}" height="${f1(sy1 - sy0)}" rx="4"/><line class="base" x1="${L}" x2="${W - R}" y1="${H}" y2="${H}"/><line class="base" x1="${L}" x2="${L}" y1="0" y2="${H}"/><line class="col" x1="${f1(X(0))}" x2="${f1(X(0))}" y1="0" y2="${H}"/>`;
    /* a label stays beside its own dot; further out it gets a leader line; where neither is clear it is left off (the dot still names its bag) */
    const boxes = at0.map(d => [d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r]);
    const hit = b => b[0] < L + 2 || b[2] > W - 2 || b[1] < 0 || b[3] > H - 2 || boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    const gap = (o, b) => Math.hypot(Math.max(b[0] - o.x, 0, o.x - b[2]), Math.max(b[1] - o.y, 0, o.y - b[3])) - o.r;
    at0.forEach(d => {
      const t = short(d.p.name, 13), w = t.length * 7;
      const spots = far => [['start', d.x + d.r + 4 + far, d.y + 4, d.x + d.r + 4 + far], ['end', d.x - d.r - 4 - far, d.y + 4, d.x - d.r - 4 - far - w], ['middle', d.x, d.y - d.r - 5 - far, d.x - w / 2], ['middle', d.x, d.y + d.r + 13 + far, d.x - w / 2],
        ['start', d.x - d.r, d.y - d.r - 5 - far, d.x - d.r], ['start', d.x - d.r, d.y + d.r + 13 + far, d.x - d.r], ['end', d.x + d.r, d.y - d.r - 5 - far, d.x + d.r - w], ['end', d.x + d.r, d.y + d.r + 13 + far, d.x + d.r - w]];
      const box = k => [k[3], k[2] - 11, k[3] + w, k[2] + 3];
      let lead = '', ok = spots(0).find(k => !hit(box(k)) && at0.every(o => o === d || gap(o, box(k)) > gap(d, box(k)) + 3));
      if (!ok) { ok = [16, 30].flatMap(spots).find(k => !hit(box(k))); if (ok) { const b = box(ok), x = Math.max(b[0], Math.min(b[2], d.x)), y = Math.max(b[1], Math.min(b[3], d.y)), len = Math.hypot(x - d.x, y - d.y) || 1; lead = `<line class="lead" x1="${f1(d.x + (x - d.x) / len * d.r)}" y1="${f1(d.y + (y - d.y) / len * d.r)}" x2="${f1(x)}" y2="${f1(y)}"/>`; } }
      if (ok) { boxes.push(box(ok)); d.label = `${lead}<text class="nm" x="${f1(ok[1])}" y="${f1(ok[2])}" text-anchor="${ok[0]}">${esc(t)}</text>`; }
    });
    g += at0.map(d => `<a href="#/bean/${encodeURIComponent(d.p.id)}" class="fd" aria-label="${esc(d.p.name)}: ${n1(d.p.score)} out of 5 over ${plural(d.p.cups, 'cup')}"><circle class="hit" cx="${f1(d.x)}" cy="${f1(d.y)}" r="18"/><circle class="dot${d.p.score >= best - 0.4 ? ' top' : ''}" cx="${f1(d.x)}" cy="${f1(d.y)}" r="${d.r}"/>${d.label || ''}</a>`).join('');
    g += `<text class="ax" x="${L}" y="${H + 16}">FRUIT, FLOWERS</text><text class="ax" x="${W - R}" y="${H + 16}" text-anchor="end">CHOCOLATE, NUT</text><text class="ax" transform="translate(16 ${T}) rotate(-90)" text-anchor="end">LIKED MORE</text>`;
    const m = I().mean(sweet.map(d => d.p.x));
    const say = m < -0.2 ? 'Your favourites sit on the fruity side.' : m > 0.2 ? 'Your favourites sit on the chocolate and nut side.' : 'Your favourites sit in the middle: fruit and chocolate both.';
    return html`<p class="takeaway">${say}</p>${raw(`<svg class="fmap compass" viewBox="0 0 ${W} ${H + 24}" role="group" aria-label="Your bags by flavour direction and how much you liked them. ${esc(say)}">${g}</svg>`)}
      <p class="lbl ccount">${plural(pts.length, 'bag')} · ${plural(cups, 'rated cup')}${cups < 12 || pts.length < 4 ? ' · early read' : ''}${off}</p>`;
  }

  /* ---------- a bag's dial-in story: score cup by cup, a mark wherever the recipe changed, a ring on the dialled-in cup ---------- */
  function changes(a, b) {
    const out = [], num = (x, y, d) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) >= d;
    const pp = c => c.pourPlan || {}, bt = c => pp(c).bloomS || (c.timing && c.timing.bloomS) || null;
    if (num(+a.ratio, +b.ratio, 0.2)) out.push('ratio');
    if (num(+a.tempC, +b.tempC, 1)) out.push('temp');
    if (num(pp(a).pours || 3, pp(b).pours || 3, 1)) out.push('pours');
    if (num(pp(a).bloomMult || 3, pp(b).bloomMult || 3, 0.3) || num(bt(a), bt(b), 12)) out.push('bloom');
    const g = c => (c.grind && c.grind.setting != null ? +c.grind.setting : null);
    if (num(g(a), g(b), 0.5)) out.push('grind');
    return out;
  }
  function dialStory(bean, brews, compact) {
    const cups = brews.filter(b => b.beanId === bean.id && b.method === 'pourover' && b.rating != null && !b.pending).sort((a, b) => a.at - b.at).slice(-14);
    if (cups.length < 2) return html`<p class="small muted dstory">${cups.length ? 'One more rated pour over draws the story.' : 'Two rated pour overs draw the story.'}</p>`;
    const dial = I().bagDial(bean, brews), W = 360, H = compact ? 118 : 150, L = 18, R = 10, T = 30, Bt = 10;
    const X = i => L + (cups.length === 1 ? 0 : i / (cups.length - 1)) * (W - L - R - 8) + 4, Y = v => T + (5 - v) / 4 * (H - T - Bt);
    const marks = cups.map((c, i) => (i ? changes(cups[i - 1], c) : []));
    let g = `<line class="base" x1="${L}" x2="${W - R}" y1="${H - Bt + 4}" y2="${H - Bt + 4}"/>` + [1, 3, 5].map(v => `<text class="t" x="${L - 8}" y="${f1(Y(v) + 3)}" text-anchor="end">${v}</text>`).join('');
    const used = [-99, -99];
    marks.forEach((m, i) => {
      if (!m.length) return;
      const x = f1(X(i)), anchor = i === cups.length - 1 ? 'end' : 'middle';
      const t = m[0].toUpperCase() + (m.length > 1 ? ' +' + (m.length - 1) : ''), w = t.length * 8.4, left = anchor === 'end' ? X(i) - w : X(i) - w / 2, row = [i % 2, 1 - i % 2].find(r => left > used[r] + 14);
      if (row != null) used[row] = left + w;
      g += `<g class="mk"><line x1="${x}" x2="${x}" y1="${T - 6}" y2="${H - Bt + 4}"/>${row == null ? '' : `<text x="${x}" y="${row ? 11 : 24}" text-anchor="${anchor}">${esc(t)}</text>`}</g>`;
    });
    g += `<polyline class="ln" points="${cups.map((c, i) => f1(X(i)) + ',' + f1(Y(c.rating))).join(' ')}"/>`;
    const di = dial && dial.dialled ? cups.findIndex(c => c.id === dial.dialled.id) : -1, dialled = di >= 0 && dial.state === 'dialled';
    g += cups.map((c, i) => `<circle class="pt${i === cups.length - 1 ? ' last' : ''}" cx="${f1(X(i))}" cy="${f1(Y(c.rating))}" r="${i === cups.length - 1 ? 5 : 3.6}"><title>Cup ${i + 1}: ${c.rating} out of 5${marks[i].length ? ', changed ' + marks[i].join(', ') : ''}</title></circle>`).join('');
    if (dialled) g += `<circle class="ring" cx="${f1(X(di))}" cy="${f1(Y(cups[di].rating))}" r="9"/>`;
    let k = marks.length - 1; while (k > 0 && !marks[k].length) k--;
    const say = dialled ? 'Dialled in at cup ' + (di + 1) + ' (' + cups[di].rating + ' out of 5).' : k > 0 ? 'Last change: ' + marks[k].join(' and ') + ' at cup ' + (k + 1) + ', ' + cups[k - 1].rating + ' to ' + cups[k].rating + '.' : 'Same recipe so far; scores ' + cups[0].rating + ' to ' + cups[cups.length - 1].rating + '.';
    const desc = 'Score over ' + plural(cups.length, 'cup') + ': ' + cups.map((c, i) => c.rating + (marks[i].length ? ' after changing ' + marks[i].join(' and ') : '')).join(', ') + (dialled ? '. Dialled in at cup ' + (di + 1) : '') + '.';
    return html`<div class="dstory"><p class="takeaway">${say}</p>${raw(`<svg class="chart story" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(desc)}">${g}</svg>`)}<p class="lbl ccount">${plural(cups.length, 'rated cup')}, oldest to newest</p></div>`;
  }

  B.viz = { taste, tasteMap, compass, compassPoints, dialStory, changes };
})();
