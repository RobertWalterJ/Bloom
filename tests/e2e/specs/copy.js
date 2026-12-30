'use strict';
/* Copy rules and rendering hygiene on every screen, empty and full, light and dark. */
module.exports = async L => {
  const fs = require('fs'), path = require('path');
  const { check, eq, app, bean, brew, go, settle } = L;
  await check('no em dashes in shipped text (js, html, manifest, css)', async () => {
    const files = ['index.html', 'manifest.webmanifest', ...fs.readdirSync(path.join(L.ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f), 'css/app.css', 'css/globe.css'];
    eq(files.filter(f => /\u2014|\\u2014|&mdash;/.test(fs.readFileSync(path.join(L.ROOT, f), 'utf8'))), []);
  });
  /* bad values, em dashes and sideways scroll in what is rendered now */
  const scan = page => page.evaluate(() => {
    const els = [document.querySelector('#app'), ...document.querySelectorAll('.sheet')];
    const t = els.map(e => e.innerText + ' ' + [...e.querySelectorAll('[aria-label],[aria-valuetext],input,textarea,svg text')].map(x => [x.getAttribute('aria-label'), x.getAttribute('aria-valuetext'), x.value, x.tagName === 'text' ? x.textContent : ''].join(' ')).join(' ')).join(' ');
    const bad = t.match(/.{0,40}(\bNaN|\bundefined\b|Infinity|\bnull\b|\[object|\u2014).{0,40}/);
    return { bad: bad ? bad[0].replace(/\s+/g, ' ') : null, wide: document.documentElement.scrollWidth > 400 };
  });
  const sweep = async (a, extra = []) => {
    const { page } = a, hashes = ['#/', '#/journal', '#/shelf', '#/insights', '#/learn', '#/settings', '#/learn/origins', '#/learn/processes', '#/learn/varieties', '#/learn/glossary', ...extra], found = [];
    for (const h of hashes) {
      await go(page, h);
      if (h === '#/settings') await page.evaluate(() => document.querySelectorAll('#main details').forEach(d => { d.open = true; }));
      const r = await scan(page); if (r.bad) found.push(h + ': ' + r.bad); if (r.wide) found.push(h + ': scrolls sideways');
    }
    eq(found, []); eq(a.errors, []);
  };
  const odd = () => ({
    beans: [bean({ id: 'n1', name: 'Bare', roaster: '', country: '', region: '', process: '', roastLevel: '', weightG: null }), bean({ id: 'n2', name: 'Future', roastDate: L.iso(-3), status: 'finished' }), bean({ id: 'n3', name: 'No cups', country: 'Atlantis', process: 'Mystery', roastDate: L.iso(100) })],
    brews: [brew('n1', { rating: null }), brew('n1', { rating: null }), brew('n1', { rating: null, timing: { totalS: 0 }, tempC: null }), brew('', { ago: 2 }), brew('gone', { ago: 3, beanName: 'Deleted bag' })]
  });
  for (const theme of ['light', 'dark']) {
    await check('empty notebook, every screen, ' + theme, async () => sweep(await app({ theme })));
    await check('sample notebook, every screen, ' + theme, async () => {
      const a = await app({ theme }); await a.page.click('[data-act=load-sample]'); await settle(a.page, 500);
      const ids = await a.page.evaluate(() => Bloom.app.state.beans.map(b => '#/bean/' + b.id)); await sweep(a, ids);
      for (const [h, n] of [['#/insights', 'sample-insights'], ['#/shelf', 'sample-shelf'], ['#/journal', 'sample-journal']]) { await go(a.page, h); await a.page.screenshot({ path: L.SHOTS + '/ref-' + n + '-' + theme + '.png', fullPage: true }); }
    });
  }
  await check('sparse and odd records (no rating, no roast date, orphan cups)', async () => { const d = odd(); await sweep(await app({ seed: d }), ['#/bean/n1', '#/bean/n2', '#/bean/n3']); });
  await check('only unrated cups: Insights renders cleanly', async () => sweep(await app({ seed: { beans: [bean({ id: 'u' })], brews: [1, 2, 3, 4].map(i => brew('u', { rating: null, ago: i })) } })));
  await check('every Brew, bag and rating sheet renders cleanly', async () => {
    const a = await app({ seed: odd() }), { page } = a, found = [];
    for (const sel of ['[data-act=bag-picker]', '[data-act=method-sheet]', '[data-act=ratio-sheet]', '[data-act=start]']) { await go(page, '#/'); await page.click(sel); await settle(page); const r = await scan(page); if (r.bad) found.push(sel + ' ' + r.bad); await L.back(page); }
    await go(page, '#/journal'); await page.click('.jrow >> nth=0'); await settle(page); let r = await scan(page); if (r.bad) found.push('rate ' + r.bad);
    await page.locator('.sheet [data-star="3"]').click(); await page.click('.sheet [data-a=save]'); await settle(page); r = await scan(page); if (r.bad) found.push('diagnosis ' + r.bad);
    eq(found, []); eq(a.errors, []);
  });
};
