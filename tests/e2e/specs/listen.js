'use strict';
/* Listen (Learn only): speech text, device voices, the player, the place, recorded voices, the service worker and the TTS scripts.
   speechSynthesis is replaced by a fake that records utterances; recordings are tiny tones generated into a temp folder at run time. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

/* voices: [name, lang, localService]. __tts.auto ends each utterance by itself after 20 ms */
const fake = voices => `(() => {
  const T = window.__tts = { log: [], said: [], auto: false, cur: null, cancels: 0, voices: ${JSON.stringify(voices)}.map(([name, lang, local]) => ({ name, lang, localService: local, voiceURI: name, default: false })) };
  class U { constructor(t) { this.text = t; this.rate = 1; this.voice = null; this.lang = ''; } }
  const target = new EventTarget();
  const synth = { speaking: false, pending: false, paused: false, onvoiceschanged: null,
    getVoices: () => T.voices,
    speak(u) { T.cur = u; synth.speaking = true; T.log.push(u); T.said.push({ text: u.text, rate: u.rate, voice: u.voice ? u.voice.name : null }); if (T.auto) setTimeout(() => T.end(), 20); },
    cancel() { T.cancels++; T.cur = null; synth.speaking = false; }, pause() {}, resume() {},
    addEventListener: (k, f) => target.addEventListener(k, f), removeEventListener: (k, f) => target.removeEventListener(k, f) };
  T.end = () => { const u = T.cur; if (!u) return false; T.cur = null; synth.speaking = false; if (u.onend) u.onend({}); return true; };
  T.changed = () => { target.dispatchEvent(new Event('voiceschanged')); if (synth.onvoiceschanged) synth.onvoiceschanged(); };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  window.SpeechSynthesisUtterance = U;
})();`;
const VOICES = [['Fred US', 'en-US', true], ['Karen', 'en-AU', true], ['Daniel', 'en-GB', true], ['Moira', 'en-IE', true], ['Google UK English Female', 'en-GB', false], ['Amelie', 'fr-FR', true]];
const READ = '#/learn/a/the-bloom';

