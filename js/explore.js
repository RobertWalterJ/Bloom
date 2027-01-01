/* Bloom: Insights and Learn screens, plus the roaster-note composer. Views return html; clicks go through Bloom.acts. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, icon, set, md, $ } = B.ui;
  const A = () => B.app, I = () => B.insights, C = () => B.calc, KB = () => window.KB, U = B.ui;
  const pr = v => String(!!v);
  const r1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const bean0 = (c, id) => c.bean(id);

  /* an Insights section is one compact row (title and a few words of what is inside) that opens in place */
  const isec = (num, id, title, peek, body) => html`<details class="isec" data-sec="${id}" id="sec-${id}" ${A().ui.insights.secs[id] ? raw('open') : ''}><summary class="ibar"><span class="lbl"><i class="inum">${num}</i> ${title}</span><span class="peek">${peek}</span>${icon('down')}</summary><div class="ibody">${body}</div></details>`;
  /* methodology sits behind one small link */
  const how = (...text) => html`<details class="how"><summary>How this works</summary>${text.filter(Boolean).map(t => html`<p class="small muted">${t}</p>`)}</details>`;
  const unlockMeter = (n, need) => U.dotRow(I().MIN_N, i => (i < I().MIN_N - need ? 'on' : 'off'), (I().MIN_N - need) + ' of ' + I().MIN_N + ' cups logged', { r: 3.6, cls: 'unlock' });
  const locked = (n, total, what) => html`<div class="locked"><span class="data">${what ? n + ' more rated pour over ' + (n === 1 ? 'cup' : 'cups') + ' ' + what : 'Brew ' + n + ' more ' + (n === 1 ? 'cup' : 'cups') + ' to unlock'}</span>${total ? U.dotRow(total, i => (i < total - n ? 'on' : 'off'), (total - n) + ' of ' + total + ' cups rated', { r: 3.6, cls: 'unlock' }) : unlockMeter(I().MIN_N, n)}</div>`;

  /* ---------- Insights ---------- */
  function bestBetween(sp, grinderSel) {
    if (!sp.band) return sp.takeaway || '';
    const say = sp.id === 'grind' && !grinderSel ? v => C().nearestDescriptor(v).label.toLowerCase() : sp.fmt;
    const lo = say(sp.band[0]), hi = say(sp.band[1]);
    return (lo === hi ? 'Best around ' + lo : 'Best between ' + lo + ' and ' + hi) + ' (' + sp.n + ' cups)';
  }
  function insights() {
    const S = A().state, V = A().ui.insights;
    /* sample data drops out once a real cup exists; pending cups are not cups yet */
    const R = I().real(S.beans, S.brews), RB = R.brews.filter(b => !b.pending);
    /* scope: pour over unless he picks another; the chip only exists when other methods have cups */
    const withCups = Object.keys(KB().methods).filter(m => RB.some(b => b.method === m)), others = withCups.filter(m => m !== 'pourover');
    let scope = V.scope === 'all' || withCups.includes(V.scope) ? V.scope : 'pourover';
    if (!withCups.includes('pourover') && scope === 'pourover') scope = 'all';
    if (!others.length && scope !== 'all') scope = withCups.includes('pourover') ? 'pourover' : 'all';
    const scopeLabel = scope === 'all' ? 'All methods' : KB().methods[scope].label, c = I().ctx(R.beans, scope === 'all' ? RB : RB.filter(b => b.method === scope));
    if (RB.length < I().MIN_N) { const need = I().MIN_N - RB.length; return html`<h1 class="title">Insights</h1><div class="empty">${U.mug()}<p>${need} more ${need === 1 ? 'cup' : 'cups'} to see your patterns.</p>${U.dotRow(I().MIN_N, i => (i < RB.length ? 'on' : 'off'), RB.length + ' of ' + I().MIN_N + ' cups logged', { r: 3.8, cls: 'unlock mid' })}<div class="stack"><a class="btn primary" href="#/">Brew something</a><button class="btn" data-act="load-sample">Try sample data</button></div></div>`; }
    /* one style at a time for what he likes: the switch appears only once two styles have rated cups. It starts on the style of the bag on Brew. */
    const settings = S.settings, styles = I().ratedStyles(c, settings), multi = styles.length > 1, onBrew = A().currentBean && A().currentBean();
    const brewStyle = onBrew ? C().styleOf(onBrew, c.beans, settings) : null;
    const style = !multi ? 'all' : V.style === 'all' || styles.some(x => x.id === V.style) ? V.style : styles.some(x => x.id === brewStyle) ? brewStyle : 'all';
    /* everything below reads the style-scoped set (sc); c is only for the streak, per-style averages and what has been tried */
    const sc = I().styleCtx(c, style, settings), ov = Object.assign(I().overview(sc), { streak: I().overview(c).streak }), notes = I().topNotes(sc), sName = style === 'all' ? '' : C().styleAdj(style, settings);
    const styleSwitch = multi ? html`<div class="seg styleswitch" role="group" aria-label="Coffee style">${styles.map(x => [x.id, x.name]).concat([['all', 'All']]).map(([k, l]) => html`<button type="button" data-act="ins-style" data-v="${k}" aria-pressed="${pr(style === k)}"><span>${l}</span></button>`)}</div>${B.reads.link()}` : '';
    const lb = I().leaders[V.board](sc);
    const methods = Object.keys(KB().methods).filter(m => sc.rated.some(b => b.method === m));
    const method = methods.includes(V.method) ? V.method : methods[0];
    const grinders = [...new Set(sc.rated.filter(b => b.method === method && b.grind && b.grind.grinder && b.grind.setting != null).map(b => b.grind.grinder))];
    const grinder = grinders.includes(V.grinder) ? V.grinder : '';
    const spots = method ? I().sweetSpots(sc, method, grinder) : [];
    const fav = I().favourites(sc);
    const fresh = I().freshnessCurve(sc), issues = I().issueStats(sc), acc = I().noteAccuracy(sc), pal = I().palate(sc.brews, sc.beans, sName ? { min: I().MIN_N, settings } : {}), rcheck = I().roastCheck(sc), palUse = A().palOn && A().palOn(), disc = I().discovery(c, palUse ? pal : null, sc), pens = I().penalties(sc.rated);
    const perStyle = multi ? styles.map(x => x.name + ' ' + r1(I().mean(I().styleCtx(c, x.id, settings).rated.map(b => b.rating)))).join(' · ') : '';
    const totalFam = notes.families.reduce((s, f) => s + f.weight, 0) || 1;
    const untried = V.board === 'roasters' ? S.settings.roasters.filter(r => !lb.some(x => x.key.toLowerCase() === r.name.toLowerCase())) : [];
    const bins = pts => { const m = new Map(); pts.forEach(p => { const k = Math.round(p.x / 7) * 7; (m.get(k) || m.set(k, []).get(k)).push(p.y); }); return [...m].sort((a, b) => a[0] - b[0]).map(([x, ys]) => ({ x, y: I().mean(ys) })); };
    /* hero numbers */
    const last10 = sc.rated.slice().sort((a, b) => b.at - a.at).slice(0, 10), dialled = last10.length ? Math.round(100 * last10.filter(b => b.rating >= 4).length / last10.length) : null;
    const now = Date.now(), d30 = 30 * 864e5, recent = sc.rated.filter(b => now - b.at <= d30), before = sc.rated.filter(b => now - b.at > d30 && now - b.at <= 2 * d30);
    const sd = a => { const m = I().mean(a); return Math.sqrt(I().mean(a.map(x => (x - m) ** 2))); };
    const cupsW = k => k + (k === 1 ? ' cup' : ' cups'), bagsW = k => k + (k === 1 ? ' bag' : ' bags');
    /* the summary: counts first, over rated cups only. "Keep coming back" needs repeat behaviour (most cups, 3 or more, a clear lead). The highest-rated cup is stated with its own cup count. */
    let trend = '';
    if (recent.length >= 3 && before.length >= 3 && I().mean(recent.map(b => b.rating)) - I().mean(before.map(b => b.rating)) >= 0.2) trend = 'Your cups are scoring higher than last month.';
    else if (recent.length >= 3 && before.length >= 3 && sd(recent.map(b => b.rating)) < sd(before.map(b => b.rating)) - 0.1) trend = 'You’re brewing more consistently than last month.';
    const summary = trend + (trend ? ' ' : '') + cupsW(ov.cups) + ' rated across ' + bagsW(ov.bags) + '.' + (ov.most ? ' ' + ov.most.bean.name + ' is the one you keep coming back to (' + cupsW(ov.most.n) + ').' : '');
    const topLine = ov.topBag && !(ov.most && ov.topBag.bean.id === ov.most.bean.id) ? (ov.topBag.n === 1 ? 'Your highest-rated cup so far was ' + ov.topBag.bean.name + ' (1 cup).' : 'Your highest-rated cup so far came from ' + ov.topBag.bean.name + ' (' + ov.topBag.n + ' cups rated).') : '';

    const hero = html`<div class="ihero"><div class="rings">${U.ring({ value: ov.avg ? ov.avg / 5 : 0, text: ov.avg ? r1(ov.avg) : '-', label: 'Avg cup', red: true, aria: 'Average cup ' + (ov.avg ? r1(ov.avg) + ' out of 5, over ' + cupsW(ov.cups) : 'not rated yet') })}${U.ring({ value: ov.max ? ov.max / 5 : 0, text: ov.max ? r1(ov.max) : '-', label: 'Top cup', aria: 'Highest cup ' + (ov.max ? r1(ov.max) + ' out of 5' : 'not rated yet') })}${U.ring({ value: dialled != null ? dialled / 100 : 0, text: dialled != null ? String(dialled) : '-', unit: dialled != null ? '%' : '', label: 'Scored 4+', aria: 'Scored 4 or above: ' + (dialled != null ? dialled + ' per cent of your last ' + last10.length + ' rated cups' : 'no cups yet') })}</div>
      <p class="isum">${summary}</p>${topLine ? html`<p class="isub">${topLine}</p>` : ''}<p class="lbl center">${ov.cups} RATED ${ov.cups === 1 ? 'CUP' : 'CUPS'} · SCORED 4+ IN ${last10.filter(b => b.rating >= 4).length} OF THE LAST ${last10.length}</p>${perStyle ? html`<p class="lbl center perstyle">AVERAGE BY STYLE · ${perStyle.toUpperCase()}</p>` : ''}${ov.streak > 1 ? html`<p class="lbl center">${ov.streak} DAYS IN A ROW</p>` : ''}</div>`;

    const needs = [], spotNeed = spots.filter(sp => sp.need).map(sp => sp.need);
    const contrib = html`${methods.length ? html`${methods.length > 1 ? html`<div class="seg" role="group" aria-label="Method">${methods.map(m => html`<button data-act="ins-method" data-v="${m}" aria-pressed="${pr(m === method)}"><span>${KB().methods[m].label}</span></button>`)}</div>` : ''}
      ${grinders.length > 1 ? html`<div class="chips top"><button class="chip" aria-pressed="${pr(!grinder)}" data-act="ins-grinder" data-v="">Grind index</button>${grinders.map(g => html`<button class="chip" aria-pressed="${pr(g === grinder)}" data-act="ins-grinder" data-v="${g}">${g}</button>`)}</div>` : ''}
      <div class="contribs">${spots.filter(sp => !sp.need).slice(0, 4).map(sp => {
        const open = V.open === sp.id && !sp.need, lastPt = sp.points.slice().sort((a, b) => ((c.brews.find(x => x.id === b.id) || {}).at || 0) - ((c.brews.find(x => x.id === a.id) || {}).at || 0))[0];
        const label = sp.id === 'grind' ? 'Grind' : sp.id === 'ratio' ? 'Ratio' : sp.id === 'bloom' ? 'Bloom' : sp.id === 'time' ? 'Total time' : 'Temperature';
        return html`<div class="crow"><button class="chead btnrow" data-act="ins-open" data-v="${sp.id}" aria-expanded="${pr(open)}"><span class="lbl">${label}</span><span class="ctake">${bestBetween(sp, grinder)}</span><span class="chv">${icon('down')}</span></button>
          ${U.rangeTrack({ values: sp.points.map(p => p.x), band: sp.band, last: lastPt ? lastPt.x : null, fmt: sp.fmt, title: label + ' range', desc: bestBetween(sp, grinder) + '. Each small dot is a cup; the red dot is your latest.' })}
          ${open ? html`<div class="cexp">${U.dotPlot({ points: sp.points, band: sp.band, fmt: sp.fmt, title: label + ' against rating', desc: 'Each dot is one cup. The shaded band is where your top-rated cups landed. ' + (sp.takeaway || '') })}<p class="takeaway">${sp.takeaway}</p></div>` : ''}</div>`;
      })}</div>
      ${spots.some(s => s.n >= 3 && s.n < 6) ? html`<p class="small muted">Samples are small, so treat these as hints.</p>` : ''}` : ''}`;
    const hasSpots = methods.length && spots.some(sp => !sp.need);

    /* a thinly sampled bag (under 3 cups) is listed after every well-sampled one and called an early read; the adjusted score and the plain average are both shown */
    const lbN = (x, pre) => html`<span class="lbl">${pre || ''}${x.n} ${x.n === 1 ? 'CUP' : 'CUPS'} · AVG ${r1(x.mean)}</span>${x.thin || x.blend ? html`<span class="lbl">${[x.thin ? 'EARLY READ' : '', x.blend ? 'INCL. BLENDS' : ''].filter(Boolean).join(' · ')}</span>` : ''}`;
    const favBody = fav.length ? html`<a class="favtile inv" href="#/bean/${fav[0].key}"><span class="lbl">${fav[0].thin ? 'EARLY READ' : 'NO. 1'} · ${fav[0].bean.roaster || ''}</span><span class="fname">${fav[0].bean.name}</span><span class="fscore"><span class="doto">${r1(fav[0].mean)}</span><span class="lbl">AVG OVER ${fav[0].n} ${fav[0].n === 1 ? 'CUP' : 'CUPS'}${fav[0].thin ? ', EARLY READ' : ''}</span></span>${Math.abs(fav[0].score - fav[0].mean) >= 0.05 ? html`<span class="lbl">ADJUSTED ${r1(fav[0].score)} FOR SAMPLE SIZE</span>` : ''}</a>
      <div class="ranks">${fav.slice(1, 5).map((f, i) => html`<a class="rank${f.thin ? ' thin' : ''}" href="#/bean/${f.key}"><span class="rn">${f.thin ? '·' : fav.slice(0, i + 1).filter(g => !g.thin).length + 1}</span><span class="rt"><b>${f.bean.name}</b>${f.bean.roaster ? html`<span class="lbl">${f.bean.roaster}</span>` : ''}${lbN(f)}</span>${U.scoreSegs(f.score, 5, r1(f.score) + ' out of 5, adjusted')}<span class="data">${r1(f.score)}</span></a>`)}</div>
      ${how('Each bag counts at its best, so early dial-in cups do not count against the coffee: its score is the mean of its best half of cups (at most 3). It is then pulled toward your ' + (sName || 'overall') + ' average of ' + r1(sc.prior) + ' until a bag has a few cups, so one lucky cup does not win. AVG is the plain average of every cup. A bag under 3 cups is an early read and is listed after the rest.')}` : '';

    const top = notes.notes.slice(0, 8);
    const notesBody = notes.notes.length ? html`<p class="takeaway">${notes.notes[0].count >= 2 ? notes.notes[0].note + ' is the note you taste most (' + notes.notes[0].count + ' of ' + notes.cups + ' cups with notes)' + (notes.families[0] ? ', and ' + notes.families[0].family.toLowerCase() + ' is your biggest family' : '') + '.' : 'You have logged ' + notes.total + (notes.total === 1 ? ' note' : ' notes') + ' so far, each in a single cup.'}</p>
      ${U.dotColumns({ cols: top.map(n => ({ n: n.count, label: n.note, pat: U.famPat(n.family) })), title: 'Your tasting notes', desc: 'Notes you taste most: ' + top.map(n => n.note + ' ' + n.count).join(', ') })}
      ${U.segBar(notes.families.map(f => ({ w: f.weight, pat: U.famPat(f.family), label: f.family, pct: Math.round(100 * f.weight / totalFam) })))}
      <div class="legend-g">${notes.families.map(f => html`<span class="lg"><i class="${U.pat(U.famPat(f.family))}"></i>${f.family} <span class="data">${Math.round(100 * f.weight / totalFam)}%</span></span>`)}</div>
      ${how('Shares count each note once per cup, across ' + notes.total + (notes.total === 1 ? ' note' : ' notes') + ' in ' + notes.cups + (notes.cups === 1 ? ' cup.' : ' cups.'))}` : '';

    const boards = html`<div class="seg five" role="tablist" aria-label="Leaderboard">${[['origins', 'Origins'], ['processes', 'Processes'], ['roasters', 'Roasters'], ['varieties', 'Varieties'], ['roast', 'Roast']].map(([k, l]) => html`<button role="tab" aria-selected="${pr(V.board === k)}" data-act="ins-board" data-v="${k}"><span>${l}</span></button>`)}</div>
      ${lb.length ? html`<div class="lrows">${lb.slice(0, 6).map((x, i) => html`<div class="lrow2${x.thin ? ' thin' : ''}"><span class="rn">${x.thin ? '·' : i + 1}</span><span class="lt"><b>${x.key}</b>${lbN(x)}</span>${U.scoreSegs(x.score, 5, r1(x.score) + ' out of 5')}<span class="data">${r1(x.score)}</span></div>`)}</div>` : html`<p class="muted">Nothing to rank yet.</p>`}
      ${untried.length ? html`<p class="small muted">Not brewed yet: ${I().list(untried.map(r => r.name))}.</p>` : ''}
      ${lb.length ? how('Each bag counts once, at its best (the mean of its best half of cups, at most 3), pulled toward your ' + (sName ? sName + ' ' : '') + 'average of ' + r1(sc.prior) + ' for small samples. AVG is the plain average of every cup. Under 3 cups is an early read and is listed last.', lb.some(x => x.blend) && ['origins', 'processes', 'varieties'].includes(V.board) && 'Incl. blends: a blend cup counts toward each component by its share.') : ''}`;

    const claimed = fresh.status === 'claim' || fresh.status === 'within';
    const freshBody = fresh.need ? '' : html`<p class="takeaway">${fresh.takeaway}</p>${fresh.status === 'tracking' ? html`<p class="small muted">${cupsW(fresh.n)} from ${bagsW(fresh.bags)} so far. Roast age and dialling in move together within a bag, so no window is claimed yet.</p>` : ''}${U.dotPlot({ points: fresh.points, trend: claimed ? bins(fresh.points) : null, band: fresh.status === 'claim' ? fresh.band : null, win: [7, 30], fmt: v => Math.round(v) + ' d', xmin: 0, title: 'Days off roast against rating', desc: fresh.takeaway + ' The shaded band marks the 7 to 30 day window.' })}<p class="small muted">Shaded band: the 7 to 30 day window.</p>`;
    const toss = I().tossLine(sc);

    const wrong = issues.length ? html`<p class="small muted">Out of ${cupsW(sc.rated.length)} rated.</p><div class="wrows">${issues.slice(0, 6).map(x => html`<div class="wrow"><span class="wt"><b>${x.label}</b>${x.note ? html`<span class="lbl">${x.note.replace(/^Often with /, 'Often with: ')}</span>` : ''}</span>${U.dotRow(10, i => (i < Math.min(10, x.count) ? 'on' : 'off'), x.count + ' cups', { r: 3.4, cls: 'cnt' })}<span class="data">${x.count}</span></div>`)}</div>` : '';

    /* what a thing that is not just right has cost, from the optional just-about-right answers */
    const penBody = pens.length ? html`<div class="lbl sub">WHAT COSTS YOU MOST</div><ul class="tight pens">${pens.map(x => html`<li>${x.line}</li>`)}</ul><p class="small muted">Compared with cups you marked just right${sName ? ', ' + sName + ' only' : ''}. A pattern in your cups, not proof of cause.</p>` : '';

    /* NOTES CHECK: how many of the notes printed on the bags he picked out (not a measure of taste), then roast and freshness signals from notes that were not on the bag */
    const accBody = acc.overall || rcheck.length ? html`${acc.overall ? html`<p class="takeaway">Of the notes printed on your bags, you picked out about ${acc.overall.pct}%.</p><p class="small muted">${acc.overall.n} bag ${acc.overall.n === 1 ? 'note' : 'notes'} judged across ${cupsW(acc.judgedCups)}. Roasters describe the best case, so missing one says little about your taste.</p>
      <div class="lrows">${acc.byMethod.map(x => html`<div class="lrow2 nr"><span class="lt"><b>${KB().methods[x.key] ? KB().methods[x.key].label : x.key}</b><span class="lbl">${x.n} JUDGED</span></span>${U.scoreSegs(x.pct, 100, x.pct + '%')}<span class="data">${x.pct}%</span></div>`)}${acc.byRoaster.map(x => html`<div class="lrow2 nr"><span class="lt"><b>${x.key}</b><span class="lbl">${x.n} JUDGED</span></span>${U.scoreSegs(x.pct, 100, x.pct + '%')}<span class="data">${x.pct}%</span></div>`)}</div>
      ${acc.sentences.map(t => html`<p class="small">${t}</p>`)}` : ''}
      ${rcheck.length ? html`<div class="lbl sub">ROAST AND FRESHNESS SIGNALS</div><div class="sigs">${rcheck.map(x => html`<p class="sig"><b>${x.bean.name}</b> <span class="lbl">${x.cups} OF ${x.of} ${x.of === 1 ? 'CUP' : 'CUPS'}</span><span>${x.line}</span></p>`)}</div><p class="small muted">Notes you tasted that were not printed on the bag. A cause to check before changing your brew.</p>` : ''}` : '';

    /* YOUR BEST POUR OVER and THIS BAG lead; the rest follow, and sections without data are left out. THIS BAG is the bag on Brew, while it belongs to the chosen style. */
    const styleOfB = b => C().styleOf(b, c.beans, settings), inStyle = b => style === 'all' || styleOfB(b) === style;
    const best = I().bestRecipe(sc, {}), onB = A().currentBean && A().currentBean(), cur = onB && inStyle(onB) ? onB : null, mine = cur ? sc.rated.filter(b => b.beanId === cur.id) : [], bagBest = cur && mine.length ? I().bestRecipe(sc, { beanId: cur.id }) : null;
    const cell = (k, v) => html`<div class="rc"><span class="lbl">${k}</span><b>${v}</b></div>`;
    const recipe = r => html`<div class="recipe">${cell('RATIO', '1:' + r1(r.ratio))}${r.bloomS ? cell('BLOOM', Math.round(r.bloomS) + ' s') : ''}${r.totalS ? cell('TOTAL', C().fmtTime(r.totalS)) : ''}${r.tempC ? cell('TEMP', Math.round(r.tempC) + ' °C') : ''}</div>
      ${r.doseG && r.waterG ? html`<p class="small muted">Typically ${r1(r.doseG)} g of coffee to ${Math.round(r.waterG)} g of water.</p>` : ''}${r.ask ? html`<p class="askc"><span class="lbl">ASK THE CAFÉ FOR</span><b>${r.ask.charAt(0).toUpperCase() + r.ask.slice(1)}</b></p>` : ''}`;
    /* by roast: where his best cups sit at each roast level, shown only with 2 or more bags at that level */
    const bands = Object.values(I().roastBands(sc.beans, sc.brews));
    const span = (b, f) => (b ? (f(b.lo) === f(b.hi) ? f(b.lo) : f(b.lo) + ' to ' + f(b.hi)) : '');
    const byRoast = bands.length ? html`<div class="byroast">${bands.map(x => html`<p class="br"><b>${x.label}</b><span class="data">${[span(x.ratio, v => '1:' + r1(v)), span(x.temp, v => Math.round(v) + ' °C'), span(x.bloom, v => r1(v) + ' x bloom')].filter(Boolean).join(' · ')}</span><span class="lbl">${x.cups} CUPS · ${x.bags} BAGS</span></p>`)}</div>` : '';
    const bestBag = best && best.beanIds.length === 1 && c.bean(best.beanIds[0]) ? c.bean(best.beanIds[0]).name : '';
    const bestBody = best ? html`<p class="takeaway">${best.n === 1 ? 'Your best cup scored ' + r1(best.avg) + (bestBag ? ' (' + bestBag + ')' : '') + '. This is how it was brewed.' : 'Your ' + best.n + ' best cups' + (bestBag ? ', all of ' + bestBag + ',' : best.beanIds.length > 1 ? ', from ' + bagsW(best.beanIds.length) + ',' : '') + ' averaged ' + r1(best.avg) + '. This is what they had in common.'}</p>${recipe(best)}` : '';
    /* one decision for every place that shows a next change: the bag on Brew, else the bag of the last cup in this style */
    const adv = cur && mine.length ? I().bagAdvice(cur, 'pourover', RB, A().state.settings, 300, '') : null;
    const lastCup = sc.rated.filter(b => c.bean(b.beanId)).sort((a, b) => b.at - a.at)[0];
    const tgt = cur && mine.length ? cur : lastCup ? c.bean(lastCup.beanId) : cur || null;
    const tAdv = tgt === cur ? adv : tgt && c.rated.some(b => b.beanId === tgt.id) ? I().bagAdvice(tgt, 'pourover', RB, A().state.settings, 300, '') : null;
    const tAd = tAdv && tAdv.ad;
    /* WHAT YOUR CUPS SAY: the three strongest patterns across your rated pour overs, and the one change they point to */
    const nPo = sc.rated.filter(b => b.method === 'pourover').length;
    const ev = nPo >= 4 && (scope === 'all' || scope === 'pourover') ? I().evidence(sc.brews, { beanId: tgt ? tgt.id : null, beans: R.beans }) : null, confN = { weak: 1, moderate: 2, strong: 3 };
    const next = tAd ? tAd.summary : ev && ev.signals.length ? ev.signals[0].say : 'Nothing to change right now. Keep brewing as you have.';
    const hold = tAd && tAd.holdNote ? tAd.holdNote : '';
    const flowLine = adv && adv.profile ? (adv.profile.flow === 'ok' ? 'Flow looks right: ' + (adv.profile.lastTotalS ? 'the last drawdown took ' + C().fmtTime(adv.profile.lastTotalS) + '.' : 'nothing slow or fast.') : 'Flow runs ' + adv.profile.flow + ': the last drawdown ' + (adv.profile.lastTotalS ? 'took ' + C().fmtTime(adv.profile.lastTotalS) + ', against a ' + C().fmtTime(adv.profile.targetS[0]) + ' to ' + C().fmtTime(adv.profile.targetS[1]) + ' target.' : 'was marked ' + adv.profile.flow + '.')) : '';
    const dialNow = cur && mine.length ? I().bagDial(cur, RB) : null;
    const bagBody = cur && mine.length ? html`${dialNow ? html`<p class="data dialsec">${I().dialLine(dialNow)}</p>` : ''}${B.viz.dialStory(cur, RB, true)}${flowLine ? html`<p class="small bagflow">${flowLine}${adv.ad ? html` <b>Next cup: ${adv.ad.summary}.</b> ${adv.ad.holdNote}` : ''}</p>` : ''}<p class="takeaway"><a class="tl" href="#/bean/${cur.id}">${cur.name}</a>: ${mine.length} rated ${mine.length === 1 ? 'cup' : 'cups'}, averaging ${r1(I().mean(mine.map(b => b.rating)))}.</p>${bagBest ? html`<p class="small muted">Its best cup${bagBest.n > 1 ? 's' : ''}:</p>${recipe(bagBest)}` : html`<p class="small muted">Rate a cup of it to see its best recipe.</p>`}` : '';
    /* a pattern the next change does not follow says why, once */
    const said = new Set([hold]), whyNot = f => { const it = tAd && I().intent(f), w = it ? tAd.explain(Object.assign({ line: f.text }, it)) : ''; if (!w || said.has(w)) return ''; said.add(w); return w; };
    const evBody = ev ? (ev.top.length ? html`<div class="evrows">${ev.top.map(f => { const w = whyNot(f); return html`<div class="evrow"><span class="et">${f.text.replace(/\s*\(\d+ (of \d+ )?cups\)$/, '')}.${w ? html` <span class="muted">${w}</span>` : ''}</span><span class="evm"><span class="lbl">${f.n} CUPS · ${f.conf.toUpperCase()}${f.scope === 'bag' ? ' · THIS BAG' : ''}</span>${U.dotRow(3, i => (i < confN[f.conf] ? 'on' : 'off'), 'Confidence ' + f.conf, { r: 3.2, cls: 'cnt' })}</span></div>`; })}</div>
        <p class="evnext"><span class="lbl">NEXT CHANGE</span><b>${next}</b>${tAd && tAd.evidence ? html`<span class="small muted">${tAd.evidence}</span>` : ev.use && ev.line ? html`<span class="small muted">${ev.line}</span>` : ''}</p>
        ${how('Patterns need three cups on each side and a steady direction. They are hints from your cups, not rules.')}`
      : html`<p class="takeaway">No clear pattern across your ${nPo} rated pour ${nPo === 1 ? 'over' : 'overs'}. They are either too alike, or too few, to tell.</p>`) : '';
    /* ---- top to bottom: what you like in a sentence, the shop card, your roasters, one thing to try. Everything else is a folded row ---- */
    const recentN = sc.rated.slice().sort((a, b) => b.at - a.at).slice(0, 10), score = recentN.length ? I().mean(recentN.map(b => b.rating)) : null, four = recentN.filter(b => b.rating >= 4).length;
    const tDial = tgt && tAdv ? I().bagDial(tgt, RB) : null, dialWord = tDial ? (tDial.state === 'dialled' ? ' · DIALLED IN' : tDial.state === 'drifting' ? ' · DRIFTING' : ' · DIALLING IN') : '';
    const short = t => String(t || '').replace(/\s*\(.*\)\s*$/, '');
    const inScope = I().styleMap(c.beans, settings), voices = new Set(sc.rated.map(b => inScope(b.beanId))), voice = voices.size === 1 ? [...voices][0] : '';
    const poBest = I().bestRecipe(sc, { method: 'pourover' }) || best;
    const nextInner = html`<span class="lbl">NEXT CHANGE${tgt ? ' · ' + short(tgt.name).toUpperCase() : ''}${dialWord}</span><b>${next}</b>${hold ? html`<span class="small muted">${hold}</span>` : ''}`;
    const head = html`<section class="iblock isummary" data-sec="summary" id="sec-summary"><p class="taste1">${I().tasteSummary(pal, poBest, voice)}</p>
      <p class="lbl conf">RESTS ON ${pal.n} RATED ${sName ? sName.toUpperCase() + ' ' : ''}${pal.n === 1 ? 'CUP' : 'CUPS'} · ${(pal.bags + (pal.bags === 1 ? ' bag' : ' bags')).toUpperCase()} · ${pal.confLabel.toUpperCase()}</p>
      ${pal.ready && pal.bags < 2 ? html`<p class="small muted">All from one bag so far, so the bag itself cannot be told apart from what you like.</p>` : ''}
      <div class="ismall"><div class="iscore">${U.ring({ value: score != null ? score / 5 : 0, text: score != null ? r1(score) : '-', label: 'Out of 5', size: 80, aria: 'Recent cups ' + (score != null ? r1(score) + ' out of 5, over your last ' + cupsW(recentN.length) : 'not rated yet') })}</div>
        ${tgt ? html`<a class="nextc" href="#/bean/${tgt.id}">${nextInner}</a>` : html`<div class="nextc">${nextInner}</div>`}</div>
      <p class="lbl lastn">YOUR LAST ${recentN.length === 1 ? 'CUP' : recentN.length + ' CUPS'} · ${four} SCORED 4+</p></section>`;

    /* IN THE SHOP: read standing up. Notes come from cups scored 3 or more, weighted by score; roast and staleness signals never count. */
    const liked = B.viz.taste(sc.rated, c.bean), allNotes = liked.families.flatMap(f => f.notes.map(x => ({ note: x.note, w: x.w, n: x.n, family: f.family }))).sort((a, b) => b.w - a.w);
    const twice = allNotes.filter(x => x.n >= 2), topNotes = (twice.length >= 3 ? twice : allNotes).slice(0, 6), noteNames = topNotes.map(x => x.note);
    const procs = pal.ready ? I().goodProcesses(pal).slice(0, 2) : [], grind = I().shopGrind(sc), asks = I().shopQuestions(pal, fresh, noteNames, grind);
    const work = poBest ? [poBest.ratio ? '1:' + r1(poBest.ratio) : '', poBest.tempC ? Math.round(poBest.tempC) + ' °C' : '', poBest.cup.method === 'pourover' ? ((poBest.cup.pourPlan || {}).pours || 3) + ' pours' : '', poBest.totalS ? 'about ' + C().fmtTime(poBest.totalS) : ''].filter(Boolean).join(' · ') : '';
    const srow = (k, body) => html`<div class="srow2"><h3 class="lbl">${k}</h3>${body}</div>`;
    const shop = html`<section class="iblock shop" data-sec="shop" id="sec-shop"><h2 class="ibar lbl">IN THE SHOP</h2><div class="ibody">
      ${srow('LOOK FOR', html`${topNotes.length ? html`<div class="chips snotes">${topNotes.map(x => html`<span class="chip f static"><i class="${U.pat(U.notePat(x.note))}"></i>${x.note}</span>`)}</div>${liked.cups < 5 ? html`<p class="lbl">EARLY READ · ${cupsW(liked.cups).toUpperCase()} WITH NOTES</p>` : ''}` : html`<p class="small muted">Add what you taste when you rate a cup, and your flavours collect here.</p>`}
        ${procs.length ? html`<p class="sline">${procs.map(e => e.key + ' process (' + e.bags + ' bags, averaging ' + r1(e.avg) + ')').join('. ')} ${procs.length > 1 ? 'have' : 'has'} done well for you.</p>` : ''}
        ${voice === 'everyday' && pal.lookFor ? html`<p class="sline lookfor">${pal.lookFor}</p>` : ''}
        ${pal.ready && pal.less ? html`<p class="sline less small muted">${pal.less}</p>` : ''}`)}
      ${srow('ASK THE BARISTA OR ROASTER', html`<ul class="asks">${asks.map(a => html`<li data-ask="${a.id}"><b>${a.q}</b><span class="small muted">${a.why}</span></li>`)}</ul>`)}
      ${srow('GRIND TO ASK FOR', grind ? html`<p class="big">${grind.text}</p><p class="small muted">From ${cupsW(grind.n)} you rated well.</p>` : html`<p class="sline">Ask for a pour-over grind, and note it on the bag.</p>`)}
      ${work ? srow('WHAT’S BEEN WORKING', html`<p class="data work">${work}</p><p class="small muted">Your ${poBest.n === 1 ? 'best cup, scored ' + r1(poBest.avg) : poBest.n + ' best cups, averaging ' + r1(poBest.avg)}.</p>`) : ''}
      ${how('Built from what you scored and what you tasted. Recent cups count more, and a few cups never make a strong claim. ' + (palUse ? 'Brew uses this to set a new bag’s strength and tag the bag that suits you.' : 'Suggestions from this are switched off in Settings.'))}</div></section>`;

    const shelf = I().roasterList(sc), month = at => new Date(at).toLocaleDateString('en-CA', { month: 'short', year: 'numeric' });
    const roastersSec = shelf.length ? html`<section class="iblock" data-sec="roasters" id="sec-roasters"><h2 class="ibar lbl">YOUR ROASTERS</h2><div class="ibody">${shelf.map(g => html`<div class="rgroup"><h3>${g.roaster}</h3>${g.bags.map(x => { const again = x.score != null && x.score >= 4 && x.bean.status !== 'tossed';
        return html`<a class="rbag" href="#/bean/${x.bean.id}"><span class="rb1"><b>${x.bean.name}</b><span class="lbl">${month(x.at)}</span></span>${x.score != null ? U.dotRow(5, i => (i < Math.round(x.score) ? 'on' : 'off'), r1(x.score) + ' out of 5', { r: 3.6, cls: 'five' }) : html`<span class="lbl">NOT RATED</span>`}<span class="rtag${again ? ' again' : ''}">${again ? 'BUY AGAIN' : x.bean.status === 'tossed' ? 'tossed' : 'tried'}</span></a>`; })}</div>`)}
      ${sc.beans.length ? html`<details class="disc sm"><summary><span class="lbl">WRITE TO A ROASTER</span>${icon('down')}</summary><p class="small muted">Roasters love specific feedback. Pick a bag and we will draft a note from your cups.</p><div class="chips">${sc.beans.slice(0, 6).map(b => html`<button class="chip" data-act="roaster-note" data-v="${b.id}">${b.roaster || b.name}: ${b.name}</button>`)}</div></details>` : ''}</div></section>` : '';

    const tn = I().trySomething(disc, palUse && pal.ready ? pal : null, noteNames), x = tn && tn.item;
    const newSec = tn ? html`<section class="iblock" data-sec="try" id="sec-try"><h2 class="ibar lbl">TRY SOMETHING NEW</h2><div class="ibody"><p class="trytitle">${tn.title}</p><p class="sline">${tn.why}</p><p class="ask small"><span class="lbl">ASK FOR</span> ${x.ask.replace(/^Ask for /, '')}</p>
      ${x.type === 'origin' && KB().origins[x.name] ? html`<a class="tbtn" href="#/learn/o/${encodeURIComponent(x.name)}">Read more</a>` : x.type === 'process' ? html`<a class="tbtn" href="#/learn/p/${encodeURIComponent(x.name)}">Read more</a>` : ''}</div></section>` : '';

    /* fine-tuning: one line each until opened */
    const anyNotes = sc.rated.some(b => I().tastedSet(b).size);
    const mapBody = anyNotes || notesBody ? html`${B.viz.tasteMap(sc.rated, V.zoom || '', c.bean)}${notesBody ? html`<details class="disc sm"><summary><span class="lbl">COUNTS BY NOTE</span>${icon('down')}</summary>${notesBody}</details>` : ''}` : html`<p class="takeaway">Add what you taste when you rate a cup, and your taste map draws itself.</p>`;
    const saysBody = [evBody, bestBody ? html`<div class="lbl sub">${scope === 'all' ? 'YOUR BEST CUPS' : 'YOUR BEST ' + scopeLabel.toUpperCase()}</div>${bestBody}` : '', bagBody ? html`<div class="lbl sub">THIS BAG</div>${bagBody}` : '', hasSpots ? html`<div class="lbl sub">CONTRIBUTORS</div>${contrib}` : ''].filter(Boolean);
    const list = [
      ['map', 'YOUR TASTE MAP', liked.families.length ? liked.families[0].family : '', sc.rated.length ? mapBody : ''],
      ['compass', 'FLAVOUR COMPASS', 'fruit or chocolate', sc.rated.length ? B.viz.compass(sc) : ''],
      ['says', 'WHAT YOUR CUPS SAY', ev && ev.top.length ? ev.top.length + (ev.top.length === 1 ? ' pattern' : ' patterns') : 'No pattern yet', saysBody.length ? saysBody : ''],
      ['boards', 'LEADERBOARDS', lb.length ? lb[0].key : '', sc.rated.length ? html`${favBody ? html`<div class="lbl sub">FAVOURITE COFFEE</div>${favBody}<div class="lbl sub">RANKINGS</div>` : ''}${boards}` : ''],
      ['fresh', 'FRESHNESS', fresh.status === 'claim' || fresh.status === 'within' ? 'A window' : 'Tracking', freshBody || toss.line ? html`${freshBody}${toss.line ? html`<p class="takeaway">${toss.line}</p>` : ''}` : ''],
      ['wrong', 'WHAT GOES WRONG', issues.length ? issues[0].label : pens.length ? pens[0].label : '', wrong || penBody ? html`${wrong}${penBody}` : ''],
      ['check', 'NOTES CHECK', acc.overall ? acc.overall.pct + '% found' : '', accBody],
      ['numbers', 'THE NUMBERS', cupsW(ov.cups) + ' rated', html`${hero}${byRoast ? html`<div class="lbl sub">BY ROAST</div>${byRoast}` : ''}`]
    ].filter(x => x[3]);
    if (!c.rated.length) needs.push(1);
    if (spotNeed.length && !hasSpots) needs.push(Math.min(...spotNeed));
    if (fresh.need) needs.push(fresh.need);
    const need = needs.length ? Math.min(...needs) : 0, evNeed = nPo > 0 && nPo < 4 && (scope === 'all' || scope === 'pourover') ? 4 - nPo : 0, palNeed = c.rated.length > 0 && pal.need ? pal.need : 0;
    return html`<div class="rowline ititle"><h1 class="title">Insights</h1>${others.length ? html`<button class="chip scopechip" data-act="ins-scope" aria-haspopup="dialog" aria-label="${scopeLabel.toUpperCase()}. Change">${scopeLabel.toUpperCase()}${icon('down')}</button>` : ''}</div>
      ${head}${shop}${roastersSec}${newSec}
      <section class="ifine" aria-label="Fine-tuning"><h2 class="lbl">FINE-TUNING</h2>${styleSwitch}
      <div class="isecs">${list.map((x, k) => isec(String(k + 1).padStart(2, '0'), x[0], x[1], x[2], x[3]))}</div></section>
      ${need > 0 ? html`<div class="unl">${locked(need)}</div>` : evNeed > 0 ? html`<div class="unl">${locked(evNeed, 4, 'to see what your cups say')}</div>` : palNeed > 0 ? html`<div class="unl">${locked(palNeed, 4, 'to see what you like')}</div>` : ''}`;
  }

  /* ---------- Learn ---------- */
  const row = (href, num, title, sub, meta) => html`<a class="lrow" href="${href}"><span class="ln">${num}</span><span class="lb"><b>${title}</b>${sub ? html`<span class="kick">${sub}</span>` : ''}</span>${meta ? html`<span class="data">${meta}</span>` : icon('chev')}</a>`;
  const yours = (c, test) => { const s = I().statsFor(c, test); return s.bags ? html`<p class="yours"><span class="lbl">IN YOUR NOTEBOOK</span> ${s.bags} ${s.bags === 1 ? 'bag' : 'bags'}, ${s.cups} ${s.cups === 1 ? 'cup' : 'cups'}${s.mean ? ', averaging ' + r1(s.mean) + ' out of 5' : ''}${s.blendBags ? ' (incl. ' + s.blendBags + (s.blendBags === 1 ? ' blend' : ' blends') + ')' : ''}.</p>` : html`<p class="yours muted">You have not logged one of these yet.</p>`; };
  const noteChips = list => html`<div class="chips">${list.map(n => html`<span class="chip f static"><i class="${U.pat(U.notePat(n))}"></i>${n}</span>`)}</div>`;
  const tsec = (label, title, body) => html`<section class="sec"><div class="lbl">${label}</div>${title ? html`<h3 class="h3">${title}</h3>` : ''}${body}</section>`;

  /* ---------- ORIGIN ATLAS: the dot-matrix globe (js/globe.js draws it) plus an always-present list for keyboards and screen readers ---------- */
  function atlas(kb) {
    const by = {}; Object.entries(kb.origins).forEach(([k, v]) => (by[v.continent] = by[v.continent] || []).push(k));
    const n = Object.keys(kb.origins).length;
    return html`<section class="sec atlas" id="atlas"><div class="lbl">ORIGIN ATLAS</div>
      <p class="takeaway">${n} coffee origins. Drag the globe to spin it, tap a red dot to open it.</p>
      <div class="globe" id="globe"><canvas tabindex="0" role="img" aria-label="Dot-matrix globe of coffee origins. The origins are listed by continent below the globe."></canvas>
        <button class="iconbtn gpause" id="globe-spin" aria-label="Pause rotation" aria-pressed="false">${icon('pause')}</button></div>
      <p class="lbl glegend"><span class="gl-red"></span>Origin <span class="gl-belt"></span>Coffee belt, the tropics</p>
      <div class="originlist">${Object.keys(by).sort().map(ct => html`<div class="oc"><div class="lbl">${ct}</div><div class="chips">${by[ct].sort().map(k => html`<button class="chip" data-act="origin-open" data-v="${k}">${k}</button>`)}</div></div>`)}</div></section>`;
  }
  let card = null;
  /* the origin card: all of KB for one country, "In your notebook" stats, neighbours that spin the globe */
  function originBody(name) {
    const kb = KB(), o = kb.origins[name], S = A().state, c = I().ctx(S.beans, S.brews), st = I().statsFor(c, b => I().hasOrigin(b, name));
    const nb = (o.neighbours || []).filter(n => kb.origins[n]);
    return html`<p class="lbl">${o.continent}${(o.subregions || []).length ? ' · ' + o.subregions.slice(0, 3).join(', ') : ''}</p>
      ${noteChips(o.profile || [])}
      <p class="lead">${o.primer}</p>
      <section class="sec tight"><div class="lbl">AT A GLANCE</div><div class="kvs"><div class="kv"><span class="lbl">Regions</span><span>${(o.subregions || []).join(', ')}</span></div><div class="kv"><span class="lbl">Altitude</span><span>${o.altitude}</span></div><div class="kv"><span class="lbl">Harvest</span><span>${o.harvest}</span></div><div class="kv"><span class="lbl">Processes</span><span>${(o.processes || []).join(', ')}</span></div><div class="kv"><span class="lbl">Varieties</span><span>${(o.varieties || []).join(', ')}</span></div></div></section>
      ${o.lookFor ? tsec('WHAT TO LOOK FOR', '', html`<p class="prose-p">${o.lookFor}</p>`) : ''}${o.brewTip ? tsec('BREWING TIP', '', html`<p class="prose-p">${o.brewTip}</p>`) : ''}
      ${nb.length ? html`<section class="sec tight"><div class="lbl">NEIGHBOURS</div><div class="chips">${nb.map(n => html`<button class="chip" data-nb="${n}">${n}</button>`)}</div></section>` : ''}
      <section class="sec tight"><div class="lbl">IN YOUR NOTEBOOK</div>${st.bags ? html`<p class="prose-p">${st.bags} ${st.bags === 1 ? 'bag' : 'bags'}, ${st.cups} ${st.cups === 1 ? 'cup' : 'cups'}${st.mean ? ', averaging ' + r1(st.mean) + ' out of 5' : ''}.${st.blendBags ? ' Includes ' + st.blendBags + (st.blendBags === 1 ? ' blend' : ' blends') + ' (' + st.blendCups + (st.blendCups === 1 ? ' cup' : ' cups') + ').' : ''}</p>` : html`<p class="prose-p muted">You have not logged one of these yet.</p>`}</section>`;
  }
  function openOrigin(name) {
    if (!KB().origins[name]) return;
    if (learnTab() !== 'atlas') setLearnTab('atlas');
    if (B.globe) B.globe.focus(name);
    if (card && !card.closed) {
      card.render(originBody(name)); $('h2', card.el).textContent = name; card.el.setAttribute('aria-label', name); card.body.scrollTop = 0; card.el.focus({ preventScroll: true }); return;
    }
    card = U.sheet({ title: name, cls: 'origin', body: originBody(name), footer: html`<button class="btn primary" data-close>Done</button>`, onClose: () => { card = null; if (B.globe) B.globe.select(null); } });
    card.el.addEventListener('click', e => { const t = e.target.closest('[data-nb]'); if (t) openOrigin(t.dataset.nb); });
  }

  /* Listen sits on reads, guides, origin and process pages only */
  function learn(parts) {
    const body = learnPage(parts), kb = KB(), [kind, id] = [parts[0], decodeURIComponent(parts[1] || '')];
    const read = kind === 'a' ? kb.articles.concat(B.reads.list).find(x => x.id === id) : null;
    const page = read ? 'a/' + id : (kind === 'o' && kb.origins[id]) || (kind === 'p' && kb.processes[id]) ? kind + '/' + id : ['origins', 'processes', 'varieties', 'glossary'].includes(kind) ? kind : kind === 'o' ? 'origins' : kind === 'p' ? 'processes' : '';
    return page && B.listen ? B.listen.wrap(page, body, read && read.minutes) : body;
  }
  function learnPage(parts) {
    const S = A().state, c = I().ctx(S.beans, S.brews), kb = KB(), [kind, id] = [parts[0], decodeURIComponent(parts[1] || '')];
    if (kind === 'a') {
      const reads = kb.articles.concat(B.reads.list), a = reads.find(x => x.id === id); if (!a) return learnPage([]);
      const n = String(reads.indexOf(a) + 1).padStart(2, '0');
      return html`<article class="read"><div class="lbl" data-nospeak>${n} · ${a.kicker} · ${a.minutes} MIN READ</div><h1 class="title big">${a.title}</h1>${typeof a.body === 'function' ? a.body() : md(a.body)}</article>`;
    }
    if (kind === 'origins') {
      const by = {}; Object.entries(kb.origins).forEach(([k, v]) => (by[v.continent] = by[v.continent] || []).push(k));
      return html`<h1 class="title">All origins</h1><p class="lede">Where coffee grows and what it tends to taste like.</p>${Object.keys(by).sort().map(ct => html`<section class="sec tight"><div class="lbl">${ct}</div><div class="list">${by[ct].sort().map(k => { const st = I().statsFor(c, b => I().hasOrigin(b, k)), pf = (kb.origins[k].profile || []).slice(0, 3);
        return html`<a class="lrow atl" href="#/learn/o/${encodeURIComponent(k)}"><span class="lb"><b>${k}</b><span class="kick">${pf.join(', ')}${st.bags ? html`<span data-nospeak> · in your notebook</span>` : ''}</span></span><span class="stripe" aria-hidden="true">${pf.map(n => html`<i class="${U.pat(U.notePat(n))}"></i>`)}</span></a>`; })}</div></section>`)}`;
    }
    if (kind === 'o') {
      const o = kb.origins[id]; if (!o) return learnPage(['origins']);
      return html`<div class="lbl" data-nospeak>${o.continent}</div><h1 class="title big">${id}</h1>
        <p class="lead">${o.primer}</p>${noteChips(o.profile || [])}
        <section class="sec"><div class="lbl">AT A GLANCE</div><div class="kvs"><div class="kv"><span class="lbl">Regions</span><span>${(o.subregions || []).join(', ')}</span></div><div class="kv"><span class="lbl">Altitude</span><span>${o.altitude}</span></div><div class="kv"><span class="lbl">Harvest</span><span>${o.harvest}</span></div><div class="kv"><span class="lbl">Processes</span><span>${(o.processes || []).join(', ')}</span></div><div class="kv"><span class="lbl">Varieties</span><span>${(o.varieties || []).join(', ')}</span></div></div></section>
        ${o.lookFor ? tsec('WHAT TO LOOK FOR', '', html`<p class="prose-p">${o.lookFor}</p>`) : ''}${o.brewTip ? tsec('BREWING TIP', '', html`<p class="prose-p">${o.brewTip}</p>`) : ''}
        ${(o.neighbours || []).length ? html`<section class="sec" data-nospeak><div class="lbl">NEIGHBOURS</div><div class="chips">${o.neighbours.map(n => html`<a class="chip" href="#/learn/o/${encodeURIComponent(n)}">${n}</a>`)}</div></section>` : ''}${yours(c, b => I().hasOrigin(b, id))}`;
    }
    if (kind === 'processes') return html`<h1 class="title">Processes</h1><p class="lede">What happens to the fruit changes the cup.</p><div class="list">${Object.entries(kb.processes).map(([k, v], i) => row('#/learn/p/' + encodeURIComponent(k), String(i + 1).padStart(2, '0'), k, v.summary))}</div>`;
    if (kind === 'p') {
      const p = kb.processes[id]; if (!p) return learnPage(['processes']);
      return html`${p.aka && p.aka.length ? html`<div class="lbl">Also called ${p.aka.join(', ')}</div>` : ''}<h1 class="title big">${id}</h1><p class="lead">${p.summary}</p>
        ${tsec('IN THE CUP', '', html`<p class="prose-p">${p.cupEffect}</p>${noteChips(p.notes || [])}`)}${tsec('BREWING TIP', '', html`<p class="prose-p">${p.brewTip}</p>`)}${yours(c, b => I().hasProcess(b, id))}`;
    }
    if (kind === 'varieties') return html`<h1 class="title">Varieties</h1><p class="lede">The coffee plant's family tree.</p>${Object.entries(kb.varieties).map(([k, v]) => tsec(v.lineage || 'VARIETY', k, html`<p class="prose-p">${v.summary} ${v.cup}</p>`))}`;
    if (kind === 'glossary') return html`<h1 class="title">Troubleshooting</h1><p class="lede">What each problem usually means, and what to try.</p>${['taste', 'flow', 'strength'].map(g => html`<section class="sec tight"><div class="lbl">${g.toUpperCase()}</div>${kb.issues.filter(x => x.group === g).map(x => html`<details class="disc"><summary><b>${x.label}</b>${icon('down')}</summary><div class="lbl sub">COMMON CAUSES</div><ul class="tight">${x.causes.map(t => html`<li>${t}</li>`)}</ul><div class="lbl sub">Try</div><ul class="tight">${x.fixes.map(t => html`<li>${t}</li>`)}</ul></details>`)}</section>`)}`;
    const tab = learnTab(), tabs = [['reads', 'READS'], ['atlas', 'ATLAS'], ['guides', 'GUIDES']];
    return html`<h1 class="title">Learn</h1><p class="lede">Short reads for curious brewers.</p>
      <div class="learnseg"><div class="seg three" role="group" aria-label="Learn sections">${tabs.map(([k, l]) => html`<button type="button" data-act="learn-tab" data-v="${k}" aria-pressed="${tab === k}">${l}</button>`)}</div></div>
      ${tab === 'atlas' ? atlas(kb) : tab === 'guides' ? html`<section class="sec"><div class="lbl">GUIDES</div><div class="list">${row('#/learn/processes', '↳', 'Processes', Object.keys(kb.processes).slice(0, 4).join(', ') + ' and more')}${row('#/learn/varieties', '↳', 'Varieties', Object.keys(kb.varieties).length + ' varieties')}${row('#/learn/glossary', '↳', 'Troubleshooting', 'Sour, bitter, slow, silty and more')}${row('#/learn/origins', '↳', 'All origins', Object.keys(kb.origins).length + ' origins, A to Z')}</div></section>`
      : html`<section class="sec"><div class="list">${kb.articles.concat(B.reads.list).map((a, i) => row('#/learn/a/' + a.id, String(i + 1).padStart(2, '0'), a.title, a.kicker, a.minutes + ' MIN'))}</div></section>`}
      <p class="muted small foot">${B.reads.CREDIT}</p>`;
  }
  /* Learn sections: READS is the default on a first visit; the last choice is remembered */
  const LT = ['reads', 'atlas', 'guides'];
  function learnTab() { try { const v = JSON.parse(localStorage.getItem('bloom:learnTab')); return LT.includes(v) ? v : 'reads'; } catch (e) { return 'reads'; } }
  function setLearnTab(v) { if (!LT.includes(v)) return; try { localStorage.setItem('bloom:learnTab', JSON.stringify(v)); } catch (e) { /* ignore */ } }

  /* ---------- roaster note composer ---------- */
  function openRoasterNote(bean) {
    const S = A().state, text = I().roasterNote(bean, S.brews, S.settings);
    const s = B.ui.sheet({ title: 'Write to ' + (bean.roaster || 'the roaster'), full: true, body: html`<p class="lbl rhead">DRAFTED FROM YOUR CUPS. EDIT ANYTHING, IT IS YOURS.</p><textarea id="rn" class="paper" aria-label="Message">${text}</textarea>`,
      footer: html`<button class="btn primary" data-a="copy">${icon('copy')} Copy</button>${navigator.share ? html`<button class="btn" data-a="share">${icon('share')} Share</button>` : html`<a class="btn" id="rn-mail">${icon('mail')} Email</a>`}` });
    const val = () => $('#rn', s.el).value;
    const mail = $('#rn-mail', s.el); if (mail) mail.addEventListener('click', () => { mail.href = 'mailto:?subject=' + encodeURIComponent('Notes on your ' + bean.name) + '&body=' + encodeURIComponent(val()); });
    s.footer.addEventListener('click', async e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'copy') { try { await navigator.clipboard.writeText(val()); B.ui.toast('Copied.'); } catch (err) { $('#rn', s.el).select(); B.ui.toast('Select and copy the text.'); } }
      else try { await navigator.share({ title: 'Notes on ' + bean.name, text: val() }); } catch (err) { /* cancelled */ }
    });
  }

  B.acts = B.acts || {};
  Object.assign(B.acts, {
    'ins-scope': () => {
      const S = A().state, V = A().ui.insights, ms = Object.keys(KB().methods).filter(m => S.brews.some(b => b.method === m)), cur = V.scope;
      const s = U.sheet({ title: 'Show cups from', cls: 'mini', body: html`<div class="chips" role="group" aria-label="Scope">${[...ms.map(m => [m, KB().methods[m].label]), ['all', 'All methods']].map(([k, l]) => html`<button class="chip" data-sc="${k}" aria-pressed="${pr(cur === k || (!cur && k === 'pourover'))}">${l}</button>`)}</div>` });
      s.el.addEventListener('click', e => { const t = e.target.closest('[data-sc]'); if (!t) return; V.scope = t.dataset.sc; V.method = ''; V.grinder = ''; V.open = ''; s.close(); A().rerender(); });
    },
    'tm-zoom': el => { A().ui.insights.zoom = el.dataset.v; A().rerender(); const f = $('.tmlist button'); if (f) f.focus({ preventScroll: true }); },
    'ins-style': el => { A().ui.insights.style = el.dataset.v; A().rerender(); },
    'ins-board': el => { A().ui.insights.board = el.dataset.v; A().rerender(); },
    'ins-method': el => { A().ui.insights.method = el.dataset.v; A().ui.insights.grinder = ''; A().ui.insights.open = ''; A().rerender(); },
    'ins-grinder': el => { A().ui.insights.grinder = el.dataset.v; A().rerender(); },
    'ins-open': el => { const u = A().ui.insights; u.open = u.open === el.dataset.v ? '' : el.dataset.v; A().rerender(); },
    'origin-open': el => openOrigin(el.dataset.v),
    'learn-tab': el => { setLearnTab(el.dataset.v); A().rerender(); window.scrollTo(0, 0); },
    'roaster-note': el => openRoasterNote(A().state.beans.find(b => b.id === el.dataset.v))
  });
  B.views = { insights, learn };
  B.openRoasterNote = openRoasterNote; B.openOrigin = openOrigin;
})();
