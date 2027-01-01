'use strict';
/* Adaptive recipe, bloom responses, evidence and the per-bag standard toggle. */
module.exports = async L => {
  const { check, assert, eq, has, app, bean, brew, all, text, count, settle, reload } = L;
  const bag = o => bean(Object.assign({ id: 'a1', name: 'Adapt Bag', roastDate: L.iso(14), shopGrind: { kind: 'numeric', value: 6, grinder: 'Café grinder' } }, o));
  const advice = async (cups, o = {}, water = 300) => {
    const a = await app({ seed: { beans: [bag(o)], brews: cups.map((c, i) => brew('a1', Object.assign({ ago: cups.length - i }, c))) } });
    return Object.assign(a, { ad: await a.page.evaluate(w => { const S = Bloom.app.state; return Bloom.insights.bagAdvice(S.beans[0], 'pourover', S.brews, S.settings, w, 'V60').ad; }, water) });
  };
  const bloomOf = ad => ad.changes.find(c => c.k === 'bloom');

  await check('lots of gas: 3.5x bloom (held to the 20% cap, 60 g), 60 s, swirl then settle', async () => {
    const { ad, page } = await advice([{ rating: 3, issues: ['gassy'] }]);
    eq([ad.opts.bloomMult, ad.opts.bloomS, ad.opts.bloomHow], [3.5, 60, 'settle']); eq(ad.changes.length, 1, 'bloom report alone is the only change');
    has(await text(page, '.sched'), '+60 g'); has(await text(page, '.sched'), 'wait 1 min');
  });
  await check('dry bloom: 3.5x with swirl', async () => { const { ad } = await advice([{ rating: 3, issues: ['dry-clumps'] }]); eq([ad.opts.bloomMult, ad.opts.bloomHow], [3.5, 'swirl']); });
  await check('gassy and dry together: stir', async () => { const { ad } = await advice([{ rating: 3, issues: ['gassy', 'dry-clumps'] }]); eq(ad.opts.bloomHow, 'stir'); });
  await check('barely bloomed: 30 s at 2.5 to 3x', async () => { const { ad } = await advice([{ rating: 3, issues: ['flat-bloom'] }]); eq(ad.opts.bloomS, 30); assert(ad.opts.bloomMult >= 2.5 && ad.opts.bloomMult <= 3); assert(bloomOf(ad)); });
  await check('flat and sour on an old bag: hotter water leads, freshness note', async () => {
    const { ad } = await advice([{ rating: 2.5, issues: ['flat-bloom', 'sour'], tempC: 94 }], { roastDate: L.iso(50) });
    eq(ad.changes[0].k, 'temp'); assert(ad.changes.some(c => c.k === 'fresh'), JSON.stringify(ad.changes.map(c => c.k)));
  });
  await check('slow over 400 g in a V60: two pours kept (3 rows) and split-batch note', async () => {
    const { ad } = await advice([{ rating: 2.5, waterG: 500, doseG: 30, totalS: 320, issues: ['slow-drawdown'] }], {}, 500);
    eq(ad.opts.pours, 3); has(ad.splitBatch || '', '500 g'); assert(/ask the café/.test(ad.nextBagNote || ''), 'no next bag note');
  });
  await check('slow at 300 g: one bloom and one pour, no split', async () => { const { ad } = await advice([{ rating: 2.5, totalS: 320, issues: ['slow-drawdown'] }]); eq([ad.opts.pours, ad.splitBatch], [2, null]); });
  await check('a best cup of 4 or more is repeated', async () => {
    const { ad } = await advice([{ rating: 4.5, tempC: 93, variant: 'adjusted', adjustments: [{ k: 'temp', v: 93, d: -2 }] }, { rating: 2, issues: ['bitter'] }]); eq([ad.mode, ad.tempC], ['repeat', 93], 'the best cup, exactly as brewed');
  });
  await check('an adjustment that did not help is set aside', async () => {
    const { ad } = await advice([{ rating: 3, issues: ['bitter'], totalS: 195 }, { rating: 2, issues: ['bitter'], totalS: 195, variant: 'adjusted', adjustments: [{ k: 'temp', v: 93, d: -2 }] }]);
    assert(!ad || !ad.changes.some(c => c.k === 'temp'), JSON.stringify(ad && ad.changes.map(c => c.k)));
  });
  await check('evidence: cups-based line with several cups, single-cup wording otherwise', async () => {
    const cups = [1, 2, 3, 4].map(() => ({ rating: 2, issues: ['sour'], totalS: 100 })).concat([1, 2, 3, 4].map(() => ({ rating: 3.5, totalS: 200 }))).concat([{ rating: 2, issues: ['sour'], totalS: 100 }]);
    const many = await advice(cups); assert(/^Based on \d+ cups: /.test(many.ad.evidence), many.ad.evidence); eq(many.ad.basis, 'cups');
    const one = await advice([{ rating: 2, issues: ['sour'], totalS: 100 }]); assert(/^From this cup only\. Last cup: 1:40/.test(one.ad.evidence), one.ad.evidence);
    await one.page.click('#b-card .adj'); has((await text(one.page, '.sheet')).toUpperCase(), 'EVIDENCE'); await one.page.click('.sheet [data-why]'); has(await text(one.page, '.sheet >> nth=-1'), 'first guess');
  });
  await check('sour and bitter together: evenness first, no temperature change', async () => {
    const cups = [1, 2, 3, 4].map(() => ({ rating: 2.5, issues: ['sour', 'bitter'] }));
    const { ad } = await advice(cups); assert(ad.conflict, 'no conflict flag'); assert(!ad.changes.some(c => c.k === 'temp'), JSON.stringify(ad.changes.map(c => c.k)));
  });
  await check('ADJUSTED line, standard recipe toggle remembered per bag', async () => {
    const { page } = await advice([{ rating: 2, issues: ['sour'], totalS: 100 }]);
    has((await text(page, '#b-card .adj')).toUpperCase(), 'DIALLING IN · 1 CUP'); has(await page.locator('#b-card .adj .sr').textContent(), 'Adjusted for Adapt Bag'); eq(await count(page, '.sched .sr2'), 4);
    await page.click('#b-card .adj'); await page.click('.sheet [data-std]'); await settle(page, 500);
    has((await text(page, '#b-card .adj')).toUpperCase(), 'ADJUSTMENT OFF'); eq(await count(page, '.sched .sr2'), 3);
    await reload(page); has((await text(page, '#b-card .adj')).toUpperCase(), 'ADJUSTMENT OFF');
    eq(Object.keys(await page.evaluate(() => Bloom.db.ls.get('stdrecipe'))), ['a1']);
  });
  await check('a brew saves variant, adjustments and pour plan', async () => {
    const { page } = await advice([{ rating: 2, issues: ['sour'], totalS: 100 }]);
    await page.click('[data-act=brewing-now]'); await settle(page);
    const b = (await all(page, 'brews')).find(x => x.pending); eq([b.variant, b.pourPlan.pours, b.adjustments.length > 0], ['adjusted', 4, true]);
    eq(await count(page, '.bw .sched .sr2'), 4, 'brewing view shows the same plan');
  });
  await check('diagnosis "Next time" matches the Brew adjustment', async () => {
    const { page, ad } = await advice([{ id: 'd1', rating: 2, issues: ['sour'], totalS: 100 }]);
    await L.go(page, '#/journal'); await page.click('.jrow'); await page.click('.sheet [data-a=save]'); await settle(page);
    has(await text(page, '.sheet .one p'), 'Next time Bloom will use ' + ad.changes.find(c => c.role === 'primary').label);
  });
  await check('next bag note written after rating; an owner note is left alone', async () => {
    const { page } = await advice([{ id: 'n1', rating: 2, totalS: 320, issues: ['slow-drawdown'] }], { nextBagNote: 'my own note' });
    await page.evaluate(async () => Bloom.app.afterRate(Bloom.app.state.brews[0]));
    eq((await all(page, 'beans'))[0].nextBagNote, 'my own note');
    await page.evaluate(async () => { const b = Bloom.app.state.beans[0]; delete b.nextBagNote; await Bloom.app.afterRate(Bloom.app.state.brews[0]); });
    const b = (await all(page, 'beans'))[0]; eq(b.nextBagAuto, true); has(b.nextBagNote, 'Next bag');
  });
  await check('new bag: ratio nudged to usual strength (max 0.7), explained, switch-off per bag', async () => {
    const old = bean({ id: 'h1', name: 'History' }), fresh = bean({ id: 'new', name: 'New One', roaster: 'Elsewhere', country: 'Kenya', roastLevel: '', createdAt: Date.now() });
    const a = await app({ seed: { beans: [old, fresh], brews: [1, 2, 3, 4, 5].map(i => brew('h1', { rating: 4.5, doseG: 20, waterG: 300, ago: i })), ls: { last: { beanId: 'new', method: 'pourover', brewer: '', ml: 300, ratio: null } } } }), { page } = a;
    has(await text(page, '#b-ratio'), '1:16.0'); has(await text(page, '#b-card .adj'), 'Set to your usual strength');
    await page.click('#b-card .adj'); await page.click('.sheet [data-pal=off]'); await settle(page, 500); has(await text(page, '#b-ratio'), '1:16.7');
    await page.evaluate(() => { Bloom.db.ls.del('palateoff'); Bloom.db.settings.set({ usePalate: false }); }); await reload(page); has(await text(page, '#b-ratio'), '1:16.7');
  });
  await check('picker: one SUITS YOUR TASTE tag, list order unchanged, tap shows why', async () => {
    const beans = [bean({ id: 'h1', name: 'Loved', roaster: 'R1' }), bean({ id: 'h2', name: 'Kenya', country: 'Kenya', process: 'Natural', roastLevel: 'medium', createdAt: Date.now() }), bean({ id: 'h3', name: 'Meh', country: 'Brazil', process: 'Natural', roastLevel: 'dark' })];
    const brews = [1, 2, 3, 4].map(i => brew('h1', { rating: 5, ago: i })).concat([1, 2, 3].map(i => brew('h3', { rating: 2, ago: i + 4 })));
    const { page } = await app({ seed: { beans, brews } });
    const order = ['h1', 'h3', 'h2']; /* last brewed first, then newest; the taste tag never reorders */
    await page.click('[data-act=bag-picker]'); eq(await count(page, '.sheet [data-info]'), 1);
    eq(await page.locator('.sheet .pickrow[data-pick^=h]').evaluateAll(e => e.map(x => x.dataset.pick)), order);
    await page.click('.sheet [data-info]'); has(await text(page, '.sheet [data-why-suit]'), 'You score'); eq(await count(page, '.sheet'), 1);
  });
};
