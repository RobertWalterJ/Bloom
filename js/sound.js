/* Bloom sound identity. Every sound is synthesized with Web Audio (no audio files), all in D major pentatonic, through one shared chain:
   bus -> dry + short synthetic reverb (about 18%) -> compressor -> master volume. One AudioContext, made on the first user gesture.
   Modes: full (everything and the room tone), simple (clean ticks and chimes only), off. Mode and volume are per device (localStorage bloom:sound). */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const SEMI = { C: 0, D: 2, E: 4, F: 5, 'F#': 6, G: 7, A: 9, B: 11 };
  const note = n => { const m = /^([A-G]#?)(\d)$/.exec(n); return 440 * Math.pow(2, (12 * (+m[2] + 1) + SEMI[m[1]] - 69) / 12); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const VOLS = [0.25, 0.45, 0.65, 0.85, 1];
  const SIMPLE = new Set(['tap', 'step', 'detent', 'chime', 'finish', 'cup', 'score', 'sync', 'ready']);
  const ls = () => B.db && B.db.ls;
  const cfg = Object.assign({ mode: 'full', vol: 2 }, (ls() && ls().get('sound', null)) || {});
  const save = () => { try { ls().set('sound', { mode: cfg.mode, vol: cfg.vol }); } catch (e) { /* ignore */ } };

  /* ---------- engine ---------- */
  let trim = 1, ctx = null, bus = null, master = null, unlocked = false, lastTap = 0;
  const nbuf = new WeakMap();
  const noise = () => { let b = nbuf.get(ctx); if (!b) { b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; nbuf.set(ctx, b); } return b; };
  const env = (g, t, peak, atk, dec) => { const p = g.gain; p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(peak * trim, t + atk); p.exponentialRampToValueAtTime(0.0001, t + atk + dec); };

  /* shared chain, after the Intervals app: bus -> (dry + reverb 18%) -> compressor -> master */
  function chain(c, vol) {
    const b = c.createGain(), conv = c.createConvolver(), wet = c.createGain(), comp = c.createDynamicsCompressor(), m = c.createGain();
    const sr = c.sampleRate, len = Math.floor(sr * 1.1), ir = c.createBuffer(2, len, sr), a = 1 - Math.exp(-2 * Math.PI * 5500 / sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0, e = 0; for (let i = 0; i < len; i++) { y += a * ((Math.random() * 2 - 1) * Math.exp(-i / sr * 6) - y); d[i] = y; e += y * y; } const k = 1 / Math.sqrt(e); for (let i = 0; i < len; i++) d[i] *= k; }
    conv.normalize = false; conv.buffer = ir; wet.gain.value = 0.18;
    comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.12;
    m.gain.value = vol;
    b.connect(comp); b.connect(conv); conv.connect(wet); wet.connect(comp); comp.connect(m); m.connect(c.destination);
    return { bus: b, master: m };
  }
  const level = () => VOLS[cfg.vol] * 0.9;
  function ensure() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      if (!ctx) { ctx = new AC({ latencyHint: 'interactive' }); const c = chain(ctx, level()); bus = c.bus; master = c.master; }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      return ctx.state !== 'closed';
    } catch (e) { return false; }
  }

  /* ---------- building blocks ---------- */
  function tone(type, f, t, dec, peak, o = {}) {
    const x = ctx.createOscillator(), g = ctx.createGain(), atk = o.atk || 0.002;
    x.type = type; x.frequency.setValueAtTime(f, t); if (o.to) x.frequency.exponentialRampToValueAtTime(o.to, t + atk + dec);
    env(g, t, peak, atk, dec); x.connect(g); g.connect(bus); x.start(t); x.stop(t + atk + dec + 0.03);
  }
  /* filtered noise. fs is one frequency or a path of them spread evenly over dur; o.wob adds a gentle amplitude ripple (Hz) */
  function hiss(t, dur, peak, type, fs, Q, o = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), atk = o.atk || 0.004; fs = [].concat(fs);
    s.buffer = noise(); s.loop = true; f.type = type; f.Q.value = Q; f.frequency.setValueAtTime(fs[0], t);
    fs.slice(1).forEach((x, i) => f.frequency.exponentialRampToValueAtTime(x, t + dur * (i + 1) / (fs.length - 1)));
    env(g, t, peak, atk, Math.max(0.005, dur - atk)); s.connect(f);
    if (o.wob) { const w = ctx.createGain(), l = ctx.createOscillator(), d = ctx.createGain(); w.gain.value = 0.7; d.gain.value = 0.3; l.frequency.value = o.wob; l.connect(d); d.connect(w.gain); f.connect(w); w.connect(g); l.start(t); l.stop(t + dur + 0.05); } else f.connect(g);
    g.connect(o.dest || bus); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
  }
  function bell(f, t, dec, peak, ratio = 3.5) {
    const c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    c.frequency.value = f; m.frequency.value = f * ratio;
    mg.gain.setValueAtTime(2 * f * ratio, t); mg.gain.exponentialRampToValueAtTime(0.01, t + dec * 0.7); m.connect(mg); mg.connect(c.frequency);
    lp.type = 'lowpass'; lp.frequency.value = 4200; env(g, t, peak, 0.004, dec); c.connect(lp); lp.connect(g); g.connect(bus);
    c.start(t); m.start(t); c.stop(t + dec + 0.07); m.stop(t + dec + 0.07);
  }
  function tick(f, t, peak) { tone('sine', f, t, 0.014, peak, { atk: 0.001 }); tone('sine', f * 2.76, t, 0.012, peak * 0.35, { atk: 0.001 }); hiss(t, 0.008, peak * 0.5, 'highpass', 2000, 0.7, { atk: 0.0005 }); }
  /* paper tear: a run of tiny noise grains, bright to dull going down, dull to bright going up */
  function rip(t, up, n, span, gain) {
    for (let i = 0; i < n; i++) { const x = i / (n - 1); hiss(t + x * span + rnd(0, 0.006), rnd(0.006, 0.016), rnd(0.5, 1) * gain * (up ? 0.4 + x * 0.8 : 1.1 - x * 0.7), 'bandpass', 1800 + (up ? x : 1 - x) * 3400, 1.2, { atk: 0.001 }); }
    hiss(t, span, gain * 0.35, 'bandpass', up ? [1800, 5200] : [5200, 1800], 0.8, { atk: span * 0.25 });
  }
  const thump = (t, f, peak) => { tone('sine', f, t, 0.13, peak, { to: f * 0.58, atk: 0.003 }); hiss(t, 0.04, peak * 0.35, 'lowpass', 500, 0.7, { atk: 0.002 }); };
  const DET = ['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5'].map(note);
  const SCORE = ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6'].map(note);

  /* loudness trims, set from offline renders so every sound sits at a similar level */
  const TRIM = { tap: 3, step: 1.6, detent: 1.8, bloom: 3.5, finish: 0.55, score: 1.2, finished: 0.6, tossed: 0.5, delete: 3, sync: 1.4, ready: 0.6 };
  const run = (name, t, arg) => { trim = TRIM[name] || 1; try { V[name](t, arg); } finally { trim = 1; } };

  /* ---------- the sounds: (t, arg) ---------- */
  const V = {
    tap(t) { hiss(t, 0.014, 0.09, 'bandpass', rnd(2000, 2600), 1.1, { atk: 0.0008 }); tone('sine', 170, t, 0.022, 0.08, { to: 100, atk: 0.001 }); },
    step(t, d) { const f = d < 0 ? note('A4') : note('D5'); tone('sine', f, t, 0.06, 0.17, { to: f * 0.82, atk: 0.001 }); tone('triangle', f * 2.4, t, 0.022, 0.05, { atk: 0.001 }); hiss(t, 0.012, 0.07, 'bandpass', f * 3.2, 2, { atk: 0.0008 }); },
    detent(t, i) { tick(DET[(i || 0) % DET.length], t, 0.13); },
    pour(t) {
      hiss(t, 1.35, 0.2, 'bandpass', [600, 1700, 900], 0.9, { atk: 0.5, wob: 13 }); hiss(t, 1.35, 0.09, 'lowpass', [400, 800, 500], 0.7, { atk: 0.55, wob: 9 });
      for (let i = 0; i < 4; i++) { const f = rnd(1100, 1900); tone('sine', f, t + 1 + i * rnd(0.06, 0.1), 0.05, 0.035, { to: f * 1.4 }); }
    },
    bloom(t) {
      hiss(t, 2.4, 0.035, 'bandpass', [900, 1500, 1000], 0.7, { atk: 1 });
      for (let i = 0; i < 22; i++) { const x = i / 22; hiss(t + x * 2.3 + rnd(0, 0.08), rnd(0.008, 0.02), rnd(0.03, 0.07) * (0.4 + Math.sin(Math.PI * x)), 'bandpass', rnd(2200, 5200), rnd(4, 9), { atk: 0.001 }); }
    },
    chime(t) { bell(note('A5'), t, 1.1, 0.15); },
    finish(t) { [['D5', 0, 0.7], ['F#5', 0.16, 0.7], ['A5', 0.32, 1.8]].forEach(([k, dt, dec]) => bell(note(k), t + dt, dec, 0.17)); },
    cup(t) {
      if (cfg.mode === 'simple') { bell(note('A5'), t, 0.5, 0.15, 2); return; }
      const f = note('D6'); [[1, 0.22, 0.12], [2.32, 0.12, 0.07], [3.87, 0.07, 0.04]].forEach(([r, d, p]) => { tone('sine', f * r, t, d, p); tone('sine', f * r * 1.01, t + 0.045, d * 0.7, p * 0.5); });
      thump(t + 0.01, 120, 0.2); hiss(t, 0.01, 0.08, 'highpass', 3000, 0.7, { atk: 0.0008 });
    },
    score(t, s) { const f = SCORE[Math.max(0, Math.min(9, Math.round((s == null ? 4 : s) * 2) - 1))]; bell(f, t, 0.55, 0.14); },
    finished(t) { hiss(t, 0.09, 0.12, 'bandpass', [3500, 2000], 0.7, { atk: 0.004 }); hiss(t + 0.1, 0.07, 0.07, 'bandpass', [3000, 1800], 0.7, { atk: 0.003 }); thump(t + 0.18, 95, 0.2); },
    tossed(t) {
      for (let i = 0; i < 16; i++) hiss(t + Math.pow(i / 16, 0.8) * 0.4, rnd(0.01, 0.03), rnd(0.05, 0.11), 'bandpass', rnd(1800, 6000), 1.5, { atk: 0.001 });
      thump(t + 0.52, 80, 0.24);
    },
    delete(t) { rip(t, false, 24, 0.3, 0.07); },
    undo(t) { rip(t, true, 16, 0.22, 0.06); bell(note('D6'), t + 0.22, 0.3, 0.05); },
    sync(t) { tick(note('D6'), t, 0.05); tick(note('A6'), t + 0.1, 0.05); },
    ready(t) { bell(note('A4'), t, 0.9, 0.13); bell(note('D5'), t + 0.15, 1.3, 0.13); },
    scape() { scape.demo = true; scapeSync(); setTimeout(() => { scape.demo = false; scapeSync(); }, 5000); }
  };

  /* ---------- room tone: filtered brown noise, a faint kettle hiss and the odd drip. Only while holds exist, in full mode, page visible ---------- */
  const scape = { holds: new Set(), on: false, g: null, src: null, timer: 0, demo: false };
  let brown = null;
  function brownBuf() {
    if (brown && brown.ctx === ctx) return brown.b;
    const sr = ctx.sampleRate, L = sr * 6, N = Math.floor(sr * 0.3), raw = new Float32Array(L + N), b = ctx.createBuffer(1, L, sr), d = b.getChannelData(0);
    let y = 0; for (let i = 0; i < raw.length; i++) { y = (y + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = y * 3.5; }
    for (let i = 0; i < L; i++) d[i] = i < N ? raw[i] * (i / N) + raw[L + i] * (1 - i / N) : raw[i]; /* crossfaded so the loop seam does not click */
    brown = { ctx, b }; return b;
  }
  function scapeTexture() {
    scape.timer = setTimeout(() => {
      if (!scape.g || !ctx) return; const t = ctx.currentTime + 0.02;
      if (Math.random() < 0.55) hiss(t, rnd(1.4, 2.4), 0.012, 'bandpass', [5200, 7000, 5600], 0.6, { atk: 0.7 });
      else { const f = note(Math.random() < 0.5 ? 'A5' : 'D6'); tone('sine', f, t, 0.07, 0.03, { to: f * 0.7 }); }
      scapeTexture();
    }, rnd(6000, 14000));
  }
  function scapeStart() {
    if (scape.g || !ensure()) return;
    const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    src.buffer = brownBuf(); src.loop = true; lp.type = 'lowpass'; lp.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 2); /* fades in over 2 s */
    src.connect(lp); lp.connect(g); g.connect(bus); src.start(t); scape.g = g; scape.src = src; scapeTexture();
  }
  function scapeStop(fast) {
    clearTimeout(scape.timer); const g = scape.g, s = scape.src; scape.g = scape.src = null; if (!g) return;
    try { const t = ctx.currentTime, d = fast ? 0.08 : 0.5; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t); g.gain.linearRampToValueAtTime(0, t + d); s.stop(t + d + 0.05); } catch (e) { /* ignore */ }
  }
  function scapeSync(fast) {
    const want = !!(unlocked && cfg.mode !== 'off' && !document.hidden && ((cfg.mode === 'full' && scape.holds.size) || scape.demo));
    scape.on = want; want ? scapeStart() : scapeStop(fast);
  }

  /* ---------- public ---------- */
  function play(name, arg, o) {
    const v = V[name]; if (!v || cfg.mode === 'off' || !unlocked) return;
    if (cfg.mode === 'simple' && !SIMPLE.has(name) && !(o && o.force)) return;
    if (name === 'tap') { const n = performance.now(); if (n - lastTap < 60) return; lastTap = n; }
    try {
      api.onPlay && api.onPlay(name, arg);
      if (name === 'scape') return v();
      if (ensure()) run(name, ctx.currentTime + 0.012, arg);
    } catch (e) { /* sound must never break the app */ }
  }
  /* offline render of one sound, for checking levels */
  function render(name, arg, secs) {
    const AC = window.OfflineAudioContext, oc = new AC(1, 44100 * secs, 44100), c = chain(oc, 1), keep = [ctx, bus];
    ctx = oc; bus = c.bus; try { run(name, 0.01, arg); } finally { ctx = keep[0]; bus = keep[1]; }
    return oc.startRendering().then(b => b.getChannelData(0));
  }
  const LAB = [
    ['tap', 'Tap', 'Muted key click on buttons and chips'], ['step', 'Step', 'Wooden tick on the amount and quick chips'], ['detent', 'Detent', 'Ratchet tick on the scales'],
    ['pour', 'Pour', 'Water pour on Brewing now', 1], ['bloom', 'Bloom', 'Gentle fizz in the timer bloom step', 1], ['chime', 'Chime', 'Glass chime on a timer step'],
    ['finish', 'Finish', 'Three rising notes when the timer ends'], ['cup', 'Cup', 'Cup on a saucer when a rating is saved'], ['score', 'Score', 'A clink that climbs with the score'],
    ['finished', 'Finished', 'Paper fold and a soft thump', 1], ['tossed', 'Tossed', 'Crumple and drop', 1], ['delete', 'Delete', 'A soft paper tear', 1], ['undo', 'Undo', 'The tear, reversed and upward', 1],
    ['sync', 'Sync', 'Two faint ticks after a sync with changes'], ['ready', 'Ready', 'Two soft notes when a follow-up waits'], ['scape', 'Room tone', 'Five seconds of the quiet room tone', 1]
  ].map(([id, label, desc, full]) => ({ id, label, desc, full: !!full }));
  const api = B.sound = {
    play, render, list: LAB, onPlay: null,
    mode: () => cfg.mode, volume: () => cfg.vol, scape: () => scape.on,
    setMode(m) { if (!/^(full|simple|off)$/.test(m)) return; cfg.mode = m; save(); scapeSync(true); },
    setVolume(i) { cfg.vol = Math.max(0, Math.min(VOLS.length - 1, i | 0)); save(); if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); },
    hold(k, on) { on ? scape.holds.add(k) : scape.holds.delete(k); scapeSync(); },
    /* the Settings section; app.js drops it in */
    section() {
      const { html, icon, detent } = B.ui, m = cfg.mode, L = (id, l) => html`<button data-act="snd-mode" data-v="${id}" aria-pressed="${String(m === id)}"><span>${l}</span></button>`;
      const hint = { full: 'Every sound, and a quiet room tone while a brew runs.', simple: 'Clean ticks and chimes only. No textures, no room tone.', off: 'Silent.' }[m];
      return html`<section class="sec" id="set-sound"><div class="lbl" id="snd-l">SOUND</div><div class="seg three" role="group" aria-labelledby="snd-l">${L('full', 'Full')}${L('simple', 'Simple')}${L('off', 'Off')}</div>
        <details class="disc sm sndlab" id="lab-d" ${B.app && B.app.ui.settings.lab ? B.ui.raw('open') : ''}><summary><span class="lbl">VOLUME AND SOUND LAB</span>${icon('down')}</summary>
          <p class="small muted sndnote">${hint}</p><div class="lbl sub" id="snd-vl">VOLUME</div>${detent({ key: 'sndvol', n: VOLS.length, index: cfg.vol, aria: 'Sound volume, 1 to 5', labels: ['Quiet', 'Louder'] })}
          ${m === 'off' ? html`<p class="small muted">Sound is off. Choose Full or Simple to hear these.</p>` : ''}
          ${LAB.map(s => html`<div class="setrow"><span><b>${s.label}${s.full ? html` <span class="lbl">FULL ONLY</span>` : ''}</b><span class="small muted">${s.desc}</span></span><button class="iconbtn" data-act="snd-lab" data-v="${s.id}" aria-label="Play ${s.label}">${icon('play')}</button></div>`)}</details></section>`;
    }
  };

  /* ---------- wiring: the first gesture unlocks audio; one click listener maps controls to sounds ---------- */
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(k => document.addEventListener(k, e => { if (e.isTrusted) { const was = unlocked; unlocked = true; ensure(); if (!was) scapeSync(); } }, true));
  document.addEventListener('visibilitychange', () => { scapeSync(); if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
  /* controls whose sound comes from somewhere else (a semantic call, setVol, the detent event) stay out of the generic tap */
  const QUIET = '[data-quiet],[data-star],[data-step],[data-tt],[data-bs],[data-act=vol-set],[data-act=brewing-now],[data-act=snd-mode],[data-act=snd-lab],[data-act=bean-finish],[data-act=brew-del],[data-act=pend-discard],.detent,.undo';
  const DACT = { 'brewing-now': 'pour' };
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('button,a[href],summary,[role=switch],[role=button]'); if (!t || t.disabled) return;
    const q = e.target.closest(QUIET);
    if (q) { const n = DACT[q.dataset.act] || (q.matches('[data-tt],[data-bs]') && 'step'); if (n) api.play(n); return; }
    if (!(B.listen && B.listen.speaking())) api.play('tap'); /* no key clicks over a voice */
  }, true);
  document.addEventListener('detent', e => {
    if (e.detail.key === 'sndvol') api.setVolume(e.detail.index);
    api.play('detent', e.detail.index);
  });
  B.acts = B.acts || {};
  Object.assign(B.acts, {
    'snd-mode': el => { api.setMode(el.dataset.v); if (B.app) B.app.rerender(); api.play('step'); },
    'snd-lab': el => api.play(el.dataset.v, undefined, { force: true })
  });
})();
