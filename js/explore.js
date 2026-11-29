/* Bloom: Insights and Learn screens, plus the roaster-note composer. Views return html; clicks go through Bloom.acts. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, icon, set, md, $ } = B.ui;
  const A = () => B.app, I = () => B.insights, C = () => B.calc, KB = () => window.KB;
  const pr = v => String(!!v);
  const r1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const lum = hex => { const m = /^#?(..)(..)(..)$/.exec(hex || ''); if (!m) return 0; const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const inkOn = hex => (lum(hex) > 0.42 ? '#1E1A16' : '#FFFFFF');
  const link = (href, inner, cls = '') => html`<a class="${cls}" href="${href}">${inner}</a>`;
  const card = (title, body, cls = '') => html`<section class="card ${cls}"><h3>${title}</h3>${body}</section>`;
  const locked = n => html`<div class="locked">Brew ${n} more ${n === 1 ? 'cup' : 'cups'} to unlock this.</div>`;

  /* ---------- Insights ---------- */
  function insights() {
    const S = A().state, c = I().ctx(S.beans, S.brews), V = A().ui.insights;
    if (!c.brews.length) return html`<div class="empty"><img class="mark" src="icons/favicon.svg" alt=""><h2>Insights start with a cup</h2><p class="muted">Log a few brews and Bloom will show which grind, ratio and timing suit you, and which coffees you love.</p><a class="btn primary" href="#/">Brew something</a></div>`;
    const ov = I().overview(c), fav = I().favourites(c), notes = I().topNotes(c);
    const lb = I().leaders[V.board](c);
    const methods = Object.keys(KB().methods).filter(m => c.rated.some(b => b.method === m));
    const method = methods.includes(V.method) ? V.method : methods[0];
    const grinders = [...new Set(c.rated.filter(b => b.method === method && b.grind && b.grind.grinder && b.grind.setting != null).map(b => b.grind.grinder))];
    const grinder = grinders.includes(V.grinder) ? V.grinder : '';
    const spots = method ? I().sweetSpots(c, method, grinder) : [];
    const fresh = I().freshnessCurve(c), issues = I().issueStats(c), acc = I().noteAccuracy(c), pal = I().palate(c), disc = I().discovery(c);
    const maxW = notes.notes[0] ? notes.notes[0].weight : 1, totalFam = notes.families.reduce((s, f) => s + f.weight, 0) || 1;
    const untried = V.board === 'roasters' ? S.settings.roasters.filter(r => !lb.some(x => x.key.toLowerCase() === r.name.toLowerCase())) : [];
    const bins = pts => { const m = new Map(); pts.forEach(p => { const k = Math.round(p.x / 7) * 7; (m.get(k) || m.set(k, []).get(k)).push(p.y); }); return [...m].sort((a, b) => a[0] - b[0]).map(([x, ys]) => ({ x, y: I().mean(ys) })); };

    return html`
      <h2 class="page-h">Insights</h2><p class="lede">What your cups say about your taste. Small samples are flagged, and patterns appear from three cups.</p>
      <div class="cols">
      <section class="card span"><div class="stat4"><div><b>${ov.cups}</b><span>cups</span></div><div><b>${ov.bags}</b><span>bags</span></div><div><b>${ov.avg ? r1(ov.avg) : '-'}</b><span>average ★</span></div><div><b>${ov.month}</b><span>this month</span></div></div>
        ${ov.streak > 1 ? html`<p class="muted small" style="margin:12px 0 0;text-align:center">${ov.streak} days in a row. Lovely.</p>` : ''}</section>

      ${card('Favourite coffee', fav.length ? html`<a href="#/bean/${fav[0].key}" style="text-decoration:none"><div class="takeaway">${fav[0].bean.name}</div><div class="muted small">${fav[0].bean.roaster} / ${r1(fav[0].mean)}★ over ${fav[0].n} ${fav[0].n === 1 ? 'cup' : 'cups'}</div></a>
        <div style="margin-top:12px">${B.ui.bars(fav.slice(0, 5).map(f => ({ label: f.bean.name, sub: f.bean.roaster, value: f.score, text: r1(f.score) })))}</div>
        <p class="muted small" style="margin:8px 0 0">Scores lean toward your overall average until a bag has a few cups, so one lucky cup does not win.</p>` : locked(1))}

      ${card('What you taste most', notes.notes.length ? html`<div class="colorbar" role="img" aria-label="Share of tasting notes by family">${notes.families.map(f => html`<i style="flex:${f.weight};background:${f.color}" title="${f.family}"></i>`)}</div>
        <div class="chips" style="margin:8px 0 16px">${notes.families.slice(0, 5).map(f => html`<span class="small muted"><span class="dot" style="background:${f.color}"></span> ${f.family} ${Math.round(100 * f.weight / totalFam)}%</span>`)}</div>
        <div class="cloud">${notes.notes.slice(0, 14).map(n => html`<span style="background:${n.color};color:${inkOn(n.color)};font-size:${13 + Math.round(8 * n.weight / maxW)}px">${n.note}</span>`)}</div>` : locked(1))}

      ${card('Leaderboards', html`<div class="chips scroll" role="tablist" aria-label="Leaderboard">${[['origins', 'Origins'], ['processes', 'Processes'], ['roasters', 'Roasters'], ['varieties', 'Varieties'], ['roast', 'Roast']].map(([k, l]) => html`<button class="chip" role="tab" aria-selected="${pr(V.board === k)}" aria-pressed="${pr(V.board === k)}" data-act="ins-board" data-v="${k}">${l}</button>`)}</div>
        <div style="margin-top:8px">${lb.length ? B.ui.bars(lb.slice(0, 6).map(x => ({ label: x.key, sub: x.n + (x.n === 1 ? ' cup' : ' cups'), value: x.score, text: r1(x.score) }))) : html`<p class="muted">Nothing to rank yet.</p>`}</div>
        ${untried.length ? html`<p class="muted small" style="margin:8px 0 0">Not brewed yet: ${I().list(untried.map(r => r.name))}.</p>` : ''}`, 'span')}

      <section class="card span"><h3>Your sweet spots</h3>
        ${methods.length ? html`<div class="seg" role="group" aria-label="Method" style="margin:8px 0 8px">${methods.map(m => html`<button data-act="ins-method" data-v="${m}" aria-pressed="${pr(m === method)}">${KB().methods[m].label}</button>`)}</div>
        ${grinders.length > 1 ? html`<div class="chips" style="margin-bottom:8px"><button class="chip" aria-pressed="${pr(!grinder)}" data-act="ins-grinder" data-v="">Grind index</button>${grinders.map(g => html`<button class="chip" aria-pressed="${pr(g === grinder)}" data-act="ins-grinder" data-v="${g}">${g}</button>`)}</div>` : ''}
        <div class="cols">${spots.map(sp => html`<div class="card flat"><div class="label">${sp.title}</div>${sp.need ? locked(sp.need) : html`${B.ui.scatter({ points: sp.points, band: sp.band, fmt: sp.fmt, title: sp.title + ' against rating', desc: 'Each dot is one cup. Shaded band marks the range of your top-rated cups. ' + (sp.takeaway || '') })}<p class="takeaway">${sp.takeaway}</p>`}</div>`)}</div>
        <p class="muted small" style="margin:12px 0 0">Dots are cups, the shaded band is where your top quarter landed. ${spots.some(s => s.n >= 3 && s.n < 6) ? 'Samples are small, so treat these as hints.' : ''}</p>` : locked(1)}</section>

      ${card('Freshness', fresh.need ? locked(fresh.need) : html`${B.ui.scatter({ points: fresh.points, band: fresh.band, trend: bins(fresh.points), fmt: v => Math.round(v) + ' d', title: 'Days off roast against rating', desc: fresh.takeaway })}<p class="takeaway">${fresh.takeaway}</p>`)}

      ${card('What goes wrong', issues.length ? html`<div role="list">${issues.slice(0, 6).map(x => html`<div class="bar-row" role="listitem" style="grid-template-columns:1fr auto"><span class="t" style="white-space:normal"><b>${x.label}</b>${x.note ? html` <span class="muted small">${x.note}</span>` : ''}</span><span class="v">${x.count}</span></div>`)}</div>` : html`<p class="muted">No problems flagged yet. Nicely done.</p>`)}

      ${card('Did the bag match the cup?', acc.overall ? html`<div class="takeaway">You find about ${acc.overall.pct}% of the notes roasters list.</div>
        ${B.ui.bars(acc.byMethod.map(x => ({ label: KB().methods[x.key] ? KB().methods[x.key].label : x.key, sub: x.n + ' judged', value: x.pct, max: 100, text: x.pct + '%' })))}
        ${acc.byRoaster.length ? html`<div class="label" style="margin-top:12px">By roaster</div>${B.ui.bars(acc.byRoaster.map(x => ({ label: x.key, sub: x.n + ' judged', value: x.pct, max: 100, text: x.pct + '%' })))}` : ''}
        ${acc.sentences.map(t => html`<p class="small" style="margin:8px 0 0">${t}</p>`)}` : html`<p class="muted">Mark bag notes as found, faint or missed when you rate a cup.</p>`)}

      ${card('Your palate', pal.need ? locked(pal.need) : html`${B.ui.radar({ values: pal.values.map(v => ({ label: v.key[0].toUpperCase() + v.key.slice(1), value: v.value })), title: 'Palate profile', desc: 'Average scores of your top-rated cups: ' + pal.values.map(v => v.key + ' ' + r1(v.value)).join(', ') })}<p class="muted small" style="text-align:center;margin:0">Averages across your ${pal.n} favourite cups.</p>`)}

      <section class="card span"><h3>Try next</h3>${disc.length ? html`<div class="stack">${disc.map(x => html`<div><div class="row spread"><b class="num" style="font-size:18px">${x.name}</b><span class="pill">${x.type}</span></div><p style="margin:4px 0">${x.reason}</p><p class="muted small" style="margin:0">${x.ask}${KB().origins[x.name] ? html` <a href="#/learn/o/${encodeURIComponent(x.name)}" style="color:var(--accent)">Read more</a>` : x.type === 'process' ? html` <a href="#/learn/p/${encodeURIComponent(x.name)}" style="color:var(--accent)">Read more</a>` : ''}</p></div>`)}</div>` : html`<p class="muted">You have tried everything we know of. Impressive.</p>`}</section>

      ${S.beans.length ? card('Write to a roaster', html`<p class="muted">Roasters love specific feedback. Pick a bag and we will draft a note from your cups.</p><div class="chips">${S.beans.filter(b => !b.sample || true).slice(0, 6).map(b => html`<button class="chip" data-act="roaster-note" data-v="${b.id}">${b.roaster || b.name}: ${b.name}</button>`)}</div>`, 'span') : ''}
      </div>`;
  }

  /* ---------- Learn ---------- */
  const back = (href, label) => html`<a class="back" href="${href}">${icon('back')} ${label}</a>`;
  const row = (href, title, sub) => html`<a href="${href}"><span><b>${title}</b>${sub ? html`<br><span class="muted small">${sub}</span>` : ''}</span><span class="chev">${icon('chev')}</span></a>`;
  const yours = (c, test) => { const s = I().statsFor(c, test); return s.bags ? html`<div class="card good" style="margin-top:16px"><h3>In your notebook</h3><p style="margin:0">${s.bags} ${s.bags === 1 ? 'bag' : 'bags'}, ${s.cups} ${s.cups === 1 ? 'cup' : 'cups'}${s.mean ? ', averaging ' + r1(s.mean) + '★' : ''}.</p></div>` : html`<div class="card flat" style="margin-top:16px"><p class="muted" style="margin:0">You have not logged one of these yet.</p></div>`; };
  const noteChips = list => html`<div class="chips">${list.map(n => { const f = I().familyOf(n); return html`<span class="chip" style="cursor:default"><span class="sw" style="background:${f.color}"></span>${n}</span>`; })}</div>`;

  function learn(parts) {
    const S = A().state, c = I().ctx(S.beans, S.brews), kb = KB(), [kind, id] = [parts[0], decodeURIComponent(parts[1] || '')];
    if (kind === 'a') {
      const a = kb.articles.find(x => x.id === id); if (!a) return learn([]);
      return html`${back('#/learn', 'Learn')}<article class="prose"><div class="eyebrow" style="color:var(--accent)">${a.kicker} / ${a.minutes} min read</div><h2 class="page-h" style="font-size:34px;margin-bottom:8px">${a.title}</h2>${md(a.body)}</article>`;
    }
    if (kind === 'origins') {
      const by = {}; Object.entries(kb.origins).forEach(([k, v]) => (by[v.continent] = by[v.continent] || []).push(k));
      return html`${back('#/learn', 'Learn')}<h2 class="page-h">Origin atlas</h2><p class="lede">Where coffee grows and what it tends to taste like.</p>${Object.keys(by).sort().map(ct => html`<section class="section"><h2>${ct}</h2><div class="card list">${by[ct].sort().map(k => { const st = I().statsFor(c, b => b.country === k); return row('#/learn/o/' + encodeURIComponent(k), k, (kb.origins[k].profile || []).slice(0, 3).join(', ') + (st.bags ? ' / in your notebook' : '')); })}</div></section>`)}`;
    }
    if (kind === 'o') {
      const o = kb.origins[id]; if (!o) return learn(['origins']);
      return html`${back('#/learn/origins', 'Atlas')}<h2 class="page-h">${id}</h2><div class="eyebrow">${o.continent}</div>
        <p style="font-size:17px;margin-top:12px">${o.primer}</p>${noteChips(o.profile || [])}
        <div class="card" style="margin-top:16px"><dl class="kv"><dt>Regions</dt><dd>${(o.subregions || []).join(', ')}</dd><dt>Altitude</dt><dd>${o.altitude}</dd><dt>Harvest</dt><dd>${o.harvest}</dd><dt>Processes</dt><dd>${(o.processes || []).join(', ')}</dd><dt>Varieties</dt><dd>${(o.varieties || []).join(', ')}</dd></dl></div>
        ${o.lookFor ? card('What to look for', html`<p style="margin:0">${o.lookFor}</p>`) : ''}${o.brewTip ? html`<div style="margin-top:16px">${card('Brewing tip', html`<p style="margin:0">${o.brewTip}</p>`, 'tint')}</div>` : ''}
        ${(o.neighbours || []).length ? html`<h2 class="h2" style="margin-top:24px">Neighbours</h2><div class="chips">${o.neighbours.map(n => html`<a class="chip" href="#/learn/o/${encodeURIComponent(n)}">${n}</a>`)}</div>` : ''}${yours(c, b => b.country === id)}`;
    }
    if (kind === 'processes') return html`${back('#/learn', 'Learn')}<h2 class="page-h">Processes</h2><p class="lede">What happens to the fruit changes the cup.</p><div class="card list">${Object.entries(kb.processes).map(([k, v]) => row('#/learn/p/' + encodeURIComponent(k), k, v.summary))}</div>`;
    if (kind === 'p') {
      const p = kb.processes[id]; if (!p) return learn(['processes']);
      return html`${back('#/learn/processes', 'Processes')}<h2 class="page-h">${id}</h2>${p.aka && p.aka.length ? html`<div class="eyebrow">Also called ${p.aka.join(', ')}</div>` : ''}<p style="font-size:17px;margin-top:12px">${p.summary}</p>
        ${card('In the cup', html`<p style="margin:0 0 8px">${p.cupEffect}</p>${noteChips(p.notes || [])}`)}<div style="margin-top:16px">${card('Brewing tip', html`<p style="margin:0">${p.brewTip}</p>`, 'tint')}</div>${yours(c, b => b.process === id)}`;
    }
    if (kind === 'varieties') return html`${back('#/learn', 'Learn')}<h2 class="page-h">Varieties</h2><p class="lede">The coffee plant's family tree.</p><div class="stack">${Object.entries(kb.varieties).map(([k, v]) => html`<section class="card"><h3>${k}</h3><div class="muted small">${v.lineage}</div><p style="margin:8px 0 0">${v.summary} ${v.cup}</p></section>`)}</div>`;
    if (kind === 'glossary') return html`${back('#/learn', 'Learn')}<h2 class="page-h">Troubleshooting</h2><p class="lede">What each problem usually means, and what to try.</p>${['taste', 'flow', 'strength'].map(g => html`<section class="section"><h2 style="text-transform:capitalize">${g}</h2><div class="stack">${kb.issues.filter(x => x.group === g).map(x => html`<details class="card"><summary style="cursor:pointer;min-height:28px"><b>${x.label}</b></summary><div class="label" style="margin-top:12px">Common causes</div><ul>${x.causes.map(t => html`<li>${t}</li>`)}</ul><div class="label">Try</div><ul>${x.fixes.map(t => html`<li>${t}</li>`)}</ul></details>`)}</div></section>`)}`;
    return html`<h2 class="page-h">Learn</h2><p class="lede">Short reads for curious brewers.</p>
      <div class="stack">${kb.articles.map(a => html`<a class="card art" href="#/learn/a/${a.id}"><div class="k">${a.kicker}</div><h3>${a.title}</h3><div class="muted small">${a.minutes} min read</div></a>`)}</div>
      <section class="section"><h2>Explore</h2><div class="card list">${row('#/learn/origins', 'Origin atlas', Object.keys(kb.origins).length + ' origins')}${row('#/learn/processes', 'Processes', Object.keys(kb.processes).join(', '))}${row('#/learn/varieties', 'Varieties', Object.keys(kb.varieties).length + ' varieties')}${row('#/learn/glossary', 'Troubleshooting', 'Sour, bitter, slow, silty and more')}</div></section>`;
  }

  /* ---------- roaster note composer ---------- */
  function openRoasterNote(bean) {
    const S = A().state, text = I().roasterNote(bean, S.brews, S.settings);
    const s = B.ui.sheet({ title: 'Write to ' + (bean.roaster || 'the roaster'), body: html`<p class="muted" style="margin-top:0">Drafted from your cups. Edit anything, it is yours.</p><textarea id="rn" style="min-height:340px;line-height:1.55" aria-label="Message">${text}</textarea>`,
      footer: html`<button class="btn" data-a="copy">${icon('copy')} Copy</button>${navigator.share ? html`<button class="btn primary" data-a="share">${icon('share')} Share</button>` : html`<a class="btn primary" id="rn-mail">${icon('mail')} Email</a>`}` });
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
    'ins-board': el => { A().ui.insights.board = el.dataset.v; A().rerender(); },
    'ins-method': el => { A().ui.insights.method = el.dataset.v; A().ui.insights.grinder = ''; A().rerender(); },
    'ins-grinder': el => { A().ui.insights.grinder = el.dataset.v; A().rerender(); },
    'roaster-note': el => openRoasterNote(A().state.beans.find(b => b.id === el.dataset.v))
  });
  B.views = { insights, learn };
  B.openRoasterNote = openRoasterNote;
})();
