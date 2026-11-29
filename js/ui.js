/* Bloom UI helpers: safe templating, icons, sheets, toasts, lazy photos, SVG charts. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* html`` escapes every interpolated value unless it is already a Raw (nested html`` or raw()) */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const raw = s => new Raw(s);
  const part = v => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : v === false || v == null ? '' : esc(v));
  const html = (strs, ...vals) => new Raw(strs.reduce((o, s, i) => o + s + (i < vals.length ? part(vals[i]) : ''), ''));
  const set = (el, r) => { el.innerHTML = r instanceof Raw ? r.s : String(r); return el; };

  const P = {
    brew: '<path d="M5 4h14l-5 8v5l-4 2v-7z"/><path d="M12 21.2v.01"/>',
    shelf: '<path d="M7 3h10l1 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7z"/><path d="M6 7h12M12 11c-1.8 1.4-1.8 4.2 0 5.5 1.8-1.3 1.8-4.1 0-5.5z"/>',
    journal: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z"/><path d="M6 3v18M10 8h5M10 12h5M10 16h3"/>',
    insights: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    learn: '<path d="M12 6c-2-1.6-5-2-8-1.5V19c3-.5 6-.1 8 1.5 2-1.6 5-2 8-1.5V4.5C17 4 14 4.400 12 6z"/><path d="M12 6v14"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>',
    share: '<path d="M12 15V3M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.500"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.500"/><path d="M21 16l-5-5-9 9"/>',
    play: '<path d="M7 4l13 8-13 8z"/>', pause: '<path d="M8 4v16M16 4v16"/>', flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', star: '<path d="M12 3l2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.9z"/>',
    chev: '<path d="M9 5l7 7-7 7"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    heart: '<path d="M12 20s-8-4.500-8-11a4.500 4.500 0 0 1 8-2.800A4.500 4.500 0 0 1 20 9c0 6.500-8 11-8 11z"/>'
  };
  const icon = name => raw('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + P[name] + '</svg>');

  /* toasts */
  function toast(msg) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  /* sheets: each owns a history entry so the Android back button closes the top one */
  const stack = [];
  function sheet(o) {
    const scrim = document.createElement('div'); scrim.className = 'scrim';
    const el = document.createElement('div'); el.className = 'sheet' + (o.full ? ' full' : '');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', o.title || 'Dialog'); el.tabIndex = -1;
    set(el, html`<div class="grab" aria-hidden="true"></div><header><h2>${o.title}</h2><button class="iconbtn" data-close aria-label="Close">${icon('close')}</button></header><div class="body"></div>${o.footer ? html`<footer></footer>` : ''}`);
    const body = $('.body', el), footer = $('footer', el);
    const scope = { urls: [] };
    const s = { el, body, footer, scope, closed: false, opener: document.activeElement,
      render(r) { const y = body.scrollTop; set(body, r); body.scrollTop = y; lazy(body, scope); },
      renderFooter(r) { if (footer) set(footer, r); },
      close() { if (s.closed) return; history.back(); } };
    s.render(o.body || '');
    if (footer) set(footer, o.footer);
    scrim.addEventListener('click', () => s.close());
    el.addEventListener('click', e => { if (e.target.closest('[data-close]')) s.close(); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') s.close(); });
    const grab = $('.grab', el); let y0 = null;
    grab.addEventListener('pointerdown', e => { y0 = e.clientY; grab.setPointerCapture(e.pointerId); });
    grab.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 60) s.close(); y0 = null; });
    document.body.append(scrim, el);
    stack.push({ s, scrim, onClose: o.onClose, keep: o.keep });
    history.pushState({ sheet: stack.length }, '');
    el.focus({ preventScroll: true });
    if (o.onOpen) o.onOpen(s);
    return s;
  }
  function popSheet() {
    const top = stack.pop(); if (!top) return;
    const { s, scrim } = top; s.closed = true;
    s.el.classList.add('closing'); scrim.classList.add('closing');
    setTimeout(() => { s.el.remove(); scrim.remove(); }, 170);
    release(s.scope);
    if (top.onClose) top.onClose();
    if (s.opener && s.opener.focus && document.contains(s.opener)) s.opener.focus({ preventScroll: true });
  }
  /* a sheet can refuse to close (for example a running timer): the history entry is put back */
  window.addEventListener('popstate', () => {
    while (stack.length > ((history.state && history.state.sheet) || 0)) {
      const top = stack[stack.length - 1];
      if (top.keep && top.keep()) { history.pushState({ sheet: stack.length }, ''); toast('A brew is running. Use Discard if you want to leave.'); return; }
      popSheet();
    }
  });
  const closeAll = () => { if (stack.length) { history.go(-stack.length); } };
  function confirm(o) {
    return new Promise(resolve => {
      let ok = false;
      const s = sheet({ title: o.title, body: html`<p>${o.text}</p>`, footer: html`<button class="btn" data-close>Cancel</button><button class="btn primary" data-ok>${o.ok || 'Confirm'}</button>`, onClose: () => resolve(ok) });
      s.footer.addEventListener('click', e => { if (e.target.closest('[data-ok]')) { ok = true; s.close(); } });
    });
  }

  /* photos: thumbnails load only when scrolled near; object URLs are tracked per scope and revoked on teardown */
  let io;
  function lazy(root, scope) {
    const items = $$('[data-photo]', root); if (!items.length) return;
    io = io || new IntersectionObserver(entries => entries.forEach(en => {
      if (!en.isIntersecting) return; io.unobserve(en.target);
      const el = en.target, sc = el._scope;
      B.db.get('photos', el.dataset.photo).then(rec => {
        if (!rec || !el.isConnected) return;
        const url = URL.createObjectURL(el.dataset.kind === 'full' ? rec.blob : rec.thumb); sc.urls.push(url);
        el.style.backgroundImage = 'url(' + url + ')'; el.classList.add('has-photo');
      });
    }), { rootMargin: '200px' });
    items.forEach(el => { if (el._seen) return; el._seen = true; el._scope = scope; io.observe(el); });
  }
  function release(scope) { scope.urls.splice(0).forEach(u => URL.revokeObjectURL(u)); }
  function swatch(bean) {
    let h = 0; String(bean.country || bean.name).split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) % 360; });
    const hue = 14 + (h % 70);
    return 'background-image:linear-gradient(145deg,hsl(' + hue + ',42%,42%),hsl(' + ((hue + 24) % 360) + ',38%,24%))';
  }

  /* markdown-lite: escape first, then headings, bullets, bold */
  function md(src) {
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    return raw(String(src || '').split(/\n{2,}/).map(block => {
      const lines = block.split('\n');
      if (lines.every(l => l.startsWith('- '))) return '<ul>' + lines.map(l => '<li>' + inline(l.slice(2)) + '</li>').join('') + '</ul>';
      return lines.map(l => (l.startsWith('## ') ? '<h2>' + inline(l.slice(3)) + '</h2>' : l.startsWith('- ') ? '<ul><li>' + inline(l.slice(2)) + '</li></ul>' : '<p>' + inline(l) + '</p>')).join('');
    }).join(''));
  }

  /* dates */
  const pad = n => String(n).padStart(2, '0');
  const dateStr = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const dayLabel = at => new Date(at).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
  const shortDate = at => new Date(at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
  const timeLabel = at => new Date(at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  const stars = r => (r == null ? '-' : r + '\u2605');

  /* charts: hand-rolled SVG, colours come from CSS variables so light and dark both work */
  const chartHead = (id, title, desc) => `role="img" aria-labelledby="${id}t ${id}d"><title id="${id}t">${esc(title)}</title><desc id="${id}d">${esc(desc)}</desc>`;
  let cid = 0;
  function scatter({ points, band, fmt, title, desc, trend, xmin, xmax }) {
    const W = 360, H = 190, L = 30, R = 10, T = 10, Bt = 28, id = 'sc' + (++cid);
    const xs = points.map(p => p.x);
    let lo = xmin != null ? xmin : Math.min(...xs), hi = xmax != null ? xmax : Math.max(...xs);
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad2 = (hi - lo) * 0.08; lo -= pad2; hi += pad2;
    const X = v => L + (v - lo) / (hi - lo) * (W - L - R), Y = v => T + (5 - v) / 4.5 * (H - T - Bt);
    let g = '';
    [1, 2, 3, 4, 5].forEach(v => { g += `<line class="ax" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; });
    for (let i = 0; i < 4; i++) { const v = lo + pad2 + (hi - lo - 2 * pad2) * i / 3; g += `<text x="${X(v)}" y="${H - 8}" text-anchor="middle">${esc(fmt(v))}</text>`; }
    if (band) g += `<rect class="band" x="${X(band[0]) - 2}" y="${T}" width="${Math.max(4, X(band[1]) - X(band[0]) + 4)}" height="${H - T - Bt}" rx="4"/>`;
    if (trend && trend.length > 1) g += `<polyline class="ln" points="${trend.map(p => X(p.x) + ',' + Y(p.y)).join(' ')}"/>`;
    g += points.map(p => `<circle class="pt" cx="${X(p.x)}" cy="${Y(p.y)}" r="6"><title>${esc(fmt(p.x))}, ${p.y} stars</title></circle>`).join('');
    return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" ${chartHead(id, title, desc)}${g}</svg>`);
  }
  function radar({ values, title, desc }) {
    const S = 260, c = S / 2, rad = 84, id = 'rd' + (++cid), n = values.length;
    const pt = (i, v) => { const a = -Math.PI / 2 + 2 * Math.PI * i / n; return [c + Math.cos(a) * rad * v / 5, c + Math.sin(a) * rad * v / 5]; };
    let g = [1, 2, 3, 4, 5].map(r => `<polygon class="ax" fill="none" points="${values.map((_, i) => pt(i, r).join(',')).join(' ')}"/>`).join('');
    g += values.map((v, i) => { const [x, y] = pt(i, 5.9); return `<text x="${x}" y="${y + 4}" text-anchor="middle" class="strong">${esc(v.label)}</text>`; }).join('');
    g += `<polygon class="band" style="fill:var(--accent);fill-opacity:.25;stroke:var(--accent);stroke-width:2" points="${values.map((v, i) => pt(i, v.value).join(',')).join(' ')}"/>`;
    g += values.map((v, i) => { const [x, y] = pt(i, v.value); return `<circle class="pt" cx="${x}" cy="${y}" r="4"><title>${esc(v.label)} ${v.value.toFixed(1)}</title></circle>`; }).join('');
    return raw(`<svg class="chart" viewBox="0 0 ${S} ${S}" style="max-width:300px;margin:0 auto" ${chartHead(id, title, desc)}${g}</svg>`);
  }
  /* leaderboard rows with a proportional bar (value 0 to 5) */
  const bars = (rows) => html`<div role="list">${rows.map(r => html`<div class="bar-row" role="listitem"><span class="t">${r.label}${r.sub ? html` <span class="muted small">${r.sub}</span>` : ''}</span><span class="tr" aria-hidden="true"><i style="width:${Math.max(4, r.value / (r.max || 5) * 100)}%"></i></span><span class="v">${r.text}</span></div>`)}</div>`;

  B.ui = { $, $$, esc, raw, html, set, Raw, icon, toast, sheet, confirm, closeAll, lazy, release, swatch, md, dateStr, dayLabel, shortDate, timeLabel, stars, scatter, radar, bars };
})();
