'use strict';
/* The focus rules (DESIGN.md section 9): one hero, one line of context, depth one tap away. */
module.exports = async L => {
  const { check, app, settle, text, count, all, assert, eq, has, lacks, bean, brew } = L;
  const bag = () => bean({ id: 'f1', name: 'Focus Bag', bagNotes: ['Jasmine', 'Peach', 'Black tea'], shopGrind: { kind: 'shop', value: 'pourover' }, roastDate: L.iso(3) });
  const cups = () => [3, 3.5, 4].map((r, i) => brew('f1', { id: 'fc' + i, rating: r, ago: 5 - i }));
  const fits = page => page.evaluate(() => { const b = document.querySelector('.sheet .body'); return b.scrollHeight - b.clientHeight; });
  const quick = async page => { await page.click('[data-act=brewing-now]'); await settle(page); await page.click('#main [data-act=rate-now]'); await settle(page, 500); };

  for (const [w, h] of [[400, 860], [360, 780]]) await check('Brew at ' + w + 'x' + h + ': one context line, nothing scrolls or clips', async () => {
    const { page } = await app({ seed: { beans: [bean({ id: 'n1', roastDate: L.iso(3), shopGrind: { kind: 'shop', value: 'pourover' } })] } });
    await page.setViewportSize({ width: w, height: h }); await settle(page);
    eq(await count(page, '#b-card .ctxl, #b-card .adj'), 1); eq(await count(page, '#b-card .grind, #b-card .bnote'), 0);
    const f = await page.evaluate(() => { const card = document.querySelector('.rcard').getBoundingClientRect(); return { over: document.documentElement.scrollHeight - innerHeight,
      out: [...document.querySelectorAll('.rmeta > *, .sr2 > *')].filter(e => e.getBoundingClientRect().right > card.right + 0.5).map(e => e.textContent) }; });
    eq(f.out, [], 'text past the card'); assert(f.over <= 0, 'scrolls by ' + f.over);
    await page.click('#b-card .ctxl'); const t = await text(page, '.sheet'); has(t, 'Very fresh'); has(t, 'Ground at the café: for pour over.');
  });
  await check('quick sheet: groups are closed, score + time + Save is three taps, fits 360x780', async () => {
    const { page } = await app({ seed: { beans: [bag()], brews: cups() } }); await page.setViewportSize({ width: 360, height: 780 }); await quick(page);
    eq(await count(page, '.sheet .qg[open]'), 0); eq(await page.locator('#q-note').isVisible(), false); assert(await fits(page) <= 0, 'scrolls by ' + await fits(page));
    await page.locator('.sheet [data-star="4"]').click(); await page.click('.sheet #q-chips [data-tt] >> nth=2'); await page.click('.sheet [data-a=save]'); await settle(page, 700);
    eq((await all(page, 'brews')).filter(b => b.pending).length, 0);
  });
  await check('quick sheet: a group stays as you left it, and an answer keeps it open', async () => {
    const { page } = await app({ seed: { beans: [bag()], brews: cups() } }); await quick(page);
    await page.click('.sheet [data-qg=notes] > summary'); await page.click('.sheet [data-qg=off] > summary'); await page.click('.sheet [data-is=sour]'); await page.click('.sheet [data-qg=off] > summary'); await settle(page, 100);
    has(await text(page, '.sheet [data-qg=off] > summary'), 'Sour'); await page.click('.sheet header [data-close]'); await settle(page, 500);
    await page.click('#b-banner [data-act=rate-now]'); await settle(page, 500);
    eq(await page.locator('.sheet [data-qg]').evaluateAll(e => e.filter(x => x.open).map(x => x.dataset.qg)), ['notes', 'off']);
  });
  const tasted = () => [['Peach', 'Honey'], ['Peach', 'Jasmine'], ['Caramel', 'Peach']].map((t, i) => brew('f1', { id: 'tm' + i, rating: [3, 3.5, 4][i], ago: 6 - i, tasted: t, ratio: i === 2 ? 16 : 16.7, variant: i === 2 ? 'adjusted' : 'standard' }));
  const last = { last: { beanId: 'f1', method: 'pourover', brewer: '', ml: 300, ratio: null } };
  const insights = async (beans, brews, closed) => { const p = (await app({ seed: { beans, brews, ls: last }, hash: '#/insights' })).page; if (!closed) { await L.unfold(p); await settle(p, 100); } return p; };
  await check('Insights: the first screen at 400 x 860 shows the summary, the next change and the start of the shop card; rows start closed', async () => {
    const page = await insights([bag()], tasted(), true);
    eq(await text(page, '.iscore .rv'), '3.5'); has(await text(page, '.nextc'), 'FOCUS BAG'); eq(await count(page, '.isec[open]'), 0);
    const y = await page.evaluate(() => document.querySelector('#sec-shop h2').getBoundingClientRect().bottom); assert(y < 860 - 64, 'shop heading below the fold: ' + y);
    await page.click('#sec-boards > summary'); await page.click('[data-act=ins-board][data-v=roast]'); await settle(page); eq(await count(page, '#sec-boards[open]'), 1, 'closed by a re-render');
  });
  await check('taste map: draws arcs for families and notes, zooms on a family and back out from the centre', async () => {
    const page = await insights([bag()], tasted());
    eq(await count(page, '.tmap .fa'), 3, 'families'); eq(await count(page, '.tmap .na'), 4, 'notes'); has(await text(page, '#sec-map .takeaway >> nth=0'), '3 cups with notes');
    await page.click('.tmlist [data-v=Fruity]'); await settle(page); eq(await count(page, '.tmap .fa'), 1); eq(await count(page, '.tmap .na'), 1); has(await text(page, '#sec-map .takeaway >> nth=0'), 'peach leads (3 cups)');
    await page.click('.tmap .tc'); await settle(page); eq(await count(page, '.tmap .fa'), 3);
    await page.locator('.tmap .na[data-note=Honey]').dispatchEvent('click'); await settle(page); eq(await page.getAttribute('.tmap .fa', 'data-fam'), 'Sweet');
  });
  await check('taste map: too few cups with notes reads as a sentence', async () => {
    const page = await insights([bag()], cups()); eq(await count(page, '.tmap'), 0); has(await text(page, '#sec-map'), 'Add what you taste');
    const one = await insights([bag()], tasted().slice(0, 1).concat(cups().slice(0, 2))); eq(await count(one, '.tmap'), 0); has(await text(one, '#sec-map'), '2 more rated cups with tasting notes');
  });
  await check('flavour compass: one dot per rated bag with notes, from 3 bags; fruit one way, chocolate the other', async () => {
    const beans = [['Strawberry', 'Peach'], ['Jasmine', 'Blackcurrant'], ['Dark chocolate', 'Walnut'], []].map((n, i) => bean({ id: 'm' + i, name: 'Map ' + i, bagNotes: n, roastLevel: '' }));
    const rows = beans.map((b, i) => brew(b.id, { id: 'mb' + i, rating: [4.5, 4.4, 2.5, 4][i], ago: i + 1 }));
    const page = await insights(beans, rows); eq(await count(page, '.compass .fd'), 3); eq(await count(page, '.compass .zone'), 1); has(await text(page, '#sec-compass'), 'fruity side');
    const x = await page.evaluate(() => [0, 2].map(i => +document.querySelector('.compass .fd[href="#/bean/m' + i + '"] .dot').getAttribute('cx'))); assert(x[0] < 180 && x[1] > 180, 'sides ' + x);
    await page.locator('.compass .fd >> nth=0').dispatchEvent('click'); await settle(page); assert((await page.evaluate(() => location.hash)).startsWith('#/bean/m'), 'a dot opens its bag');
    const few = await insights(beans.slice(0, 2), rows.slice(0, 2).concat([brew('m0', { id: 'mx', rating: 4 })])); eq(await count(few, '.compass'), 0); has(await text(few, '#sec-compass'), '1 more rated bag');
  });
  await check('dial-in story: marks each change, on the bag page and compact under THIS BAG', async () => {
    const page = await insights([bag()], tasted()); await L.unfold(page);
    eq(await count(page, '#sec-says .story .pt'), 3); eq(await count(page, '#sec-says .story .mk'), 1); has(await page.locator('#sec-says .story .mk').textContent(), 'RATIO');
    await L.go(page, '#/bean/f1'); eq(await count(page, '.dialsec .story .mk'), 1); has(await text(page, '.dialsec .dstory'), 'Last change: ratio at cup 3');
  });
  await check('charts fit 360 px wide in light and dark', async () => {
    for (const theme of ['light', 'dark']) {
      const { page } = await app({ theme, seed: { beans: [bag()], brews: tasted(), ls: last }, hash: '#/insights' }); await page.setViewportSize({ width: 360, height: 780 }); await L.unfold(page);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= 360), theme + ': page scrolls sideways');
    }
  });
  await check('bag page: the long material is folded, actions stay at the foot', async () => {
    const { page } = await app({ seed: { beans: [bag()], brews: cups() }, hash: '#/bean/f1' });
    eq(await count(page, '.bfold .disc[open]'), 0); eq(await count(page, '[data-act=bean-fav]'), 1); eq(await count(page, '[data-act=bean-finish]'), 1); lacks(await text(page), 'Setting null');
  });
  await check('a bag added from Brew becomes the bag on Brew; finer fields wait under More details', async () => {
    const { page } = await app({ seed: { beans: [bag()], brews: cups() } });
    await page.click('[data-act=bag-picker]'); await page.click('.sheet [data-pick=add]'); await page.locator('.sheet [data-f=name]').waitFor();
    eq(await page.locator('.sheet [data-f=weightG]').isVisible(), false);
    await page.fill('.sheet [data-f=name]', 'Just Bought'); await page.click('.sheet [data-a=save]'); await settle(page, 700);
    has(await text(page, '#b-cart'), 'Just Bought');
  });
};
