/* Bloom UI helpers: safe templating, icons, sheets, toasts, lazy photos, and the instrument components (dial, detent, rings, dot meters, charts). */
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
  const haptic = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* ignore */ } };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- icons: 24 px grid, 1.75 stroke, squared ends ---------- */
  const P = {
    brew: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 11h1.500a2.500 2.500 0 0 1 0 5H16"/><path d="M8.500 3.500v2M12 3.500v2"/>',
    shelf: '<path d="M6 8h12l1 13H5z"/><path d="M9 8V6.500a3 3 0 0 1 6 0V8"/><path d="M9 13h6"/>',
    journal: '<path d="M6 3h12v18H6z"/><path d="M10 3v18M13.500 8H16M13.500 12H16"/>',
    insights: '<path d="M3 20.500h18M6 20V12M11 20V5M16 20v-6M21 20V9"/>',
    learn: '<path d="M3 5.500c3-1.200 6-.8 9 1.500 3-2.300 6-2.700 9-1.500v13c-3-1.200-6-.8-9 1.500-3-2.300-6-2.700-9-1.500z"/><path d="M12 7v13"/>',
    gear: '<path d="M10.2 2.500h3.6l.5 2.600 1.700.7 2.200-1.500 2.500 2.500-1.500 2.200.7 1.700 2.600.5v3.600l-2.600.5-.7 1.700 1.500 2.200-2.500 2.500-2.200-1.500-1.700.7-.5 2.600h-3.6l-.5-2.600-1.700-.7-2.200 1.500-2.500-2.500 1.500-2.200-.7-1.700-2.600-.5v-3.600l2.600-.5.7-1.700-1.500-2.200 2.500-2.500 2.200 1.500 1.700-.7z"/><circle cx="12" cy="13" r="3.200"/>',
    cone: '<path d="M3.500 4.500h17L15 13v5.500H9V13z"/><path d="M7 21h10"/>',
    press: '<path d="M7 9.500h10V20H7z"/><path d="M12 3v9M9 3h6M7 14h10"/>',
    aeropress: '<path d="M8 3h8M12 3v5"/><path d="M8.500 8H15.500v7H8.500z"/><path d="M6 15h12l-1.200 6H7.200z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>',
    share: '<path d="M12 15V3M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.500"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="9" cy="10" r="1.500"/><path d="M21 16l-5-5-9 9"/>',
    play: '<path d="M7 4l13 8-13 8z"/>', pause: '<path d="M8 4v16M16 4v16"/>', flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    chev: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M6 9l6 6 6-6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 7l9 6 9-6"/>',
    heart: '<path d="M12 20s-8-4.500-8-11a4.500 4.500 0 0 1 8-2.800A4.500 4.500 0 0 1 20 9c0 6.500-8 11-8 11z"/>',
    download: '<path d="M12 3v12M7 10.500l5 5 5-5M5 20h14"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', check: '<path d="M5 12.500l4.500 4.500L19 7"/>',
    wake: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2M3 9v6M21 9v6"/>', minus: '<path d="M5 12h14"/>',
    listen: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M4 14h4v6H4zM16 14h4v6h-4z"/>',
    voice: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.500 9v6M20 7v10"/>',
    prev: '<path d="M6 5v14M18 5l-9 7 9 7z"/>', next: '<path d="M18 5v14M6 5l9 7-9 7z"/>',
    lap: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>'
  };
  const icon = name => raw('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (P[name] || '') + '</svg>');
  const methodIcon = m => icon(m === 'frenchpress' ? 'press' : m === 'aeropress' ? 'aeropress' : 'cone');

  /* ---------- identity: 1-bit patterns, never colour. Family and bag identity are pattern indexes, always paired with a text label ---------- */
  const PATS = [
    '<circle cx="2" cy="2" r="1"/><circle cx="6" cy="6" r="1"/>',
    '<path d="M4 .5L7.5 4 4 7.5.5 4z"/>',
    '<rect width="4" height="4"/><rect x="4" y="4" width="4" height="4"/>',
    '<path d="M-1 1L1-1M0 8L8 0M7 9L9 7" fill="none" stroke="currentColor" stroke-width="1.4"/>',
    '<path d="M0 8L8 0M0 0L8 8" fill="none" stroke="currentColor" stroke-width="1"/>',
    '<rect width="8" height="2"/><rect y="4" width="8" height="2"/>',
    '<rect width="2" height="8"/><rect x="4" width="2" height="8"/>',
    '<path fill-rule="evenodd" d="M0 0h8v8H0zM0 0h2v2H0zM4 2h2v2H4zM0 4h2v2H0zM4 6h2v2H4z"/>',
    '<circle cx="4" cy="4" r="1"/>',
    '<path d="M0 .5h8M0 4.5h8M4 0v4M0 4v4" fill="none" stroke="currentColor" stroke-width="1"/>',
    '<path d="M0 6L2 2 4 6 6 2 8 6" fill="none" stroke="currentColor" stroke-width="1.2"/>'
  ];
  const PATNAMES = ['fine dots', 'diamonds', 'checker', 'diagonals', 'crosshatch', 'stripes', 'verticals', 'dense dots', 'sparse dots', 'brick', 'zigzag'];
  (function injectPatterns() {
    const css = PATS.map((p, i) => { const u = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" width="8" height="8">' + p + '</svg>')}")`; return `.p${i}{--pm:${u}}.q${i}{--pm2:${u}}`; }).join('');
    const st = document.createElement('style'); st.id = 'pats'; st.textContent = css; document.head.appendChild(st);
  })();
  const FAMI = { 'Fruity': 0, 'Floral': 1, 'Sweet': 2, 'Nutty & cocoa': 3, 'Spice': 4, 'Sour & fermented': 5, 'Green & vegetal': 6, 'Roasted': 7, 'Other': 8 };
  const famPat = fam => (fam in FAMI ? FAMI[fam] : 8);
  const notePat = n => famPat(B.insights.familyOf(n).family);
  const bagPat = bean => { let h = 7; String((bean && (bean.id || bean.name)) || 'x').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return h % PATS.length; };
  const pat = i => 'pat p' + i;
  /* a blend wears its components' identity patterns split along a diagonal (the first two components); a single origin keeps its bag pattern */
  const hashPat = (name, avoid) => { let h = 11; String(name || 'x').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); let i = h % PATS.length; if (i === avoid) i = (i + 1) % PATS.length; return i; };
  const bagPatCls = bean => {
    if (!B.calc.isBlend(bean)) return pat(bagPat(bean));
    const cs = B.calc.origins(bean), a = hashPat(cs[0].country || bean.name), b = hashPat(cs[1].country || bean.name + '2', a);
    return 'pat bl p' + a + ' q' + b;
  };
  /* an inline SVG pattern def, for charts: fill with url(#id) */
  const svgPat = (i, id) => `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse" style="color:var(--ink);fill:currentColor">${PATS[i]}</pattern>`;

  /* ---------- toasts: low on the screen, above whatever holds the primary buttons (a sheet's footer, else the Brew action bar and the tab bar)
     and never on top of another button in view. If there is no free slot, they stay just above that bar. ---------- */
  function placeToasts() {
    const top = stack[stack.length - 1]; let clear = 0;
    if (top) { const f = $('footer', top.s.el); clear = f ? f.offsetHeight : 0; }
    else [$('.actionbar'), $('.lbar'), $('.tabbar')].forEach(m => { if (m && m.offsetHeight) clear = Math.max(clear, innerHeight - m.getBoundingClientRect().top); });
    const taken = $$(top ? '.body .btn' : '#main .btn, #main .acts button', top ? top.s.el : document)
      .map(b => b.getBoundingClientRect()).filter(r => r.width && r.height && r.bottom > 0 && r.top < innerHeight);
    const roof = $('#topbar') ? Math.max(0, $('#topbar').getBoundingClientRect().bottom) : 0;
    /* the lowest bottom offset, from start up, where a box of height h covers no button */
    const free = (start, h) => {
      let at = start;
      for (let i = 0; i <= taken.length; i++) {
        const y = innerHeight - at, hit = taken.filter(r => r.bottom > y - h - 4 && r.top < y + 4);
        if (!hit.length) return at;
        at = innerHeight - Math.min(...hit.map(r => r.top)) + 8;
        if (innerHeight - at - h < roof) break;
      }
      return start;
    };
    let next = clear + 8;
    [$('#undo-toasts'), $('#toasts')].forEach(box => {
      if (!box) return;
      const h = box.offsetHeight, at = h ? free(next, h) : next;
      box.style.bottom = Math.round(at) + 'px';
      if (h) next = at + h + 8;
    });
  }
  /* a button can scroll under a toast that is already up */
  addEventListener('scroll', () => { if (document.querySelector('.toast')) placeToasts(); }, { passive: true, capture: true });
  const placeSoon = () => { placeToasts(); setTimeout(placeToasts, 30); };
  function toast(msg) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; $('#toasts').appendChild(el);
    placeSoon();
    setTimeout(() => el.remove(), 3200);
  }

  /* a toast with an Undo button (about 6 s). It sits above the tab bar so a thumb can reach it. onUndo may be async. */
  function undoToast(msg, onUndo, ms = 6000) {
    let box = $('#undo-toasts'); if (!box) { box = document.createElement('div'); box.id = 'undo-toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const el = document.createElement('div'); el.className = 'toast act';
    set(el, html`<span>${msg}</span><button type="button" class="undo">Undo</button>`);
    let t; const kill = () => { clearTimeout(t); el.remove(); };
    $('.undo', el).addEventListener('click', async () => { kill(); haptic(6); if (B.sound) B.sound.play('undo'); await onUndo(); });
    while (box.children.length >= 2) box.firstChild.remove(); /* at most two at once */
    box.appendChild(el); t = setTimeout(kill, ms); placeSoon();
    return { dismiss: kill };
  }

  /* ---------- sheets: each owns a history entry so the Android back button closes the top one ---------- */
  const stack = [];
  function sheet(o) {
    const scrim = document.createElement('div'); scrim.className = 'scrim';
    const el = document.createElement('div'); el.className = 'sheet' + (o.full ? ' full' : '') + (o.cls ? ' ' + o.cls : '');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', o.title || 'Dialog'); el.tabIndex = -1;
    set(el, html`<div class="grab" aria-hidden="true"></div><header><h2>${o.title}</h2><button class="iconbtn" data-close aria-label="Close">${icon('close')}</button></header><div class="body" tabindex="0"></div>${o.footer ? html`<footer></footer>` : ''}`);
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
    el.focus({ preventScroll: true }); placeSoon();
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
    placeSoon();
    if (s.opener && s.opener.focus && document.contains(s.opener)) s.opener.focus({ preventScroll: true });
  }
  /* a sheet can refuse to close (for example a running timer): the history entry is put back */
  window.addEventListener('popstate', () => {
    while (stack.length > ((history.state && history.state.sheet) || 0)) {
      const top = stack[stack.length - 1];
      if (top.keep && top.keep()) { history.pushState({ sheet: stack.length }, ''); toast('A brew is running. Tap Discard to leave.'); return; }
      popSheet();
    }
  });
  const closeAll = () => { if (stack.length) { history.go(-stack.length); } };
  function confirm(o) {
    return new Promise(resolve => {
      let ok = false;
      const s = sheet({ title: o.title, body: html`<p class="lead">${o.text}</p>`, footer: html`<button class="btn" data-close>Cancel</button><button class="btn primary" data-ok>${o.ok || 'Confirm'}</button>`, onClose: () => resolve(ok) });
      s.footer.addEventListener('click', e => { if (e.target.closest('[data-ok]')) { ok = true; s.close(); } });
    });
  }

  /* ---------- photos: every bag photo is shown as a 1-bit dither mask over --ink. Masks are made lazily for photos saved before dithering existed ---------- */
  let io;
  function lazy(root, scope) {
    const items = $$('[data-photo]', root); if (!items.length) return;
    io = io || new IntersectionObserver(entries => entries.forEach(en => {
      if (!en.isIntersecting) return; io.unobserve(en.target);
      const el = en.target, sc = el._scope, full = el.dataset.kind === 'full';
      B.db.get('photos', el.dataset.photo).then(async rec => {
        if (rec && !rec.blob && B.sync) rec = await B.sync.fetchPhoto(rec); /* pulled from the sync server on first view */
        if (!rec || !el.isConnected) return;
        let mask; try { mask = await B.db.ensureDither(rec, full); } catch (e) { mask = null; }
        if (!el.isConnected) return;
        if (!mask) mask = full ? rec.blob : rec.thumb;
        const url = URL.createObjectURL(mask); sc.urls.push(url);
        el.style.setProperty('--m', 'url(' + url + ')');
        if (full) { const o = URL.createObjectURL(rec.blob); sc.urls.push(o); el.style.setProperty('--o', 'url(' + o + ')'); }
        el.classList.add('has-photo');
      });
    }), { rootMargin: '200px' });
    items.forEach(el => { if (el._seen) return; el._seen = true; el._scope = scope; io.observe(el); });
  }
  function release(scope) { scope.urls.splice(0).forEach(u => URL.revokeObjectURL(u)); }

  /* markdown-lite: escape first, then headings, bullets, bold */
  function md(src) {
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    return raw(String(src || '').split(/\n{2,}/).map(block => {
      const lines = block.split('\n');
      if (lines.every(l => l.startsWith('- '))) return '<ul>' + lines.map(l => '<li>' + inline(l.slice(2)) + '</li>').join('') + '</ul>';
      return lines.map(l => (l.startsWith('## ') ? '<h2>' + inline(l.slice(3)) + '</h2>' : l.startsWith('- ') ? '<ul><li>' + inline(l.slice(2)) + '</li></ul>' : '<p>' + inline(l) + '</p>')).join('');
    }).join(''));
  }

  /* ---------- dates ---------- */
  const pad = n => String(n).padStart(2, '0');
  const dateStr = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const dayLabel = at => new Date(at).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
  const shortDate = at => new Date(at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
  const timeLabel = at => new Date(at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  const clock24 = at => { const d = new Date(at); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const monoDay = at => { const d = new Date(at); return d.toLocaleDateString('en-CA', { weekday: 'short' }).replace('.', '').toUpperCase() + ' ' + d.getDate() + ' ' + d.toLocaleDateString('en-CA', { month: 'short' }).replace('.', '').toUpperCase(); };

  /* ---------- dot meters (freshness, counts, storage) ---------- */
  /* cls(i) gives the class for dot i: on, off, win, winon, now */
  function dotRow(n, cls, label, o = {}) {
    const pitch = 10, r = o.r || 3, h = 12;
    const dots = Array.from({ length: n }, (_, i) => { const c = cls(i); return `<circle class="${c}" cx="${i * pitch + 5}" cy="6" r="${c === 'now' ? r * 1.45 : r}"/>`; }).join('');
    return raw(`<svg class="dm ${o.cls || ''}" viewBox="0 0 ${n * pitch} ${h}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMinYMid meet">${dots}</svg>`);
  }
  const WIN = [7, 30];
  /* 30 dots, days 0 to 58 in 2-day steps, the 7 to 30 day window tinted, today red */
  function freshMeter(days, label) {
    if (days == null || days < 0) return '';
    const pos = Math.min(29, Math.round(days / 2));
    return dotRow(30, i => { const d = i * 2, inWin = d >= WIN[0] - 1 && d <= WIN[1]; return i === pos ? 'now' : i < pos ? (inWin ? 'win' : 'on') : (inWin ? 'winoff' : 'off'); },
      label || (days + ' days off roast. The 7 to 30 day window is when most coffees taste best.'), { r: 3.2, cls: 'fresh' });
  }
  /* five dots: how fresh a bag is, as a shelf-tile summary */
  function freshLevel(days) { return days == null ? 0 : days <= 3 ? 3 : days <= 6 ? 4 : days <= 21 ? 5 : days <= 30 ? 4 : days <= 45 ? 3 : days <= 60 ? 2 : 1; }
  const fiveDots = (n, label) => dotRow(5, i => (i < n ? 'on' : 'off'), label, { r: 3.4, cls: 'five' });
  /* rating as 5 dots, halves supported */
  const ratingDots = (r, label) => raw(`<span class="rd" role="img" aria-label="${esc(label || (r != null ? r + ' out of 5' : 'Not rated'))}">${[1, 2, 3, 4, 5].map(i => `<i class="${r >= i ? 'on' : r >= i - 0.5 ? 'half' : ''}"></i>`).join('')}</span>`);
  /* ten-segment score bar */
  const scoreSegs = (v, max = 5, label) => { const n = Math.round(clamp(v / max, 0, 1) * 10); return raw(`<span class="segs" role="img" aria-label="${esc(label || v + ' of ' + max)}">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`); };

  /* ---------- detent scale (replaces sliders). index is 0-based; none = nothing chosen yet ---------- */
  function detent({ key, n, index, labels, aria, cur }) {
    const set0 = index != null && index >= 0;
    return raw(`<div class="detent" role="slider" tabindex="0" data-d="${esc(key)}" data-n="${n}" aria-label="${esc(aria || key)}" aria-valuemax="${n}" aria-valuenow="${set0 ? index + 1 : 0}" aria-valuemin="0"${set0 ? '' : ' aria-valuetext="Not set"'}${cur ? ' data-cur="' + esc(cur) + '"' : ''}>${Array.from({ length: n }, (_, i) => `<i class="${set0 && i <= index ? (i === index ? 'cur' : 'on') : ''}"></i>`).join('')}</div>${labels ? `<div class="detent-l"><span>${esc(labels[0])}</span><span>${esc(labels[1])}</span></div>` : ''}`);
  }
  function paintDetent(el, index) {
    el.setAttribute('aria-valuenow', index + 1); el.setAttribute('aria-valuemin', 1); el.removeAttribute('aria-valuetext');
    [...el.children].forEach((c, i) => { c.className = i <= index ? (i === index ? 'cur' : 'on') : ''; });
  }
  (function detentEvents() {
    const idxAt = (el, x) => { const r = el.getBoundingClientRect(); return clamp(Math.floor((x - r.left) / r.width * +el.dataset.n), 0, +el.dataset.n - 1); };
    const apply = (el, i) => {
      if (el.getAttribute('aria-valuenow') === String(i + 1)) return;
      paintDetent(el, i); haptic(4);
      el.dispatchEvent(new CustomEvent('detent', { bubbles: true, detail: { key: el.dataset.d, index: i } }));
    };
    let active = null;
    document.addEventListener('pointerdown', e => { const el = e.target.closest('.detent'); if (!el) return; active = el; try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } apply(el, idxAt(el, e.clientX)); });
    document.addEventListener('pointermove', e => { if (active) apply(active, idxAt(active, e.clientX)); });
    const end = () => { active = null; };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    document.addEventListener('keydown', e => {
      const el = e.target.closest && e.target.closest('.detent'); if (!el) return;
      const n = +el.dataset.n, cur = +el.getAttribute('aria-valuenow') - 1;
      let i = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') i = clamp((isNaN(cur) ? -1 : cur) + 1, 0, n - 1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') i = clamp((isNaN(cur) ? n : cur) - 1, 0, n - 1);
      else if (e.key === 'Home') i = 0; else if (e.key === 'End') i = n - 1;
      if (i == null) return; e.preventDefault(); apply(el, i);
    });
  })();

  /* ---------- ring (Oura): value 0 to 1 ---------- */
  function ring({ value, text, unit, label, red, size = 104, aria }) {
    const r = 44, c = 2 * Math.PI * r, v = value == null ? 0 : clamp(value, 0, 1);
    return raw(`<div class="ringf" role="img" aria-label="${esc(aria || label + ' ' + text)}"><svg viewBox="0 0 104 104" width="${size}" height="${size}" aria-hidden="true"><circle class="trk" cx="52" cy="52" r="${r}"/>${v > 0 ? `<circle class="val${red ? ' red' : ''}" cx="52" cy="52" r="${r}" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 52 52)"/>` : ''}</svg><span class="rv">${esc(text)}${unit ? `<small>${esc(unit)}</small>` : ''}</span><span class="lbl cap">${esc(label)}</span></div>`);
  }

  /* ---------- empty-state art made of dots ---------- */
  const ART = {
    cup: ['..............', '....o...o.....', '.....o...o....', '....o...o.....', '..............', '.oooooooooo...', '.oooooooooo.oo', '.oooooooooo.o.o', '.oooooooooo.o.o', '..oooooooo..oo', '..oooooooo....', '...oooooo.....', 'oooooooooooooo'],
    cone: ['oooooooooooooo', '.oooooooooooo.', '..oooooooooo..', '...oooooooo...', '....oooooo....', '.....oooo.....', '.....oooo.....', '..............', '..oooooooooo..'],
    book: ['.oooooo.oooooo.', '.o....o.o....o.', '.o.oo.o.o.oo.o.', '.o....o.o....o.', '.o.oo.o.o.oo.o.', '.o....o.o....o.', '.oooooo.oooooo.'],
    chart: ['..............', '..........o...', '..........o...', '.....o....o...', '.....o....o...', '..o..o..o.o...', '..o..o..o.o...', 'oooooooooooooo']
  };
  const mug = small => raw(`<span class="mug${small ? ' s' : ''}" role="img" aria-label="A cup of coffee on a saucer, steam rising"></span>`);
  const emptyArt = kind => { const rows = ART[kind] || ART.cup; return raw(`<svg class="art" viewBox="0 0 ${rows[0].length * 12} ${rows.length * 12}" aria-hidden="true">${rows.map((row, y) => row.split('').map((c, x) => (c === 'o' ? `<circle cx="${x * 12 + 6}" cy="${y * 12 + 6}" r="3"${kind === 'cup' && y === 1 && x === 4 ? ' class="red"' : ''}/>` : '')).join('')).join('')}</svg>`); };

  /* ---------- charts: hand-rolled SVG, hairlines, mono labels, dots not lines ---------- */
  let cid = 0;
  const chartHead = (id, title, desc) => `role="img" aria-labelledby="${id}t ${id}d"><title id="${id}t">${esc(title)}</title><desc id="${id}d">${esc(desc)}</desc>`;
  /* rating (y, 1 to 5) against a value (x); band is the range of your best cups */
  function dotPlot({ points, band, fmt, title, desc, xmin, xmax, win, h = 150, trend, xticks = 4 }) {
    const W = 360, H = h, L = 22, R = 8, T = 8, Bt = 24, id = 'dp' + (++cid);
    const xs = points.map(p => p.x); let lo = xmin != null ? xmin : Math.min(...xs), hi = xmax != null ? xmax : Math.max(...xs);
    if (lo === hi) { lo -= 1; hi += 1; }
    const padX = xmin != null ? 0 : (hi - lo) * 0.06; lo -= padX; hi += padX;
    const X = v => L + (v - lo) / (hi - lo) * (W - L - R), Y = v => T + (5 - v) / 4 * (H - T - Bt);
    let g = '';
    if (win) g += `<rect class="win" x="${X(win[0])}" y="${T}" width="${Math.max(2, X(Math.min(win[1], hi)) - X(win[0]))}" height="${H - T - Bt}"/>`;
    if (band) g += `<rect class="win" x="${X(band[0]) - 3}" y="${T}" width="${Math.max(6, X(band[1]) - X(band[0]) + 6)}" height="${H - T - Bt}"/>`;
    g += `<line class="base" x1="${L}" x2="${W - R}" y1="${H - Bt}" y2="${H - Bt}"/>`;
    [1, 3, 5].forEach(v => { g += `<text class="t" x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`; });
    for (let i = 0; i < xticks; i++) { const v = lo + padX + (hi - lo - 2 * padX) * i / (xticks - 1); g += `<text class="t" x="${X(v)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === xticks - 1 ? 'end' : 'middle'}">${esc(fmt(v))}</text>`; }
    if (trend && trend.length > 1) g += trend.map(p => `<circle class="tr" cx="${X(p.x)}" cy="${Y(p.y)}" r="1.6"/>`).join('') + trend.slice(1).map((p, i) => { const a = trend[i], n = 6; return Array.from({ length: n - 1 }, (_, k) => `<circle class="tr" cx="${X(a.x + (p.x - a.x) * (k + 1) / n)}" cy="${Y(a.y + (p.y - a.y) * (k + 1) / n)}" r="1"/>`).join(''); }).join('');
    g += points.map(p => `<circle class="pt${p.last ? ' last' : ''}" cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.last ? 5 : 4}"><title>${esc(fmt(p.x))}, ${Number(p.y) || 0} out of 5</title></circle>`).join('');
    return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" ${chartHead(id, title, desc)}${g}</svg>`);
  }
  /* range track: thin rule across the observed range, sweet band, a tick per cup, last cup red */
  function rangeTrack({ values, band, last, fmt, title, desc }) {
    const W = 360, H = 52, L = 6, R = 6, id = 'rt' + (++cid);
    let lo = Math.min(...values), hi = Math.max(...values); if (lo === hi) { lo -= 1; hi += 1; }
    const X = v => L + (v - lo) / (hi - lo) * (W - L - R);
    let g = `<line class="rule" x1="${L}" x2="${W - R}" y1="22" y2="22"/>`;
    if (band) g += `<rect class="win" x="${X(band[0]) - 4}" y="12" width="${Math.max(8, X(band[1]) - X(band[0]) + 8)}" height="20" rx="10"/>`;
    g += values.map(v => `<circle class="pt" cx="${X(v)}" cy="22" r="2.5"/>`).join('');
    if (last != null) g += `<circle class="pt last" cx="${X(last)}" cy="22" r="6"/>`;
    g += `<text class="t" x="${L}" y="48" text-anchor="start">${esc(fmt(lo))}</text><text class="t" x="${W - R}" y="48" text-anchor="end">${esc(fmt(hi))}</text>`;
    return raw(`<svg class="chart track" viewBox="0 0 ${W} ${H}" ${chartHead(id, title, desc)}${g}</svg>`);
  }
  /* dot-matrix columns: one per note, stacked dots in ink, the family shown as a pattern swatch under the label */
  function dotColumns({ cols, title, desc, max = 10 }) {
    const W = 360, colW = W / Math.max(cols.length, 4), top = 8, pitch = 11, H = top + max * pitch + 100, id = 'dc' + (++cid);
    const used = [...new Set(cols.map(c => c.pat))];
    let g = `<defs>${used.map(p => svgPat(p, id + 'p' + p)).join('')}</defs><line class="base" x1="0" x2="${W}" y1="${top + max * pitch + 4}" y2="${top + max * pitch + 4}"/>`;
    cols.forEach((c, i) => {
      const cx = colW * i + colW / 2, n = Math.min(max, c.n);
      for (let k = 0; k < n; k++) g += `<circle class="cd" cx="${cx}" cy="${top + (max - 1 - k) * pitch + 5}" r="3.6"/>`;
      g += `<rect class="sw" x="${cx - 5}" y="${top + max * pitch + 10}" width="10" height="10" fill="url(#${id}p${c.pat})"/>`;
      g += `<text class="t" transform="translate(${cx + 3} ${top + max * pitch + 30}) rotate(52)" text-anchor="start">${esc(c.label)}</text>`;
    });
    return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" ${chartHead(id, title, desc)}${g}</svg>`);
  }
  const segBar = parts => raw(`<div class="segbar" role="img" aria-label="${esc(parts.map(p => p.label + ' ' + p.pct + '%').join(', '))}">${parts.map(p => `<i class="${pat(p.pat)}" style="flex:${Number(p.w) || 0}" title="${esc(p.label)}"></i>`).join('')}</div>`);

  B.ui = { placeToasts, $, $$, esc, raw, html, set, Raw, icon, methodIcon, toast, undoToast, sheet, confirm, closeAll, lazy, release, md, haptic, clamp,
    dateStr, dayLabel, shortDate, timeLabel, clock24, monoDay, famPat, notePat, bagPat, bagPatCls, pat, svgPat, PATNAMES,
    mug, dotRow, freshMeter, freshLevel, fiveDots, ratingDots, scoreSegs, detent, paintDetent, ring, emptyArt, dotPlot, rangeTrack, dotColumns, segBar };
})();
