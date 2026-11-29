/* Bloom globe: the ORIGIN ATLAS on Learn. A dot-matrix orthographic globe on a canvas, no libraries.
   Land dots come from js/globe-data.js (built by scripts/build-globe.mjs); coffee origins are red markers.
   It idles when offscreen, when the tab is hidden, and when nothing is moving.
   Tap a marker or a chip: a pin (name, region, notes) first, the full card on the second tap. Pinch, double-tap or +/- to zoom. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const G = window.GLOBE; if (!G) return;
  const RAD = Math.PI / 180, TAU = Math.PI * 2;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* land dots as unit vectors, rebuilt from the packed rows */
  const land = (() => {
    const bin = atob(G.bits), out = []; let k = 0;
    for (let lat = -90 + G.step / 2; lat < 90; lat += G.step) {
      const n = Math.max(1, Math.round(360 * Math.cos(lat * RAD) / G.step));
      for (let j = 0; j < n; j++, k++) {
        if (!(bin.charCodeAt(k >> 3) & (128 >> (k & 7)))) continue;
        out.push(...vec(lat, -180 + (j + 0.5) * 360 / n));
      }
    }
    return new Float32Array(out);
  })();
  function vec(lat, lon) { const a = lat * RAD, o = lon * RAD; return [Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)]; }
  /* the coffee belt: Tropics of Cancer and Capricorn, dotted every 3 degrees */
  const belt = (() => { const out = []; for (const lat of [23.4366, -23.4366]) for (let lon = -180; lon < 180; lon += 3) out.push(...vec(lat, lon)); return new Float32Array(out); })();
  const marks = Object.entries(G.pts).map(([name, p]) => ({ name, lat: p[0], lon: p[1], v: vec(p[0], p[1]) }));

  /* view state survives re-renders of the Learn screen */
  const V = { lam: 25, phi: 14, vl: 0, vp: 0, sel: null, pause: false, idleAt: 0, tween: null, zoom: 1, ox: 0, oy: 0, zt: null };
  const ZMAX = 4, HIT = 22, MINGAP = 26;
  let cv = null, host = null, ctx2 = null, R = 0, size = 0, dpr = 1, raf = 0, onScreen = true, io = null, ro = null, mo = null, ink = '#1C1A15', bg = '#EEE6D2', red = '#E0301E', mute = '#7D7666', last = 0;
  let P = null, plate = null, live = null, pw = 0, ph = 0, btnIn = null, btnOut = null, drag = null, lastTap = null;
  const ptrs = new Map(); let pinch = null;

  const colours = () => { const s = getComputedStyle(document.documentElement); ink = s.getPropertyValue('--ink').trim() || ink; bg = s.getPropertyValue('--bg').trim() || bg; red = s.getPropertyValue('--red').trim() || red; mute = s.getPropertyValue('--ink-3').trim() || mute; };
  const baseR = () => size * 0.455;
  function fit() {
    if (!cv) return; const w = Math.max(120, Math.round(cv.clientWidth)), k = size ? w / size : 1; dpr = Math.min(3, window.devicePixelRatio || 1);
    size = w; V.ox *= k; V.oy *= k; R = baseR() * V.zoom; cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); measure(); draw();
  }
  /* rotate a unit vector by the view (lam about the vertical axis, then phi tilt); returns screen x, y and depth z */
  function proj(v, out) {
    const cl = Math.cos(V.lam * RAD), sl = Math.sin(V.lam * RAD), cp = Math.cos(V.phi * RAD), sp = Math.sin(V.phi * RAD);
    const x = v[0] * cl - v[2] * sl, z1 = v[0] * sl + v[2] * cl, y = v[1] * cp - z1 * sp, z = v[1] * sp + z1 * cp;
    out[0] = size / 2 + V.ox + R * x; out[1] = size / 2 + V.oy - R * y; out[2] = z; return out;
  }
  const clampO = () => { const lim = Math.max(0, R - baseR()); V.ox = Math.max(-lim, Math.min(lim, V.ox)); V.oy = Math.max(-lim, Math.min(lim, V.oy)); };
  /* zoom about a screen point (fx, fy) so the point under the fingers stays put */
  function setZoom(z, fx, fy) {
    z = Math.max(1, Math.min(ZMAX, z)); const Rn = baseR() * z, c = size / 2;
    if (fx == null) { fx = c; fy = c; }
    const q = Rn / R; V.ox = fx - (fx - (c + V.ox)) * q - c; V.oy = fy - (fy - (c + V.oy)) * q - c;
    V.zoom = z; R = Rn; clampO(); if (z <= 1.001) { V.ox = V.oy = 0; }
    if (cv) cv.style.touchAction = z > 1.02 ? 'none' : 'pan-y';
    if (btnIn) { btnIn.setAttribute('aria-disabled', String(z >= ZMAX - 0.01)); btnOut.setAttribute('aria-disabled', String(z <= 1.01)); }
  }
  function zoomTo(z, fx, fy) {
    z = Math.max(1, Math.min(ZMAX, z)); V.idleAt = performance.now();
    if (reduce() || !onScreen) { setZoom(z, fx, fy); V.zt = null; draw(); return; }
    V.zt = { t0: performance.now(), ms: 240, z0: V.zoom, z1: z, fx, fy }; kick();
  }

  const tmp = [0, 0, 0];
  function draw() {
    if (!cv || !size) return; const c = ctx2; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size, size);
    const cl = Math.cos(V.lam * RAD), sl = Math.sin(V.lam * RAD), cp = Math.cos(V.phi * RAD), sp = Math.sin(V.phi * RAD), cx = size / 2 + V.ox, cy = size / 2 + V.oy, base = baseR() * 0.0088 * (0.6 + 0.4 * V.zoom), now = performance.now();
    /* rim */
    c.globalAlpha = 0.5; c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, R + 3, 0, TAU); c.stroke();
    /* land: five depth bands, one path each, smaller and fainter toward the limb */
    const BANDS = 5, paths = Array.from({ length: BANDS }, () => new Path2D()), lo = -4, hi = size + 4;
    for (let i = 0; i < land.length; i += 3) {
      const wx = land[i], wy = land[i + 1], wz = land[i + 2], z1 = wx * sl + wz * cl, z = wy * sp + z1 * cp; if (z <= 0.02) continue;
      const x = cx + R * (wx * cl - wz * sl), y = cy - R * (wy * cp - z1 * sp); if (x < lo || x > hi || y < lo || y > hi) continue;
      const b = Math.min(BANDS - 1, (z * BANDS) | 0), r = base * (0.4 + 0.75 * z);
      paths[b].moveTo(x + r, y); paths[b].arc(x, y, r, 0, TAU);
    }
    c.fillStyle = ink; paths.forEach((p, b) => { c.globalAlpha = 0.18 + 0.82 * ((b + 0.5) / BANDS); c.fill(p); });
    /* the coffee belt */
    c.fillStyle = mute; const bp = new Path2D();
    for (let i = 0; i < belt.length; i += 3) {
      const wx = belt[i], wy = belt[i + 1], wz = belt[i + 2], z1 = wx * sl + wz * cl, z = wy * sp + z1 * cp; if (z <= 0.04) continue;
      const x = cx + R * (wx * cl - wz * sl), y = cy - R * (wy * cp - z1 * sp); if (x < lo || x > hi || y < lo || y > hi) continue; const r = 1.1 * (0.5 + 0.5 * z);
      bp.moveTo(x + r, y); bp.arc(x, y, r, 0, TAU);
    }
    c.globalAlpha = 0.9; c.fill(bp);
    /* origins: red markers on the visible hemisphere; the selected one gets a ring and a label */
    c.globalAlpha = 1; let pm = null; const labels = V.zoom >= 1.8, vis = [];
    for (const m of marks) {
      proj(m.v, tmp); if (tmp[2] <= 0.06) { m.vis = false; continue; }
      m.vis = true; m.sx = m.tx = tmp[0]; m.sy = m.ty = tmp[1]; m.k = 0.7 + 0.3 * tmp[2]; if (m.sx < -8 || m.sx > size + 8 || m.sy < -8 || m.sy > size + 8) { m.vis = false; continue; }
      vis.push(m);
    }
    /* close neighbours (Rwanda and Burundi are under 1 degree apart) are eased apart once zoomed, with a hairline back to the true spot */
    if (labels) for (let it = 0; it < 8; it++) for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i], b2 = vis[j]; let dx = b2.sx - a.sx, dy = b2.sy - a.sy, d = Math.hypot(dx, dy); if (d >= MINGAP) continue;
      if (d < 0.01) { dx = 1; dy = 0; d = 1; } const f = (MINGAP - d) / 2 / d; a.sx -= dx * f; a.sy -= dy * f; b2.sx += dx * f; b2.sy += dy * f;
    }
    for (const m of vis) {
      const k = m.k;
      if (Math.hypot(m.sx - m.tx, m.sy - m.ty) > 3) { c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.moveTo(m.tx, m.ty); c.lineTo(m.sx, m.sy); c.stroke(); c.fillStyle = ink; c.beginPath(); c.arc(m.tx, m.ty, 1.6, 0, TAU); c.fill(); }
      if (P && m.name === P.name) { pm = m; if (!reduce()) { const ph0 = (now % 1700) / 1700; c.globalAlpha = 0.75 * (1 - ph0); c.strokeStyle = red; c.lineWidth = 2; c.beginPath(); c.arc(m.sx, m.sy, 7 + 12 * ph0, 0, TAU); c.stroke(); c.globalAlpha = 1; } }
      c.fillStyle = bg; c.beginPath(); c.arc(m.sx, m.sy, 6.2 * k, 0, TAU); c.fill();
      c.fillStyle = red; c.beginPath(); c.arc(m.sx, m.sy, 4.2 * k, 0, TAU); c.fill();
      if (m.name === V.sel || (P && m.name === P.name)) {
        c.strokeStyle = red; c.lineWidth = 1.5; c.beginPath(); c.arc(m.sx, m.sy, 10.5, 0, TAU); c.stroke();
      }
      if (m.name === V.sel) label(c, m, '700 11px "Space Mono", monospace', 16);
      else if (labels && !(P && m.name === P.name)) label(c, m, '400 9px "Space Mono", monospace', 9);
    }
    c.globalAlpha = 1; layoutPin(c, pm);
  }
  function label(c, m, font, gap) {
    c.font = font; c.textBaseline = 'middle'; const t = m.name.toUpperCase(), w = c.measureText(t).width, left = m.sx + gap + w > size - 4;
    c.textAlign = left ? 'right' : 'left'; c.lineWidth = 4; c.strokeStyle = bg; c.lineJoin = 'round'; const tx = m.sx + (left ? -gap : gap);
    c.strokeText(t, tx, m.sy); c.fillStyle = ink; c.fillText(t, tx, m.sy);
  }

  /* ---------- the pin: a squared ink plate with a leader line to its marker ---------- */
  function measure() { if (plate) { pw = plate.offsetWidth; ph = plate.offsetHeight; } }
  function layoutPin(c, m) {
    if (!plate) return; if (!P || !m) { plate.classList.remove('on'); return; }
    if (!pw) measure();
    const above = m.sy - 34 - ph >= 4, py = above ? m.sy - 34 - ph : m.sy + 34, px = Math.max(4, Math.min(size - pw - 4, m.sx - pw / 2));
    const ax = Math.max(px + 10, Math.min(px + pw - 10, m.sx)), ay = above ? py + ph : py;
    c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.moveTo(m.sx, m.sy + (above ? -7 : 7)); c.lineTo(ax, ay); c.stroke();
    plate.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px)'; plate.classList.add('on');
  }
  const kb = () => (window.KB && window.KB.origins) || {};
  function paintChips() { if (host) { const root = host.closest('#atlas') || document; root.querySelectorAll('[data-act="origin-open"]').forEach(b => b.setAttribute('aria-pressed', String(!!P && b.dataset.v === P.name))); } }
  function pin(name, glideTo) {
    const m = marks.find(x => x.name === name); if (!m || !plate) return; const o = kb()[name] || {};
    P = { name }; const notes = (o.profile || []).slice(0, 3), region = (o.subregions || [])[0] || o.continent || '';
    plate.innerHTML = '';
    const mk = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; plate.appendChild(e); };
    mk('b', 'gn', name); mk('span', 'gr', region); if (notes.length) mk('span', 'gk', notes.join(', ')); mk('span', 'go', 'OPEN ›');
    plate.setAttribute('aria-label', 'Open the ' + name + ' origin card'); measure(); paintChips();
    if (live) live.textContent = name + ' pinned. ' + (region ? 'Main region ' + region + '. ' : '') + 'Press the Open button on the globe, or the same chip again, for the full card.';
    if (glideTo) glide(m.lat, m.lon); else draw(); kick();
  }
  function unpin() { if (!P) return; P = null; if (plate) plate.classList.remove('on'); paintChips(); draw(); kick(); }

  /* ---------- motion: auto-spin, drag inertia, and the glide to a chosen country ---------- */
  const sheetOpen = () => !!document.querySelector('.sheet');
  const wrap = d => ((d + 540) % 360) - 180;
  function step(t) {
    raf = 0; if (!cv || !cv.isConnected) return teardown(); if (!onScreen || document.hidden) return;
    const dt = Math.min(48, t - (last || t)) / 16.7; last = t; let moving = false;
    if (V.zt) { const k = Math.min(1, (t - V.zt.t0) / V.zt.ms), e = 1 - Math.pow(1 - k, 3); setZoom(V.zt.z0 + (V.zt.z1 - V.zt.z0) * e, V.zt.fx, V.zt.fy); if (k >= 1) V.zt = null; moving = true; }
    if (V.tween) {
      const k = Math.min(1, (t - V.tween.t0) / V.tween.ms), e = 1 - Math.pow(1 - k, 3);
      V.lam = V.tween.l0 + V.tween.dl * e; V.phi = V.tween.p0 + V.tween.dp * e; V.ox = V.tween.x0 * (1 - e); V.oy = V.tween.y0 * (1 - e); if (k >= 1) V.tween = null; moving = true;
    } else if (!drag && !pinch) {
      if (Math.abs(V.vl) > 0.01 || Math.abs(V.vp) > 0.01) { V.lam += V.vl * dt; V.phi = Math.max(-75, Math.min(75, V.phi + V.vp * dt)); V.vl *= Math.pow(0.94, dt); V.vp *= Math.pow(0.94, dt); moving = true; }
      else if (P) { if (!reduce()) moving = true; } /* a pin stops the spin; only its pulse keeps animating */
      else if (V.pause || reduce() || sheetOpen()) { /* still */ }
      else if (t - V.idleAt > 2200) { V.lam += 0.14 * dt; moving = true; }
      else setTimeout(kick, 2200 - (t - V.idleAt) + 30); /* paused after a touch: wake up to resume the spin */
    } else moving = true;
    V.lam = wrap(V.lam); draw(); if (moving) raf = requestAnimationFrame(step); else last = 0;
  }
  const kick = () => { if (!raf && cv && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
  function glide(lat, lon) {
    const phi = Math.max(-55, Math.min(55, lat));
    if (reduce() || !onScreen) { V.lam = lon; V.phi = phi; V.vl = V.vp = 0; V.tween = null; V.ox = V.oy = 0; V.idleAt = performance.now() + 4000; draw(); return; } /* offscreen or reduced motion: just jump */
    V.vl = V.vp = 0; V.tween = { t0: performance.now(), ms: 750, l0: V.lam, dl: wrap(lon - V.lam), p0: V.phi, dp: phi - V.phi, x0: V.ox, y0: V.oy }; V.idleAt = performance.now() + 4000; kick();
  }

  /* ---------- pointer: drag to spin with inertia, pinch to zoom, tap a marker to pin it ---------- */
  const rel = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function pinchState() { const [a, b] = [...ptrs.values()], r = cv.getBoundingClientRect(); return { d: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top }; }
  function down(e) {
    cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); V.tween = null; V.zt = null; V.vl = V.vp = 0;
    if (ptrs.size === 2) { const s = pinchState(); pinch = { d0: s.d, z0: V.zoom, mx: s.mx, my: s.my }; drag = null; }
    else if (ptrs.size === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: performance.now(), moved: 0 };
    kick();
  }
  function move(e) {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size >= 2) {
      const s = pinchState(); setZoom(pinch.z0 * s.d / pinch.d0, s.mx, s.my); V.ox += s.mx - pinch.mx; V.oy += s.my - pinch.my; clampO(); pinch.mx = s.mx; pinch.my = s.my; draw(); return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    const k = 1 / R / RAD; V.lam = wrap(V.lam - dx * k); V.phi = Math.max(-75, Math.min(75, V.phi + dy * k)); V.vl = -dx * k * 0.6; V.vp = dy * k * 0.6; draw();
  }
  function up(e) {
    if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId); V.idleAt = performance.now();
    if (pinch) { /* the finger left behind must not turn into a tap or a fling */
      if (ptrs.size < 2) { pinch = null; const [id, p] = [...ptrs.entries()][0] || []; drag = id == null ? null : { id, x: p.x, y: p.y, t0: 0, moved: 999 }; }
      V.vl = V.vp = 0; kick(); return;
    }
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
    if (reduce()) { V.vl = V.vp = 0; }
    if (e.type === 'pointerup' && d.moved < 8 && performance.now() - d.t0 < 500) tap(e);
    kick();
  }
  function nearest(x, y) {
    let best = null, bd = HIT * HIT;
    for (const m of marks) { if (!m.vis) continue; const d = (m.sx - x) ** 2 + (m.sy - y) ** 2; if (d < bd) { bd = d; best = m; } }
    return best;
  }
  function tap(e) {
    const [x, y] = rel(e), best = nearest(x, y), now = performance.now();
    if (best) { lastTap = null; if (P && P.name === best.name) open(best.name); else pin(best.name, true); return; }
    if (lastTap && now - lastTap.t < 340 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30) { lastTap = null; zoomTo(V.zoom > ZMAX - 0.5 ? 1 : Math.min(ZMAX, V.zoom * 2), x, y); return; }
    lastTap = { t: now, x, y }; unpin();
  }
  function open(name) { if (B.openOrigin) B.openOrigin(name); }
  /* chips under the globe: the first press pins, the same chip again opens the card */
  function onChip(e) {
    const b = e.target.closest && e.target.closest('#atlas [data-act="origin-open"]'); if (!b || !cv) return;
    e.stopImmediatePropagation(); e.preventDefault(); const n = b.dataset.v;
    if (P && P.name === n) open(n); else pin(n, true);
  }
  const noScroll = e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); };
  const noGesture = e => e.preventDefault();
  function onKey(e) {
    const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
    if (e.key === '+' || e.key === '=') { e.preventDefault(); return zoomTo(V.zoom * 1.5); } if (e.key === '-') { e.preventDefault(); return zoomTo(V.zoom / 1.5); }
    if (e.key === 'Escape' && P) { e.preventDefault(); return unpin(); }
    if (!d) return; e.preventDefault();
    V.lam = wrap(V.lam + d[0] / Math.sqrt(V.zoom)); V.phi = Math.max(-75, Math.min(75, V.phi + d[1] / Math.sqrt(V.zoom))); V.idleAt = performance.now(); draw();
  }
  const onTheme = () => { colours(); draw(); };
  const onVis = () => { if (document.hidden) stop(); else { colours(); draw(); kick(); } };
  const onDark = () => setTimeout(onTheme, 50);
  let mq = null;
  /* everything bound in mount() is undone here: the loop, observers, document listeners and pointer state */
  function teardown() {
    stop(); if (io) io.disconnect(); if (ro) ro.disconnect(); if (mo) mo.disconnect(); io = ro = mo = null;
    document.removeEventListener('click', onChip, true); document.removeEventListener('visibilitychange', onVis);
    if (mq) { try { mq.removeEventListener('change', onDark); } catch (e) { /* ignore */ } mq = null; }
    ptrs.clear(); drag = pinch = null; lastTap = null; V.zt = null; V.tween = null; P = null; cv = host = ctx2 = plate = live = btnIn = btnOut = null; size = 0; pw = ph = 0;
  }

  /* ---------- public ---------- */
  function mount(root) {
    teardown();
    const h = root.querySelector('#globe'), c0 = h && h.querySelector('canvas'); if (!c0) return;
    host = h; cv = c0; ctx2 = cv.getContext('2d'); colours(); onScreen = true;
    const tk = root.querySelector('.atlas .takeaway'); if (tk) tk.textContent = tk.textContent.replace(/\.\s*Drag.*$/, '. Drag to spin, pinch or double-tap to zoom, tap a red dot to pin it.');
    cv.setAttribute('aria-label', 'Dot-matrix globe of coffee origins. Drag to spin, pinch to zoom. The origins are also listed by continent below the globe.');
    plate = document.createElement('button'); plate.type = 'button'; plate.className = 'gpin'; host.appendChild(plate);
    live = document.createElement('p'); live.className = 'gsr'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); host.appendChild(live);
    const mkBtn = (cls, label, txt, f) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'gzoom ' + cls; b.setAttribute('aria-label', label); b.textContent = txt; b.addEventListener('click', f); host.appendChild(b); return b; };
    btnOut = mkBtn('gz-out', 'Zoom out', '−', () => { if (V.zoom > 1.01) zoomTo(V.zoom / 1.6); });
    btnIn = mkBtn('gz-in', 'Zoom in', '+', () => { if (V.zoom < ZMAX - 0.01) zoomTo(V.zoom * 1.6); });
    plate.addEventListener('click', () => { if (P) open(P.name); });
    plate.addEventListener('keydown', e => { if (e.key === 'Escape' && P) { e.preventDefault(); unpin(); cv.focus({ preventScroll: true }); } });
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('touchmove', noScroll, { passive: false }); cv.addEventListener('gesturestart', noGesture); cv.addEventListener('keydown', onKey);
    document.addEventListener('click', onChip, true); document.addEventListener('visibilitychange', onVis);
    try { mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', onDark); } catch (e) { mq = null; }
    mo = new MutationObserver(onTheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    io = new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; if (onScreen) { draw(); kick(); } else { if (V.tween) { V.lam = wrap(V.tween.l0 + V.tween.dl); V.phi = V.tween.p0 + V.tween.dp; V.ox = V.oy = 0; V.tween = null; } stop(); } }); io.observe(cv);
    ro = new ResizeObserver(() => { if (cv && cv.clientWidth !== size) fit(); }); ro.observe(cv);
    const btn = host.querySelector('#globe-spin'), paint = () => { btn.setAttribute('aria-pressed', String(V.pause)); btn.setAttribute('aria-label', V.pause ? 'Resume rotation' : 'Pause rotation'); btn.innerHTML = B.ui.icon(V.pause ? 'play' : 'pause').s; };
    if (btn) { paint(); btn.addEventListener('click', () => { V.pause = !V.pause; paint(); kick(); }); }
    fit(); setZoom(V.zoom); V.idleAt = performance.now() - 1500; draw(); kick();
  }
  B.globe = {
    mount, unmount: teardown,
    select(name) { V.sel = name; draw(); kick(); },
    focus(name) { const m = marks.find(x => x.name === name); if (!m) return; P = null; if (plate) plate.classList.remove('on'); paintChips(); V.sel = name; glide(m.lat, m.lon); draw(); },
    pin: name => pin(name, true), unpin,
    view: () => ({ lam: V.lam, phi: V.phi, sel: V.sel, zoom: V.zoom, pin: P && P.name, mounted: !!cv }),
    zoomTo, marks: () => marks.filter(m => m.vis).map(m => ({ name: m.name, x: m.sx, y: m.sy }))
  };
})();
