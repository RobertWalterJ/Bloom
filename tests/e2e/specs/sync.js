'use strict';
/* Sync against a local worker: claim, two devices, tombstones, blends, photos, wipe recovery, restore, 409, link route. */
module.exports = async L => {
  const { check, assert, eq, has, app, bean, brew, seed, all, text, count, settle, go, ready, until } = L;
  const URL_ = 'http://localhost:' + L.SYNC_PORT;
  const sync = page => page.evaluate(() => Bloom.sync.syncNow()).then(() => settle(page));
  const names = async p => (await all(p, 'beans')).map(b => b.name).sort();
  let A, B, link;

  await check('device A connects, claims and uploads bags, cups and a photo', async () => {
    A = await app({ seed: { beans: [bean({ id: 'b1', name: 'One' }), bean({ id: 'b2', name: 'Blend', blend: true, country: 'Ethiopia + Honduras', components: [{ country: 'Ethiopia' }, { country: 'Honduras' }] })], brews: [brew('b1', { id: 'w1' })] } });
    await A.page.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); x.fillRect(0, 0, 90, 90); const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const p = await Bloom.db.makePhoto(blob, 'b1'), b = Bloom.app.state.beans.find(y => y.id === 'b1'); await Bloom.app.saveBean(b, [p], []); });
    await go(A.page, '#/settings'); await L.unfold(A.page); await A.page.fill('#sync-url', URL_); await A.page.click('#sync-connect');
    await A.page.locator('#sync-status').waitFor(); await settle(A.page, 800);
    has(await text(A.page, '#sync-status'), 'SYNCED'); eq((await A.page.evaluate(() => Bloom.db.outboxAll())).length, 0);
  });
  await check('link sheet shows a QR code', async () => { await L.unfold(A.page); await A.page.click('[data-act=sync-link]'); eq(await count(A.page, '.sheet svg.qr'), 1); link = await A.page.evaluate(() => Bloom.sync.linkUrl()); await L.back(A.page); has(link, '#/link?u='); });
  await check('link route: confirm, key stripped from the address bar, notebook pulled, server settings win', async () => {
    await A.page.evaluate(() => Bloom.db.settings.set({ defaultGrinder: 'Comandante C40' })); await sync(A.page);
    B = await app(); await B.page.waitForTimeout(20); await B.page.evaluate(() => Bloom.db.settings.set({ defaultGrinder: 'Baratza Encore' }));
    await B.page.goto(link); await ready(B.page); await B.page.locator('.sheet [data-ok]').waitFor();
    eq(await B.page.evaluate(() => location.hash), '#/'); await B.page.click('.sheet [data-ok]'); await B.page.waitForFunction(() => Bloom.sync.config() && Bloom.sync.config().lastSyncAt); await settle(B.page, 600);
    eq(await names(B.page), ['Blend', 'One']); eq((await all(B.page, 'brews')).length, 1);
  });
  await check('a device that changed settings before linking takes the server settings', async () => eq(await B.page.evaluate(() => Bloom.db.settings.get().defaultGrinder), 'Comandante C40'));
  await check('blend and pulled photo (lazy) arrive intact', async () => {
    eq((await all(B.page, 'beans')).find(b => b.id === 'b2').components.map(c => c.country), ['Ethiopia', 'Honduras']);
    await go(B.page, '#/bean/b1'); await B.page.locator('.gph.has-photo').waitFor();
    eq(await B.page.evaluate(async () => { const [p] = await Bloom.db.all('photos'); return [!!p.blob, !!p.thumb, !!p.dither]; }), [true, true, true]);
  });
  await check('puts propagate both ways without reload', async () => {
    await B.page.evaluate(() => Bloom.app.saveBean(Object.assign({}, Bloom.app.state.beans.find(b => b.id === 'b1'), { name: 'Renamed on B' }), [], [])); await sync(B.page);
    await go(A.page, '#/shelf'); await sync(A.page); assert((await names(A.page)).includes('Renamed on B')); assert(await A.page.evaluate(() => Bloom.app.state.beans.some(b => b.name === 'Renamed on B')), 'screen state not refreshed');
  });
  await check('deletes propagate (tombstones) and Undo restores on the other device', async () => {
    await A.page.evaluate(async () => { window.__snap = await Bloom.app.removeBrew('w1'); }); await sync(A.page); await sync(B.page); eq((await all(B.page, 'brews')).length, 0);
    await A.page.evaluate(() => Bloom.app.restoreBrew(window.__snap)); await sync(A.page); await sync(B.page); eq((await all(B.page, 'brews')).length, 1);
  });
  await check('sample data never syncs', async () => {
    await A.page.evaluate(async () => { const s = Bloom.db.sample(); await Bloom.db.putMany('beans', s.beans); await Bloom.db.putMany('brews', s.brews); }); await sync(A.page); await sync(B.page);
    eq((await all(B.page, 'beans')).length, 2);
    await A.page.evaluate(async () => { for (const s of ['beans', 'brews']) for (const r of await Bloom.db.all(s)) if (r.sample) await Bloom.db.del(s, r.id); }); eq((await A.page.evaluate(() => Bloom.db.outboxAll())).filter(e => e.deleted).length, 0);
  });
  await check('theme stays per device', async () => { await A.page.evaluate(() => Bloom.db.ls.set('theme', 'dark')); await sync(A.page); await sync(B.page); eq(await B.page.evaluate(() => Bloom.db.ls.get('theme', 'auto')), 'auto'); });
  await check('wipe recovery: IndexedDB cleared, localStorage kept, everything re-pulls by itself', async () => {
    await B.page.goto(L.BASE + 'manifest.webmanifest');
    await B.page.evaluate(() => new Promise(r => { const q = indexedDB.deleteDatabase('bloom-notebook'); q.onsuccess = q.onerror = () => r(); }));
    await B.page.goto(L.BASE); await ready(B.page); await until(B.page, async () => (await Bloom.db.all('beans')).length === 2 && (await Bloom.db.all('brews')).length === 1 && Bloom.sync.status().state === 'synced'); await settle(B.page, 500);
    eq((await all(B.page, 'brews')).length, 1); assert(await count(B.page, '#b-cart .sq'), 'Brew screen not refreshed');
    eq(await B.page.evaluate(() => Bloom.app.state.beans.length), 2);
  });
  await check('Restore everything button brings back locally removed records', async () => {
    await B.page.evaluate(async () => { await Bloom.db.del('beans', 'b2', { silent: true }); }); await sync(B.page); eq((await all(B.page, 'beans')).length, 1);
    await go(B.page, '#/settings'); await L.unfold(B.page); await B.page.click('[data-act=sync-restore]'); await until(B.page, async () => (await Bloom.db.all('beans')).length === 2);
  });
  await check('a third device is told the server is already linked (409 message)', async () => {
    const C = await app({ hash: '#/settings' }); await L.unfold(C.page); await C.page.fill('#sync-url', URL_); await C.page.click('#sync-connect'); await settle(C.page, 1000);
    has(await text(C.page, '#sync-msg'), 'already linked to another device'); eq(await C.page.evaluate(() => Bloom.sync.isConnected()), false);
  });
  await check('bad address and bad key give plain messages', async () => {
    const C = await app({ hash: '#/settings' }); await L.unfold(C.page); await C.page.fill('#sync-url', 'localhost:1'); await C.page.click('#sync-connect'); await settle(C.page, 800); has(await text(C.page, '#sync-msg'), 'Could not reach');
    eq(await C.page.evaluate(async u => { try { await Bloom.sync.link(u, 'x'.repeat(43)); } catch (e) { return [e.code, Bloom.sync.isConnected()]; } }, URL_), ['unauthorized', false]);
  });
  await check('offline change is queued and sent when back online', async () => {
    await A.ctx.setOffline(true); await A.page.evaluate(() => Bloom.app.saveBean({ id: 'off1', name: 'Offline bag', photoIds: [], bagNotes: [] }, [], []));
    await A.page.evaluate(() => Bloom.sync.syncNow().catch(() => {})); has(await A.page.evaluate(() => Bloom.sync.statusLine()), 'OFFLINE');
    await A.ctx.setOffline(false); await sync(A.page); await sync(B.page); assert((await names(B.page)).includes('Offline bag'));
  });
  await check('disconnect keeps local data', async () => {
    await go(B.page, '#/settings'); await L.unfold(B.page); await B.page.click('[data-act=sync-off]'); await B.page.click('.sheet [data-ok]'); await settle(B.page, 600);
    eq(await B.page.evaluate(() => Bloom.sync.isConnected()), false); assert((await all(B.page, 'beans')).length >= 2);
  });
};
