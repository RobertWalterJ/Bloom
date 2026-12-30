'use strict';
/* Bag form, blends, notes, photos, finished/tossed, long press, delete and undo. */
module.exports = async L => {
  const { check, assert, eq, has, app, bean, brew, all, text, count, settle, go } = L;
  const openForm = async page => { await page.click('[data-act=add-bag]'); await page.locator('.sheet [data-f=name]').waitFor(); };
  const save = async page => { await page.click('.sheet [data-a=save]'); await settle(page, 500); };

  await check('add a single origin bag with pasted notes and a grind', async () => {
    const { page } = await app(); await openForm(page);
    await page.fill('.sheet [data-f=name]', 'Huila Honey'); await page.fill('.sheet [data-f=roaster]', 'New Roaster');
    await page.fill('.sheet [data-f=country]', 'Colombia'); await page.selectOption('.sheet [data-f=process]', 'Honey');
    await page.fill('.sheet [data-chip=bagNotes]', 'Orange Marmalade + Macadamia Nuts, Milk Chocolate');
    await page.click('.sheet [data-sgk=numeric]'); await page.fill('.sheet [data-sg=value]', '6'); await save(page);
    const [b] = await all(page, 'beans');
    eq([b.name, b.country, b.process, b.bagNotes, b.shopGrind.value, !!b.blend], ['Huila Honey', 'Colombia', 'Honey', ['Orange Marmalade', 'Macadamia Nuts', 'Milk chocolate'], 6, false]);
    assert((await page.evaluate(() => Bloom.db.settings.get().roasters.map(r => r.name))).includes('New Roaster'), 'roaster not remembered');
  });
  await check('typing a note character by character commits on a separator', async () => {
    const { page } = await app(); await openForm(page);
    await page.locator('.sheet [data-chip=bagNotes]').pressSequentially('peach and jasmine,');
    eq(await page.locator('#ch-bagNotes .chip').allInnerTexts(), ['Peach ×', 'Jasmine ×']);
  });
  await check('name is required', async () => { const { page } = await app(); await openForm(page); await save(page); eq((await all(page, 'beans')).length, 0); });
  await check('add a blend: two components, shares, summary country', async () => {
    const { page } = await app(); await openForm(page);
    await page.fill('.sheet [data-f=name]', 'House Blend'); await page.click('.sheet [data-ok=blend]');
    await page.fill('.sheet [data-cf="0.country"]', 'Ethiopia'); await save(page); eq((await all(page, 'beans')).length, 0, 'saved with a missing country');
    await page.fill('.sheet [data-cf="1.country"]', 'Honduras'); await page.fill('.sheet [data-cf="0.share"]', '60'); await page.fill('.sheet [data-cf="1.share"]', '40'); await save(page);
    const [b] = await all(page, 'beans'); eq([b.blend, b.country, b.components.length], [true, 'Ethiopia + Honduras', 2]);
    eq(await page.evaluate(x => Bloom.calc.origins(x).map(o => o.share), b), [0.6, 0.4]);
    await go(page, '#/shelf'); has(await text(page, '.tile'), 'BLEND'); assert(await count(page, '.tile.pat.bl'), 'no split pattern');
    await go(page, '#/bean/' + b.id); await L.unfold(page); has((await text(page)).toUpperCase(), '2 COMPONENTS'); has(await text(page), '60%');
  });
  await check('legacy "A + B" country and combined notes migrate once', async () => {
    const { page } = await app({ seed: { beans: [bean({ id: 'm1', country: 'Ethiopia + Honduras', region: '', bagNotes: ['Peach + Cocoa'] })], brews: [brew('m1', { bagMatch: { 'Peach + Cocoa': 'found' } })] } });
    const [b] = await all(page, 'beans'), [c] = await all(page, 'brews');
    eq([b.blend, b.components.map(x => x.country), b.bagNotes.length], [true, ['Ethiopia', 'Honduras'], 2]); eq(Object.values(c.bagMatch), ['found', 'found']);
  });
  await check('edit: blend back to single keeps the first component', async () => {
    const { page } = await app({ seed: { beans: [bean({ id: 'e1', blend: true, country: 'Ethiopia + Honduras', components: [{ country: 'Ethiopia' }, { country: 'Honduras' }] })] }, hash: '#/bean/e1' });
    await page.click('[data-act=bean-edit]'); await page.click('.sheet [data-ok=single]'); await save(page);
    const [b] = await all(page, 'beans'); eq([!!b.blend, b.country, !!b.components], [false, 'Ethiopia', false]);
  });
  await check('photo from gallery: compressed, thumbnail and dither mask stored and shown', async () => {
    const { page } = await app(); const png = await page.screenshot();
    await openForm(page); await page.fill('.sheet [data-f=name]', 'Photo Bag');
    await page.setInputFiles('#f-gal', { name: 'a.png', mimeType: 'image/png', buffer: png }); await page.locator('#thumbs .thumb').waitFor(); await save(page);
    const info = await page.evaluate(async () => { const [p] = await Bloom.db.all('photos'); return { d: p.dither.type, b: p.blob.type, max: Math.max(p.w, p.h), t: !!p.thumb }; });
    eq(info, { d: 'image/png', b: 'image/jpeg', max: 860, t: true });
    await go(page, '#/shelf'); await page.locator('.tile.has-photo').waitFor();
    const [b] = await all(page, 'beans'); await go(page, '#/bean/' + b.id); await page.locator('.gph.has-photo').waitFor();
    await page.click('[data-act=orig]'); eq(await page.getAttribute('[data-act=orig]', 'aria-pressed'), 'true');
  });
  const two = () => ({ beans: [bean({ id: 'f1', name: 'Finish Me', roastDate: L.iso(20) }), bean({ id: 'f2', name: 'Other' })], brews: [brew('f1'), brew('f1')] });
  await check('Finished: leaves shelf with date and day, Undo, Back on the shelf', async () => {
    const { page } = await app({ seed: two(), hash: '#/bean/f1' });
    await page.click('[data-act=bean-finish]'); await settle(page);
    let b = (await all(page, 'beans')).find(x => x.id === 'f1'); eq([b.status, !!b.endedAt], ['finished', true]); has(await text(page, '.offbar'), 'DAY 20');
    await page.click('#undo-toasts .undo'); await settle(page); b = (await all(page, 'beans')).find(x => x.id === 'f1'); eq([b.status, b.endedAt], ['active', undefined]);
    await page.click('[data-act=bean-finish]'); await settle(page); await page.click('[data-act=bean-back]'); await settle(page);
    eq((await all(page, 'beans')).find(x => x.id === 'f1').status, 'active');
  });
  await check('Tossed: optional reason stored, OFF THE SHELF collapsed, not in picker', async () => {
    const { page } = await app({ seed: two(), hash: '#/bean/f1' });
    await page.click('[data-act=bean-toss]'); await page.click('.sheet [data-reason="Stale"]'); await page.click('.sheet [data-a=toss]'); await settle(page, 600);
    const b = (await all(page, 'beans')).find(x => x.id === 'f1'); eq([b.status, b.endNote], ['tossed', 'Stale']);
    await go(page, '#/shelf'); eq(await page.getAttribute('#off-d', 'open'), null); has(await text(page, '#off-d summary'), '1'); eq(await count(page, '.tile'), 1);
    await go(page, '#/'); await page.click('[data-act=bag-picker]'); eq(await count(page, '.sheet [data-pick=f1]'), 0);
  });
  await check('old finished bag without endedAt shows no date', async () => {
    const { page } = await app({ seed: { beans: [bean({ id: 'o1', status: 'finished' })] }, hash: '#/bean/o1' });
    eq((await text(page, '.offbar .lbl')).trim(), '');
  });
  await check('long press on a tile opens quick actions and does not navigate', async () => {
    const { page } = await app({ seed: two(), hash: '#/shelf' });
    const box = await page.locator('[data-lp=f1]').boundingBox(); await page.mouse.move(box.x + 40, box.y + 40); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); await settle(page);
    has(await text(page, '.sheet.mini'), 'Finished'); has(await text(page, '.sheet.mini'), 'Tossed'); eq(await page.evaluate(() => location.hash), '#/shelf');
    await page.click('.sheet [data-q=finished]'); await settle(page, 600); eq((await all(page, 'beans')).find(x => x.id === 'f1').status, 'finished');
  });
  await check('delete bag only keeps cups, stamped with the bag name; Undo', async () => {
    const { page } = await app({ seed: two(), hash: '#/bean/f1' });
    await page.click('[data-act=bean-delete]'); has(await text(page, '.sheet'), '2 cups are logged'); await page.click('.sheet [data-del=keep]'); await settle(page, 700);
    eq((await all(page, 'beans')).length, 1); const br = await all(page, 'brews'); eq(br.map(b => b.beanName), ['Finish Me', 'Finish Me']);
    await go(page, '#/journal'); has(await text(page), 'Finish Me');
    await page.click('#undo-toasts .undo'); await settle(page, 600); eq((await all(page, 'beans')).length, 2);
  });
  await check('delete bag with cups removes both; Undo restores all', async () => {
    const { page } = await app({ seed: two(), hash: '#/bean/f1' });
    await page.click('[data-act=bean-delete]'); await page.click('.sheet [data-del=all]'); await settle(page, 700);
    eq([(await all(page, 'beans')).length, (await all(page, 'brews')).length], [1, 0]);
    await page.click('#undo-toasts .undo'); await settle(page, 600); eq([(await all(page, 'beans')).length, (await all(page, 'brews')).length], [2, 2]);
  });
  await check('shelf: search, grams left, sorted by last brewed', async () => {
    const { page } = await app({ seed: { beans: [bean({ id: 's1', name: 'Alpha', weightG: 250 }), bean({ id: 's2', name: 'Beta', country: 'Kenya', region: 'Nyeri' }), ...[3, 4, 5, 6, 7].map(i => bean({ id: 's' + i, name: 'Spare ' + i, createdAt: i }))], brews: [brew('s2', { ago: 5 }), brew('s1', { ago: 1 })] }, hash: '#/shelf' });
    has(await page.locator('.tile').first().innerText(), '~232 G');
    await page.fill('#shelf-q', 'kenya'); eq(await count(page, '.tile'), 1);
  });
  await check('user text is escaped, never run as markup', async () => {
    const evil = '<img src=x onerror="window.__xss=1">';
    const { page } = await app({ seed: { beans: [bean({ id: 'x1', name: evil, roaster: evil, bagNotes: [evil] })], brews: [brew('x1', { comment: evil, tasted: [evil] })] } });
    for (const h of ['#/', '#/shelf', '#/bean/x1', '#/journal', '#/insights']) await go(page, h);
    eq(await page.evaluate(() => window.__xss || 0), 0);
  });
};
