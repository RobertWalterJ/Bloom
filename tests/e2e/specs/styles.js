'use strict';
/* Coffee styles (v18): suggestion and migration, a profile per style, the style nudge, just-about-right answers, temperature last, and sync of the field.
   Everyday cups here are strong and dark and score well; specialty cups are light and bright and score well. */
const fs = require('fs');
const path = require('path');
module.exports = async L => {
  const { check, assert, eq, has, lacks, app, bean, brew, all, text, count, settle, back, seed, go, reload, iso } = L;
  const spec = (id, o) => bean(Object.assign({ id, name: 'Guji ' + id, roaster: 'Hale Coffee', bagNotes: ['Jasmine', 'Peach'], roastDate: iso(14), weightG: 250, price: 24 }, o));
  const every = (id, o) => bean(Object.assign({ id, name: 'Tin ' + id, roaster: 'Corner Mart', country: 'Brazil', region: '', process: '', roastLevel: 'dark', bagNotes: [], weightG: 900, price: 18 }, o));
  const cups = (beanId, n, o) => Array.from({ length: n }, (_, i) => brew(beanId, Object.assign({ id: beanId + '-' + i, ago: 20 - i, rating: 4.5 }, o)));
  const two = () => ({
    beans: [spec('s1'), spec('s2'), every('e1'), every('e2')],
    brews: [...cups('s1', 3, { doseG: 17.6, waterG: 300, ratio: 17, tasted: ['Jasmine', 'Peach'], attrs: { acidity: 5, body: 2 } }), ...cups('s2', 3, { doseG: 17.6, waterG: 300, ratio: 17, tasted: ['Jasmine'], attrs: { acidity: 4 } }),
      ...cups('e1', 3, { doseG: 20, waterG: 300, ratio: 15, tasted: ['Dark chocolate'], attrs: { body: 5, acidity: 1 } }), ...cups('e2', 3, { doseG: 20, waterG: 300, ratio: 15, rating: 4, tasted: ['Dark chocolate'], attrs: { body: 5 } })]
  });
  const styled = d => { d.beans.forEach(b => { b.style = b.id[0] === 's' ? 'specialty' : 'everyday'; }); return d; };
  const onBrew = id => ({ last: { beanId: id, method: 'pourover', brewer: '', ml: 300, ratio: null } });
  const sec = async (page, title) => { await L.unfold(page); if (title === 'SUMMARY') return text(page, '#sec-summary'); const s = page.locator('.isec, .iblock', { has: page.locator('.ibar', { hasText: title }) }); return (await s.count()) ? s.first().innerText() : ''; };

  await check('suggestion: house roasters and origin detail, never price alone', async () => {
    const { page } = await app();
    const r = await page.evaluate(() => [
      { roaster: 'The Hub', roastLevel: 'dark', price: 10, weightG: 900 }, { roaster: 'Corner Mart', price: 14, weightG: 900 }, { roaster: 'Corner Mart', price: 22, weightG: 340 },
      { roaster: 'Corner Mart' }, { roaster: 'X', roastLevel: 'dark', country: 'Brazil' }, { roaster: 'X', country: 'Kenya', process: 'Washed' }, {}
    ].map(b => Bloom.calc.suggestStyle(b, [])));
    eq(r, ['specialty', 'everyday', 'everyday', 'everyday', 'everyday', 'everyday', 'everyday']);
    eq(await page.evaluate(() => Bloom.calc.suggestStyle({ id: 'n', roaster: 'Corner Mart' }, [{ id: 'a', roaster: 'corner mart', style: 'specialty', styleAuto: false }, { id: 'b', roaster: 'Corner Mart', style: 'specialty', styleAuto: false }])), 'specialty');
  });
  await check('existing bags are given a style once, without a new edit time', async () => {
    const d = two(); d.beans.forEach(b => { b.updatedAt = 1000; });
    const { page } = await app({ seed: d });
    await page.evaluate(() => Promise.all(Bloom.app.state.beans.map(b => { const c = Object.assign({}, b, { updatedAt: 1000 }); delete c.style; return Bloom.db.put('beans', c, { silent: true }); })));
    await reload(page); await settle(page);
    const beans = await all(page, 'beans'); eq(beans.map(b => b.id + ':' + b.style).sort(), ['e1:everyday', 'e2:everyday', 's1:specialty', 's2:specialty']); eq([...new Set(beans.map(b => b.updatedAt))], [1000]);
  });
  await check('two profiles differ and Insights shows both, starting on the style of the bag on Brew', async () => {
    const { page } = await app({ seed: Object.assign(styled(two()), { ls: onBrew('e1') }), hash: '#/insights' });
    let like = await sec(page, 'SUMMARY'); has(like.toUpperCase(), 'RESTS ON 6 RATED MASS-MARKET CUPS'); has(like, '1:15'); lacks(like.toLowerCase(), 'jasmine'); has(await sec(page, 'IN THE SHOP'), 'Dark chocolate'); lacks(await sec(page, 'IN THE SHOP'), 'Jasmine');
    has(await text(page, '.perstyle'), 'SPECIALTY 4.5 · MASS MARKET 4.3'); lacks(await sec(page, 'LEADERBOARDS'), 'Guji');
    await page.locator('.styleswitch [data-v=specialty]').first().click(); await settle(page);
    like = await sec(page, 'SUMMARY'); has(like.toUpperCase(), 'RATED SPECIALTY CUPS'); has(like, '1:17'); has(await sec(page, 'IN THE SHOP'), 'Jasmine'); lacks(await sec(page, 'LEADERBOARDS'), 'Brazil');
    await page.locator('.styleswitch [data-v=all]').first().click(); await settle(page); has((await sec(page, 'SUMMARY')).toUpperCase(), 'RESTS ON 12 RATED CUPS');
  });
  await check('one style only: no switch, no per-style line', async () => {
    const d = styled(two()); const { page } = await app({ seed: { beans: d.beans.slice(0, 2), brews: d.brews.slice(0, 6) }, hash: '#/insights' });
    eq([await count(page, '.styleswitch'), await count(page, '.perstyle')], [0, 0]);
  });
  await check('a new everyday bag starts at the everyday strength, a specialty one at the specialty strength', async () => {
    const d = styled(two()); d.beans.push(every('e3', { style: 'everyday', roastLevel: '' }), spec('s3', { style: 'specialty', roastLevel: '', country: 'Peru', roaster: 'Detour Coffee' }));
    const { page } = await app({ seed: Object.assign(d, { ls: onBrew('e3') }) });
    const e = await page.evaluate(() => [Bloom.app.palNow(Bloom.app.state.beans.find(b => b.id === 'e3')).strength.around, Bloom.app.palNow(Bloom.app.state.beans.find(b => b.id === 's3')).strength.around]);
    eq(e, [15.5, 17]); const r = +(await text(page, '#b-ratio')).replace('1:', ''); assert(r < 16.7, 'everyday ratio ' + r);
    await page.click('#b-card .adj'); has(await text(page, '.sheet'), 'mass-market pour overs'); await back(page);
    await seed(page, { ls: onBrew('s3') }); assert(+(await text(page, '#b-ratio')).replace('1:', '') >= 16.7);
  });
  await check('a style with under 3 rated cups falls back to all cups, as an early read', async () => {
    const d = styled(two()); d.brews = d.brews.filter(b => b.beanId[0] === 's').concat(d.brews.filter(b => b.beanId === 'e1').slice(0, 2));
    const { page } = await app({ seed: d });
    eq(await page.evaluate(() => { const S = Bloom.app.state, p = Bloom.insights.styleProfile(S.brews, S.beans, S.beans.find(b => b.id === 'e2'), S.settings); return [p.fallback, p.confLabel, p.n]; }), [true, 'early read', 8]);
  });
  await check('price and roaster never enter what you like', async () => {
    const d = styled(two()); d.beans.push(every('e9', { style: 'everyday', roaster: 'Bad Mart' })); d.brews.push(...cups('e9', 4, { rating: 1.5 }));
    const { page } = await app({ seed: d });
    const p = await page.evaluate(() => { const S = Bloom.app.state, p = Bloom.insights.palate(S.brews, S.beans, { style: 'everyday', min: 3 }); return [p.sentence, p.less]; });
    lacks(p.join(' '), 'Mart');
  });
  await check('custom style: added in Settings, picked on the bag page, removed again', async () => {
    const { page } = await app({ seed: styled(two()), hash: '#/settings' });
    await page.click('#more-d summary'); await page.fill('#st-name', 'Decaf'); await page.click('[data-act=style-add]'); await settle(page);
    has(await text(page, '#set-styles'), 'Decaf'); await go(page, '#/bean/e1'); await L.unfold(page); await page.click('.stylepick [data-style=c-decaf]'); await settle(page);
    eq((await all(page, 'beans')).find(b => b.id === 'e1').style, 'c-decaf');
    await go(page, '#/settings'); await page.click('[data-act=style-del]'); await settle(page);
    await go(page, '#/bean/e1'); eq(await page.locator('.stylepick [aria-pressed=true]').innerText(), 'Mass market');
  });
  await check('bag form: the style follows what you type until you tap one', async () => {
    const { page } = await app({ hash: '#/shelf' });
    await page.click('[data-act=add-bag] >> nth=0'); const on = () => page.locator('#f-style [aria-pressed=true]').innerText();
    eq(await on(), 'Mass market');
    await L.unfold(page); await page.fill('[data-f=roaster]', 'Corner Mart'); await page.fill('[data-f=weightG]', '340'); await page.fill('[data-f=price]', '24'); eq(await on(), 'Mass market');
    await page.fill('[data-f=region]', 'Huila'); eq(await on(), 'Mass market'); await page.fill('[data-f=roastDate]', iso(5)); eq(await on(), 'Specialty');
    await page.click('#f-style [data-style=everyday]'); await page.fill('[data-f=price]', '30'); eq(await on(), 'Mass market');
    await page.fill('[data-f=name]', 'House Blend'); await page.click('.sheet [data-a=save]'); await settle(page, 600);
    eq((await all(page, 'beans'))[0].style, 'everyday');
  });

  /* just about right */
  const pend = (extra = {}) => ({ beans: [spec('s1', { style: 'specialty', bagNotes: ['Jasmine', 'Peach', 'Bergamot'] })], brews: [brew('s1', Object.assign({ id: 'p1', rating: null, pending: true, ago: 0.001 }, extra))], ls: { pdismiss: { p1: 1 } } });
  const fits = page => page.evaluate(() => { const b = document.querySelector('.sheet .body'); return b.scrollHeight - b.clientHeight; });
  await check('quick sheet: the answers are folded away by default and the sheet fits one screen at 400 x 860', async () => {
    const { page } = await app({ seed: pend() });
    await page.click('#b-banner [data-act=rate-now]'); await settle(page, 500);
    eq(await page.locator('#q-jar').isVisible(), false); assert(await fits(page) <= 0, 'scrolls by ' + await fits(page)); has(await text(page, '.sheet'), 'HOW MUCH YOU LIKED IT');
    await page.click('.sheet [data-jartoggle]'); eq(await page.locator('#q-jar').isVisible(), true); eq(await count(page, '#q-jar .jarrow'), 3);
    await page.click('[data-jar="strength|1"]'); await page.click('[data-jar="acidity|0"]'); await page.click('[data-jar="bitterness|1"]'); await page.click('[data-jar="bitterness|1"]');
    await page.click('.sheet [data-star="3"]'); await page.click('.sheet [data-a=save]'); await settle(page, 800);
    eq((await all(page, 'brews'))[0].jar, { strength: 1, acidity: 0 }); eq(await page.evaluate(() => Bloom.db.ls.get('jaropen')), true);
    await page.click('.sheet [data-a=edit]'); eq(await page.locator('#r-jar').getAttribute('open') != null, true);
    await page.click('.sheet [data-cool]'); await page.click('.sheet [data-a=save]'); await settle(page, 600); eq((await all(page, 'brews'))[0].tastedCool, true);
  });
  await check('import cleaning keeps only -1, 0 and 1', async () => {
    const { page } = await app();
    const r = await page.evaluate(() => Bloom.db.clean('brews', { id: 'x', method: 'pourover', jar: { strength: 7, acidity: '1', bitterness: -1, other: 1 }, tastedCool: 'yes' }).rec);
    eq([r.jar, r.tastedCool], [{ bitterness: -1 }, undefined]);
  });
  await check('what costs you most: only with 3 cups on each side', async () => {
    const mk = (n, v, rating, at) => cups('s1', n, { rating, jar: { strength: v } }).map((c, i) => Object.assign(c, { id: at + i }));
    const bag = spec('s1', { style: 'specialty' });
    const few = await app({ seed: { beans: [bag], brews: [...mk(2, 1, 3, 'a'), ...mk(4, 0, 4, 'b')] }, hash: '#/insights' });
    lacks(await text(few.page), 'WHAT COSTS YOU MOST');
    const enough = await app({ seed: { beans: [bag], brews: [...mk(3, 1, 3, 'a'), ...mk(4, 0, 4, 'b')] }, hash: '#/insights' });
    has(await sec(enough.page, 'WHAT GOES WRONG'), 'Too strong costs you about 1.0 points (3 cups, against 4 just right)');
  });
  const advice = async (c, o = {}) => {
    const a = await app({ seed: { beans: [spec('s1', Object.assign({ style: 'specialty' }, o))], brews: c.map((x, i) => brew('s1', Object.assign({ ago: c.length - i }, x))) } });
    return a.page.evaluate(() => { const S = Bloom.app.state; return Bloom.insights.bagAdvice(S.beans[0], 'pourover', S.brews, S.settings, 300, 'V60').ad; });
  };
  await check('"too strong" drives a ratio change first, "too weak" the other way', async () => {
    const s = await advice([{ rating: 3, jar: { strength: 1 }, issues: ['sour'], totalS: 100 }]); eq([s.changes[0].k, s.changes[0].rule], ['ratio', 'jar']); assert(s.ratio > 16.7, 'ratio ' + s.ratio);
    const w = await advice([{ rating: 3, jar: { strength: -1 } }]); eq(w.changes[0].k, 'ratio'); assert(w.ratio < 16.7);
    const right = await advice([{ rating: 3, issues: ['strong'], jar: { strength: 0 } }]); assert(!right.changes.some(c => c.k === 'ratio'), 'just right overrides the chip');
  });
  await check('temperature is not the first lever for a sour fast cup, nor for a sour or bitter cup on time', async () => {
    for (const [c, k] of [[{ issues: ['sour', 'fast-drawdown'], totalS: 100 }, 'pours'], [{ jar: { acidity: 1 } }, 'pours'], [{ jar: { bitterness: 1 } }, 'pours'], [{ jar: { acidity: -1 } }, 'pours']]) {
      const ad = await advice([Object.assign({ rating: 3 }, c)]); eq([ad.changes[0].k, ad.changes.filter(x => x.role === 'primary').length], [k, 1], JSON.stringify(c)); eq(ad.changes.some(x => x.k === 'temp'), false);
    }
  });
  await check('evidence temperature steps are at most 2 degrees', async () => {
    const { page } = await app({ seed: styled(two()) });
    const d = await page.evaluate(() => { const base = Bloom.calc.standardBase(null, 'pourover', 'V60', Bloom.db.settings.get(), 300); const ad = Bloom.calc.adapt(base, { method: 'pourover', flow: 'ok', taste: {}, fixed: true, best: { rating: 1 }, evid: { use: true, signals: [{ kind: 'tempTo', v: 80, line: 'x', conf: 'weak' }] } }, null); return ad.tempC - base.tempC; });
    eq(d, -2);
  });
  await check('notes check: a delicate note missed only hot counts half once cooling is in use', async () => {
    const run = async cool => { const { page } = await app({ seed: { beans: [spec('s1', { style: 'specialty' })], brews: [brew('s1', { rating: 3, bagMatch: { Jasmine: 'missed', Peach: 'found' } }), brew('s1', { rating: 3, tastedCool: cool || undefined })] } });
      return page.evaluate(() => { const S = Bloom.app.state; return Bloom.insights.noteAccuracy(Bloom.insights.ctx(S.beans, S.brews)).overall.pct; }); };
    eq([await run(false), await run(true)], [50, 67]);
  });
  await check('the style and custom styles are part of what syncs', async () => {
    const { page } = await app({ seed: styled(two()), hash: '#/bean/e1' });
    await page.evaluate(() => Bloom.db.ls.set('sync', { url: 'http://localhost:1', key: 'k'.repeat(32) }));
    await L.unfold(page); await page.click('.stylepick [data-style=specialty]'); await settle(page);
    const out = await page.evaluate(async () => (await Bloom.db.outboxAll()).map(e => e.store + ':' + e.id));
    assert(out.includes('beans:e1'), out.join());
    await page.evaluate(() => Bloom.db.settings.set({ styles: [{ id: 'c-decaf', name: 'Decaf' }] })); await settle(page);
    assert((await page.evaluate(async () => (await Bloom.db.outboxAll()).map(e => e.store))).includes('settings'));
  });

  await check('screenshots', async () => {
    const dir = path.join(L.ROOT, '_shots/styles'); fs.mkdirSync(dir, { recursive: true });
    for (const theme of ['light', 'dark']) {
      const a = await app({ theme }), { page } = a;
      const d = styled(two());
      d.brews.forEach((b, i) => { b.jar = { strength: i % 4 === 0 ? 1 : 0 }; if (i % 4 === 0) b.rating = 3; });
      d.brews.push(brew('s1', { id: 'p1', rating: null, pending: true, ago: 0.001 }));
      d.beans[0].bagNotes = ['Jasmine', 'Peach', 'Bergamot'];
      await seed(page, Object.assign(d, { ls: Object.assign(onBrew('s1'), { pdismiss: { p1: 1 } }) }));
      const snap = async (n, o) => { await settle(page, 450); await page.screenshot(Object.assign({ path: path.join(dir, n + '__400-' + theme + '.png') }, o)); };
      await snap('brew');
      await go(page, '#/insights');
      for (const st of ['specialty', 'everyday', 'all']) { await page.locator('.styleswitch [data-v=' + st + ']').first().click(); await settle(page); await page.locator('#sec-shop').screenshot({ path: path.join(dir, 'like-' + st + '__400-' + theme + '.png') }); }
      await go(page, '#/'); await page.click('#b-banner [data-act=rate-now]'); await snap('quick-closed');
      await page.click('.sheet [data-jartoggle]'); await snap('quick-open'); await page.click('.sheet [data-jartoggle]'); await back(page);
      await go(page, '#/bean/e1'); await L.unfold(page); await page.locator('.stylepick').scrollIntoViewIfNeeded(); await snap('bag-page');
      await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page); await page.locator('#f-style').evaluate(e => e.scrollIntoView({ block: 'center' })); await snap('bag-form'); await back(page);
      await go(page, '#/settings'); await page.click('#more-d summary'); await page.locator('#set-styles').scrollIntoViewIfNeeded(); await snap('settings-styles');
      await a.ctx.close();
    }
  });
};
