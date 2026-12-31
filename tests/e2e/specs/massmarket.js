'use strict';
/* Specialty and Mass market: the name, the suggestion by traceability, a profile voice per style, the mass-market starting point, the Learn read and its links. */
const fs = require('fs');
const path = require('path');
const URLS = ['https://sca.coffee/sca-news/just-released-new-sca-white-paper-towards-a-definition-of-specialty-coffee',
  'https://dailycoffeenews.com/2021/09/27/what-is-specialty-coffee-sca-offers-a-fresh-definition',
  'https://sca.coffee/sca-news/25-magazine/issue-6/english/celebrating-erna-knutsens-specialty-coffee',
  'https://library.ucdavis.edu/exhibit/brewed-awakening/first-wave/', 'https://en.wikipedia.org/wiki/Third-wave_coffee', 'https://en.wikipedia.org/wiki/Hills_Bros._Coffee',
  'https://perfectdailygrind.com/2021/04/a-drive-for-better-quality-how-is-supermarket-coffee-changing/',
  'https://perfectdailygrind.com/2024/08/specialty-coffee-improves-quality-in-wider-industry/', 'https://www.coffeereview.com/single-origin-coffees-in-supermarkets/',
  'https://royalcoffee.com/roasters-practical-guide-to-coffee-blending/', 'https://www.youtube.com/@jameshoffmann',
  'https://www.hachette.co.uk/titles/james-hoffmann/the-world-atlas-of-coffee-3rd-edition/9781784729868/'];
const WORDS = /\b(cheap|commercial|lesser|low[ -]quality|basic)\b|\u2014/i;

