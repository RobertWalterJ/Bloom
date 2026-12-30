'use strict';
/* Calc: bloom rules, clamps, schedule totals, adjusted plans, steeped methods. */
module.exports = async L => {
  const { check, assert, eq, app } = L;
  const { page } = await app();
  const ev = (fn, arg) => page.evaluate(fn, arg);

  await check('bloom water: 3x, rounding, 2.5x floor, 20% cap, 4x ceiling', async () => {
    const got = await ev(() => { const w = Bloom.calc.bloomWater; return [w(18, 300), w(12, 200), w(30, 400), w(20, 200), w(18, 300, { mult: 4 }), w(15, 500, { mult: 9 }), w(15, 500, { mult: 1 }), w(30, 500, { method: 'frenchpress' }), w(0, 300)]; });
    eq(got, [55, 35, 80, 50, 60, 60, 40, 0, 0]);
  });
  await check('bloom never under 2.5x dose for any cup size and ratio', async () => {
    const bad = await ev(() => { const out = []; for (let ml = 100; ml <= 1000; ml += 10) for (const r of [14, 16, 16.7, 19]) { const s = Bloom.calc.solve({ method: 'pourover', ml, mode: 'water', ratio: r }); if (s.bloomG < s.doseG * 2.5 - 0.01) out.push([ml, r, s.bloomG, s.doseG]); } return out; });
    eq(bad.slice(0, 3), []);
  });
  await check('every pour schedule adds up to the water, rising, standard and 2/3/4 pour plans', async () => {
    const bad = await ev(() => {
      const out = [], plans = [null]; for (const pours of [2, 3, 4]) for (const swirl of ['none', 'gentle', 'standard']) for (const bloomMult of [2.5, 3, 4]) plans.push({ pours, swirl, bloomMult, bloomS: 45 });
      for (let ml = 100; ml <= 1000; ml += 10) for (const r of [14, 16.7, 19]) { const s = Bloom.calc.solve({ method: 'pourover', ml, mode: 'water', ratio: r });
        plans.forEach(o => { const rows = Bloom.calc.schedule('pourover', s.doseG, s.waterG, o).rows, sum = rows.reduce((a, x) => a + x.addG, 0);
          if (sum !== s.waterG || rows[rows.length - 1].toG !== s.waterG || rows.some(x => x.addG <= 0)) out.push([ml, r, o, rows.map(x => x.addG)]);
          if (o && o.pours && rows.length !== o.pours) out.push(['rows', ml, r, o, rows.length]); }); }
      return out;
    });
    eq(bad.slice(0, 3), []);
  });
  await check('cup volume mode: water = dose x ratio', async () => {
    eq(await ev(() => { const s = Bloom.calc.solve({ method: 'pourover', ml: 300, mode: 'cup', ratio: 16 }); return [s.doseG, s.waterG]; }), [21.4, 342]);
  });
  await check('adjusted plan with swirl removed: none in table or timer', async () => {
    const got = await ev(() => [2, 3, 4].map(pours => { const o = { pours, swirl: 'none' }; return [Bloom.calc.recipe('pourover', 18, 300, o).filter(s => /swirl and drain/i.test(s.label + ' ' + s.note)).length, Bloom.calc.schedule('pourover', 18, 300, o).rows.pop().after]; }));
    eq(got, [[0, 'no swirl'], [0, 'no swirl'], [0, 'no swirl']]);
  });
  await check('table and timer agree on the final swirl for "gentle" plans', async () => {
    const got = await ev(() => { const o = { pours: 2, swirl: 'gentle' }; return { timerHasFinalSwirl: Bloom.calc.recipe('pourover', 18, 300, o).some(s => /swirl/i.test(s.label)), tableAfterLastPour: Bloom.calc.schedule('pourover', 18, 300, o).rows.pop().after }; });
    eq(got.tableAfterLastPour === 'swirl', got.timerHasFinalSwirl, JSON.stringify(got));
  });
  await check('steeped methods: French press and AeroPress steps, no bloom', async () => {
    const got = await ev(() => ['frenchpress', 'aeropress'].map(m => { const s = Bloom.calc.solve({ method: m, ml: 300, mode: 'water', ratio: 16.7 }), t = Bloom.calc.schedule(m, s.doseG, s.waterG); return [s.bloomG, t.rows[0].addG, t.rows.length, t.end]; }));
    eq(got, [[0, 300, 5, 'Poured off by 11:00'], [0, 300, 3, 'Press done by 3:00']]);
  });
  await check('roast-age bloom prior', async () => {
    const got = await ev(d => d.map(r => { const p = Bloom.calc.bloomPrior(r ? { roastDate: r } : {}); return [p.mult, p.bloomS, p.kind]; }), [L.iso(3), L.iso(15), L.iso(45), null]);
    eq(got, [[3.5, 60, 'fresh'], [3, 45, 'default'], [3, 35, 'old'], [3, 45, 'default']]);
  });
  await check('time parsing and formatting', async () => eq(await ev(() => [Bloom.calc.fmtTime(195), Bloom.calc.parseTime('3:15'), Bloom.calc.parseTime('x')]), ['3:15', 195, null]));
  await check('notes split on every separator and de-duplicate', async () => {
    eq(await ev(() => Bloom.insights.parseNotes('Orange Marmalade + Macadamia Nuts, Milk Chocolate; peach & Peach / plum and cherry\nfig')),
      ['Orange Marmalade', 'Macadamia Nuts', 'Milk chocolate', 'Peach', 'Plum', 'Cherry', 'Fig']);
  });
  await check('notes canon mapping keeps wording, finds the wheel family', async () => {
    const got = await ev(() => ['Macadamia Nuts', 'Orange Marmalade', 'Milk Chocolate with sea salt', 'Zebra'].map(n => [Bloom.calc.noteCanon(n), Bloom.insights.familyOf(n).family]));
    eq(got[0][1], 'Nutty & cocoa'); eq(got[1], ['Orange', 'Fruity']); eq(got[2][0], 'Milk chocolate'); eq(got[3], [null, 'Other']);
  });
};
