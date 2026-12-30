'use strict';
/* Insights: every number recomputed by hand from the seeded notebook below.
   A (Ethiopia washed light): 2, 3, 4.5, 4.5   B (Colombia honey medium): 3, 3.5   C (Brazil natural medium): 2.5
   Cups 7, bags 3, average 23/7 = 3.3, top 4.5, scored 4+ = 2/7 = 29%. Bag scores (best half) A 4.5, B 3.5, C 2.5.
   Adjusted (prior 23/7, weight 3): A (13.5+9.857)/6 = 3.9, B (7+9.857)/5 = 3.4, C (2.5+9.857)/4 = 3.1.
   Note hit rate: A judged Jasmine missed, Peach faint, then both found = 2.5/4 = 63%. */
module.exports = async L => {
  const { check, assert, eq, has, lacks, app, bean, brew, text, count, settle, go } = L;
  const beans = () => [
    bean({ id: 'A', name: 'Alpha', roaster: 'The Hub', bagNotes: ['Jasmine', 'Peach'], roastDate: L.iso(40) }),
    bean({ id: 'B', name: 'Bravo', roaster: 'Detour Coffee', country: 'Colombia', region: 'Huila', process: 'Honey', roastLevel: 'medium' }),
    bean({ id: 'C', name: 'Charlie', roaster: 'Ethica Coffee', country: 'Brazil', region: 'Cerrado', process: 'Natural', roastLevel: 'medium', bagNotes: ['Smoky'], roastDate: L.iso(40) })
  ];
  const brews = () => [
    brew('A', { id: 'A1', ago: 10, rating: 2, bagMatch: { Jasmine: 'missed', Peach: 'faint' }, tasted: ['Cardboard'], issues: ['sour'] }),
    brew('A', { id: 'A2', ago: 8, rating: 3 }),
    brew('A', { id: 'A3', ago: 6, rating: 4.5, bagMatch: { Jasmine: 'found', Peach: 'found' }, tasted: ['Honey'] }),
    brew('A', { id: 'A4', ago: 4, rating: 4.5, tasted: ['Honey', 'Jasmine'] }),
    brew('B', { id: 'B1', ago: 9, rating: 3 }), brew('B', { id: 'B2', ago: 7, rating: 3.5 }),
    brew('C', { id: 'C1', ago: 5, rating: 2.5, tasted: ['Ashy', 'Smoky'], issues: ['sour'] })
  ];
  const open = async (bs = brews(), bb = beans(), o = {}) => { const x = await app(Object.assign({ seed: { beans: bb, brews: bs, ls: { last: { beanId: 'A', method: 'pourover', brewer: '', ml: 300, ratio: null } } }, hash: '#/insights' }, o)); await L.unfold(x.page); return x; };
  const sec = async (page, title) => { await L.unfold(page); const s = page.locator('.isec, .iblock', { has: page.locator('.ibar', { hasText: title }) }); return (await s.count()) ? s.first().innerText() : ''; };

  const a = await open(), { page } = a;
  await check('summary counts and the keep-coming-back rule', async () => {
    const s = await text(page, '.isum'); has(s, '7 cups rated across 3 bags.'); has(s, 'Alpha is the one you keep coming back to (4 cups).');
    eq(await count(page, '.isub'), 0, 'top-cup line repeated for the same bag');
  });
  await check('rings: average 3.3, top 4.5, 29% scored 4+', async () => {
    const l = await page.locator('.rings [aria-label]').evaluateAll(e => e.map(x => x.getAttribute('aria-label')));
    has(l.join('|'), 'Average cup 3.3 out of 5, over 7 cups'); has(l.join('|'), 'Highest cup 4.5'); has(l.join('|'), '29 per cent of your last 7');
  });
  await check('favourite coffee: best-half bag score, adjusted value, early reads listed after', async () => {
    const t = await sec(page, 'FAVOURITE COFFEE'); has(t, 'Alpha'); has(t, 'ADJUSTED 3.9'); has(t, '3.5'); has(t.toUpperCase(), 'AVG OVER 4 CUPS'); has(t.toUpperCase(), 'EARLY READ'); has(t, '3.4'); has(t, '3.1');
    eq(await page.evaluate(() => [Bloom.insights.bagCoffee([2, 3, 4.5, 4.5]), Bloom.insights.bagCoffee([3, 3.5]), Bloom.insights.bagCoffee([1, 2, 3, 4, 5, 5, 5, 5])]), [4.5, 3.5, 5]);
  });
  await check('leaderboards: origins, processes, roasters, roast', async () => {
    const t = await sec(page, 'LEADERBOARDS'); has(t, 'Ethiopia'); has(t, '4 CUPS · AVG 3.5'); has(t, 'Colombia'); has(t, '2 CUPS · AVG 3.3');
    for (const [k, w] of [['processes', 'Washed'], ['roasters', 'The Hub'], ['roast', 'Light']]) { await page.click('[data-act=ins-board][data-v=' + k + ']'); has(await sec(page, 'LEADERBOARDS'), w); }
    await page.click('[data-act=ins-board][data-v=origins]');
  });
  await check('notes: Honey tasted in 2 cups', async () => { has(await sec(page, 'YOUR TASTE MAP'), 'Honey'); eq(await page.evaluate(() => { const S = Bloom.app.state, n = Bloom.insights.topNotes(Bloom.insights.ctx(S.beans, S.brews)).notes; return [n.find(x => x.note === 'Honey').count, n.find(x => x.note === 'Jasmine').count]; }), [2, 2]); });
  await check('what goes wrong: sour, 2 of 7 rated', async () => { const t = await sec(page, 'WHAT GOES WRONG'); has(t, 'Out of 7 cups rated'); has(t, 'Sour'); has(t, '2'); });
  await check('freshness: one bag and dialling in claims no window', async () => {
    const t = await sec(page, 'FRESHNESS'); assert(/Too early to separate freshness/.test(t), t.slice(0, 200));
  });
  await check('freshness: claim needs 2 bags with 2 cups each inside the window', async () => {
    const r = await page.evaluate(() => {
      const mk = (bag, roast, day, rating) => ({ id: Math.random() + '', beanId: bag, at: new Date(2026, 0, 1 + day, 9).getTime(), rating, method: 'pourover', doseG: 18, waterG: 300, tempC: 95, timing: { totalS: 190 }, grind: {} });
      const beans = [{ id: 'x', roastDate: '2026-01-01' }, { id: 'y', roastDate: '2026-01-01' }];
      const two = [mk('x', 0, 10, 5), mk('x', 0, 12, 5), mk('y', 0, 10, 5), mk('y', 0, 11, 5), mk('x', 0, 30, 2), mk('y', 0, 31, 2)];
      const one = [mk('x', 0, 10, 5), mk('x', 0, 12, 5), mk('y', 0, 30, 2), mk('y', 0, 31, 2)];
      const f = b => Bloom.insights.freshnessCurve(Bloom.insights.ctx(beans, b));
      return [f(two).status, f(two).takeaway, f(one).status];
    });
    eq([r[0], r[2]], ['claim', 'tracking']); has(r[1], '10 to 12 days after roast (4 cups across 2 bags)');
  });
  await check('what you like: n, bags, confidence "fair"', async () => {
    const t = await sec(page, 'WHAT YOU LIKE'); has(t.toUpperCase(), 'RESTS ON 7 RATED CUPS · 3 BAGS · FAIR'); has(t, 'washed Ethiopian'); has(t, 'light roasts');
  });
  await check('what to look for: origin with its count', async () => { const t = await sec(page, 'WHAT TO LOOK FOR'); has(t, 'Ethiopia (4 cups, one bag so far)'); has(t, 'Washed (4 cups, one bag so far)'); });
  await check('notes check: 63% hit rate, stale and roasty signals, printed notes never flagged', async () => {
    const t = await sec(page, 'NOTES CHECK'); has(t, 'about 63%'); has(t, 'Cardboard on day 30: likely staleness, not your brew.'); has(t, 'Ashy on day 35'); lacks(t, 'Smoky');
  });
  await check('signals never count as liked notes', async () => { const n = await page.evaluate(() => { const S = Bloom.app.state; return Bloom.insights.palate(S.brews, S.beans).notes.map(x => x.key); }); assert(!n.includes('Cardboard') && !n.includes('Ashy'), n.join()); });
  await check('no "palate" wording anywhere in Insights', async () => { const t = (await page.locator('#main').innerHTML()).replace(/<[^>]+>/g, ' '); assert(!/palate/i.test(t), (t.match(/.{40}palate.{40}/i) || [''])[0]); });
  await check('this bag and best pour over lead', async () => {
    const titles = await page.locator('.isec .ibar').allInnerTexts(); has(titles[0], 'YOUR BEST POUR OVER'); has(titles[1], 'THIS BAG'); has(await sec(page, 'THIS BAG'), '4 rated cups, averaging 3.5');
    has(await sec(page, 'YOUR BEST POUR OVER'), 'averaged 4.5');
    eq(titles.map(x => x.slice(0, 2)), titles.map((x, i) => String(i + 1).padStart(2, '0')), 'numbering');
  });
  await check('contributors open a chart', async () => { await page.locator('[data-act=ins-open]').first().click(); await settle(page); eq(await count(page, '.cexp svg') > 0, true); });
  await check('roaster note drafted from cups', async () => { await page.locator('[data-act=roaster-note]').first().click(); const v = await page.inputValue('#rn'); has(v, 'Hi The Hub team'); has(v, '4 times'); });

  const same = async (extraBeans, extraBrews) => {
    const x = await open(brews().concat(extraBrews), beans().concat(extraBeans));
    return { s: await text(x.page, '.isum'), rings: await x.page.locator('.rings [aria-label]').evaluateAll(e => e.map(y => y.getAttribute('aria-label')).join('|')), check: await sec(x.page, 'NOTES CHECK'), wrong: await sec(x.page, 'WHAT GOES WRONG'), like: await sec(x.page, 'WHAT YOU LIKE') };
  };
  await check('sample data never leaks once real cups exist', async () => {
    const x = await open(); await x.page.evaluate(async () => { const s = Bloom.db.sample(); await Bloom.db.putMany('beans', s.beans); await Bloom.db.putMany('brews', s.brews); }); await L.reload(x.page); await L.unfold(x.page);
    has(await text(x.page, '.isum'), '7 cups rated across 3 bags.'); has(await sec(x.page, 'NOTES CHECK'), 'about 63%'); lacks(await sec(x.page, 'LEADERBOARDS'), 'Kenya');
  });
  await check('pending brews never counted', async () => {
    const r = await same([], [brew('A', { rating: 5, pending: true, issues: ['bitter'], ago: 0.001 })]); has(r.s, '7 cups rated'); has(r.rings, 'over 7 cups'); lacks(r.wrong, 'Bitter');
  });
  await check('unrated brews feed no rating statistic', async () => {
    const r = await same([], [brew('A', { rating: null, issues: ['bitter'] })]); has(r.s, '7 cups rated'); has(r.rings, 'over 7 cups'); lacks(r.wrong, 'Bitter'); has(r.like.toUpperCase(), 'RESTS ON 7');
  });
  await check('unrated brews are not in the note hit rate', async () => {
    const r = await same([], [brew('A', { rating: null, bagMatch: { Jasmine: 'missed', Peach: 'missed' } })]); has(r.check, 'about 63%');
  });
  await check('blend cup is credited by share with an INCL. BLENDS note', async () => {
    const bl = bean({ id: 'D', name: 'Delta', blend: true, country: 'Ethiopia + Honduras', components: [{ country: 'Ethiopia' }, { country: 'Honduras' }] });
    const x = await open(brews().concat([brew('D', { rating: 4 })]), beans().concat([bl])); const t = await sec(x.page, 'LEADERBOARDS'); has(t, 'Honduras'); has(t, 'INCL. BLENDS'); has(t, '5 CUPS');
  });
  await check('tossed sentence only with two or more tossed bags', async () => {
    const t = (id) => bean({ id, status: 'tossed', endedAt: Date.now(), roastDate: L.iso(50), name: id });
    let x = await open(brews(), beans().concat([t('T1')])); lacks(await sec(x.page, 'FRESHNESS'), 'Tossed');
    x = await open(brews(), beans().concat([t('T1'), t('T2')])); has(await sec(x.page, 'FRESHNESS'), 'Tossed 2 bags, both past day 45.');
  });
  await check('what your cups say: findings and next change with enough cups', async () => {
    const bs = [1, 2, 3, 4].map(i => brew('A', { ago: 20 - i, rating: 2, issues: ['sour'], totalS: 130 })).concat([1, 2, 3, 4].map(i => brew('A', { ago: 12 - i, rating: 4, totalS: 200 }))).concat([brew('A', { ago: 1, rating: 2, issues: ['sour'], totalS: 130 })]);
    const x = await open(bs); const t = await sec(x.page, 'WHAT YOUR CUPS SAY'); has(t, 'NEXT CHANGE'); assert(/sour cups ran/i.test(t), t.slice(0, 300));
  });
  await check('scope: defaults to pour over; chip appears with other methods', async () => {
    const x = await open(brews().concat([brew('A', { method: 'aeropress', brewer: 'AeroPress', rating: 5 })]));
    has(await text(x.page, '.scopechip'), 'POUR OVER'); has(await text(x.page, '.isum'), '7 cups rated');
    await x.page.click('.scopechip'); await x.page.click('.sheet [data-sc=all]'); await settle(x.page); await L.unfold(x.page); has(await text(x.page, '.isum'), '8 cups rated');
    await go(x.page, '#/journal'); assert(await count(x.page, '[data-act=j-method]') === 2, 'method filters');
  });
  await check('fewer than 3 cups: locked state', async () => { const x = await open(brews().slice(0, 2)); has(await text(x.page), '1 more cup to see your patterns.'); });
  await check('no-repeat bag: no keep-coming-back claim, top cup stated with its count', async () => {
    const x = await open([brew('A', { rating: 5 }), brew('B', { rating: 3 }), brew('C', { rating: 3 })]); lacks(await text(x.page, '.isum'), 'keep coming back'); has(await text(x.page, '.isub'), 'highest-rated cup so far was Alpha (1 cup)');
  });
};
