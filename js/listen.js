/* Bloom Listen: Learn pages read aloud. Device voices (Web Speech) paragraph by paragraph, or recordings (audio/manifest.json) when they exist.
   Choice and speed are per device (bloom:listen), the place per page (bloom:listenpos). Neither is synced. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, set, icon, $, $$ } = B.ui;
  const T = B.speechText, ls = B.db.ls;
  const RATES = [0.8, 1, 1.1, 1.25], AUDIO = 'bloom-audio-v1';
  const NAMES = { bf_emma: 'Emma', bm_george: 'George' };
  const LOCALES = [['en-IE', 'Irish'], ['en-GB', 'British'], ['en-AU', 'Australian']];
  const HELP = 'Add Irish, British or Australian English in Android Settings > Google speech services > Install voice data.';
  const synth = () => window.speechSynthesis || null;
  const prefs = () => Object.assign({ voice: null, rate: 1, noted: false }, ls.get('listen', {}) || {});
  const keep = o => ls.set('listen', Object.assign(prefs(), o));

  /* ---------- device voices: Irish, British, Australian, then other English ---------- */
  const lang = v => String(v.lang || '').replace('_', '-');
  const better = v => (/natural|neural|google/i.test(v.name) ? 2 : 0) + (v.localService === false ? 1 : 0);
  function voices() {
    const all = synth() ? Array.from(synth().getVoices() || []) : [], sort = l => l.sort((a, b) => better(b) - better(a));
    const named = LOCALES.map(([code, label]) => sort(all.filter(v => lang(v).toLowerCase() === code.toLowerCase())).map(v => ({ v, label }))).flat();
    const others = sort(all.filter(v => /^en(-|$)/i.test(lang(v)) && !named.some(n => n.v === v))).map(v => ({ v, label: 'English (' + (lang(v).split('-')[1] || 'other') + ')' }));
    return { all, named, others };
  }
  function deviceVoice() {
    const V = voices(), list = V.named.concat(V.others), want = prefs().voice;
    const hit = list.find(x => x.v.voiceURI === want) || list[0];
    if (S.localOnly && hit && !hit.v.localService) { const l = list.find(x => x.v.localService); return l ? l.v : null; }
    return hit ? hit.v : null;
  }

  /* ---------- recordings ---------- */
  let man, asked = null, askedAt = 0;
  function validate(m) {
    if (!m || !Array.isArray(m.voices) || !m.pages || typeof m.pages !== 'object') return null;
    const vs = m.voices.filter(v => /^[a-z]{2}_[a-z]+$/.test(v));
    return vs.length ? { voices: vs, pages: m.pages, bytes: Number(m.bytes) || 0 } : null;
  }
  function load() {
    if (asked && Date.now() - askedAt < 60000) return asked;
    askedAt = Date.now();
    asked = fetch('audio/manifest.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(validate).catch(() => null).then(m => { man = m; paintSettings(); if (sheet && !sheet.closed) paintSheet(); return m; });
    return asked;
  }
  const entries = page => (man && Array.isArray(man.pages[page]) ? man.pages[page] : []);
  const has = (e, voice) => /^[0-9a-f]{8,40}$/.test(e.hash) && (!e.v || e.v.includes(voice));
  /* recorded voices with at least one paragraph that still matches the page */
  const recorded = (page, list) => (man ? man.voices.filter(v => entries(page).some(e => has(e, v) && list.some(p => p.hash === e.hash))) : []);
  const recVoice = () => {
    const rec = recorded(S.page, S.list), want = prefs().voice;
    if (want && want.startsWith('rec:')) return rec.includes(want.slice(4)) ? want.slice(4) : null;
    return want ? null : rec[0] || null;
  };
  const urlFor = (voice, hash) => 'audio/' + voice + '/' + hash + '.ogg';

  /* ---------- the queue ---------- */
  const S = { on: false, playing: false, page: '', title: '', list: [], i: 0, c: 0, token: 0, engine: 'tts', auto: false, localOnly: false, wait: 0, bad: {} };
  let audio = null, utter = null;
  /* the browsers that stop speech when the app is hidden */
  const cuts = () => /Android|iPhone|iPad/i.test(navigator.userAgent);
  const chunks = (text, max = 180) => {
    const out = [];
    const push = part => { const p = part.trim(); if (!p) return; const last = out[out.length - 1]; if (last && (last + ' ' + p).length <= max) out[out.length - 1] = last + ' ' + p; else out.push(p); };
    (text.match(/.+?(?:[.!?;:](?=\s|$)|$)/g) || [text]).forEach(s => {
      if (s.length <= max) return push(s);
      (s.match(/.+?(?:,(?=\s)|$)/g) || [s]).forEach(q => { if (q.length <= max) return push(q); q.split(/\s+/).forEach(push); });
    });
    return out;
  };
  function silence() {
    clearTimeout(S.wait);
    if (audio) { audio.onended = audio.onerror = null; audio.pause(); }
    utter = null; if (synth()) synth().cancel();
  }
  /* say paragraph S.i, from chunk S.c */
  function say() {
    silence(); const token = ++S.token, p = S.list[S.i]; if (!p) return finish();
    paint(); mark(true); savePos(); /* the bar first: the scroll has to know how tall it is */
    const voice = recVoice(), e = voice && !S.bad[voice + p.hash] && entries(S.page).find(x => x.hash === p.hash && has(x, voice));
    if (e) return record(token, voice, p);
    if (!synth()) return advance(token);
    if (document.hidden && cuts()) { S.auto = true; return; }
    speak(token, p);
  }
  function record(token, voice, p) {
    S.engine = 'rec';
    audio = audio || new Audio();
    const fail = () => { if (token !== S.token) return; S.bad[voice + p.hash] = true; say(); };
    audio.onended = () => advance(token); audio.onerror = fail;
    audio.src = urlFor(voice, p.hash); audio.defaultPlaybackRate = audio.playbackRate = prefs().rate;
    audio.play().catch(err => { if (token !== S.token) return; if (err && err.name === 'NotAllowedError') pause(); else if (!err || err.name !== 'AbortError') fail(); });
  }
  function speak(token, p) {
    S.engine = 'tts';
    const parts = chunks(p.text); S.c = Math.min(S.c, parts.length - 1);
    const u = new SpeechSynthesisUtterance(parts[S.c]), v = deviceVoice();
    if (v) { u.voice = v; u.lang = lang(v); } else u.lang = 'en-GB';
    u.rate = prefs().rate;
    u.onend = () => { if (token !== S.token) return; if (S.c < parts.length - 1) { S.c++; speak(token, p); } else advance(token); };
    u.onerror = e => {
      if (token !== S.token || /canceled|interrupted/.test((e && e.error) || '')) return;
      if (v && !v.localService && !S.localOnly) { S.localOnly = true; say(); } /* a network voice with no connection */
      else { pause(); B.ui.toast('This voice could not speak. Try another.'); }
    };
    utter = u; /* held, so the browser cannot collect it before it ends */
    synth().speak(utter);
  }
  function advance(token) {
    if (token !== S.token || !S.playing) return;
    const head = S.list[S.i] && S.list[S.i].head;
    if (S.i >= S.list.length - 1) return finish();
    S.i++; S.c = 0;
    if (head) S.wait = setTimeout(say, 350); else say();
  }
  function finish() {
    silence(); S.token++; S.playing = false; S.i = 0; S.c = 0; savePos(true); mark(); paint();
  }
  function pause() {
    S.playing = false; S.auto = false; clearTimeout(S.wait);
    if (S.engine === 'rec' && audio) audio.pause(); else { S.token++; silence(); } /* Android ignores speechSynthesis.pause, so stop and say the chunk again */
    paint();
  }
  function resume() {
    S.playing = true; S.auto = false;
    if (S.engine === 'rec' && audio && audio.src && !audio.ended && audio.currentTime > 0 && audio.onended) { audio.playbackRate = prefs().rate; audio.play().catch(() => say()); paint(); } else say();
  }
  const move = d => { S.i = Math.max(0, Math.min(S.list.length - 1, S.i + d)); S.c = 0; if (S.playing) say(); else { S.token++; silence(); S.engine = 'tts'; mark(true); savePos(); paint(); } };
  function close() {
    S.token++; silence(); S.on = S.playing = S.auto = false; mark(); paint();
    if (audio) { audio.removeAttribute('src'); audio.load(); }
  }

  /* ---------- the place ---------- */
  const positions = () => ls.get('listenpos', {}) || {};
  function savePos(done) {
    const all = positions(), p = S.list[S.i];
    delete all[S.page];
    if (!done && p) all[S.page] = { i: S.i, h: p.hash };
    Object.keys(all).slice(0, -40).forEach(k => delete all[k]);
    ls.set('listenpos', all);
  }

  /* ---------- the page on screen ---------- */
  const here = () => { const c = $('#main .listen'); return c ? c.dataset.page : null; };
  const pageBlocks = () => T.blocks($('#main'));
  async function start(fromTop) {
    const page = here(); if (!page) return;
    if (man === undefined) await Promise.race([load(), new Promise(r => setTimeout(r, 1200))]);
    if (here() !== page) return;
    if (!synth() && !man) { B.ui.toast('This browser cannot read aloud.'); return; }
    const found = pageBlocks(); if (!found.length) return;
    const list = found.map(b => ({ text: b.text, head: b.head, hash: T.hash(b.text) }));
    const at = fromTop ? null : positions()[page], same = at ? list.findIndex(p => p.hash === at.h) : -1;
    const h1 = $('#main h1');
    S.token++; silence();
    Object.assign(S, { on: true, playing: true, page, list, title: h1 ? h1.textContent.trim() : 'Learn', i: at ? (same >= 0 ? same : Math.min(at.i || 0, list.length - 1)) : 0, c: 0, localOnly: false, bad: {}, auto: false });
    media(); say();
  }
  /* highlight the paragraph being read; scroll to it only when it is off screen */
  function mark(scroll) {
    $$('#main .reading').forEach(e => e.classList.remove('reading'));
    if (!S.on || here() !== S.page) return;
    const b = pageBlocks()[S.i]; if (!b || b.text !== (S.list[S.i] || {}).text) return;
    b.el.classList.add('reading');
    const fold = b.el.closest('details'); if (fold) fold.open = true;
    if (!scroll) return;
    const r = b.el.getBoundingClientRect(), top = $('#topbar').getBoundingClientRect().bottom + 8, bar = $('.lbar'), floor = (bar ? bar.getBoundingClientRect().top : innerHeight) - 8;
    if (r.top < top || r.bottom > floor) window.scrollBy({ top: r.top - top - 24, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /* ---------- the control at the top of a page, and the bar ---------- */
  function control(page, mins) {
    const going = S.on && S.page === page, at = positions()[page], again = !going && at && at.i > 0;
    const word = going ? (S.playing ? 'Pause' : 'Play') : again ? 'Resume' : 'Listen';
    return html`<button type="button" class="btn sm listen-go" data-act="listen-go">${icon(going && S.playing ? 'pause' : 'listen')}<span>${word}</span><span class="lbl">${mins} MIN</span></button>${again ? html`<button type="button" class="tbtn listen-over" data-act="listen-over">Start over</button>` : ''}`;
  }
  const player = () => {
    const rate = prefs().rate, b = (k, ic, label) => html`<button type="button" class="iconbtn" data-l="${k}" aria-label="${label}">${icon(ic)}</button>`;
    return html`<div class="lbar-in">${b('prev', 'prev', 'Back one paragraph')}${b('play', S.playing ? 'pause' : 'play', S.playing ? 'Pause' : 'Play')}${b('next', 'next', 'Forward one paragraph')}<span class="lbl lcount">${S.i + 1}/${S.list.length}</span><button type="button" class="iconbtn lrate" data-l="speed" aria-label="Speed ${rate}">${rate}×</button>${b('voice', 'voice', 'Voice')}${b('close', 'close', 'Stop listening')}</div>`;
  };
  function paint() {
    let bar = $('.lbar');
    if (S.on) {
      if (!bar) {
        bar = document.createElement('div'); bar.className = 'lbar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Listening');
        bar.addEventListener('click', e => { const t = e.target.closest('[data-l]'); if (t) press(t.dataset.l); });
        document.body.appendChild(bar);
      }
      const k = document.activeElement && bar.contains(document.activeElement) ? document.activeElement.dataset.l : null;
      set(bar, player()); if (k) $('[data-l=' + k + ']', bar).focus({ preventScroll: true });
      document.documentElement.style.setProperty('--player', bar.offsetHeight + 'px');
    } else if (bar) { bar.remove(); document.documentElement.style.removeProperty('--player'); }
    $$('#main .listen').forEach(el => set(el, control(el.dataset.page, el.dataset.min)));
    if (navigator.mediaSession) navigator.mediaSession.playbackState = !S.on ? 'none' : S.playing ? 'playing' : 'paused';
    B.ui.placeToasts();
  }
  function press(k) {
    if (k === 'play') S.playing ? pause() : resume();
    else if (k === 'prev') move(-1);
    else if (k === 'next') move(1);
    else if (k === 'speed') {
      const r = RATES[(RATES.indexOf(prefs().rate) + 1) % RATES.length]; keep({ rate: r });
      if (S.playing && S.engine === 'rec' && audio) { audio.defaultPlaybackRate = audio.playbackRate = r; paint(); } else if (S.playing) say(); else paint();
    } else if (k === 'voice') openVoices();
    else if (k === 'close') close();
  }
  function media() {
    const ms = navigator.mediaSession; if (!ms || !window.MediaMetadata) return;
    ms.metadata = new MediaMetadata({ title: 'Bloom: ' + S.title, artist: 'Bloom' });
    [['play', resume], ['pause', pause], ['previoustrack', () => move(-1)], ['nexttrack', () => move(1)], ['stop', close]].forEach(([k, f]) => { try { ms.setActionHandler(k, () => { if (S.on) f(); }); } catch (e) { /* not supported */ } });
  }

  /* ---------- the voice sheet ---------- */
  let sheet = null;
  function sheetBody(help) {
    const V = voices(), rec = recorded(S.page, S.list), now = recVoice() ? 'rec:' + recVoice() : (deviceVoice() || {}).voiceURI;
    const row = (id, label, name) => html`<button type="button" class="vrow" data-voice="${id}" aria-pressed="${String(now === id)}"><b>${label}</b><span>${name}</span></button>`;
    return html`${help ? html`<p class="small vhelp">${HELP}</p>` : ''}<div class="vlist">${rec.map(v => row('rec:' + v, (NAMES[v] || v.slice(3)) + ' (recorded, British)', 'Plays offline once heard'))}${V.named.map(x => row(x.v.voiceURI, x.label, x.v.name))}</div>
      ${!rec.length && !V.all.length ? html`<p class="small muted">No voices reported by this device yet.</p>` : ''}
      ${V.others.length ? html`<details class="disc sm vfold"><summary><span class="lbl">MORE VOICES</span>${icon('down')}</summary><div class="vmore">${V.others.map(x => row(x.v.voiceURI, x.label, x.v.name))}</div></details>` : ''}`;
  }
  function paintSheet() {
    const fold = $('.vfold', sheet.el), open = fold && fold.open;
    sheet.render(sheetBody(sheet.help));
    if (open && $('.vfold', sheet.el)) $('.vfold', sheet.el).open = true;
  }
  function openVoices() {
    const V = voices(), help = V.all.length > 0 && !V.named.length && !prefs().noted;
    if (help) keep({ noted: true });
    sheet = B.ui.sheet({ title: 'Voice', cls: 'voices', body: sheetBody(help), footer: html`<button class="btn primary" data-close>Done</button>` });
    sheet.help = help;
    sheet.el.addEventListener('click', e => {
      const t = e.target.closest('[data-voice]'); if (!t) return;
      keep({ voice: t.dataset.voice }); S.localOnly = false; S.bad = {}; S.c = 0;
      if (S.playing) say(); else { S.token++; silence(); S.engine = 'tts'; }
      paintSheet();
    });
  }
  const changed = () => { if (sheet && !sheet.closed) paintSheet(); };
  if (synth()) { if (synth().addEventListener) synth().addEventListener('voiceschanged', changed); else synth().onvoiceschanged = changed; synth().getVoices(); }

  /* ---------- Settings: keep the recordings on the phone ---------- */
  const files = () => [...new Set(Object.values(man ? man.pages : {}).flat().flatMap(e => man.voices.filter(v => has(e, v)).map(v => urlFor(v, e.hash))))];
  let busy = '';
  const settingsBody = () => (man && window.caches ? html`<section class="sec"><div class="lbl">LEARN AUDIO</div><p class="small muted">Recorded voices for Learn. Each paragraph is also kept the first time you hear it.</p>
    <div class="stack"><button type="button" class="btn sm" data-act="audio-dl" ${busy ? raw('disabled') : ''}>${icon('download')} ${busy || 'Download all for offline (' + (man.bytes / 1e6).toFixed(1) + ' MB)'}</button><button type="button" class="tbtn" data-act="audio-rm">Remove downloads</button></div></section>` : '');
  function paintSettings() { const el = $('#set-audio'); if (el) set(el, settingsBody()); }
  async function download() {
    if (busy || !man) return;
    const list = files(), cache = await caches.open(AUDIO), want = new Set(list.map(u => new URL(u, location.href).href));
    let done = 0, failed = 0, next = 0;
    busy = 'Downloading'; paintSettings();
    const worker = async () => {
      while (next < list.length) {
        const u = list[next++];
        try { if (!(await cache.match(u))) { const r = await fetch(u); if (!r.ok) throw new Error(); await cache.put(u, r); } } catch (e) { failed++; }
        busy = 'Downloading ' + (++done) + ' of ' + list.length; paintSettings();
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    for (const k of await cache.keys()) if (k.url.endsWith('.ogg') && !want.has(k.url)) await cache.delete(k); /* recordings the text has moved past */
    busy = ''; paintSettings();
    B.ui.toast(failed ? failed + ' recordings did not download. Try again.' : 'Learn audio is ready offline.');
  }
  async function remove() {
    const cache = await caches.open(AUDIO);
    for (const k of await cache.keys()) if (k.url.endsWith('.ogg')) await cache.delete(k);
    B.ui.toast('Downloads removed.');
  }

  B.acts = B.acts || {};
  Object.assign(B.acts, {
    'listen-go': () => { if (S.on && S.page === here()) press('play'); else start(false); },
    'listen-over': () => start(true),
    'audio-dl': download,
    'audio-rm': remove
  });
  /* every render of the main screen: mark the paragraph again, and look for recordings on a Learn page */
  new MutationObserver(() => {
    if ($('#main .listen')) load();
    if (S.on) mark();
  }).observe($('#main'), { childList: true });
  document.addEventListener('visibilitychange', () => {
    if (!S.on) return;
    if (document.hidden) { if (S.playing && S.engine === 'tts' && cuts()) { S.token++; silence(); S.auto = true; } }
    else if (S.auto && S.playing) { S.auto = false; say(); }
  });
  addEventListener('pagehide', () => { if (S.on) { S.token++; silence(); S.playing = false; paint(); } });

  B.listen = {
    /* the Learn view hands over its page; minutes is the read time when the page states one */
    wrap(page, body, minutes) {
      const mins = minutes || Math.max(1, Math.round(T.fromHtml(String(body)).reduce((n, b) => n + b.text.split(' ').length, 0) / 180));
      return html`<div class="listen" data-nospeak data-page="${page}" data-min="${mins}">${control(page, mins)}</div>${body}`;
    },
    section() { load(); return html`<div id="set-audio">${settingsBody()}</div>`; },
    speaking: () => S.on && S.playing,
    audio: () => audio,
    close
  };
})();
