'use strict';
/* Pass 1 (v17): core-loop trust. */
module.exports = async L => {
  const fs = require('fs'), path = require('path');
  const { check, assert, eq, has, lacks, app, bean, brew, seed, all, text, count, settle, back, reload, go } = L;
  const bag = bean({ id: 'c1', name: 'Guji', roastDate: L.iso(14), bagNotes: ['Peach', 'Jasmine'], shopGrind: { kind: 'numeric', value: 6, grinder: 'Café grinder' } });
  const NOW = new Date('2026-06-15T09:00:00-04:00');
  const comeBack = async (page, min) => { await page.clock.fastForward(min * 60000); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.clock.runFor(500); };

  /* 1. one target window, one set of step names */
  await check('target window: schedule, recipe, timer and chips agree with the knowledge base', async () => {
    const { page } = await app({ seed: { beans: [bean({ id: 'c1' })] } });
    const want = await page.evaluate(() => KB.methods.pourover.targetTotalS.map(Bloom.calc.fmtTime).join(' to '));
    has(await text(page, '.sched .send'), want);
    has(await page.evaluate(() => Bloom.calc.recipe('pourover', 18, 300).pop().note), want.replace(' to ', ' and '));
    await page.click('.actionbar [data-act=start]'); has(await text(page, '.sheet .tclock'), want.toUpperCase());
    await page.click('.sheet [data-a=manual]'); await settle(page, 700);
    eq((await page.locator('.sheet #t-chips [data-tt]').allInnerTexts())[2], '3:00', 'chips are centred on the target');
  });
  await check('step names: the timer uses the same pour names as the table', async () => {
    const { page } = await app();
    const bad = await page.evaluate(() => [['pourover', null], ['pourover', { pours: 4, swirl: 'none' }], ['frenchpress', null], ['aeropress', null]].filter(([m, o]) => {
      const names = Bloom.calc.recipe(m, 18, 300, o).map(s => s.label); return Bloom.calc.schedule(m, 18, 300, o).rows.some(r => !names.includes(r.label)); }).map(x => x[0]));
    eq(bad, []);
  });

  /* 2. one resolved piece of advice */
  await check('advice: one bloom time, one main change', async () => {
    const { page } = await app({ seed: { beans: [bag], brews: [brew('c1', { rating: 2, issues: ['gassy', 'sour', 'fast-drawdown'], totalS: 100 })] } });
    const ad = await page.evaluate(() => Bloom.insights.bagAdvice(Bloom.app.state.beans[0], 'pourover', Bloom.app.state.brews, Bloom.app.state.settings, 300, 'V60').ad);
    eq(ad.changes.filter(c => c.role === 'primary').length, 1); eq(ad.changes.filter(c => c.role === 'also').length, 0);
    const secs = new Set(ad.changes.flatMap(c => [...c.say.matchAll(/(\d+) seconds/g)].map(m => m[1]))); assert(secs.size <= 1, 'bloom times ' + [...secs]);
    await page.click('#b-card .adj'); await page.click('.sheet [data-why]'); has(await text(page, '.sheet >> nth=-1'), 'One main change per cup');
  });
  await check('diagnosis: no praise under an under-extracted verdict, no "one thing" above a list of rules', async () => {
    const { page } = await app();
    const dx = await page.evaluate(() => Bloom.insights.diagnose({ method: 'pourover', issues: ['sour', 'fast-drawdown'], timing: { totalS: 100 }, attrs: {}, rating: 2, bagMatch: { Peach: 'found' }, grind: {}, doseG: 18, waterG: 300, ratio: 16.7, tempC: 94 }, { bagNotes: ['Peach'] }, {}));
    lacks(dx.bagNotes.text, 'recipe doing its job'); lacks(dx.nextTime.join(' '), 'Change one thing at a time');
  });
  await check('gentle plans: the label after the last pour matches the timer and the advice', async () => {
    const { page } = await app();
    eq(await page.evaluate(() => { const o = { pours: 2, swirl: 'gentle' }; return Bloom.calc.schedule('pourover', 18, 300, o).rows.pop().after; }), 'no swirl');
  });
  await check('numbers: Settings temperature and ratio are clamped with a visible note; import clamps records', async () => {
    const { page } = await app({ hash: '#/settings' }); await page.click('#more-d > summary');
    await page.fill('[data-set="methods.pourover.tempC"]', '500'); await page.locator('[data-set="methods.pourover.tempC"]').blur();
    eq(await page.inputValue('[data-set="methods.pourover.tempC"]'), '100'); has(await page.locator('#toasts').textContent(), 'between 80 and 100');
    await page.fill('[data-set="methods.pourover.ratio"]', '40'); await page.locator('[data-set="methods.pourover.ratio"]').blur();
    eq(await page.inputValue('[data-set="methods.pourover.ratio"]'), '19');
    const c = await page.evaluate(() => Bloom.db.clean('brews', { id: 'x', doseG: -5, waterG: 1e308, tempC: 900, method: 'pourover' }).rec);
    eq([c.doseG, c.waterG, c.tempC], [0, 3000, 100]);
  });

  /* 3. the follow-up waits for the drawdown and the screen stays on */
  const lockInit = () => { window.__locks = []; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { const l = { released: false, addEventListener() {}, release() { l.released = true; return Promise.resolve(); } }; window.__locks.push(l); return l; } } }); };
  const held = page => page.evaluate(() => window.__locks.filter(l => !l.released).length);
  const brewing = async (o = {}) => {
    const a = await app({ clock: NOW, init: o.init }); await seed(a.page, { beans: [bean({ id: 'c1' })], brews: o.brews || [] });
    await a.page.click('[data-act=brewing-now]'); await a.page.locator('#b-brewing').waitFor(); await a.page.clock.runFor(300); return a;
  };
  await check('follow-up: not at 3:30, only after the schedule end plus a margin', async () => {
    const { page } = await brewing(); await comeBack(page, 3.6); eq(await count(page, '.sheet.quick'), 0, 'covered a draining brew');
    await comeBack(page, 1.2); eq(await count(page, '.sheet.quick'), 1);
  });
  await check('follow-up: a slow bag waits for its usual time', async () => {
    const { page } = await brewing({ brews: [1, 2, 3].map(i => brew('c1', { ago: i, totalS: 420, rating: 3 })) });
    await comeBack(page, 6.5); eq(await count(page, '.sheet.quick'), 0); await comeBack(page, 2); eq(await count(page, '.sheet.quick'), 1);
  });
  await check('follow-up: opens by itself on a screen that stayed on', async () => {
    const { page } = await brewing(); await page.clock.runFor(5 * 60000); eq(await count(page, '.sheet.quick'), 1);
  });
  await check('wake lock: held while brewing, released when rated, and when Brew is left', async () => {
    const { page } = await brewing({ init: lockInit }); eq(await held(page), 1, 'not held');
    await go(page, '#/shelf'); await page.clock.runFor(300); eq(await held(page), 0, 'held after leaving Brew');
    await go(page, '#/'); await page.clock.runFor(300); eq(await held(page), 1, 'not held again');
    await page.click('[data-act=rate-now]'); await page.clock.runFor(300); await page.click('.sheet [data-a=idk]'); await page.clock.runFor(1500); await settle(page, 400); await page.clock.runFor(500); eq(await held(page), 0, 'held after rating');
  });
  await check('wake lock: released on dismiss; unsupported devices are silent', async () => {
    const a = await brewing({ init: lockInit }); await a.page.click('[data-act=rate-now]'); await a.page.clock.runFor(300); await a.page.click('.sheet header [data-close]'); await a.page.clock.runFor(900); eq(await held(a.page), 0);
    const b = await brewing({ init: () => { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined }); } }); eq(b.errors, []); lacks(await text(b.page), 'screen stays on');
  });

  /* 4. top bar and picker */
  await check('top bar: a gear unlike the Keep screen on sun, and no Install button', async () => {
    const { page } = await app({ init: lockInit });
    eq(await count(page, '.topbar .instbtn'), 0);
    const [gear, sun] = await page.evaluate(() => [document.querySelector('#gear svg').innerHTML, document.querySelector('#b-wl svg').innerHTML]);
    assert(gear !== sun && !/M12 2\.500v3/.test(gear), 'gear still draws as a sunburst');
  });
  await check('picker: last brewed first, then newest; the day stays on one line', async () => {
    const d = 864e5, mk = (id, age) => bean({ id, name: id, roastDate: L.iso(12), createdAt: Date.now() - age * d });
    const { page } = await app({ seed: { beans: [mk('a-old', 30), mk('b-new', 2), mk('c-brewed', 40), mk('d-latest', 50)], brews: [brew('c-brewed', { ago: 3 }), brew('d-latest', { ago: 1 })] } });
    await page.click('[data-act=bag-picker]');
    eq(await page.locator('.sheet .pickrow[data-pick]').evaluateAll(e => e.map(x => x.dataset.pick)), ['d-latest', 'c-brewed', 'b-new', 'a-old', 'none']);
    eq(await page.locator('.sheet .pickrow .cm .lbl').first().evaluate(e => Math.round(e.getBoundingClientRect().height) < 20), true, 'DAY wraps');
  });

  /* 5. the diagnosis leads with the answer */
  await check('diagnosis: titled "How it went", the chart leads and the next change is above the fold', async () => {
    const { page } = await app({ seed: { beans: [bag], brews: [brew('c1', { rating: 2, issues: ['sour'], totalS: 100 })] }, hash: '#/journal' });
    await page.click('.jrow'); await page.click('.sheet [data-a=save]'); await settle(page, 500);
    eq(await text(page, '.sheet header h2'), 'How it went');
    const p = await page.evaluate(() => { const t = s => document.querySelector(s).getBoundingClientRect(); return { one: t('.sheet .one').bottom, map: t('.sheet .xframe').top }; });
    assert(p.one < 700 && p.map < p.one, JSON.stringify(p));
    await page.click('.sheet [data-a=edit]'); eq(await text(page, '.sheet header h2'), 'Edit cup');
  });

  /* 6. contrast and touch targets */
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const theme of ['light', 'dark']) await check('contrast: tertiary labels and red text reach 4.5:1 on every surface, ' + theme, async () => {
    const { page } = await app({ theme });
    const bad = await page.evaluate(() => ['', 'inv', 'dk'].map(cls => { const e = document.body.appendChild(document.createElement('div')); e.className = cls; const s = getComputedStyle(e), o = {}; ['--bg', '--panel', '--raised', '--ink-3', '--label', '--red-text'].forEach(k => { o[k] = s.getPropertyValue(k).trim(); }); e.remove(); return o; }));
    const fails = [];
    bad.forEach((t, i) => ['--ink-3', '--label', '--red-text'].forEach(f => ['--bg', '--panel', '--raised'].forEach(b => { if (!t[f] || ratio(t[f], t[b]) < 4.5) fails.push(i + ' ' + f + ' on ' + b); })));
    eq(fails, []);
  });
  /* every control answers a touch 21 px either side of its centre, up and down and across */
  const small = page => page.evaluate(() => {
    const top = [...document.querySelectorAll('.sheet')].pop() || document.querySelector('#app'), out = [];
    top.querySelectorAll('a[href], button, input:not([type=hidden]):not([type=file]), select, textarea, summary, [role=slider], [role=switch], [data-info]').forEach(el => {
      if (el.closest('p, .prose-p, .read, .tring') || el.disabled || el.classList.contains('swdel') || (el.checkVisibility && !el.checkVisibility()) || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, host = el.closest('label') || el;
      if (r.width < 2 || r.height < 2) return;
      const miss = [[0, -21], [0, 21], [-21, 0], [21, 0]].filter(([dx, dy]) => { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false; const hit = document.elementFromPoint(x, y); if (hit && host.contains(hit)) return false; window.__hit = hit && (hit.id || String(hit.className) || hit.tagName); return true; });
      if (miss.length) out.push((el.id || el.dataset.act || el.dataset.a || el.className || el.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' misses ' + miss.map(m => m.join(',')).join(' ') + ' hit=' + window.__hit + ' cy=' + Math.round(cy));
    });
    return [...new Set(out)];
  });
  const sizes = [[400, 860], [360, 780]];
  const loop = () => ({ beans: [bag], brews: [brew('c1', { rating: 2, issues: ['sour', 'fast-drawdown'], totalS: 100, ago: 2 }), brew('c1', { id: 'p1', rating: null, pending: true, ago: 0.001 })], ls: { pdismiss: { p1: 1 } } });
  for (const [w, h] of sizes) await check('touch targets 44 px on Brew, picker, quick sheet, diagnosis at ' + w + 'x' + h, async () => {
    const { page } = await app({ init: lockInit }); await page.setViewportSize({ width: w, height: h }); await seed(page, loop()); await settle(page, 3600);
    const found = [];
    const look = async where => (await small(page)).forEach(x => found.push(where + ': ' + x));
    await look('brew'); await page.evaluate(() => scrollTo(0, 0));
    await page.click('[data-act=bag-picker]'); await settle(page); await look('picker'); await back(page);
    await page.click('#b-banner [data-act=rate-now]'); await settle(page); await look('quick');
    await page.locator('.sheet [data-star="4"]').click(); await page.click('.sheet [data-a=save]'); await settle(page, 900); await look('diagnosis');
    eq(found, []);
  });
  await check('touch targets 44 px on Settings and the bag page', async () => {
    const { page } = await app({ seed: loop() }); await settle(page, 3600); const found = [];
    for (const h of ['#/settings', '#/bean/c1', '#/shelf', '#/journal']) { await go(page, h); (await small(page)).forEach(x => found.push(h + ': ' + x)); }
    eq(found, []);
  });
  await check('ARIA: schedule rows have cells, empty detents have a value, the score slider holds no buttons', async () => {
    const { page } = await app({ seed: { beans: [bag], brews: [brew('c1', { rating: 3 })] }, hash: '#/journal' });
    await page.click('.jrow'); eq(await count(page, '.sheet .cups button'), 0); eq(await count(page, '.detent[aria-valuenow=""]'), 0); await back(page);
    await go(page, '#/'); assert(await count(page, '.sched [role=row] [role=cell]') > 0, 'no cells');
  });

  /* 7. small correctness */
  await check('fresh install: the brew is saved with the V60', async () => {
    const { page } = await app(); await page.click('[data-act=brewing-now]'); await settle(page); eq((await all(page, 'brews'))[0].brewer, 'V60');
  });
  await check('bag form: a future roast date is refused with a note', async () => {
    const { page } = await app(); await page.evaluate(() => Bloom.rate.openBeanForm(null)); await page.fill('[data-f=name]', 'Later'); await page.fill('[data-f=roastDate]', '2099-01-01'); await page.click('.sheet [data-a=save]'); await settle(page);
    has(await page.locator('#toasts').textContent(), 'in the future'); eq((await all(page, 'beans')).length, 0);
  });

  /* 8. copy and template bugs */
  await check('copy: shop grind reads "pour over", no-bag line, no pattern name, Channelling', async () => {
    const shop = bean({ id: 's', name: 'Shop', shopGrind: { kind: 'shop', value: 'pourover' } });
    const { page } = await app({ seed: { beans: [shop] } }); has(await text(page, '#b-card'), 'Ground at the café: for pour over.');
    await go(page, '#/bean/s'); eq(await page.evaluate(() => Bloom.ui.PATNAMES.filter(n => document.querySelector('.bh-name').innerText.toLowerCase().includes(n))), []);
    eq(await page.evaluate(() => KB.issues.find(i => i.id === 'channeling').label), 'Channelling');
    await go(page, '#/'); await page.click('[data-act=bag-picker]'); await page.click('.sheet [data-pick=none]'); await settle(page); lacks(await text(page, '#b-card'), 'this bag');
  });
  await check('copy: the evidence never compares two groups with the same words', async () => {
    const { page } = await app();
    const same = await page.evaluate(() => { const bags = [{ id: 'g' }], brews = []; for (let i = 0; i < 12; i++) brews.push({ id: 'b' + i, beanId: 'g', method: 'pourover', at: i * 864e5 + 1, rating: i < 6 ? 2 : 4.5, grind: { index: i < 6 ? 4.9 : 6.1 }, doseG: 18, waterG: 300, tempC: 94, timing: {}, issues: [] });
      return Bloom.insights.evidence(brews, { beans: bags }).findings.filter(f => /ground (.+?) scored .+ ground \1 \(/.test(f.text)).map(f => f.text); });
    eq(same, []);
  });
  await check('timer: a Discard button leaves a running brew; nothing is saved', async () => {
    const { page } = await app(); await page.click('[data-act=start]'); await page.click('.sheet [data-a=start]'); await settle(page, 400); await page.click('.sheet [data-a=discard]'); await settle(page, 700);
    eq([await count(page, '.sheet'), (await all(page, 'brews')).length], [0, 0]);
  });
  await check('bag page: Brew this leads, Finished and Tossed sit at the foot', async () => {
    const { page } = await app({ seed: { beans: [bag] }, hash: '#/bean/c1' });
    const y = await page.evaluate(() => { const t = s => document.querySelector(s).getBoundingClientRect().top; return { brew: t('#main [data-act=brew-this]'), stats: t('#main .stats'), fin: t('#main [data-act=bean-finish]'), prof: t('#main .bfold') }; });
    assert(y.brew < y.stats && y.fin > y.prof, JSON.stringify(y));
    await page.click('[data-act=bean-finish]'); await settle(page); has(await text(page, '.offbar'), 'FINISHED');
  });
  await check('leaving the atlas for another screen unmounts the globe', async () => {
    const { page } = await app({ hash: '#/learn' }); await page.click('[data-act=learn-tab][data-v=atlas]'); await settle(page); await go(page, '#/'); eq(await page.evaluate(() => Bloom.globe.view().mounted), false);
  });

  /* screenshots for the design check */
  await check('screenshots', async () => {
    const dir = path.join(L.ROOT, '_shots/pass1'); fs.mkdirSync(dir, { recursive: true });
    for (const [w, h] of sizes) for (const theme of ['light', 'dark']) {
      const a = await app({ theme, init: lockInit }), { page } = a; await page.setViewportSize({ width: w, height: h });
      const snap = async n => { await settle(page, 450); await page.screenshot({ path: path.join(dir, n + '__' + w + '-' + theme + '.png') }); };
      await settle(page, 3400); await snap('brew-nobag');
      await seed(page, { beans: [bag, bean({ id: 'c2', name: 'Honduras Marcala', roastDate: L.iso(40) })] }); await snap('brew-normal');
      await seed(page, { brews: [brew('c1', { id: 'h1', rating: 2, issues: ['sour', 'fast-drawdown'], totalS: 100, ago: 2 })], ls: { last: { beanId: 'c1', ml: 300 } } }); await snap('brew-adjusted');
      await page.click('[data-act=bag-picker]'); await snap('picker'); await back(page);
      await page.click('[data-act=brewing-now]'); await snap('brew-brewing');
      await page.click('[data-act=rate-now]'); await snap('quick');
      await page.locator('.sheet [data-star="4"]').click(); await page.click('.sheet [data-a=save]'); await settle(page, 900); await snap('diagnosis');
      await page.click('.sheet footer [data-close]'); await settle(page); await go(page, '#/settings'); await snap('settings');
      await a.ctx.close();
    }
  });
};
