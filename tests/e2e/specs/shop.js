'use strict';
/* v24: the after-rating sheet is verdict, chart and next time; Insights leads with the shop. */
module.exports = async L => {
  const { check, assert, eq, has, lacks, app, bean, brew, all, text, count, settle, back, iso } = L;
  const cafe = { kind: 'shop', value: 'pourover' };
  const beans = () => [
    bean({ id: 'h1', name: 'Bensa', roaster: 'The Hub', process: 'Natural', roastLevel: '', bagNotes: ['Strawberry', 'Peach'], shopGrind: cafe, roastDate: null }),
    bean({ id: 'd1', name: 'Nyeri', roaster: 'Detour Coffee', country: 'Kenya', process: 'Natural', roastLevel: '', bagNotes: ['Blackcurrant'], shopGrind: cafe, roastDate: null }),
    bean({ id: 'a1', name: 'Huila', roaster: 'Hale Coffee', country: 'Colombia', process: 'Washed', roastLevel: '', bagNotes: ['Caramel'], shopGrind: cafe, roastDate: null })
  ];
  const cup = (id, i, o) => brew(id, Object.assign({ id: id + '-' + i, ago: 14 - i, rating: 4.5, pourPlan: { pours: 3 } }, o));
  const brews = () => [cup('h1', 1, { tasted: ['Strawberry', 'Papery'] }), cup('h1', 2, { tasted: ['Strawberry'] }), cup('d1', 3, { tasted: ['Blackcurrant'] }), cup('d1', 4, { tasted: ['Blackcurrant'] }), cup('a1', 5, { rating: 3, tasted: ['Caramel'] }), cup('a1', 6, { rating: 3 })];
  const ls = { last: { beanId: 'h1', method: 'pourover', brewer: 'V60', ml: 300, ratio: null } };
  const insights = async (bb = beans(), bs = brews()) => (await app({ seed: { beans: bb, brews: bs, ls }, hash: '#/insights' })).page;
  const quick = async page => { await page.click('[data-act=brewing-now]'); await settle(page); await page.click('#main [data-act=rate-now]'); await settle(page, 500); };
  const onlyAnswer = async page => {
    eq(await page.locator('.sheet .dxv > *').evaluateAll(e => e.map(x => x.className.split(' ')[0] || x.tagName)), ['verdict', 'headline', 'inv', 'one', 'tbtn']);
    has(await text(page, '.sheet .one .lbl'), 'NEXT TIME'); lacks(await text(page, '.sheet .dxv'), 'guide, not a verdict');
  };
  const fits = page => page.evaluate(() => { const b = document.querySelector('.sheet .body'); return b.scrollHeight - b.clientHeight; });

  for (const [w, h] of [[360, 780], [400, 860]]) await check('after rating, quick path, ' + w + 'x' + h + ': verdict, chart with arrow, next time, and no scrolling', async () => {
    const { page } = await app({ seed: { beans: beans(), brews: [cup('h1', 1, { rating: 3 }), cup('h1', 2, { rating: 3, issues: ['sour'], totalS: 100 })], ls } });
    await page.setViewportSize({ width: w, height: h }); await quick(page);
    await page.locator('.sheet [data-star="2"]').click(); await page.click('.sheet [data-qg=off] > summary'); await page.click('.sheet [data-is=sour]'); await page.click('.sheet [data-a=save]'); await settle(page, 900);
    await onlyAnswer(page); eq(await count(page, '.xmap .prev'), 1); eq(await count(page, '.xmap .arrow'), 1); assert(await fits(page) <= 0, 'scrolls by ' + await fits(page));
    has(await text(page, '.sheet .one'), 'Bloom will'); has(await text(page, '.sheet .onewhy'), 'ran sour');
    await page.click('.sheet [data-a=why]'); await settle(page); const t = await text(page, '.sheet >> nth=-1'); has(t, 'guide, not a verdict'); has(t, 'brew control chart');
  });
  await check('after rating, full path: the same sheet, and next time matches what Brew then does', async () => {
    const { page } = await app({ seed: { beans: beans(), brews: [cup('h1', 1, { rating: 2, issues: ['sour'], totalS: 100 })], ls }, hash: '#/journal' });
    await page.click('.jrow'); await settle(page); await page.click('.sheet [data-a=save]'); await settle(page, 600); await onlyAnswer(page);
    const said = await text(page, '.sheet .one p >> nth=0');
    const ad = await page.evaluate(() => { const S = Bloom.app.state; return Bloom.insights.bagAdvice(S.beans.find(b => b.id === 'h1'), 'pourover', S.brews, S.settings, 300, 'V60').ad; });
    has(said, ad.changes.find(c => c.role === 'primary').label);
  });
  await check('after rating: one line for a staleness signal, kept apart', async () => {
    const { page } = await app({ seed: { beans: beans(), brews: [cup('h1', 1, { tasted: ['Cardboard'] })], ls }, hash: '#/journal' });
    await page.click('.jrow'); await settle(page); await page.click('.sheet [data-a=save]'); await settle(page, 600); eq(await count(page, '.sheet .dxv .roastsig'), 1);
  });

  await check('Insights order: summary, shop, roasters, something new, then fine-tuning', async () => {
    const page = await insights();
    eq(await page.locator('#main .iblock, #main .ifine').evaluateAll(e => e.map(x => x.id || x.className)), ['sec-summary', 'sec-shop', 'sec-roasters', 'sec-try', 'ifine']);
    eq(await page.locator('.isec').evaluateAll(e => e.map(x => x.dataset.sec).filter(x => !['fresh', 'wrong', 'check', 'says'].includes(x))), ['map', 'compass', 'boards', 'numbers']);
  });
  await check('summary is about flavour, from his own notes, not origins', async () => {
    const t = await text(await insights(), '.taste1'); has(t, 'fruity cups'); has(t, 'berries'); has(t, 'natural process coffees'); has(t, '1:16.5 at 95 °C'); lacks(t, 'Ethiopia'); lacks(t, 'Kenya'); lacks(t, 'improv');
  });
  await check('shop card: notes without defects, questions the data supports, grind with its count, the recipe', async () => {
    const page = await insights(), t = await text(page, '#sec-shop'), chips = await page.locator('#sec-shop .snotes .chip').allInnerTexts();
    assert(chips.length <= 6 && chips.includes('Strawberry') && chips.includes('Blackcurrant'), chips.join()); assert(!chips.includes('Papery'), 'a defect as a like');
    eq(await page.locator('#sec-shop [data-ask]').evaluateAll(e => e.map(x => x.dataset.ask)), ['process', 'black']); lacks(t, 'days off roast');
    has(await text(page, '#sec-shop .big'), 'Pour over'); has(t, 'From 4 cups'); has(await text(page, '#sec-shop .work'), '1:16.7 · 95 °C · 3 pours · about 3:15');
  });
  await check('shop card: the roast-date question only when two bags support a window', async () => {
    const dated = beans().map(b => Object.assign(b, { roastDate: iso(30) }));
    const page = await insights(dated); eq(await page.locator('#sec-shop [data-ask]').evaluateAll(e => e.map(x => x.dataset.ask)), ['process', 'roast', 'black']); has(await text(page, '#sec-shop [data-ask=roast]'), 'days off roast');
  });
  await check('shop card with little data: two general questions, nothing invented', async () => {
    const page = await insights([bean({ id: 'x', bagNotes: [], shopGrind: null })], [1, 2, 3].map(i => brew('x', { id: 'x' + i, rating: 3, ago: i })));
    eq(await page.locator('#sec-shop [data-ask]').evaluateAll(e => e.map(x => x.dataset.ask)), ['roast', 'black']); eq(await count(page, '#sec-shop .snotes, #sec-shop .big'), 0);
  });
  await check('your roasters: newest first, buy again at 4+, tried otherwise, tap opens the bag', async () => {
    const page = await insights();
    eq(await page.locator('#sec-roasters h3').allInnerTexts(), ['Hale Coffee', 'Detour Coffee', 'The Hub']);
    has(await text(page, '#sec-roasters a[href="#/bean/h1"]'), 'BUY AGAIN'); has(await text(page, '#sec-roasters a[href="#/bean/a1"]'), 'tried'); eq(await count(page, '#sec-roasters a[href="#/bean/h1"] .dm circle.on'), 5);
    await page.click('#sec-roasters a[href="#/bean/d1"]'); await settle(page); eq(await page.evaluate(() => location.hash), '#/bean/d1');
  });
  await check('try something new: one suggestion, said by flavour', async () => {
    const page = await insights(); eq(await count(page, '#sec-try .trytitle'), 1); has(await text(page, '#sec-try .trytitle'), 'Try '); has((await text(page, '#sec-try')).toLowerCase(), 'expect'); eq(await count(page, '#sec-where, .fmap:not(.compass)'), 0);
  });
};
