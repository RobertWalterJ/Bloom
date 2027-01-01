'use strict';
/* The top ten of the second design review (_shots/review2/UX-REVIEW-2.md), one or two checks each. */
module.exports = async L => {
  const { check, assert, eq, has, lacks, app, bean, brew, all, text, count, settle, back, reload, go, seed, unfold, iso } = L;
  const bag = o => bean(Object.assign({ id: 'r1', name: 'Guji Uraga', bagNotes: ['Jasmine', 'Peach', 'Black tea'], roastDate: iso(12), shopGrind: { kind: 'shop', value: 'pourover' } }, o));
  const last = id => ({ last: { beanId: id, method: 'pourover', brewer: 'V60', ml: 300, ratio: null } });
  const quick = async page => { await page.click('[data-act=brewing-now]'); await settle(page); await page.click('#main [data-act=rate-now]'); await settle(page, 500); };
  const scrim = async page => { await page.locator('.scrim').last().click({ position: { x: 8, y: 8 } }); await settle(page, 500); };
  const reopen = async page => { await page.click('#b-banner [data-act=rate-now]'); await settle(page, 500); };

  /* 1 */
  await check('1. a single star then a tap outside keeps the star', async () => {
    const { page } = await app({ seed: { beans: [bag()] } }); await quick(page);
    await page.locator('.sheet [data-star="4"]').click(); await scrim(page); await reload(page); await reopen(page);
    eq(await page.getAttribute('.sheet .cups', 'aria-valuenow'), '4');
  });
  await check('1. the last tap of any kind is in the draft at once: time chip, note, JAR, pagehide', async () => {
    const { page } = await app({ seed: { beans: [bag()] } }); await quick(page);
    const draft = () => page.evaluate(() => Object.values(Bloom.db.ls.get('rdraft', {}))[0].data);
    await page.locator('.sheet [data-star="3"]').click(); eq((await draft()).rating, 3);
    await page.click('.sheet #q-chips [data-tt] >> nth=2'); assert((await draft()).timing.totalS > 0, 'time not kept');
    await page.click('.sheet [data-qg=notes] > summary'); await page.click('.sheet [data-bm="Peach|found"]'); eq((await draft()).bagMatch.Peach, 'found');
    await page.click('.sheet [data-qg=jar] > summary'); await page.click('.sheet [data-jar="acidity|1"]'); eq((await draft()).jar, { acidity: 1 });
    await page.locator('.sheet .cups').press('ArrowRight'); eq((await draft()).rating, 3.5);
  });
  await check('1. the full rating sheet keeps a single star through a tap outside', async () => {
    const { page } = await app({ seed: { beans: [bag()], brews: [brew('r1', { id: 'full1', rating: 2 })] }, hash: '#/journal' });
    await page.click('.jrow'); await settle(page); await page.locator('.sheet [data-star="5"]').click(); await page.click('.sheet header [data-close]'); await settle(page, 500);
    await page.click('.jrow'); await settle(page); eq(await page.getAttribute('.sheet .cups', 'aria-valuenow'), '5');
  });

  /* 2 */
  await check('2. ORIGINAL never covers the bag name at 360 to 430', async () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const { page } = await app({ seed: { beans: [bag({ photoIds: ['ph1'], name: 'Ethiopia Guji Uraga Washed Lot Seventeen' })] } });
    await page.evaluate(async p => { const blob = await (await fetch('data:image/png;base64,' + p)).blob(); await Bloom.db.put('photos', { id: 'ph1', beanId: 'r1', blob, thumb: blob }); }, png);
    await reload(page); await go(page, '#/bean/r1');
    for (const w of [360, 400, 430]) {
      await page.setViewportSize({ width: w, height: 800 }); await settle(page, 200);
      const r = await page.evaluate(() => { const g = s => document.querySelector(s).getBoundingClientRect(); const o = g('.origbtn'), hit = b => o.left < b.right && o.right > b.left && o.top < b.bottom && o.bottom > b.top;
        return { pos: getComputedStyle(document.querySelector('.origbtn')).position, name: hit(g('.bh-name')), fav: hit(g('.favbtn')), h: o.height }; });
      eq([r.pos, r.name, r.fav], ['absolute', false, false], 'at ' + w); assert(r.h >= 44, 'hit height ' + r.h);
    }
  });

  /* 3 */
  const ratioCups = () => [1, 2, 3, 4].map(i => brew('r2', { id: 'o' + i, rating: 4.5, doseG: 19, waterG: 300, ratio: 15.8, ago: 30 - i }))
    .concat([1, 2, 3, 4].map(i => brew('r1', { id: 'm' + i, rating: 3, ago: 20 - i })), [brew('r1', { id: 'm9', rating: 4, ago: 1 })]);
  const ratioSeed = () => ({ beans: [bag(), bag({ id: 'r2', name: 'Other Lot' })], brews: ratioCups(), ls: last('r1') });
  await check('3. evidence the recipe does not follow says why it holds, and names the pool', async () => {
    const { page } = await app({ seed: ratioSeed() });
    const ad = await page.evaluate(() => { const S = Bloom.app.state; return Bloom.insights.bagAdvice(S.beans.find(b => b.id === 'r1'), 'pourover', S.brews, S.settings, 300, 'V60').ad; });
    eq(ad.mode, 'confirm'); has(ad.evidence, '1:15.8'); has(ad.evidence, 'across your bags'); has(ad.evidence, 'Holding 1:16.7'); has(ad.evidence, 'repeat to confirm');
    await page.click('#b-card .adj'); has(await text(page, '.sheet .adjev'), 'Holding 1:16.7'); await page.click('.sheet header [data-close]'); await settle(page, 500);
    await go(page, '#/journal'); await page.click('.jrow[data-v=m9]'); await settle(page); await page.click('.sheet [data-a=save]'); await settle(page, 500);
    await page.click('.sheet [data-a=why]'); await settle(page); has(await text(page, '.sheet .basis'), 'Holding 1:16.7'); await back(page); await back(page);
    await go(page, '#/insights'); has(await text(page, '.nextc'), 'Holding 1:16.7'); await unfold(page);
    has(await text(page, '#sec-says'), 'Holding 1:16.7'); has(await text(page, '#sec-says .bagflow'), 'Next cup');
  });
  await check('3. the last cup reads as a time and a score, and is not "this cup only" when there are more', async () => {
    const { page } = await app({ seed: { beans: [bag()], brews: [1, 2].map(i => brew('r1', { id: 'l' + i, rating: 4, ago: 5 - i, totalS: 204 })) } });
    const ev = await page.evaluate(() => { const S = Bloom.app.state; return Bloom.insights.bagAdvice(S.beans[0], 'pourover', S.brews, S.settings, 300, 'V60').ad.evidence; });
    has(ev, 'Last cup: 3:24, scored 4'); lacks(ev, 'this cup only');
  });

  /* 4 */
  const styled = () => {
    const spec = id => bag({ id, name: 'Guji ' + id, style: 'specialty', styleAuto: false }), every = id => bag({ id, name: 'Tin ' + id, style: 'everyday', styleAuto: false, country: 'Brazil', region: '', roastLevel: 'dark', bagNotes: [] });
    const cups = (beanId, o) => [0, 1, 2].map(i => brew(beanId, Object.assign({ id: beanId + '-' + i, ago: 20 - i, rating: 4 + i / 2 }, o)));
    return { beans: [spec('s1'), spec('s2'), every('e1'), every('e2')], ls: last('e1'), brews: [...cups('s1', { ratio: 17, doseG: 17.6 }), ...cups('s2', { ratio: 17.2, doseG: 17.4, issues: ['sour'] }), ...cups('e1', { ratio: 15, doseG: 20 }), ...cups('e2', { ratio: 15.2, doseG: 19.7 })] };
  };
  await check('4. the style switch scopes contributors, goes-wrong, the numbers and the rest', async () => {
    const { page } = await app({ seed: styled(), hash: '#/insights' }); await unfold(page);
    eq(await count(page, '#sec-says .contribs .crow:first-child .chart.track circle.pt:not(.last)'), 6, 'contributor dots');
    has(await text(page, '#sec-numbers .isum'), '6 cups rated across 2 bags.'); eq(await count(page, '#sec-wrong'), 0, 'specialty issues shown under everyday');
    lacks(await text(page, '#sec-says .contribs'), '1:17'); lacks(await text(page, '#sec-boards'), 'Ethiopia');
    await page.locator('.styleswitch [data-v=all]').click(); await settle(page); await unfold(page);
    eq(await count(page, '#sec-says .contribs .crow:first-child .chart.track circle.pt:not(.last)'), 12); eq(await count(page, '#sec-wrong'), 1);
  });

  /* 5 */
  await check('5. defect notes never reach the taste map or the note counts', async () => {
    const cups = [4, 4.5, 3.5].map((r, i) => brew('r1', { id: 'd' + i, rating: r, ago: 5 - i, tasted: ['Honey', 'Cardboard'] })).concat([brew('r1', { id: 'd9', rating: 2, tasted: ['Ashy'] })]);
    const { page } = await app({ seed: { beans: [bag()], brews: cups }, hash: '#/insights' }); await unfold(page);
    const t = await page.locator('#sec-map').innerHTML(); lacks(t, 'Cardboard'); lacks(t, 'Ashy'); has(t, 'Honey');
  });
  const favSeed = () => {
    const beans = [['Nyeri Peaberry', 'light'], ['Huila Pitalito', 'light'], ['Cerrado Natural', 'light'], ['Sidama Bensa', 'light'], ['Kirinyaga', 'medium']].map(([name, r], i) => bag({ id: 'f' + i, name, roastLevel: r }));
    beans[2].status = 'tossed'; beans[2].endedAt = Date.now();
    beans.forEach((b, i) => { b.bagNotes = [['Peach'], ['Caramel'], ['Walnut'], ['Jasmine', 'Cocoa'], ['Blackcurrant']][i]; });
    const scores = [4.5, 4.5, 2, 4.4, 3], ratios = [16, 16.1, 16.05, 16.2, 15];
    return { beans, brews: beans.map((b, i) => brew(b.id, { id: 'fb' + i, rating: scores[i], ratio: ratios[i], ago: i + 1 })) };
  };
  await check('5. a tossed bag is not on the flavour compass, and the legend says so', async () => {
    const { page } = await app({ seed: favSeed(), hash: '#/insights' }); await unfold(page);
    eq(await count(page, '.compass .fd'), 4); eq(await count(page, '.compass .fd[href="#/bean/f2"]'), 0); has((await text(page, '#sec-compass')).toUpperCase(), 'TOSSED');
  });
  await check('5. every compass label sits by its own dot', async () => {
    for (const w of [360, 400]) {
      const s = favSeed(); s.beans[2].status = 'active';
      const { page } = await app({ seed: s, hash: '#/insights' }); await page.setViewportSize({ width: w, height: 800 }); await unfold(page); await settle(page);
      const bad = await page.evaluate(() => { const dots = [...document.querySelectorAll('.compass .fd')].map(a => ({ a, c: a.querySelector('.dot'), t: a.querySelector('.nm'), l: a.querySelector('.lead') }));
        const gap = (c, b) => { const x = +c.getAttribute('cx'), y = +c.getAttribute('cy'); return Math.hypot(Math.max(b.x - x, 0, x - b.x - b.width), Math.max(b.y - y, 0, y - b.y - b.height)) - +c.getAttribute('r'); };
        return dots.filter(d => d.t && !d.l).filter(d => { const b = d.t.getBBox(), own = gap(d.c, b); return own > 8 || dots.some(o => o !== d && gap(o.c, b) < own); }).map(d => d.t.textContent); });
      eq(bad, [], 'at ' + w);
    }
  });

  /* 6 */
  await check('6. brewing shows the time and the step, ticking, then draining; fits 360 x 780', async () => {
    const { page } = await app({ clock: new Date(2026, 5, 1, 8, 0, 0), seed: { beans: [bag()] } }); await page.setViewportSize({ width: 360, height: 780 });
    await page.click('[data-act=brewing-now]'); await page.clock.runFor(400);
    has(await text(page, '#b-el'), '0:0'); has(await text(page, '#b-step'), 'Bloom to'); has(await text(page, '#b-step'), 'next at 0:45');
    await page.clock.runFor(50000); assert(/^0:5\d$/.test(await text(page, '#b-el')), await text(page, '#b-el')); has(await text(page, '#b-step'), 'Pour 2 to');
    assert(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#b-el')).fontSize) >= 32), 'Doto under 32 px');
    await page.clock.runFor(180000); has(await text(page, '#b-step'), 'Draining · aim 2:30 to 3:30');
    eq(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), 0, 'scroll');
  });

  /* 7 */
  await check('7. the picker shows day, a word and five readable dots', async () => {
    const { page } = await app({ seed: { beans: [bag(), bag({ id: 'r3', name: 'Old', roastDate: iso(50) }), bag({ id: 'r4', name: 'New', roastDate: iso(2) })] } });
    await page.setViewportSize({ width: 360, height: 780 }); await page.click('[data-act=bag-picker]'); await settle(page);
    eq(await count(page, '.sheet .dm.fresh'), 0);
    const row = async id => (await text(page, '.sheet [data-pick=' + id + '] .cm')).toUpperCase();
    has(await row('r1'), 'DAY 12 · PEAK'); has(await row('r3'), 'DAY 50 · OLDER'); has(await row('r4'), 'DAY 2 · FRESH');
    eq(await count(page, '.sheet [data-pick=r1] .dm.five circle'), 5);
    assert(await page.evaluate(() => document.querySelector('.sheet [data-pick=r1] .dm.five circle').getBoundingClientRect().width >= 6), 'dots under 6 px');
  });

  /* 8 */
  await check('8. toasts cover neither the top bar, the primary button, nor a sheet footer', async () => {
    const { page } = await app({ seed: { beans: [bag()] } }); await page.setViewportSize({ width: 360, height: 780 });
    const clash = sels => page.evaluate(s => { const t = [...document.querySelectorAll('.toast')].pop().getBoundingClientRect(); return s.filter(q => { const b = document.querySelector(q).getBoundingClientRect(); return t.top < b.bottom && t.bottom > b.top; }); }, sels);
    await page.evaluate(() => Bloom.ui.toast('Saved.')); await settle(page, 300); eq(await clash(['#topbar', '.actionbar [data-act=brewing-now]', '.tabbar']), []);
    await page.evaluate(() => Bloom.ui.undoToast('Cup deleted.', () => {})); await settle(page, 300); eq(await clash(['#topbar', '.actionbar [data-act=brewing-now]', '.tabbar']), []);
    await quick(page); await page.click('.sheet [data-a=save]'); await settle(page, 300); eq(await clash(['.sheet footer', '.sheet header']), []);
  });
  await check('8. the Saved toast on the bag page keeps clear of Edit and every other button, scrolled or not', async () => {
    const { page } = await app({ seed: { beans: [bag({ id: 'r1' })] } }); await page.setViewportSize({ width: 412, height: 915 });
    await go(page, '#/bean/r1'); await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page); await page.click('.sheet [data-a=save]'); await settle(page, 700);
    const clash = () => page.evaluate(() => { const t = document.querySelector('#toasts .toast').getBoundingClientRect(); return [...document.querySelectorAll('#topbar, .tabbar, #main .btn, #main .acts button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && t.top < r.bottom && t.bottom > r.top; }).map(b => b.dataset.act || b.className); });
    has((await text(page, '#toasts')).toUpperCase(), 'SAVED.'); eq(await clash(), []);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await settle(page, 200); eq(await clash(), []);
  });
  await check('8. keep screen on is labelled in words', async () => {
    const { page } = await app({ seed: { beans: [bag()] }, init: () => { Object.defineProperty(navigator, 'wakeLock', { value: { request: () => Promise.resolve({ release() {}, addEventListener() {} }) } }); } });
    has((await text(page, '#b-wl')).toUpperCase(), 'STAY ON'); has((await page.getAttribute('#b-wl', 'aria-label')).toLowerCase(), 'stay on');
    assert(await page.evaluate(() => document.querySelector('#b-wl').getBoundingClientRect().right <= document.querySelector('.rcard').getBoundingClientRect().right + 0.5), 'past the card');
  });

  /* 9 */
  await check('9. half scores are hinted the first few times, then the hint goes', async () => {
    const { page } = await app({ seed: { beans: [bag()] } }); await quick(page);
    for (let i = 0; i < 3; i++) { has(await text(page, '.sheet'), 'left half'); await page.click('.sheet header [data-close]'); await settle(page, 500); await reopen(page); }
    lacks(await text(page, '.sheet'), 'left half');
  });
  await check('9. closed groups say what is inside or what was answered; the meta line is one line at 360', async () => {
    const { page } = await app({ seed: { beans: [bag({ name: 'A Very Long Coffee Name From A Very Long Estate Indeed' })] } }); await page.setViewportSize({ width: 360, height: 780 }); await quick(page);
    const sum = k => text(page, '.sheet [data-qg=' + k + '] > summary .qn');
    has((await sum('notes')).toLowerCase(), 'jasmine'); has((await sum('off')).toLowerCase(), 'sour'); has((await sum('bloom')).toLowerCase(), 'gas');
    await page.click('.sheet [data-qg=notes] > summary'); await page.click('.sheet [data-bm="Peach|found"]'); await page.click('.sheet [data-bm="Jasmine|found"]'); await page.click('.sheet [data-qg=notes] > summary');
    has((await sum('notes')).toLowerCase(), '2 of 3 found');
    const h = await page.evaluate(() => [...document.querySelectorAll('.sheet .rhead, .sheet .qg > summary')].map(e => e.getBoundingClientRect().height));
    assert(h[0] < 20 && h[1] < 20 && h.slice(2).every(x => x <= 46), 'wrapped: ' + h.join());
  });

  /* 10 */
  const rich = () => { const s = favSeed(); s.beans[0].bagNotes = ['Peach'];
    for (let i = 0; i < 9; i++) s.brews.push(brew('f0', { id: 'rich' + i, rating: [2, 3, 3.5, 3, 4, 4, 4.5, 3.5, 4.5][i], ago: 12 - i, ratio: i % 2 ? 16 : 15.2, tempC: 92 + (i % 3) * 2, tasted: ['Peach', 'Honey', 'Cocoa'], variant: 'adjusted', totalS: 170 + i * 8 }));
    s.ls = last('f0'); return s; };
  const small = page => page.evaluate(() => [...document.querySelectorAll('svg text')].filter(t => t.getBoundingClientRect().width).map(t => { const m = t.getScreenCTM(); return { t: t.textContent, px: parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.a, m.b) }; }).filter(x => x.px < 10.95).map(x => x.t + ' ' + x.px.toFixed(1)));
  await check('10. no chart text under 11 px at 360 wide: Insights, bag page, diagnosis', async () => {
    const { page } = await app({ seed: rich(), hash: '#/insights' }); await page.setViewportSize({ width: 360, height: 780 }); await unfold(page);
    await page.locator('[data-act=ins-open]').first().click(); await settle(page); await unfold(page); eq(await small(page), [], 'insights');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= 360), 'sideways');
    await go(page, '#/bean/f0'); eq(await small(page), [], 'bag page');
    await go(page, '#/journal'); await page.click('.jrow'); await page.click('.sheet [data-a=save]'); await settle(page, 600); eq(await small(page), [], 'diagnosis');
  });
  await check('10. Insights opens summary, shop, roasters and one thing to try; the rest is folded', async () => {
    const { page } = await app({ seed: rich(), hash: '#/insights' });
    eq(await page.locator('#main .iblock').evaluateAll(e => e.map(x => x.id)), ['sec-summary', 'sec-shop', 'sec-roasters', 'sec-try']); eq(await count(page, '.isec[open]'), 0);
    eq(await count(page, '#sec-map.isec, #sec-compass.isec, #sec-boards.isec'), 3); eq(await count(page, '.ihead .perstyle, #sec-summary .perstyle'), 0); eq(await count(page, '#sec-summary .ringf'), 1);
  });
};