module.exports = async L => {
  const { check, assert, eq, has, lacks, app, text, count, settle, go, reload } = L;
  const open = (o = {}) => app(Object.assign({ init: fake(o.voices || VOICES), noAudio: true }, o));
  const last = page => page.evaluate(() => __tts.said[__tts.said.length - 1]);
  const said = page => page.evaluate(() => __tts.said.map(s => s.text));
  const end = async page => { await page.evaluate(() => __tts.end()); await page.waitForTimeout(450); };
  const reading = page => page.evaluate(() => { const e = document.querySelector('#main .reading'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; });
  const bar = (page, k) => page.click('.lbar [data-l=' + k + ']').then(() => settle(page, 150));
  const ls = (page, k) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
  const start = async page => { await page.click('.listen-go'); await page.waitForFunction(() => __tts.said.length > 0); };

  /* ---------- speech text ---------- */
  const a = await open();
  await check('speech text: ratios, temperatures, weights, ranges, times, multiples, markup', async () => {
    const cases = [['1:16.7', 'one to sixteen point seven'], ['a ratio of 1:16 suits', 'a ratio of one to sixteen suits'], ['at 96 °C.', 'at 96 degrees.'], ['94–96 °C', '94 to 96 degrees'], ['18 g of coffee', '18 grams of coffee'], ['1 g', '1 gram'], ['40–60 g', '40 to 60 grams'],
      ['300 ml', '300 millilitres'], ['3 x the dose', '3 times the dose'], ['3x the dose', '3 times the dose'], ['2.5 × more', '2.5 times more'], ['2:30 to 3:30', 'two thirty to three thirty'], ['2:30–3:30', 'two thirty to three thirty'], ['done at 3:15', 'done at three fifteen'], ['3:05', 'three oh five'], ['4:00', 'four minutes'],
      ['1,800–2,300 m', '1,800 to 2,300 metres'], ['Oct–Jan', 'October to January'], ['**1.15–1.45%** TDS', '1.15 to 1.45 percent TDS'], ['wait 45 s, the 1970s', 'wait 45 seconds, the 1970s'], ['medium-fine', 'medium-fine']];
    const got = await a.page.evaluate(c => c.map(x => Bloom.speechText.clean(x[0])), cases);
    cases.forEach((c, i) => eq(got[i], c[1], c[0]));
  });
  await check('speech hash is a short sha1, the same in the page and in node', async () => {
    const t = 'Bloom at 94 degrees, café.';
    eq(await a.page.evaluate(t => Bloom.speechText.hash(t), t), crypto.createHash('sha1').update(t).digest('hex').slice(0, 12));
  });

  /* ---------- where it appears ---------- */
  await check('Listen is on a read, the guides, an origin page and the Natural process page', async () => {
    for (const h of [READ, '#/learn/a/specialty-mass', '#/learn/p/Natural', '#/learn/o/Ethiopia', '#/learn/processes', '#/learn/varieties', '#/learn/glossary', '#/learn/origins']) {
      await go(a.page, h); eq(await count(a.page, '#main .listen-go'), 1, h); has(await text(a.page, '.listen'), 'MIN', h);
      const b = await a.page.locator('.listen-go').boundingBox(); assert(b.height >= 44, 'target ' + b.height);
    }
  });
  await check('and nowhere else', async () => {
    for (const h of ['#/', '#/journal', '#/shelf', '#/insights', '#/learn', '#/settings']) { await go(a.page, h); eq(await count(a.page, '.listen-go'), 0, h); eq(await count(a.page, '.lbar'), 0, h); }
  });
  await check('no manifest: nothing about recordings shows', async () => {
    await go(a.page, '#/settings'); await a.page.evaluate(() => { document.querySelector('#more-d').open = true; }); await settle(a.page);
    lacks(await text(a.page), 'Learn audio'); lacks(await text(a.page), 'LEARN AUDIO');
  });

  /* ---------- the player ---------- */
  await check('plays paragraph by paragraph with a highlight, in short chunks, Irish voice first', async () => {
    await go(a.page, READ); await start(a.page);
    const title = await text(a.page, '.read h1'), s = await last(a.page);
    eq(s.text, title + '.'); eq(s.voice, 'Moira'); eq(await reading(a.page), title); eq(await count(a.page, '.lbar'), 1);
    await end(a.page); const p2 = await reading(a.page); assert(p2 && p2 !== title, 'highlight did not move'); eq(await count(a.page, '#main .reading'), 1);
    for (let i = 0; i < 6; i++) await end(a.page);
    assert((await said(a.page)).every(t => t.length <= 220), 'a chunk is too long');
    lacks((await said(a.page)).join(' '), 'MIN READ');
  });
  await check('the bar sits above the tab bar, has 44 px targets and the page makes room', async () => {
    const r = await a.page.evaluate(() => { const b = document.querySelector('.lbar').getBoundingClientRect(), t = document.querySelector('.tabbar').getBoundingClientRect();
      return { gap: t.top - b.bottom, min: Math.min(...[...document.querySelectorAll('.lbar button')].map(x => Math.min(x.offsetWidth, x.offsetHeight))), pad: parseFloat(getComputedStyle(document.querySelector('#app')).paddingBottom), h: b.height }; });
    assert(Math.abs(r.gap) <= 1, 'gap ' + r.gap); assert(r.min >= 44, 'target ' + r.min); assert(r.pad >= r.h - 1, 'padding ' + r.pad);
  });
  await check('pause, play, back and forward move through the queue', async () => {
    await bar(a.page, 'play'); eq(await a.page.getAttribute('.lbar [data-l=play]', 'aria-label'), 'Play'); eq(await a.page.evaluate(() => __tts.cur), null);
    const at = await reading(a.page); await bar(a.page, 'play'); eq(await a.page.getAttribute('.lbar [data-l=play]', 'aria-label'), 'Pause'); eq(await reading(a.page), at);
    await bar(a.page, 'next'); const nx = await reading(a.page); assert(nx !== at, 'forward'); await bar(a.page, 'prev'); eq(await reading(a.page), at, 'back');
  });
  await check('keeps playing on other tabs, ducks tap sounds, stops on close', async () => {
    await go(a.page, '#/shelf'); eq(await count(a.page, '.lbar'), 1); eq(await a.page.evaluate(() => Bloom.listen.speaking()), true);
    await a.page.evaluate(() => { window.__plays = []; Bloom.sound.onPlay = n => __plays.push(n); });
    await a.page.click('.tab[data-tab=journal]'); await settle(a.page, 150); eq(await a.page.evaluate(() => __plays), []);
    const n = (await said(a.page)).length; await end(a.page); assert((await said(a.page)).length > n, 'stopped after navigation');
    await go(a.page, READ); assert(await reading(a.page), 'highlight back');
    await bar(a.page, 'close'); eq(await count(a.page, '.lbar'), 0); eq(await count(a.page, '.reading'), 0); eq(await a.page.evaluate(() => [__tts.cur, Bloom.listen.speaking()]), [null, false]);
    await a.page.click('.tab[data-tab=shelf]'); await settle(a.page, 150); eq(await a.page.evaluate(() => __plays), ['tap']);
  });
  await check('the place is saved per page and Resume is offered; Start over begins again', async () => {
    await go(a.page, '#/learn/p/Natural'); await a.page.click('.listen-go'); await settle(a.page); await bar(a.page, 'next'); await bar(a.page, 'next');
    const at = await reading(a.page); eq((await ls(a.page, 'bloom:listenpos'))['p/Natural'].i, 2);
    await bar(a.page, 'close'); await reload(a.page); has(await text(a.page, '.listen'), 'Resume');
    await a.page.click('.listen-go'); await settle(a.page); eq(await reading(a.page), at);
    await bar(a.page, 'close'); await a.page.click('.listen-over'); await settle(a.page); eq(await reading(a.page), 'Natural');
    await bar(a.page, 'close');
  });
  await check('speed cycles 0.8, 1, 1.1, 1.25 and persists', async () => {
    await go(a.page, READ); await a.page.click('.listen-go'); await settle(a.page);
    const seen = []; for (let i = 0; i < 4; i++) { await bar(a.page, 'speed'); seen.push((await last(a.page)).rate); }
    eq(seen, [1.1, 1.25, 0.8, 1]); await bar(a.page, 'speed'); eq((await ls(a.page, 'bloom:listen')).rate, 1.1);
    await bar(a.page, 'close'); await reload(a.page); await start(a.page); eq((await last(a.page)).rate, 1.1); has(await text(a.page, '.lbar'), '1.1'); await bar(a.page, 'close');
  });
  await check('voice sheet: Irish, British, Australian first, others behind More voices; the choice persists', async () => {
    await start(a.page); await bar(a.page, 'voice');
    const top = await a.page.locator('.sheet.voices .vlist > [data-voice]').allInnerTexts();
    eq(top.map(t => t.split('\n')[0]), ['Irish', 'British', 'British', 'Australian']); has(top[1], 'Google UK English Female'); lacks(await text(a.page, '.sheet.voices'), 'Fred US'); lacks(await text(a.page, '.sheet.voices'), 'Voice data');
    await a.page.click('.sheet.voices summary'); has(await text(a.page, '.sheet.voices'), 'Fred US'); lacks(await text(a.page, '.sheet.voices'), 'Amelie');
    await a.page.click('.sheet.voices [data-voice="Karen"]'); await settle(a.page); eq((await last(a.page)).voice, 'Karen'); eq((await ls(a.page, 'bloom:listen')).voice, 'Karen');
    await a.page.click('.sheet.voices footer [data-close]'); await settle(a.page); await bar(a.page, 'close'); await reload(a.page); await start(a.page); eq((await last(a.page)).voice, 'Karen'); await bar(a.page, 'close');
  });
  await check('without those three locales the sheet says once how to add them', async () => {
    const b = await open({ voices: [['Fred US', 'en-US', true]], hash: READ }); await start(b.page); eq((await last(b.page)).voice, 'Fred US');
    await bar(b.page, 'voice'); has(await text(b.page, '.sheet.voices'), 'Add Irish, British or Australian English in Android Settings > Google speech services > Install voice data.');
    await b.page.click('.sheet.voices footer [data-close]'); await settle(b.page); await bar(b.page, 'voice'); lacks(await text(b.page, '.sheet.voices'), 'Install voice data');
  });
  await check('voices that arrive late are picked up (voiceschanged)', async () => {
    const b = await open({ voices: [], hash: READ }); await start(b.page); await bar(b.page, 'voice');
    await b.page.evaluate(() => { __tts.voices = [{ name: 'Moira', lang: 'en_IE', voiceURI: 'Moira', localService: true }]; __tts.changed(); }); await settle(b.page);
    has(await text(b.page, '.sheet.voices'), 'Moira');
  });
  await check('on a phone, hiding the app pauses device speech and returning resumes it', async () => {
    const b = await open({ hash: READ }); await start(b.page);
    await b.page.evaluate(() => { Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Linux; Android 14)', configurable: true }); window.__hid = true; Object.defineProperty(document, 'hidden', { get: () => window.__hid, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    eq(await b.page.evaluate(() => __tts.cur), null);
    await b.page.evaluate(() => { window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); }); await settle(b.page);
    assert(await b.page.evaluate(() => !!__tts.cur), 'did not resume');
  });
  await check('no console errors while listening', async () => eq(a.errors, []));

  /* ---------- recorded voices ---------- */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bloom-listen-'));
  const tone = path.join(tmp, 'tone.ogg');
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=0.4', '-c:a', 'libopus', '-b:a', '32k', tone]);
  const hashes = async page => page.evaluate(() => Bloom.speechText.blocks(document.querySelector('#main')).map(b => Bloom.speechText.hash(b.text)));
  await check('recorded voice is offered first and plays the matching hash; a changed paragraph uses the device voice', async () => {
    const b = await open(); await go(b.page, READ); const hs = await hashes(b.page), asked = [];
    const pages = { 'a/the-bloom': hs.map((h, i) => ({ hash: i === 2 ? 'aaaaaaaaaaaa' : h, text: 't', dur: 0.4, v: ['bf_emma', 'bm_george'] })) };
    await b.page.route('**/audio/**', r => { const u = r.request().url(); if (u.endsWith('manifest.json')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ voices: ['bf_emma', 'bm_george'], bytes: 2400000, pages }) });
      asked.push(u.split('/audio/')[1]); return r.fulfill({ contentType: 'audio/ogg', body: fs.readFileSync(tone) }); });
    await reload(b.page); await b.page.click('.listen-go');
    await b.page.waitForFunction(() => Bloom.listen.audio() && Bloom.listen.audio().src.includes('/audio/bf_emma/'));
    eq(await b.page.evaluate(() => Bloom.listen.audio().src.split('/audio/')[1]), 'bf_emma/' + hs[0] + '.ogg'); eq(await b.page.evaluate(() => __tts.said.length), 0);
    await b.page.waitForFunction(h => Bloom.listen.audio().src.includes(h), hs[1]);
    await b.page.waitForFunction(() => __tts.said.length > 0, null, { timeout: 8000 });
    await b.page.evaluate(() => __tts.end()); await b.page.waitForFunction(h => Bloom.listen.audio().src.includes(h), hs[3], { timeout: 8000 });
    assert(!asked.includes('bf_emma/' + hs[2] + '.ogg'), 'asked for a stale recording');
    await bar(b.page, 'speed'); eq(await b.page.evaluate(() => Bloom.listen.audio().playbackRate), 1.1);
    await bar(b.page, 'voice'); const top = await b.page.locator('.sheet.voices .vlist > [data-voice]').allInnerTexts();
    has(top[0], 'Emma (recorded, British)'); has(top[1], 'George (recorded, British)');
    await b.page.click('.sheet.voices [data-voice="rec:bm_george"]'); await settle(b.page); await b.page.waitForFunction(() => Bloom.listen.audio().src.includes('/audio/bm_george/'));
    await b.page.click('.sheet.voices footer [data-close]'); await settle(b.page); await bar(b.page, 'close');
    await go(b.page, '#/settings'); await b.page.evaluate(() => { document.querySelector('#more-d').open = true; }); await settle(b.page);
    has(await text(b.page, '#set-audio'), 'Download all for offline (2.4 MB)'); has(await text(b.page, '#set-audio'), 'Remove downloads');
    await b.page.click('[data-act=audio-dl]'); await L.until(b.page, async () => { const c = await caches.open('bloom-audio-v1'); return (await c.keys()).filter(k => k.url.endsWith('.ogg')).length > 3; });
    await b.page.click('[data-act=audio-rm]'); await L.until(b.page, async () => (await (await caches.open('bloom-audio-v1')).keys()).filter(k => k.url.endsWith('.ogg')).length === 0);
    eq(b.errors, []);
  });
  await check('service worker: audio is cache-first from bloom-audio-v1 and a shell update keeps it', async () => {
    const b = await app({ sw: true }); const p = b.page;
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller);
    await p.evaluate(async () => { await (await caches.open('bloom-audio-v1')).put('audio/bf_emma/0123456789ab.ogg', new Response('cached-audio')); await caches.open('bloom-shell-v1'); });
    eq(await p.evaluate(async () => (await fetch('audio/bf_emma/0123456789ab.ogg')).text()), 'cached-audio');
    await p.evaluate(async () => { await (await navigator.serviceWorker.ready).unregister(); }); await p.reload(); await L.ready(p);
    await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });
    await L.until(p, async () => !(await caches.keys()).includes('bloom-shell-v1'));
    const keys = await p.evaluate(() => caches.keys()); assert(keys.includes('bloom-audio-v1'), keys.join()); assert(keys.includes('bloom-shell-v24'), keys.join());
    /* a real recording plays through the worker, although the audio element asks for a range */
    await p.evaluate(async b64 => (await caches.open('bloom-audio-v1')).put('audio/bf_emma/ffffffffffff.ogg', new Response(Uint8Array.from(atob(b64), c => c.charCodeAt(0)), { headers: { 'content-type': 'audio/ogg' } })), fs.readFileSync(tone).toString('base64'));
    await p.mouse.click(5, 300);
    eq(await p.evaluate(() => new Promise(res => { const x = new Audio('audio/bf_emma/ffffffffffff.ogg'); x.onended = () => res('ended'); x.onerror = () => res('error'); x.play().catch(e => res(e.name)); })), 'ended');
    const shell = await p.evaluate(async () => (await (await caches.open('bloom-shell-v24')).keys()).map(r => r.url));
    assert(shell.some(u => u.endsWith('js/listen.js')) && shell.some(u => u.endsWith('js/speech-text.js')), 'new files not precached'); assert(!shell.some(u => u.includes('/audio/')), 'audio precached');
  });

  /* ---------- the recording scripts ---------- */
  await check('extract.mjs writes the same paragraphs the app speaks', async () => {
    const out = path.join(tmp, 'audio'), r = spawnSync('node', [path.join(L.ROOT, 'scripts/tts/extract.mjs'), '--out', out], { encoding: 'utf8' });
    assert(r.status === 0, r.stderr); const src = JSON.parse(fs.readFileSync(path.join(out, 'manifest.src.json')));
    const b = await open();
    for (const [id, h] of [['a/the-bloom', READ], ['a/specialty-mass', '#/learn/a/specialty-mass'], ['p/Natural', '#/learn/p/Natural'], ['o/Ethiopia', '#/learn/o/Ethiopia'], ['processes', '#/learn/processes'], ['varieties', '#/learn/varieties'], ['glossary', '#/learn/glossary'], ['origins', '#/learn/origins']]) {
      await go(b.page, h); const live = await b.page.evaluate(() => Bloom.speechText.blocks(document.querySelector('#main')).map(x => ({ hash: Bloom.speechText.hash(x.text), text: x.text })));
      eq(src.pages[id], live, id);
    }
    assert(Object.keys(src.pages).length > 40, 'pages ' + Object.keys(src.pages).length);
  });
  await check('render.py --fake: encodes, skips what exists, moves orphans to _obsolete, survives a failure', async () => {
    const out = path.join(tmp, 'fake'), src = path.join(tmp, 'src.json'), py = path.join(L.ROOT, 'scripts/tts/render.py');
    const P = t => ({ hash: crypto.createHash('sha1').update(t).digest('hex').slice(0, 12), text: t });
    const run = (list, extra = []) => { fs.writeFileSync(src, JSON.stringify({ pages: { 'a/x': list } })); const r = spawnSync('python3', [py, '--fake', '--manifest', src, '--out', out, ...extra], { encoding: 'utf8' }); assert(r.status === 0, r.stderr + r.stdout); return r.stdout; };
    const one = P('One.'), two = P('Two, a little longer.'), bad = P('FAIL-FAKE this one.');
    run([one, two, bad]); let m = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json')));
    eq(m.voices, ['bf_emma', 'bm_george']); eq(m.pages['a/x'].map(x => x.hash), [one.hash, two.hash]); assert(m.pages['a/x'][0].dur > 0 && m.bytes > 0);
    eq(fs.readFileSync(path.join(out, 'bm_george', one.hash + '.ogg')).subarray(0, 4).toString(), 'OggS');
    has(run([one]), '0 rendered');
    /* out of time: stop cleanly, list what exists, finish on the next run */
    has(run([one, P('Three.')], ['--budget-min', '0.000001']), '2 left for the next run'); eq(JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'))).pages['a/x'].map(x => x.hash), [one.hash]);
    assert(!fs.existsSync(path.join(out, 'bf_emma', two.hash + '.ogg')) && fs.existsSync(path.join(out, '_obsolete/bf_emma', two.hash + '.ogg')), 'orphan not moved');
    m = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'))); eq(m.pages['a/x'].map(x => x.hash), [one.hash]);
  });
  await check('the workflow runs only by hand and has a time limit', async () => {
    const y = fs.readFileSync(path.join(L.ROOT, '.github/workflows/tts.yml'), 'utf8');
    has(y, 'workflow_dispatch'); has(y, 'timeout-minutes: 45'); assert(!/^\s*(push|schedule|pull_request):/m.test(y), 'extra trigger');
  });
  fs.rmSync(tmp, { recursive: true, force: true });
};
