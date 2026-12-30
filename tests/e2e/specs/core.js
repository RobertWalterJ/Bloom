'use strict';
/* The core loop: Brew fits, amount, ratio, method, Brewing now, follow-up, expiry, journal. */
module.exports = async L => {
  const { check, assert, eq, has, app, bean, brew, seed, all, text, count, settle, back, reload, go } = L;

  /* everything the owner needs must sit above the action bar without scrolling */
  const fit = page => page.evaluate(() => {
    scrollTo(0, 0);
    const r = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
    const dose = r('#b-dose'), end = r('.sched .send'), bar = r('.actionbar'), tabs = r('.tabbar');
    return { dose: Math.round(dose.bottom), schedEnd: Math.round(end.bottom), barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), tabTop: Math.round(tabs.top), wide: document.documentElement.scrollWidth };
  });
  const fits = async page => { const f = await fit(page); assert(f.schedEnd <= f.barTop + 1, 'schedule ends at y=' + f.schedEnd + ' but the action bar starts at y=' + f.barTop); assert(f.barBottom <= f.tabTop + 1, 'action bar under the tab bar'); eq(f.wide, 400, 'page width'); };

  const bag = bean({ id: 'c1', name: 'Ethiopia Guji (washed)', roastDate: L.iso(14), shopGrind: { kind: 'numeric', value: 6, grinder: 'Café grinder' } });
  for (const theme of ['light', 'dark']) {
    await check('brew fits at 400x860, empty notebook, ' + theme, async () => { const a = await app({ theme }); await fits(a.page); eq(a.errors, []); });
    await check('brew fits, one bag, ' + theme, async () => { const a = await app({ theme, seed: { beans: [bag] } }); await fits(a.page); await a.page.screenshot({ path: L.ROOT + '/_shots/audit/ref-brew-' + theme + '.png' }); });
  }
  await check('brew fits, sample notebook loaded', async () => { const a = await app(); await a.page.click('[data-act=load-sample]'); await settle(a.page); await fits(a.page); });
  await check('brew fits, adjusted recipe + fresh-roast note + 4 pours', async () => {
    const b = bean({ id: 'c2', name: 'Ethiopia Yirgacheffe Konga Natural Anaerobic Lot 12', roastDate: L.iso(3), shopGrind: { kind: 'numeric', value: 6, grinder: 'Café grinder' } });
    const a = await app({ seed: { beans: [b], brews: [brew('c2', { rating: 2, issues: ['sour', 'fast-drawdown'], totalS: 100 })] } });
    assert(await count(a.page, '#b-card .adj'), 'no ADJUSTED line');
    eq(await count(a.page, '.sched .sr2'), 4, 'schedule rows');
    await fits(a.page);
  });
  await check('brew fits, waiting-for-rating banner and adjusted line', async () => {
    const a = await app({ seed: { beans: [bag], brews: [brew('c1', { rating: 2, issues: ['sour', 'fast-drawdown'], totalS: 100, ago: 2 }), brew('c1', { id: 'p1', rating: null, pending: true, ago: 0.01 })], ls: { pdismiss: { p1: 1 } } } });
    assert(await count(a.page, '#b-banner'), 'no banner');
    await fits(a.page);
  });

  /* the same promise on a smaller phone, and in the states that add lines: nothing scrolls, the last pour and drawdown line stay above the action bar */
  const sizes = [[400, 860], [360, 780]];
  const bad = () => brew('c1', { rating: 2, issues: ['sour', 'fast-drawdown'], totalS: 100, ago: 2 });
  const waiting = beanId => brew(beanId, { id: 'p1', rating: null, pending: true, ago: 0.01 });
  const states = {
    'no bag': {},
    'no bag, rating waiting': { brews: [waiting('')], ls: { pdismiss: { p1: 1 } } },
    'rating waiting and adjusted line': { beans: [bag], brews: [bad(), waiting('c1')], ls: { pdismiss: { p1: 1 } } },
    'rating waiting, adjusted, fresh blend': { beans: [bean({ id: 'c1', blend: true, roastDate: L.iso(3), country: 'Ethiopia + Honduras', components: [{ country: 'Ethiopia' }, { country: 'Honduras' }] })], brews: [bad(), waiting('c1')], ls: { pdismiss: { p1: 1 } } }
  };
  for (const [w, h] of sizes) for (const [name, data] of Object.entries(states)) await check('brew fits at ' + w + 'x' + h + ' without scrolling: ' + name, async () => {
    const { page } = await app(); await page.setViewportSize({ width: w, height: h }); await seed(page, data); await settle(page);
    const f = await page.evaluate(() => { const b = s => document.querySelector(s).getBoundingClientRect(); const rows = [...document.querySelectorAll('.sched .sr2')];
      return { scroll: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, row: rows[rows.length - 1].getBoundingClientRect().bottom, end: b('.sched .send').bottom, bar: b('.actionbar').top, barEnd: b('.actionbar').bottom, tabs: b('.tabbar').top, banner: !!document.querySelector('#b-banner') }; });
    assert(f.scroll <= h, 'page scrolls: ' + f.scroll); eq(f.wide, w, 'page width');
    assert(f.row <= f.bar && f.end <= f.bar, 'schedule ends at ' + Math.round(f.end) + ', action bar at ' + Math.round(f.bar)); assert(f.barEnd <= f.tabs + 1, 'action bar under the tab bar');
    eq(f.banner, name.includes('waiting'), 'reminder');
    if (f.banner) assert(await page.locator('#b-banner [data-act=rate-now]').isVisible() && await page.locator('#b-banner [data-act=banner-dismiss]').isVisible(), 'reminder buttons');
  });

  await check('amount: chips, plus, minus, typed value and clamps', async () => {
    const { page } = await app({ seed: { beans: [bag] } });
    const dose = async () => +(await text(page, '#b-dose'));
    await page.click('[data-act=vol-set][data-v="500"]'); eq(await page.inputValue('#b-ml-in'), '500'); eq(await dose(), 29.9);
    await page.click('[data-step="10"]'); eq(await page.inputValue('#b-ml-in'), '510');
    await page.click('[data-step="-10"]'); eq(await page.inputValue('#b-ml-in'), '500');
    await page.fill('#b-ml-in', '420'); has(await text(page, '#b-water'), '420');
    await page.fill('#b-ml-in', '1500'); await page.locator('#b-ml-in').blur(); eq(await page.inputValue('#b-ml-in'), '1000');
    await page.fill('#b-ml-in', '5'); await page.locator('#b-ml-in').blur(); eq(+(await page.inputValue('#b-ml-in')) >= 100, true);
    await page.fill('#b-ml-in', '350'); await reload(page); eq(await page.inputValue('#b-ml-in'), '350', 'restored from bloom:last');
  });
  await check('ratio sheet changes strength, persists, resets', async () => {
    const { page } = await app({ seed: { beans: [bag] } });
    await page.click('#b-ratio'); await page.locator('.sheet .detent').press('End'); await settle(page);
    has(await text(page, '#rs-ratio'), '1:14.0'); await page.click('.sheet footer [data-close]'); await settle(page);
    has(await text(page, '#b-ratio'), '1:14.0'); eq(+(await text(page, '#b-dose')), 21.4);
    await page.click('#b-ratio'); await page.click('#ratio-reset'); has(await text(page, '#rs-ratio'), '1:16.7');
  });
  await check('method chip: French press shows steep steps, pour over returns', async () => {
    const { page } = await app({ seed: { beans: [bag] } });
    await page.click('.mchip'); await page.click('.sheet [data-m=frenchpress]'); await page.click('.sheet footer [data-close]'); await settle(page);
    const t = await text(page, '.sched'); has(t, 'Break crust'); has(t, 'Plunge');
    await page.click('.mchip'); await page.click('.sheet [data-m=pourover]'); await page.click('.sheet footer [data-close]'); await settle(page);
    has(await text(page, '.sched'), 'Bloom');
  });
  await check('method chip reads POUR OVER · V60 before the method sheet has ever been opened', async () => {
    const { page } = await app({ seed: { beans: [bag] } }); has(await text(page, '.mchip'), 'POUR OVER · V60');
  });
  await check('in-app timer link follows the timeOnScale setting', async () => {
    const { page } = await app({ seed: { beans: [bag] } });
    eq(await count(page, '.actionbar [data-act=start]'), 1);
    await page.evaluate(() => Bloom.db.settings.set({ timeOnScale: false })); await reload(page);
    eq(await count(page, '.actionbar [data-act=start]'), 0);
  });

  const NOW = new Date('2026-06-15T09:00:00-04:00');
  const clockApp = async () => {
    const a = await app({ clock: NOW });
    await seed(a.page, { beans: [bean({ id: 'c1', name: 'Guji', bagNotes: ['Peach', 'Jasmine'], roastDate: '2026-06-01' })] });
    return a;
  };
  const brewNow = async page => { await page.click('[data-act=brewing-now]'); await page.locator('#b-brewing').waitFor(); };
  const comeBack = async (page, min) => { await page.clock.fastForward(min * 60000); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.clock.runFor(500); };

  await check('Brewing now saves a pending, unrated brew and shows the brewing state', async () => {
    const { page } = await clockApp(); await brewNow(page);
    const [b] = await all(page, 'brews'); eq([b.pending, b.rating, b.beanId], [true, null, 'c1']);
    has(await text(page), 'BREWING');
  });
  await check('no follow-up before 3 minutes; opens after', async () => {
    const { page } = await clockApp(); await brewNow(page);
    await comeBack(page, 2); eq(await count(page, '.sheet.quick'), 0, 'opened early');
    await comeBack(page, 3); eq(await count(page, '.sheet.quick'), 1, 'did not open');
    await L.unfold(page); const t = await text(page, '.sheet.quick');
    ['Lots of gas', 'Barely bloomed', "Bloom didn't cover the bed", 'Sour', 'Bitter', 'Weak', 'Strong', 'More', 'More detail', 'I don’t remember', 'Discard'].forEach(w => has(t, w));
    has(t.toUpperCase(), 'BAG’S NOTES');
  });
  await check('follow-up opens on app open after 3 minutes', async () => {
    const { page } = await clockApp(); await brewNow(page); await page.clock.fastForward(5 * 60000); await page.reload(); await L.ready(page); await page.clock.runFor(500);
    eq(await count(page, '.sheet.quick'), 1);
  });
  await check('dismissing: banner on Brew, TO RATE in Journal, no second auto-open', async () => {
    const { page } = await clockApp(); await brewNow(page); await comeBack(page, 5);
    await page.click('.sheet header [data-close]'); await page.clock.runFor(600);
    eq(await count(page, '#b-banner'), 1, 'banner'); await comeBack(page, 5); eq(await count(page, '.sheet'), 0, 'reopened');
    await go(page, '#/journal'); await page.clock.runFor(300); has((await text(page)).toUpperCase(), 'TO RATE · 1'); has(await text(page), 'PENDING');
    await go(page, '#/'); await page.clock.runFor(300); await page.click('#b-banner [data-act=banner-dismiss]'); eq(await count(page, '#b-banner'), 0);
  });
  await check('leaving via "More detail" without saving still counts as dismissed (opens once)', async () => {
    const { page } = await clockApp(); await brewNow(page); await comeBack(page, 5);
    await page.click('.sheet [data-a=more]'); await page.clock.runFor(800);
    await page.click('.sheet header [data-close]'); await page.clock.runFor(800);
    await comeBack(page, 1); eq(await count(page, '.sheet.quick'), 0, 'quick sheet reopened by itself');
  });
  await check('Save needs a score, then stores rating, time and issues and shows the diagnosis', async () => {
    const { page } = await clockApp(); await brewNow(page); await comeBack(page, 5);
    await page.click('.sheet [data-a=save]'); eq((await all(page, 'brews'))[0].pending, true, 'saved without a score');
    await page.locator('.sheet [data-star="4"]').click({ position: { x: 30, y: 10 } });
    await page.fill('#q-total', '315'); eq(await page.inputValue('#q-total'), '3:15');
    await page.click('.sheet [data-qg=off] > summary'); await page.click('.sheet [data-is=sour]'); await page.click('.sheet [data-a=save]'); await page.waitForTimeout(300); await page.clock.runFor(800); await page.locator('.sheet.full').waitFor(); await page.clock.runFor(500);
    const [b] = await all(page, 'brews'); eq([b.pending, b.rating, b.timing.totalS, b.issues], [false, 4, 195, ['sour']]);
    has((await text(page, '.sheet.full')).toUpperCase(), 'NEXT TIME');
  });
  await check('half score: left half of the fourth dot gives 3.5', async () => {
    const { page } = await clockApp(); await brewNow(page); await comeBack(page, 5);
    await page.locator('.sheet [data-star="4"]').click({ position: { x: 3, y: 10 } }); eq(await page.getAttribute('.sheet .cups', 'aria-valuenow'), '3.5');
  });
  await check('slow time offers a one-tap clogged filter hint, not pre-selected', async () => {
    const { page } = await clockApp(); await brewNow(page); await comeBack(page, 6);
    await page.fill('#q-total', '430'); has(await text(page, '#q-hint'), 'Clogged filter?');
    eq(await page.getAttribute('.sheet #q-is [data-is=clogged]', 'aria-pressed'), 'false');
  });
  await check("I don't remember: kept as NOT RATED", async () => {
    const { page } = await clockApp(); await brewNow(page); await comeBack(page, 5);
    await page.click('.sheet [data-a=idk]'); await page.clock.runFor(1000);
    const [b] = await all(page, 'brews'); eq([b.pending, b.rating], [false, null]);
    await go(page, '#/journal'); await page.clock.runFor(300); has(await text(page), 'NOT RATED');
  });
  await check('Discard removes the brew and Undo restores it', async () => {
    const { page } = await clockApp(); await brewNow(page); await comeBack(page, 5);
    await page.click('.sheet [data-a=discard]'); await page.clock.runFor(800);
    eq((await all(page, 'brews')).length, 0); await page.click('#undo-toasts .undo'); await page.clock.runFor(600);
    eq((await all(page, 'brews')).length, 1);
  });
  await check('after 24 h an unanswered brew becomes NOT RATED', async () => {
    const a = await app({ seed: { beans: [bag], brews: [brew('c1', { id: 'old', rating: null, pending: true, ago: 1.05 })] } });
    await settle(a.page); const [b] = await all(a.page, 'brews'); eq([b.pending, b.rating], [false, null]); eq(await count(a.page, '.sheet'), 0);
  });
  await check('timer: finishing opens the follow-up, and closing it does not lose the timed brew', async () => {
    const { page } = await clockApp();
    await page.click('[data-act=start]'); await page.click('.sheet [data-a=start]'); await page.clock.runFor(200000);
    await page.click('.sheet [data-a=finish]'); await page.clock.runFor(1500);
    eq(await count(page, '.sheet.quick'), 1, 'no follow-up');
    await page.click('.sheet.quick header [data-close]'); await page.clock.runFor(800);
    eq((await all(page, 'brews')).length, 1, 'timed brew was discarded silently');
  });

  await check('journal: rows lead with score, newest first, recipe line; unrated NOT RATED', async () => {
    const a = await app({ seed: { beans: [bag], brews: [brew('c1', { ago: 3, rating: 4 }), brew('c1', { ago: 1, rating: null })] }, hash: '#/journal' });
    const rows = await a.page.locator('.jrow').allInnerTexts(); eq(rows.length, 2); has(rows[0], 'NOT RATED'); has(rows[1], '18 g · 300 g · 3:15');
    eq(await count(a.page, '.filters [data-act=j-method]'), 0, 'method filters shown for pour over only');
  });
  await check('journal: swipe reveals Delete, Undo restores', async () => {
    const a = await app({ seed: { beans: [bag], brews: [brew('c1', {})] }, hash: '#/journal' }), { page } = a;
    const box = await page.locator('.swr .jrow').boundingBox();
    await page.mouse.move(box.x + 300, box.y + 20); await page.mouse.down(); await page.mouse.move(box.x + 120, box.y + 22, { steps: 8 }); await page.mouse.up(); await settle(page, 600);
    eq(await count(page, '.sheet'), 0, 'swipe opened the cup');
    await page.click('.swdel'); await settle(page); eq((await all(page, 'brews')).length, 0);
    await page.click('#undo-toasts .undo'); await settle(page); eq((await all(page, 'brews')).length, 1);
  });
  await check('edit an existing cup and save; delete from the sheet with Undo', async () => {
    const a = await app({ seed: { beans: [bag], brews: [brew('c1', { id: 'e1', rating: 3 })] }, hash: '#/journal' }), { page } = a;
    await page.click('.jrow'); await page.locator('.sheet [data-star="5"]').click({ position: { x: 30, y: 10 } }); await page.click('.sheet [data-a=save]'); await settle(page);
    eq((await all(page, 'brews'))[0].rating, 5);
    await page.click('.sheet [data-a=edit]'); await page.click('.sheet [data-a=del]'); await settle(page, 700);
    eq((await all(page, 'brews')).length, 0); await page.click('#undo-toasts .undo'); await settle(page); eq((await all(page, 'brews')).length, 1);
  });
  await check('Android back closes a sheet and stays on the screen', async () => {
    const { page } = await app({ seed: { beans: [bag] } });
    await page.click('[data-act=bag-picker]'); eq(await count(page, '.sheet'), 1); await back(page); eq(await count(page, '.sheet'), 0); eq(await count(page, '#b-dose'), 1);
  });
  await check('last-used bag is restored', async () => {
    const { page } = await app({ seed: { beans: [bag, bean({ id: 'c9', name: 'Second Bag' })] } });
    await page.click('[data-act=bag-picker]'); await page.click('.sheet [data-pick=c9]'); await settle(page); await reload(page); has(await text(page, '#b-cart'), 'Second Bag');
  });
};
