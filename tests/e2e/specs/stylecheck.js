'use strict';
/* Who chose a bag's style (v22): the one-time re-check of styles stored by older versions, brand and traceability suggestions, and the reason line under the chips. */
const fs = require('fs');
const path = require('path');
module.exports = async L => {
  const { check, assert, eq, has, lacks, app, bean, brew, all, text, count, settle, back, go, reload, iso, seed } = L;
  /* a bag as v18 to v21 left it: a stored style and no record of who chose it */
  const pc = (id, o) => bean(Object.assign({ id, name: 'Colombian ' + id, roaster: "President's Choice", country: 'Colombia', region: '', process: '', roastLevel: 'medium', weightG: 900, style: 'specialty' }, o));
  const hub = (id, o) => bean(Object.assign({ id, name: 'Guji ' + id, style: 'specialty' }, o));
  const cups = (beanId, n, rating) => Array.from({ length: n }, (_, i) => brew(beanId, { id: beanId + '-' + i, ago: 20 - i, rating }));
  const old = () => ({
    beans: [hub('s1'), pc('pc1'), pc('pc2', { name: 'PC Colombian', roaster: '', country: '' }), bean({ id: 'e1', name: 'Tin', roaster: 'Maxwell House', country: '', region: '', process: '', style: 'everyday' })],
    brews: [...cups('s1', 3, 4), ...cups('pc1', 3, 5), ...cups('e1', 3, 3)]
  });
  const byId = async page => Object.fromEntries((await all(page, 'beans')).map(b => [b.id, b]));
  const open = async (hash = '#/shelf', d = old()) => { const a = await app({ seed: d }); await go(a.page, hash); await settle(a.page, 500); return a; };
  const sheets = page => count(page, '.sheet:not(.closing)');

  await check('suggestion: the brand is read from the roaster or the name', async () => {
    const { page } = await app();
    const r = await page.evaluate(() => [{ roaster: "President's Choice", name: 'Colombian' }, { roaster: 'President\u2019s Choice' }, { roaster: '', name: 'PC Colombian' },
      { roaster: 'Loblaws' }, { roaster: 'No Frills' }, { roaster: 'IKEA' }, { roaster: 'Costco' }, { roaster: 'Walmart' }, { roaster: 'Metro' }, { roaster: 'Selection' }, { roaster: 'Sobeys' }, { roaster: 'Safeway' },
      { roaster: 'Irresistibles' }, { roaster: 'Our Finest' }, { roaster: 'Life Smart' }, { roaster: 'Second Cup' }, { roaster: "Seattle's Best" }, { roaster: 'Dunkin\u2019' }, { roaster: "Eight O'Clock" }, { roaster: 'Café Bustelo' }
    ].map(b => { const x = Bloom.calc.styleReason(Object.assign({ region: 'Huila', process: 'Washed' }, b), []); return x.style + '|' + x.reason.replace(/^(Supermarket|National) /, ''); }));
    eq([...new Set(r)], ['everyday|brand']);
    eq(await page.evaluate(() => ['Metropolitan Coffee', 'Kicking Horse'].map(roaster => Bloom.calc.suggestStyle({ roaster, region: 'Huila', process: 'Washed' }, []))), ['specialty', 'specialty']);
    eq(await page.evaluate(() => Bloom.calc.suggestStyle({ roaster: 'Pilot', name: 'Selection No. 4', region: 'Huila', process: 'Washed' }, [])), 'specialty');
  });
  await check('suggestion: notes or a country alone are not enough; two details are', async () => {
    const { page } = await app();
    const r = await page.evaluate(d => [{ bagNotes: ['Cocoa', 'Nut'] }, { country: 'Kenya', price: 40, weightG: 250 }, { region: 'Huila' }, { roastDate: d },
      { country: 'Ethiopia', region: 'Guji', process: 'Washed' }, { region: 'Huila', bagNotes: ['Cocoa'] }, { roastDate: d, producer: 'A' }, { process: 'Washed', varieties: ['Caturra'] }
    ].map(b => Bloom.calc.styleReason(Object.assign({ roaster: 'Corner Mart' }, b), [])), iso(5));
    eq(r.map(x => x.style === 'specialty' ? 'S' : 'M').join(''), 'MMMMSSSS');
    eq([r[0].reason, r[1].reason, r[4].reason], ['Only tasting notes', 'Only a country', 'Region and process']);
    eq(await page.evaluate(() => Bloom.calc.styleReason({ roaster: 'Corner Mart' }, []).reason), 'No origin or roast date');
  });
  await check('styleAuto is kept by cleaning, only as true or false', async () => {
    const { page } = await app();
    eq(await page.evaluate(() => [true, false, 'yes', 1].map(v => Bloom.db.clean('beans', { id: 'a', styleAuto: v }).rec.styleAuto)), [true, false, undefined, undefined]);
  });
  await check('re-check: agreeing bags are marked quietly with no new edit time; differing ones are not changed', async () => {
    const d = old(); d.beans.push(bean({ id: 'c1', style: 'c-decaf' }), bean({ id: 'n1', roaster: 'Folgers' })); d.ls = {};
    const a = await app({ seed: d }), { page } = a;
    await page.evaluate(() => Promise.all(Bloom.app.state.beans.map(b => { const c = Object.assign({}, b, { updatedAt: 1000 }); delete c.styleAuto; if (c.id === 'n1') delete c.style; return Bloom.db.put('beans', c, { silent: true }); })));
    await reload(page);
    const b = await byId(page);
    eq(['s1', 'e1', 'c1', 'pc1', 'pc2', 'n1'].map(i => b[i].style + ':' + b[i].styleAuto), ['specialty:true', 'everyday:true', 'c-decaf:false', 'specialty:undefined', 'specialty:undefined', 'everyday:true']);
    eq([...new Set(Object.values(b).map(x => x.updatedAt))], [1000]);
    eq(await sheets(page), 0, 'no sheet on Brew');
  });
  await check('re-check: the sheet lists the PC bags with Mass market and a reason, once', async () => {
    const { page } = await open('#/shelf');
    eq(await sheets(page), 1);
    const t = await text(page, '.sheet');
    for (const s of ['Bloom now sorts bags by how they’re made, not by price. These may be in the wrong group:', 'Colombian pc1', "President's Choice", 'PC Colombian', 'Specialty → Mass market', 'Supermarket brand', 'Keep as they are', 'Update']) has(t.toUpperCase(), s.toUpperCase());
    lacks(t, 'Guji'); eq(await page.locator('.sheet [role=switch][aria-checked=true]').count(), 2);
    await back(page); await go(page, '#/insights'); await settle(page, 500); eq(await sheets(page), 0);
    await reload(page); await go(page, '#/shelf'); await settle(page, 500); eq(await sheets(page), 0);
    eq((await byId(page)).pc1.styleAuto, undefined, 'closing changes nothing');
  });
  await check('re-check: it also opens from Insights, and Update moves the bags out of the Specialty set', async () => {
    const { page } = await open('#/insights');
    eq(await sheets(page), 1);
    await page.click('.sheet [data-a=update]'); await settle(page, 700);
    const b = await byId(page);
    eq([b.pc1.style, b.pc1.styleAuto, b.pc2.style, b.pc2.styleAuto], ['everyday', true, 'everyday', true]);
    const set = await page.evaluate(() => { const S = Bloom.app.state; return Bloom.insights.styleCtx(Bloom.insights.ctx(S.beans, S.brews), 'specialty', S.settings).beans.map(x => x.id); });
    eq(set, ['s1']);
    await page.locator('.styleswitch [data-v=specialty]').first().click(); await settle(page); await L.unfold(page); lacks(await text(page), 'Colombian pc1');
    await page.locator('.styleswitch [data-v=everyday]').first().click(); await settle(page); await L.unfold(page); has(await text(page), 'Colombian pc1');
  });
  await check('re-check: a toggle left off keeps that bag', async () => {
    const { page } = await open();
    await page.click('.sheet [role=switch][data-id=pc2]'); await page.click('.sheet [data-a=update]'); await settle(page, 600);
    const b = await byId(page);
    eq([b.pc1.style, b.pc1.styleAuto, b.pc2.style, b.pc2.styleAuto], ['everyday', true, 'specialty', false]);
  });
  await check('re-check: Keep leaves the styles, sets styleAuto false, and Settings has nothing more to offer', async () => {
    const { page } = await open();
    await page.click('.sheet [data-a=keep]'); await settle(page, 600);
    const b = await byId(page);
    eq([b.pc1.style, b.pc1.styleAuto, b.pc2.style, b.pc2.styleAuto], ['specialty', false, 'specialty', false]);
    await go(page, '#/settings'); await page.click('#more-d summary'); await page.click('[data-act=style-check]'); await settle(page);
    eq(await sheets(page), 0); has((await text(page, '#toasts')).toUpperCase(), 'NOTHING TO CHANGE');
  });
  await check('re-check: reachable again from Settings after closing it', async () => {
    const { page } = await open();
    await back(page); await go(page, '#/settings'); await page.click('#more-d summary'); await page.click('[data-act=style-check]'); await settle(page, 500);
    eq(await sheets(page), 1); has(await text(page, '.sheet'), 'PC Colombian');
  });
  await check('a tapped chip is never offered again', async () => {
    const a = await app({ seed: old() }), { page } = a;
    await go(page, '#/bean/pc1'); await L.unfold(page);
    has(await text(page, '.styleby'), 'Suggested: Mass market · Supermarket brand');
    await page.click('.stylepick [data-style=specialty]'); await settle(page);
    eq((await byId(page)).pc1.styleAuto, false); has(await text(page, '.styleby'), 'You chose this');
    await go(page, '#/shelf'); await settle(page, 500);
    lacks(await text(page, '.sheet'), 'Colombian pc1'); has(await text(page, '.sheet'), 'PC Colombian');
  });
  await check('bag form: the reason line follows the typing, a tap says You chose this', async () => {
    const { page } = await app({ hash: '#/shelf' });
    await page.click('[data-act=add-bag] >> nth=0'); const line = () => text(page, '.sheet .styleby');
    eq(await line(), 'Suggested: Mass market · No origin or roast date');
    await page.fill('[data-f=name]', 'PC Colombian'); eq(await line(), 'Suggested: Mass market · Supermarket brand');
    await page.fill('[data-f=name]', 'Guji'); await page.fill('[data-f=region]', 'Guji'); await page.fill('[data-f=roastDate]', iso(4)); eq(await line(), 'Suggested: Specialty · Region and roast date');
    await page.click('.sheet .body [data-a=save]').catch(() => page.click('.sheet [data-a=save]')); await settle(page, 600);
    let b = (await all(page, 'beans'))[0]; eq([b.style, b.styleAuto], ['specialty', true]);
    /* an auto bag follows its details when they are edited */
    await go(page, '#/bean/' + b.id); await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page);
    await page.fill('[data-f=roaster]', 'Folgers'); await page.click('.sheet [data-a=save]'); await settle(page, 600);
    b = (await all(page, 'beans'))[0]; eq([b.style, b.styleAuto], ['everyday', true]);
    await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page); await page.click('#f-style [data-style=specialty]'); eq(await line(), 'You chose this');
    await page.click('.sheet [data-a=save]'); await settle(page, 600);
    await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page); await page.fill('[data-f=roaster]', 'Tim Hortons'); await page.click('.sheet [data-a=save]'); await settle(page, 600);
    b = (await all(page, 'beans'))[0]; eq([b.style, b.styleAuto], ['specialty', false]);
  });
  await check('bag form: saving an unreviewed bag does not change or claim its style', async () => {
    const a = await app({ seed: old() }), { page } = a;
    await go(page, '#/bean/pc1'); await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page);
    await page.fill('[data-f=name]', 'Colombian again'); await page.click('.sheet [data-a=save]'); await settle(page, 600);
    const b = (await byId(page)).pc1; eq([b.style, b.styleAuto], ['specialty', undefined]);
  });

  await check('screenshots', async () => {
    const dir = path.join(L.ROOT, '_shots/styles3'); fs.mkdirSync(dir, { recursive: true });
    for (const theme of ['light', 'dark']) for (const [w, h] of [[360, 780], [400, 860]]) {
      const a = await app({ theme }), { page } = a; await page.setViewportSize({ width: w, height: h });
      await seed(page, old());
      const snap = async n => { await settle(page, 600); await page.screenshot({ path: path.join(dir, n + '__' + w + '-' + theme + '.png') }); };
      const oneLine = () => page.locator('.styleby').last().evaluate(e => e.scrollWidth <= e.clientWidth && e.offsetHeight < 24);
      await go(page, '#/shelf'); await snap('recheck-sheet'); await back(page); await settle(page, 400);
      await go(page, '#/bean/pc1'); await L.unfold(page); await page.locator('.styleby').evaluate(e => e.scrollIntoView({ block: 'center' })); assert(await oneLine(), 'bag page line cut at ' + w); await snap('bag-page-suggested');
      await page.click('.stylepick [data-style=everyday]'); await settle(page); await L.unfold(page); await page.locator('.styleby').evaluate(e => e.scrollIntoView({ block: 'center' })); await snap('bag-page-chosen');
      await go(page, '#/bean/pc2'); await page.click('[data-act=bean-edit] >> nth=-1'); await settle(page); await page.locator('#f-style').evaluate(e => e.scrollIntoView({ block: 'center' })); assert(await oneLine(), 'form line cut at ' + w); await snap('bag-form-suggested'); await back(page);
    }
  });
};
