'use strict';
/* The dial-in model: per bag, converging, and carried across related roasts. */
module.exports = async L => {
  const { check, assert, eq, has, app, bean, brew, seed, text, count, settle, go } = L;
  const bag = o => bean(Object.assign({ id: 'a1', name: 'Holiday Blend', roastDate: L.iso(14), shopGrind: { kind: 'numeric', value: 6, grinder: 'Café grinder' } }, o));
  const advise = page => page.evaluate(() => { const S = Bloom.app.state, b = S.beans.find(x => x.id === 'a1'); const r = Bloom.insights.bagAdvice(b, 'pourover', S.brews, S.settings, 300, 'V60');
    return { state: r.profile.dial.state, mode: r.ad.mode, ratio: r.ad.ratio, temp: r.ad.tempC, changes: r.ad.changes.map(c => [c.k, c.role, c.say]), adj: r.ad.adjustments }; });
  /* brew the advice: returns the cup the app would save */
  const cup = (i, rating, extra = {}) => brew('a1', Object.assign({ id: 'k' + i, ago: 20 - i, rating }, extra));
  const run = async cups => { const a = await app({ seed: { beans: [bag()], brews: cups } }); return Object.assign(a, { r: await advise(a.page) }); };
  const hot = { tempC: 96, variant: 'adjusted', adjustments: [{ k: 'temp', v: 96, d: 2 }] };

  await check('exploring, then narrowing, then dialled in, then the advice stops changing', async () => {
    const a = [cup(1, 2.5, { tempC: 94, issues: ['sour'] })];
    eq((await run(a)).r.state, 'exploring');
    a.push(cup(2, 3.5, hot)); eq((await run(a)).r.state, 'narrowing');
    a.push(cup(3, 4.5, hot)); const c = (await run(a)).r; eq([c.state, c.mode], ['narrowing', 'confirm']); has(c.changes[0][2], '96 °C');
    a.push(cup(4, 4.5, hot)); const d = await run(a); eq([d.r.state, d.r.mode, d.r.temp], ['dialled', 'dialled', 96]);
    has((await text(d.page, '#b-card .adj')).toUpperCase(), 'DIALLED IN');
    a.push(cup(5, 4.5, hot)); const e = (await run(a)).r; eq([e.mode, e.temp, e.ratio, e.changes], [d.r.mode, d.r.temp, d.r.ratio, d.r.changes]);
    await d.page.click('#b-card .adj'); await d.page.click('.sheet [data-try="1"]'); await settle(d.page, 500);
    eq(await d.page.evaluate(() => Object.keys(Bloom.db.ls.get('tryone', {}))), ['a1']); has((await d.page.locator('#b-card .adj').textContent()).toUpperCase(), 'DIALLED IN');
    await go(d.page, '#/bean/a1'); has((await text(d.page, '.dialsec')).toUpperCase(), 'DIALLED IN');
    await go(d.page, '#/insights'); has((await text(d.page)).toUpperCase(), 'DIALLED IN');
  });
  await check('a failed change is never retried, and steps shrink when close', async () => {
    const cups = [cup(1, 3, { tempC: 96, issues: ['bitter'] }), cup(2, 2, { tempC: 94, issues: ['bitter'], variant: 'adjusted', adjustments: [{ k: 'temp', v: 94, d: -2 }] }), cup(3, 2.5, { tempC: 96, issues: ['bitter'] })];
    const r = (await run(cups)).r; assert(!r.changes.some(c => c[0] === 'temp' && /Drop/.test(c[2])), JSON.stringify(r.changes));
    assert(r.changes.filter(c => c[1] === 'primary').length <= 1);
    const first = (await run([cup(1, 3.5, { tempC: 94, issues: ['sour'] })])).r; eq([first.changes[0][0], first.temp], ['pours', null], 'contact before temperature');
    const close = (await run([cup(1, 3, { tempC: 94, issues: ['sour'] }), cup(2, 3.5, { tempC: 94, issues: ['sour'], variant: 'adjusted', adjustments: [{ k: 'pours', v: 4, bloomS: 50, swirl: 'standard' }] })])).r; eq(close.temp, 97, 'light roast base 96, one degree when close and pours already moved');
  });
  await check('A then B then A settles on the better-scored recipe', async () => {
    const r = (await run([cup(1, 3, { tempC: 94 }), cup(2, 3.5, { tempC: 98 }), cup(3, 2.5, { tempC: 94 })])).r;
    eq([r.mode, r.temp], ['settled', 98]);
  });
  await check('a dialled-in bag that drops a point is drifting, freshness first', async () => {
    const a = await run([cup(1, 4.5, { tempC: 96 }), cup(2, 4.5, { tempC: 96 }), cup(3, 3, { tempC: 96, issues: ['sour'] })]);
    eq(a.r.state, 'drifting'); eq(a.r.changes[0][0], 'fresh'); has(a.r.changes[0][2].toLowerCase(), 'freshness'); has((await text(a.page, '#b-card .adj')).toUpperCase(), 'DRIFTING');
  });
  await check('sparse and messy cups never produce wild advice', async () => {
    const r = (await run([cup(1, 1, { tempC: null, doseG: 0, waterG: 0, ratio: null, timing: { totalS: 0 }, issues: ['sour', 'bitter'] }), cup(2, null), cup(3, 0.5, { tempC: 20, at: Date.now() + 9e11, issues: ['weak'] })])).r;
    assert(r.temp == null || (r.temp >= 85 && r.temp <= 98), 'temp ' + r.temp); assert(r.ratio == null || (r.ratio >= 13 && r.ratio <= 19), 'ratio ' + r.ratio);
  });

  const old = o => bean(Object.assign({ id: 'old', name: 'Holiday Blend', status: 'finished', roastDate: L.iso(90) }, o));
  const good = (id, i, extra) => brew(id, Object.assign({ id: id + i, ago: 40 - i, rating: 4.5, tempC: 93, doseG: 20, waterG: 300, ratio: 15 }, extra));
  const fresh = o => bean(Object.assign({ id: 'new', name: 'Holiday Blend', createdAt: Date.now() }, o));
  const start = async (beans, brews) => app({ seed: { beans, brews, ls: { last: { beanId: 'new', method: 'pourover', brewer: 'V60', ml: 300, ratio: null } } } });
  await check('the same coffee re-bought starts from the dialled-in recipe, says so, and can be turned off', async () => {
    const { page } = await start([old(), fresh()], [good('old', 1), good('old', 2)]);
    has(await text(page, '#b-card .adj'), 'Starting from your dialled-in Holiday Blend recipe'); has(await text(page, '#b-ratio'), '1:15.0'); has(await text(page, '.rmeta'), '93 °C');
    await page.click('#b-card .adj'); await page.click('.sheet [data-std]'); await settle(page, 500);
    has(await text(page, '#b-ratio'), '1:16.7'); has((await text(page, '#b-card .adj')).toUpperCase(), 'STANDARD RECIPE');
  });
  await check('similar coffees come next, then the roast-level cups, then the defaults', async () => {
    const similar = await start([old({ name: 'Other lot' , country: 'Kenya' }), fresh({ name: 'New lot', country: 'Peru' })], [good('old', 1), good('old', 2)]);
    has(await text(similar.page, '#b-card .adj'), 'similar');
    const beans = [old({ id: 'r1', name: 'A', roaster: 'X', country: 'Kenya' }), old({ id: 'r2', name: 'B', roaster: 'Y', country: 'Brazil', process: 'Natural' }), fresh({ name: 'C', roaster: 'Z', country: 'Peru', process: 'Honey' })];
    const prior = await start(beans, [good('r1', 1), good('r2', 2), good('r1', 3)]);
    has(await text(prior.page, '#b-card .adj'), 'Starting from your light roast cups (2 bags)'); has(await text(prior.page, '.rmeta'), '93 °C'); has(await text(prior.page, '#b-ratio'), '1:15.0');
    await go(prior.page, '#/insights'); await L.unfold(prior.page); has((await text(prior.page)).toUpperCase(), 'BY ROAST');
    const none = await start([fresh({ name: 'C', roaster: 'Z', country: 'Peru' })], []);
    eq(await count(none.page, '#b-card .adj'), 0); has(await text(none.page, '#b-ratio'), '1:16.7');
  });
  for (const [w, h] of [[400, 860], [360, 780]]) await check('Brew fits at ' + w + 'x' + h + ' with the dial-in line and the starting line', async () => {
    for (const data of [{ beans: [bag()], brews: [cup(1, 4.5, hot), cup(2, 4.5, hot), brew('a1', { id: 'p', rating: null, pending: true, ago: 0.001 })], ls: { pdismiss: { p: 1 } } },
      { beans: [old(), fresh({ roastDate: L.iso(3) })], brews: [good('old', 1), good('old', 2)], ls: { last: { beanId: 'new', ml: 300 } } }]) {
      const { page } = await app(); await page.setViewportSize({ width: w, height: h }); await seed(page, data); await settle(page);
      assert(await count(page, '#b-card .adj'), 'no line');
      const f = await page.evaluate(() => ({ s: document.documentElement.scrollHeight, end: document.querySelector('.sched .send').getBoundingClientRect().bottom, bar: document.querySelector('.actionbar').getBoundingClientRect().top }));
      assert(f.s <= h && f.end <= f.bar, JSON.stringify(f));
    }
  });
};
