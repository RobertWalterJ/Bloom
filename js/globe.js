/* Bloom globe: the ORIGIN ATLAS on Learn. A dot-matrix orthographic globe on a canvas, no libraries.
   Land dots come from js/globe-data.js (built by scripts/build-globe.mjs); coffee origins are red markers.
   It idles when offscreen, when the tab is hidden, and when nothing is moving. */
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
  const V = { lam: 25, phi: 14, vl: 0, vp: 0, sel: null, pause: false, idleAt: 0, tween: null };
  let cv = null, ctx2 = null, R = 0, size = 0, dpr = 1, raf = 0, onScreen = true, io = null, ro = null, ink = '#1C1A15', bg = '#EEE6D2', red = '#E0301E', mute = '#7D7666', frameN = 0, last = 0;

  const colours = () => { const s = getComputedStyle(document.documentElement); ink = s.getPropertyValue('--ink').trim() || ink; bg = s.getPropertyValue('--bg').trim() || bg; red = s.getPropertyValue('--red').trim() || red; mute = s.getPropertyValue('--ink-3').trim() || mute; };
  function fit() {
    if (!cv) return; const w = Math.max(120, Math.round(cv.clientWidth)); dpr = Math.min(3, window.devicePixelRatio || 1);
    size = w; R = w * 0.455; cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); draw();
  }
  /* rotate a unit vector by the view (lam about the vertical axis, then phi tilt); returns screen x, y and depth z */
  function proj(v, out) {
    const cl = Math.cos(V.lam * RAD), sl = Math.sin(V.lam * RAD), cp = Math.cos(V.phi * RAD), sp = Math.sin(V.phi * RAD);
    const x = v[0] * cl - v[2] * sl, z1 = v[0] * sl + v[2] * cl, y = v[1] * cp - z1 * sp, z = v[1] * sp + z1 * cp;
    out[0] = size / 2 + R * x; out[1] = size / 2 - R * y; out[2] = z; return out;
  }
  const tmp = [0, 0, 0];
  function draw() {
    if (!cv || !size) return; const c = ctx2; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size, size);
    const cl = Math.cos(V.lam * RAD), sl = Math.sin(V.lam * RAD), cp = Math.cos(V.phi * RAD), sp = Math.sin(V.phi * RAD), cx = size / 2, base = R * 0.0088;
    /* rim */
    c.globalAlpha = 0.5; c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.arc(cx, cx, R + 3, 0, TAU); c.stroke();
    /* land: five depth bands, one path each, smaller and fainter toward the limb */
    const BANDS = 5, paths = Array.from({ length: BANDS }, () => new Path2D());
    for (let i = 0; i < land.length; i += 3) {
      const wx = land[i], wy = land[i + 1], wz = land[i + 2], z1 = wx * sl + wz * cl, z = wy * sp + z1 * cp; if (z <= 0.02) continue;
      const x = wx * cl - wz * sl, y = wy * cp - z1 * sp, b = Math.min(BANDS - 1, (z * BANDS) | 0), r = base * (0.4 + 0.75 * z);
      paths[b].moveTo(cx + R * x + r, cx - R * y); paths[b].arc(cx + R * x, cx - R * y, r, 0, TAU);
    }
    c.fillStyle = ink; paths.forEach((p, b) => { c.globalAlpha = 0.18 + 0.82 * ((b + 0.5) / BANDS); c.fill(p); });
    /* the coffee belt */
    c.fillStyle = mute; const bp = new Path2D();
    for (let i = 0; i < belt.length; i += 3) {
      const wx = belt[i], wy = belt[i + 1], wz = belt[i + 2], z1 = wx * sl + wz * cl, z = wy * sp + z1 * cp; if (z <= 0.04) continue;
      const x = cx + R * (wx * cl - wz * sl), y = cx - R * (wy * cp - z1 * sp), r = 1.1 * (0.5 + 0.5 * z);
      bp.moveTo(x + r, y); bp.arc(x, y, r, 0, TAU);
    }
    c.globalAlpha = 0.9; c.fill(bp);
    /* origins: red markers on the visible hemisphere; the selected one gets a ring and a label */
    c.globalAlpha = 1;
    for (const m of marks) {
      proj(m.v, tmp); if (tmp[2] <= 0.06) { m.vis = false; continue; }
      m.vis = true; m.sx = tmp[0]; m.sy = tmp[1]; const k = 0.7 + 0.3 * tmp[2];
      c.fillStyle = bg; c.beginPath(); c.arc(m.sx, m.sy, 6.2 * k, 0, TAU); c.fill();
      c.fillStyle = red; c.beginPath(); c.arc(m.sx, m.sy, 4.2 * k, 0, TAU); c.fill();
      if (m.name === V.sel) {
        c.strokeStyle = red; c.lineWidth = 1.5; c.beginPath(); c.arc(m.sx, m.sy, 10.5, 0, TAU); c.stroke();
        c.font = '700 11px "Space Mono", monospace'; c.textBaseline = 'middle'; const w = c.measureText(m.name.toUpperCase()).width, left = m.sx + 16 + w > size - 4;
        c.textAlign = left ? 'right' : 'left'; c.lineWidth = 4; c.strokeStyle = bg; c.lineJoin = 'round'; const tx = m.sx + (left ? -16 : 16);
        c.strokeText(m.name.toUpperCase(), tx, m.sy); c.fillStyle = ink; c.fillText(m.name.toUpperCase(), tx, m.sy);
      }
    }
    c.globalAlpha = 1;
  }

  /* ---------- motion: auto-spin, drag inertia, and the glide to a chosen country ---------- */
  const sheetOpen = () => !!document.querySelector('.sheet');
  const wrap = d => ((d + 540) % 360) - 180;
  function step(t) {
    raf = 0; if (!cv || !cv.isConnected) return stop(); if (!onScreen || document.hidden) return;
    const dt = Math.min(48, t - (last || t)) / 16.7; last = t; let moving = false;
    if (V.tween) {
      const k = Math.min(1, (t - V.tween.t0) / V.tween.ms), e = 1 - Math.pow(1 - k, 3);
      V.lam = V.tween.l0 + V.tween.dl * e; V.phi = V.tween.p0 + V.tween.dp * e; if (k >= 1) V.tween = null; moving = true;
    } else if (!drag) {
      if (Math.abs(V.vl) > 0.01 || Math.abs(V.vp) > 0.01) { V.lam += V.vl * dt; V.phi = Math.max(-75, Math.min(75, V.phi + V.vp * dt)); V.vl *= Math.pow(0.94, dt); V.vp *= Math.pow(0.94, dt); moving = true; }
      else if (V.pause || reduce() || sheetOpen()) moving = false;
      else if (t - V.idleAt > 2200) { V.lam += 0.14 * dt; moving = true; }
      else setTimeout(kick, 2200 - (t - V.idleAt) + 30); /* paused after a touch: wake up to resume the spin */
    } else moving = true;
    V.lam = wrap(V.lam); draw(); if (moving) raf = requestAnimationFrame(step); else last = 0;
  }
  const kick = () => { if (!raf && cv && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
  function glide(lat, lon) {
    const phi = Math.max(-55, Math.min(55, lat));
    if (reduce() || !onScreen) { V.lam = lon; V.phi = phi; V.vl = V.vp = 0; V.tween = null; V.idleAt = performance.now() + 4000; draw(); return; } /* offscreen or reduced motion: just jump */
    V.vl = V.vp = 0; V.tween = { t0: performance.now(), ms: 750, l0: V.lam, dl: wrap(lon - V.lam), p0: V.phi, dp: phi - V.phi }; V.idleAt = performance.now() + 4000; kick();
  }

  /* ---------- pointer: drag to spin with inertia, tap a marker to open it ---------- */
  let drag = null;
  function bind() {
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId); V.tween = null; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: 0 }; V.vl = V.vp = 0; kick();
    });
    cv.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      const k = 1 / R / RAD; V.lam = wrap(V.lam - dx * k); V.phi = Math.max(-75, Math.min(75, V.phi + dy * k)); V.vl = -dx * k * 0.6; V.vp = dy * k * 0.6; draw();
    });
    const up = e => {
      if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; V.idleAt = performance.now();
      if (reduce()) { V.vl = V.vp = 0; }
      if (e.type === 'pointerup' && d.moved < 8 && performance.now() - d.t0 < 500) tap(e);
      kick();
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key]; if (!d) return; e.preventDefault();
      V.lam = wrap(V.lam + d[0]); V.phi = Math.max(-75, Math.min(75, V.phi + d[1])); V.idleAt = performance.now(); draw();
    });
  }
  function tap(e) {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = 24 * 24;
    for (const m of marks) { if (!m.vis) continue; const d = (m.sx - x) ** 2 + (m.sy - y) ** 2; if (d < bd) { bd = d; best = m; } }
    if (best && B.openOrigin) B.openOrigin(best.name);
  }

  /* ---------- public ---------- */
  function mount(root) {
    stop(); if (io) io.disconnect(); if (ro) ro.disconnect();
    const host = root.querySelector('#globe'); cv = host && host.querySelector('canvas'); if (!cv) { cv = null; return; }
    ctx2 = cv.getContext('2d'); colours(); bind(); fit(); onScreen = true;
    io = new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; if (onScreen) { draw(); kick(); } else { if (V.tween) { V.lam = wrap(V.tween.l0 + V.tween.dl); V.phi = V.tween.p0 + V.tween.dp; V.tween = null; } stop(); } }); io.observe(cv);
    ro = new ResizeObserver(() => { if (cv && cv.clientWidth !== size) fit(); }); ro.observe(cv);
    const btn = host.querySelector('#globe-spin'), paint = () => { btn.setAttribute('aria-pressed', String(V.pause)); btn.setAttribute('aria-label', V.pause ? 'Resume rotation' : 'Pause rotation'); btn.innerHTML = B.ui.icon(V.pause ? 'play' : 'pause').s; };
    if (btn) { paint(); btn.addEventListener('click', () => { V.pause = !V.pause; paint(); kick(); }); }
    V.idleAt = performance.now() - 1500; draw(); kick();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else { colours(); draw(); kick(); } });
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(() => { colours(); draw(); }, 50)); } catch (e) { /* ignore */ }
  new MutationObserver(() => { colours(); draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  /* sheets steal attention: redraw once when they close so the selected ring clears */
  B.globe = {
    mount,
    select(name) { V.sel = name; draw(); kick(); },
    focus(name) { const m = marks.find(x => x.name === name); if (!m) return; V.sel = name; glide(m.lat, m.lon); draw(); },
    view: () => ({ lam: V.lam, phi: V.phi, sel: V.sel }),
    marks: () => marks.filter(m => m.vis).map(m => ({ name: m.name, x: m.sx, y: m.sy }))
  };
})();
