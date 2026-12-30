'use strict';
/* Install button, sound modes, Settings, theme, export and import, offline, service worker. */
module.exports = async L => {
  const fs = require('fs'), path = require('path');
  const { check, assert, eq, has, app, bean, brew, all, text, count, settle, go, reload, ready } = L;
  const seeded = { beans: [bean({ id: 'A', name: 'Alpha' })], brews: [brew('A', { id: 'a1', comment: 'hello, "world"' })] };

  const fire = page => page.evaluate(() => { window.__p = 0; const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => window.__p++; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
  await check('install: no top bar button; a one-time hint, then the Settings row shows Chrome menu steps', async () => {
    const { page } = await app(); eq(await count(page, '.instbtn'), 0); has(await page.locator('#toasts').textContent(), 'Install Bloom from Settings');
    await reload(page); eq(await page.locator('#toasts').textContent(), '', 'hint shown twice');
    await go(page, '#/settings'); eq(await count(page, '.instrow'), 1); await page.click('.instrow'); has(await text(page, '.sheet'), 'Add to Home screen');
  });
  await check('install: saved prompt is used once; appinstalled hides the row', async () => {
    const { page } = await app({ hash: '#/settings' }); await fire(page);
    await page.click('.instrow'); await settle(page); eq([await page.evaluate(() => window.__p), await count(page, '.sheet')], [1, 0]);
    await page.click('.instrow'); await settle(page); eq([await page.evaluate(() => window.__p), await count(page, '.sheet')], [1, 1]); await L.back(page);
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled'))); await settle(page); eq(await count(page, '.instrow'), 0);
  });
  await check('install: hidden in standalone display mode', async () => {
    const { page } = await app({ init: () => { const m = window.matchMedia.bind(window); window.matchMedia = q => (q.includes('standalone') ? { matches: true, addEventListener() {}, removeEventListener() {} } : m(q)); } });
    eq(await page.locator('#toasts').textContent(), ''); await go(page, '#/settings'); eq(await count(page, '.instrow'), 0);
  });

  await check('sound: full, simple and off modes', async () => {
    const { page } = await app({ seed: seeded });
    const spy = () => page.evaluate(() => { window.__s = []; Bloom.sound.onPlay = n => window.__s.push(n); });
    const heard = () => page.evaluate(() => window.__s.splice(0));
    await spy(); await page.click('[data-act=vol-set][data-v="350"]'); assert((await heard()).includes('step'), 'no step in full');
    await page.click('[data-act=brewing-now]'); await settle(page); assert((await heard()).includes('pour'), 'no pour in full');
    await page.click('[data-act=pend-discard]'); await settle(page, 600); assert((await heard()).includes('delete'));
    await page.evaluate(() => Bloom.sound.setMode('simple')); await page.click('[data-act=brewing-now]'); await settle(page); eq((await heard()).includes('pour'), false, 'pour in simple');
    await page.evaluate(() => Bloom.sound.setMode('off')); await page.click('#gear'); await settle(page); eq(await heard(), []);
    await reload(page); eq(await page.evaluate(() => Bloom.sound.mode()), 'off', 'mode not kept');
  });
  await check('sound lab: every listed sound renders audibly', async () => {
    const { page } = await app();
    const bad = await page.evaluate(async () => { const out = []; for (const s of Bloom.sound.list.filter(x => x.id !== 'scape')) { const d = await Bloom.sound.render(s.id, 4, 3); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); if (!(m > 0.001 && m <= 1)) out.push([s.id, m]); } return out; });
    eq(bad, []);
  });

  await check('settings: top group order and MORE collapsed, stays open across re-render', async () => {
    const { page } = await app({ hash: '#/settings' });
    const order = await page.evaluate(() => [...document.querySelector('#main').children].map(e => e.id || e.className).filter(Boolean));
    const at = k => order.findIndex(x => x.includes(k)); assert(at('sync-sec') < at('instrow') && at('instrow') < at('set-look') && at('set-look') < at('set-sound') && at('set-sound') < at('set-method') && at('set-method') < at('more-d'), order.join(','));
    eq(await page.getAttribute('#more-d', 'open'), null);
    await page.click('#more-d > summary'); await page.click('[data-act=set-mode]'); await settle(page); assert((await page.getAttribute('#more-d', 'open')) !== null, 'collapsed after re-render');
    has(await text(page, '#more-d'), 'DANGER ZONE');
  });
  await check('theme choice applies and persists', async () => {
    const { page } = await app({ hash: '#/settings' }); await page.click('[data-act=theme][data-v=dark]'); await reload(page); eq(await page.getAttribute('html', 'data-theme'), 'dark');
  });
  await check('erase everything needs two confirmations', async () => {
    const { page } = await app({ seed: seeded, hash: '#/settings' }); await page.click('#more-d > summary'); await page.click('[data-act=erase]'); await page.click('.sheet [data-ok]'); await settle(page);
    has(await text(page, '.sheet'), 'Really erase'); await page.click('.sheet [data-ok]'); await settle(page, 1500); await ready(page); eq((await all(page, 'beans')).length, 0);
  });

  const exportFile = async (page, v) => { await go(page, '#/settings'); if ((await page.getAttribute('#more-d', 'open')) === null) await page.click('#more-d > summary'); const [dl] = await Promise.all([page.waitForEvent('download'), page.click(v === 'csv' ? '[data-act=export-csv]' : '[data-act=export][data-v=' + v + ']')]); return fs.readFileSync(await dl.path(), 'utf8'); };
  const importFile = async (page, body) => { await go(page, '#/settings'); await page.setInputFiles('#import-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) }); await settle(page, 1200); };
  let file;
  await check('export with photos, import into a clean profile: bags, cups, photos', async () => {
    const a = await app({ seed: seeded });
    await a.page.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 100; c.getContext('2d').fillRect(0, 0, 40, 40); const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      await Bloom.app.saveBean(Bloom.app.state.beans[0], [await Bloom.db.makePhoto(blob, 'A')], []); Bloom.db.settings.set({ volumeMode: 'cup' }); });
    file = await exportFile(a.page, 'photos'); const j = JSON.parse(file); eq([j.app, j.beans.length, j.brews.length, j.photos.length], ['bloom', 1, 1, 1]);
    const b = await app(); await importFile(b.page, file);
    eq([(await all(b.page, 'beans')).length, (await all(b.page, 'brews')).length, (await all(b.page, 'photos')).length, (await all(b.page, 'beans'))[0].photoIds.length], [1, 1, 1, 1]);
    await importFile(b.page, file); eq((await all(b.page, 'brews')).length, 1, 're-import duplicated');
  });
  await check('import restores the settings that the export carries', async () => {
    const b = await app(); await importFile(b.page, file); eq(await b.page.evaluate(() => Bloom.db.settings.get().volumeMode), 'cup');
  });
  await check('import rejects a foreign file', async () => { const b = await app(); await importFile(b.page, '{"a":1}'); has(await b.page.locator('#toasts').textContent(), 'does not look like a Bloom export'); });
  await check('CSV export quotes commas and quotes', async () => { const a = await app({ seed: seeded }); const csv = await exportFile(a.page, 'csv'); has(csv, 'date,bag,roaster'); has(csv, '"hello, ""world"""'); });

  const sw = fs.readFileSync(path.join(L.ROOT, 'sw.js'), 'utf8');
  const shell = /const SHELL = '([^']+)'/.exec(sw)[1], files = /const FILES = \[([\s\S]*?)\];/.exec(sw)[1].match(/'[^']+'/g).map(s => s.slice(1, -1));
  await check('cache name carries the app prefix and matches CLAUDE.md', async () => { assert(shell.startsWith('bloom-shell-')); has(fs.readFileSync(path.join(L.ROOT, 'CLAUDE.md'), 'utf8'), shell); });
  await check('every precached file exists', async () => eq(files.filter(f => f !== './' && !fs.existsSync(path.join(L.ROOT, f))), []));
  await check('every file referenced by index.html, CSS and manifest is precached', async () => {
    const refs = new Set(), add = (s, base = '') => { if (!/^(https?:|data:|#|\.\/#)/.test(s) && s !== './') refs.add(path.posix.normalize(path.posix.join(base, s))); };
    for (const m of fs.readFileSync(path.join(L.ROOT, 'index.html'), 'utf8').matchAll(/(?:src|href)="([^"]+)"/g)) add(m[1]);
    for (const f of ['app.css', 'globe.css']) for (const m of fs.readFileSync(path.join(L.ROOT, 'css', f), 'utf8').matchAll(/url\("?([^")]+)"?\)/g)) add(m[1], 'css');
    for (const i of JSON.parse(fs.readFileSync(path.join(L.ROOT, 'manifest.webmanifest'), 'utf8')).icons) add(i.src);
    eq([...refs].filter(r => !files.includes(r)), []);
  });
  await check('manifest id and scope are not the origin root', async () => { const m = JSON.parse(fs.readFileSync(path.join(L.ROOT, 'manifest.webmanifest'), 'utf8')); eq([m.id, m.scope, m.start_url], ['/Bloom/', './', './']); });
  await check('offline reload works from the service worker, fonts included', async () => {
    const a = await app({ sw: true, seed: seeded }), { page } = a;
    await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller);
    await a.ctx.setOffline(true); await page.reload(); await ready(page); has(await text(page, '#b-cart'), 'Alpha');
    eq(await page.evaluate(async () => { await document.fonts.load('700 40px Doto'); return document.fonts.check('700 40px Doto'); }), true);
    for (const h of ['#/learn', '#/insights', '#/shelf']) await go(page, h);
    eq(a.errors, []);
  });
  await check('manifest is still served offline', async () => {
    const a = await app({ sw: true }); await a.page.evaluate(() => navigator.serviceWorker.ready); await a.page.waitForFunction(() => navigator.serviceWorker.controller);
    await a.ctx.setOffline(true); eq(await a.page.evaluate(() => fetch('manifest.webmanifest').then(r => r.status).catch(() => 'network error')), 200);
  });
  await check('source check: activate filters by the app prefix, no global caches.match', async () => {
    assert(/k\.startsWith\('bloom-shell-'\) && k !== SHELL/.test(sw) && !/caches\.match\(/.test(sw), 'activate filter or global caches.match');
  });
};
