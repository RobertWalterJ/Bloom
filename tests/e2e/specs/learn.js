'use strict';
/* Learn: READS / ATLAS / GUIDES, globe mount and unmount, pin then card, zoom. */
module.exports = async L => {
  const { check, assert, eq, has, app, bean, brew, text, count, settle, go, reload } = L;
  const a = await app({ seed: { beans: [bean({ id: 'A' })], brews: [brew('A', { rating: 4 })] }, hash: '#/learn' }), { page } = a;
  const view = () => page.evaluate(() => Bloom.globe.view());
  const tab = async t => { await page.click('[data-act=learn-tab][data-v=' + t + ']'); await settle(page); };
  await check('READS is the default and every article opens', async () => {
    eq(await page.getAttribute('[data-v=reads]', 'aria-pressed'), 'true');
    const links = await page.locator('a.lrow').evaluateAll(e => e.map(x => x.getAttribute('href'))); assert(links.length >= 5, 'articles ' + links.length);
    for (const h of links) { await go(page, h); assert((await text(page, '.read')).length > 300, h); }
    await go(page, '#/learn');
  });
  await check('ATLAS mounts the globe; choice is remembered', async () => { await tab('atlas'); eq((await view()).mounted, true); await reload(page); eq(await count(page, '#globe canvas'), 1); eq((await view()).mounted, true); });
  await check('canvas has pixels drawn', async () => eq(await page.evaluate(() => { const c = document.querySelector('#globe canvas'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(x => x > 0); }), true));
  await check('first press pins, second opens the card with notebook stats', async () => {
    const chip = page.locator('#atlas [data-v="Ethiopia"]'); await chip.click(); await settle(page, 900);
    eq((await view()).pin, 'Ethiopia'); eq(await count(page, '.sheet'), 0);
    await chip.click(); await settle(page); has(await text(page, '.sheet.origin'), '1 bag, 1 cup, averaging 4.0');
    await page.click('.sheet.origin [data-nb] >> nth=0'); await settle(page); eq(await count(page, '.sheet'), 1);
    await page.click('.sheet footer [data-close]'); await settle(page);
  });
  await check('zoom buttons zoom in and out', async () => {
    await page.click('.gz-in'); await settle(page, 700); const z = (await view()).zoom; assert(z > 1.3, 'zoom ' + z);
    await page.click('.gz-out'); await settle(page, 700); assert((await view()).zoom < z);
  });
  await check('pause rotation button stops the spin', async () => {
    await page.click('#globe-spin'); await settle(page, 1200); const l = (await view()).lam; await settle(page, 600); assert(Math.abs((await view()).lam - l) < 0.01, 'still spinning');
    eq(await page.getAttribute('#globe-spin', 'aria-label'), 'Resume rotation');
  });
  await check('leaving the atlas unmounts the globe', async () => { await tab('guides'); eq((await view()).mounted, false, 'globe still mounted after leaving'); });
  await check('leaving the Learn screen from the atlas unmounts the globe', async () => { await go(page, '#/learn'); await tab('atlas'); await go(page, '#/shelf'); eq((await view()).mounted, false, 'globe still mounted on Shelf'); await go(page, '#/learn'); });
  await check('GUIDES: processes, varieties, troubleshooting, all origins', async () => {
    await go(page, '#/learn'); await tab('guides');
    for (const [h, w] of [['#/learn/processes', 'Washed'], ['#/learn/varieties', 'Bourbon'], ['#/learn/glossary', 'Lots of gas'], ['#/learn/origins', 'Ethiopia']]) { await go(page, h); has(await text(page), w); }
    eq(await count(page, 'a.lrow.atl'), 26);
    await go(page, '#/learn/o/Ethiopia'); has(await text(page), 'IN YOUR NOTEBOOK'); await go(page, '#/learn/p/Washed'); has(await text(page), 'IN THE CUP');
    await go(page, '#/learn/o/Nowhere'); has(await text(page), 'All origins');
  });
  await check('no console errors on Learn', async () => eq(a.errors, []));
};