module.exports = async L => {
  const { check, assert, eq, has, lacks, app, bean, brew, all, text, count, settle, back, seed, go, iso } = L;
  const tin = (id, o) => bean(Object.assign({ id, name: 'Tin ' + id, roaster: 'Maxwell House', country: '', region: '', process: '', roastLevel: 'medium', weightG: 900, style: 'everyday' }, o));
  const spec = (id, o) => bean(Object.assign({ id, name: 'Guji ' + id, roaster: 'Hale Coffee', bagNotes: ['Jasmine', 'Peach'], roastDate: iso(14), style: 'specialty' }, o));
  const cups = (beanId, n, o) => Array.from({ length: n }, (_, i) => brew(beanId, Object.assign({ id: beanId + '-' + i, ago: 20 - i, rating: 4.5 }, o)));
  const onBrew = id => ({ last: { beanId: id, method: 'pourover', brewer: '', ml: 300, ratio: null } });
  const two = () => ({
    beans: [spec('s1'), tin('e1', { roastLevel: 'dark', country: 'Brazil', blend: true, components: [{ country: 'Brazil' }, { country: 'Colombia' }] })],
    brews: [...cups('s1', 4, { ratio: 17, waterG: 300, doseG: 17.6, tasted: ['Jasmine'], attrs: { acidity: 5 } }), ...cups('e1', 4, { ratio: 15, waterG: 300, doseG: 20, tasted: ['Dark chocolate', 'Caramel'], attrs: { body: 5, acidity: 1 } })]
  });
  const starting = async (b, extra = {}) => {
    const a = await app({ seed: Object.assign({ beans: [b], ls: onBrew(b.id) }, extra) });
    a.ratio = async () => +(await text(a.page, '#b-ratio')).replace('1:', '');
    a.meta = async () => text(a.page, '.rmeta');
    a.line = async () => ((await count(a.page, '#b-card .adj, #b-card .ctxl')) ? text(a.page, '#b-card .adj, #b-card .ctxl') : '');
    a.bloom = async () => text(a.page, '.sr2.bl');
    return a;
  };

  await check('mass: the built-in styles are Specialty and Mass market, on the chips and the switch', async () => {
    const { page } = await app({ seed: Object.assign(two(), { ls: onBrew('e1') }), hash: '#/bean/e1' });
    eq(await page.evaluate(() => Bloom.calc.styles({}).map(x => x.id + ':' + x.name)), ['specialty:Specialty', 'everyday:Mass market']);
    await L.unfold(page); eq(await page.locator('.stylepick [aria-pressed=true]').innerText(), 'Mass market');
    await go(page, '#/insights'); has(await text(page, '.styleswitch'), 'Mass market'); lacks(await text(page), 'Everyday');
    await L.unfold(page); has((await text(page, '.perstyle')).toUpperCase(), 'MASS MARKET 4.5'); has((await text(page)).toUpperCase(), 'RATED MASS-MARKET CUPS');
  });
  await check('mass: a massmarket id from anywhere is read as the stored everyday', async () => {
    const { page } = await app();
    const r = await page.evaluate(() => [Bloom.db.clean('beans', { id: 'a', style: 'massmarket' }).rec.style, Bloom.db.clean('beans', { id: 'b', style: 'everyday' }).rec.style,
      (Bloom.db.cleanSettings || (s => s))({ styles: [{ id: 'massmarket', name: 'X' }, { id: 'c-a', name: 'A' }] }).styles.map(x => x.id)]);
    eq(r, ['everyday', 'everyday', ['c-a']]);
  });
  await check('mass: the suggestion follows traceability, price only breaks a tie', async () => {
    const { page } = await app();
    const r = await page.evaluate(d => [
      { roaster: 'Corner Mart', region: 'Huila' }, { roaster: 'Corner Mart', producer: 'A' }, { roaster: 'Corner Mart', station: 'B' }, { roaster: 'Corner Mart', process: 'Washed' }, { roaster: 'Corner Mart', varieties: ['Caturra'] },
      { roaster: 'Corner Mart', roastDate: d }, { roaster: 'Corner Mart', bagNotes: ['Cocoa'] }, { roaster: 'Detour Coffee' },
      { roaster: 'Corner Mart' }, { roaster: 'Corner Mart', price: 60, weightG: 340 }, { roaster: 'Corner Mart', region: 'Huila', price: 5, weightG: 900 },
      { roaster: 'Tim Hortons', country: 'Colombia', region: 'Huila' }, { roaster: 'Folgers', roastDate: d }, { roaster: "President's Choice", bagNotes: ['Cocoa'] },
      { roaster: 'Corner Mart', country: 'Brazil' }, { roaster: 'Corner Mart', country: 'Kenya', price: 30, weightG: 340 }
    ].map(b => Bloom.calc.suggestStyle(b, []) === 'specialty' ? 'S' : 'M').join(''), iso(5));
    eq(r, 'MMMMMMMSMMMMMMMM'); /* one detail, notes or a country alone are not enough, and price never counts */
  });
  await check('mass: a new mass-market bag starts a little stronger and cooler with a short bloom', async () => {
    const a = await starting(tin('m1'));
    eq(await a.ratio(), 16.2); has(await a.meta(), '91 °C'); has(await a.line(), 'Mass-market start: stronger and cooler');
    const p = await a.page.evaluate(() => { const b = Bloom.app.state.beans[0], s = Bloom.db.settings.get(); return [Bloom.calc.tempFor('pourover', 'medium', s), Bloom.calc.styleStart(b, 'pourover', s, [b]).bloomMult, Bloom.calc.styleStart(b, 'pourover', s, [b]).bloomS, Bloom.calc.standardBase(b, 'pourover', 'V60', s, 300).ratio]; });
    eq(p, [93, 2.5, 30, 16.2]);
    const dose = +(await text(a.page, '#b-dose')), bloom = await a.bloom(), g = +/\+(\d+) g/.exec(bloom)[1]; assert(g >= 2.5 * dose && g < 3 * dose, 'bloom ' + g + ' for ' + dose); has(await text(a.page, '.sched'), '0:30');
  });
  await check('mass: a specialty bag is unchanged', async () => {
    const a = await starting(spec('s1', { roastLevel: 'medium', roastDate: null }));
    eq(await a.ratio(), 16.7); has(await a.meta(), '93 °C'); lacks(await a.line(), 'Mass-market');
  });
  await check('mass: a very fresh roast date still decides the bloom', async () => {
    const a = await starting(tin('m1', { roastDate: iso(3) }));
    const dose = +(await text(a.page, '#b-dose')), g = +/\+(\d+) g/.exec(await a.bloom())[1]; assert(g > 3 * dose, 'bloom ' + g + ' for ' + dose); has(await text(a.page, '.sched'), '1:00');
  });
  await check('mass: the sheet explains it, and Use standard recipe turns it off for this bag', async () => {
    const a = await starting(tin('m1')), { page } = a;
    await page.click('#b-card .adj'); has(await text(page, '.sheet'), 'gentle bloom'); lacks(await text(page, '.sheet'), '\u2014');
    await page.click('.sheet [data-std]'); await settle(page, 500); eq(await a.ratio(), 16.7); has(await a.meta(), '93 °C'); has((await a.line()).toUpperCase(), 'STANDARD RECIPE');
    await page.click('#b-card .adj'); await page.click('.sheet [data-std]'); await settle(page, 500); eq(await a.ratio(), 16.2);
  });
  await check('mass: a temperature set in Settings wins', async () => {
    const a = await starting(tin('m1'));
    await a.page.evaluate(() => { const s = Bloom.db.settings.get(); s.methods.pourover.tempC = 96; Bloom.db.settings.set({ methods: s.methods }); });
    await L.reload(a.page); has(await a.meta(), '96 °C'); eq(await a.ratio(), 16.2); has(await a.line(), 'start: stronger'); lacks(await a.line(), 'cooler');
  });
  await check('mass: once the bag has a rated cup, dial-in takes over from the same base', async () => {
    const b = tin('m1'), a = await starting(b, { brews: cups('m1', 1, { rating: 3, doseG: 18.5, waterG: 300, ratio: 16.2, tempC: 91, totalS: 195 }) });
    lacks(await a.line(), 'Mass-market start'); has((await a.line()).toUpperCase(), 'DIAL'); eq(await a.ratio(), 16.2); has(await a.meta(), '91 °C');
  });

  const like = async (page, id) => { await page.locator('.styleswitch [data-v=' + id + ']').first().click(); await settle(page); await L.unfold(page);
    return [await page.locator('.iblock', { has: page.locator('.ibar', { hasText: 'WHAT YOU LIKE' }) }).first().innerText(), await page.locator('.isec', { has: page.locator('.ibar', { hasText: 'WHAT TO LOOK FOR' }) }).first().innerText()]; };
  await check('mass: each style speaks its own language in What you like and What to look for', async () => {
    const { page } = await app({ seed: Object.assign(two(), { ls: onBrew('e1') }), hash: '#/insights' });
    const [ml, mf] = await like(page, 'everyday'); has(ml, 'Your mass-market sweet spot: dark'); has(ml, 'blends brewed a little stronger (around 1:'); has(mf, "Look for 'dark roast'"); has(mf, 'notes of'); lacks(mf, 'Ethiopia');
    const [sl, sf] = await like(page, 'specialty'); has(sl, 'Your specialty sweet spot: bright'); has(sl, 'Ethiopian'); has(sf, 'On the bag, look for Ethiopia'); has(sf, 'washed process');
    for (const t of [ml, mf, sl, sf]) assert(!WORDS.test(t), 'wording: ' + t);
  });

  await check('read: listed on Learn with the credit line, opens, covers each part', async () => {
    const { page } = await app({ hash: '#/learn' });
    has(await text(page), "Inspired by James Hoffmann's curious, evidence-first approach to coffee.");
    await page.click('a.lrow[href="#/learn/a/specialty-mass"]'); await settle(page);
    const t = await text(page);
    for (const s of ['Specialty and mass-market coffee', 'What each one is', 'How mass-market coffee is made', 'A short history', 'The flavours each chases', 'How mass market has improved', 'Brewing a great cup of mass-market coffee', 'Further reading', 'The person who inspired Bloom', '2021', '1900', 'Erna Knutsen', '1974', '1982', 'Trish Rothgeb', 'Square Mile', '2007']) has(t, s);
    assert(!WORDS.test(t), 'wording: ' + (WORDS.exec(t) || [''])[0]);
  });
  await check('read: the links are exactly the checked ones, open in a new tab, each with a line', async () => {
    const { page } = await app({ hash: '#/learn/a/specialty-mass' });
    const l = await page.locator('article a[href^=http]').evaluateAll(e => e.map(a => [a.getAttribute('href'), a.target, a.rel, a.closest('li').querySelector('span').textContent.length > 10]));
    eq(l.map(x => x[0]).sort(), URLS.slice().sort()); assert(l.every(x => x[1] === '_blank' && x[2] === 'noopener' && x[3]), JSON.stringify(l));
  });
  await check('read: precached, and What’s the difference? leads to it from Insights, the bag page, Settings and the bag form', async () => {
    has(fs.readFileSync(path.join(L.ROOT, 'sw.js'), 'utf8'), "'js/reads.js'");
    const { page } = await app({ seed: Object.assign(two(), { ls: onBrew('e1') }), hash: '#/insights' });
    const href = 'a[href="#/learn/a/specialty-mass"]';
    has(await text(page, href), 'What’s the difference?');
    await go(page, '#/bean/e1'); await L.unfold(page); eq(await count(page, href), 1);
    await go(page, '#/settings'); await page.click('#more-d summary'); eq(await count(page, '#set-styles ' + href), 1);
    await go(page, '#/shelf'); await page.click('[data-act=add-bag] >> nth=0'); await page.fill('[data-f=name]', 'Kept'); await page.click('.sheet [data-a=whatstyle]'); await settle(page, 500);
    has(await text(page, '.sheet >> nth=-1'), 'What each one is'); await back(page); await settle(page, 400);
    eq(await page.inputValue('[data-f=name]'), 'Kept');
  });
  await check('bag form: the suggestion repaints as tasting notes and a roast date go on', async () => {
    const { page } = await app({ hash: '#/shelf' });
    await page.click('[data-act=add-bag] >> nth=0'); const on = () => page.locator('#f-style [aria-pressed=true]').innerText();
    eq(await on(), 'Mass market');
    await page.fill('[data-chip=bagNotes]', 'Peach'); await page.press('[data-chip=bagNotes]', 'Enter'); eq(await on(), 'Mass market');
    await page.fill('[data-f=roastDate]', iso(4)); eq(await on(), 'Specialty');
    await page.click('[data-rm="bagNotes|Peach"]'); eq(await on(), 'Mass market');
  });

  await check('screenshots', async () => {
    const dir = path.join(L.ROOT, '_shots/styles2'); fs.mkdirSync(dir, { recursive: true });
    for (const theme of ['light', 'dark']) for (const [w, h] of [[360, 780], [400, 860]]) {
      const a = await app({ theme }), { page } = a; await page.setViewportSize({ width: w, height: h });
      const d = two(), fresh = { beans: [d.beans[0], tin('m1')], brews: d.brews.filter(b => b.beanId === 's1') };
      await seed(page, Object.assign(fresh, { ls: onBrew('m1') }));
      const snap = async n => { await settle(page, 500); await page.screenshot({ path: path.join(dir, n + '__' + w + '-' + theme + '.png') }); };
      has(await text(page, '#b-card .adj'), 'Mass-market start'); assert(await page.locator('#b-card .adjs').evaluate(e => e.getClientRects().length && e.offsetHeight < 30), 'line wraps at ' + w); await snap('brew-mass');
      assert(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1), 'Brew scrolls at ' + w);
      await go(page, '#/bean/m1'); await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page); await page.locator('#f-style').evaluate(e => e.scrollIntoView({ block: 'center' })); await snap('bag-form-style'); await back(page);
      await seed(page, { beans: d.beans, brews: d.brews, ls: onBrew('e1') }); await go(page, '#/insights'); await snap('insights-mass');
      await page.locator('.iblock', { has: page.locator('.ibar', { hasText: 'WHAT YOU LIKE' }) }).evaluate(e => e.scrollIntoView({ block: 'center' })); await snap('insights-mass-like');
      await go(page, '#/learn'); await snap('learn-list');
      await go(page, '#/learn/a/specialty-mass'); await page.evaluate(() => window.scrollTo(0, 0)); await snap('read-top');
      await page.locator('#further').evaluate(e => e.scrollIntoView()); await snap('read-further');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'sideways scroll at ' + w);
      await a.ctx.close();
    }
  });
};
