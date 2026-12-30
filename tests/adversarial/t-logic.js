'use strict';
const L = require('./lib');
const { assert, test, pure, fs, path, ROOT } = L;

/* every pour-over schedule the app can build from the volume control, ratios 13 to 19 and every bloom multiple */
function sweep(check) {
  const B = pure().Bloom;
  const plans = [undefined, { pours: 2, swirl: 'none' }, { pours: 3, swirl: 'gentle' }, { pours: 4, swirl: 'standard', bloomS: 60 }, { bloomMult: 4, bloomS: 30 }, { bloomMult: 2.5 }];
  for (const mode of ['water', 'cup']) for (let ml = 100; ml <= 1000; ml++) for (const ratio of [13, 14.5, 16, 16.7, 18, 19]) {
    const s = B.calc.solve({ method: 'pourover', ml, mode, ratio });
    for (const o of plans) check(s, B.calc.schedule('pourover', s.doseG, s.waterG, o), B.calc.recipe('pourover', s.doseG, s.waterG, o), o, ml + ' ml ' + mode + ' 1:' + ratio + ' ' + JSON.stringify(o));
  }
}

test('logic', 'high', 'schedule pours always add up to the water, none negative', () => {
  sweep((s, sc, rc, o, where) => {
    const sum = sc.rows.reduce((a, r) => a + r.addG, 0);
    assert.equal(sum, s.waterG, 'sum ' + sum + ' vs ' + s.waterG + ' at ' + where);
    assert.ok(sc.rows.every(r => r.addG >= 0 && Number.isFinite(r.toG) && (r.waitS == null || r.waitS > 0)), where);
    rc.forEach((x, i) => i && assert.ok(x.atS >= rc[i - 1].atS, 'time runs backwards ' + where));
  });
});
test('logic', 'low', 'bloom stays within 2.5x to 4x the dose and at most 20% of the water', () => {
  sweep((s, sc, rc, o, where) => {
    const g = sc.rows[0].toG, d = s.doseG;
    assert.ok(g >= 2.5 * d - 1e-6, 'under 2.5x: ' + g + ' for ' + d + ' g at ' + where);
    assert.ok(g <= 4 * d + 1e-6, 'over 4x: ' + g + ' for ' + d + ' g at ' + where);
    assert.ok(g <= Math.max(0.2 * s.waterG, Math.ceil(2.5 * d)) + 1e-6, 'over 20%: ' + where);
  });
});

const profile = taste => ({ method: 'pourover', flow: 'ok', taste, failed: [], base: [], best: null, last: {}, fixed: true });
test('logic', 'medium', 'a sour cup is never told to use cooler water (user temperature 100 C)', () => {
  const B = pure().Bloom;
  const ad = B.calc.adapt({ method: 'pourover', brewer: 'V60', waterG: 300, ratio: 16, tempC: 100 }, profile({ sour: true }), null);
  assert.ok(!ad || ad.tempC == null || ad.tempC >= 100, 'sour cup: ' + (ad && ad.changes.map(c => c.say).join(' ')));
});
test('logic', 'medium', 'a bitter cup is never told to use hotter water (user temperature 80 C)', () => {
  const B = pure().Bloom;
  const ad = B.calc.adapt({ method: 'pourover', brewer: 'V60', waterG: 300, ratio: 16, tempC: 80 }, profile({ bitter: true }), null);
  assert.ok(!ad || ad.tempC == null || ad.tempC <= 80, 'bitter cup: ' + (ad && ad.changes.map(c => c.say).join(' ')));
});
test('logic', 'medium', 'the Settings temperature is honoured for a bag that has a roast level', () => {
  const B = pure().Bloom;
  const t = B.calc.tempFor('pourover', 'light', { methods: { pourover: { tempC: 88 } } });
  assert.equal(t, 88, 'user set 88 C, Brew shows ' + t + ' C');
});
test('logic', 'low', 'a grinder with finest = coarsest does not produce NaN', () => {
  const B = pure().Bloom;
  const g = B.calc.suggestGrind({ bean: null, method: 'pourover', brews: [], settings: { grinders: [{ name: 'X', min: 5, max: 5, unit: 'clicks' }], defaultGrinder: 'X' } });
  assert.ok(!/NaN|Infinity/.test(JSON.stringify(g.reason) + g.clicks) && Number.isFinite(g.clicks), 'clicks = ' + g.clicks);
});
test('logic', 'low', 'blend shares of 0, negative or text still give finite shares summing to 1', () => {
  const B = pure().Bloom;
  const o = B.calc.origins({ blend: true, components: [{ country: 'A', share: 0 }, { country: 'B', share: -5 }, { country: 'C', share: 'x' }] });
  assert.ok(Math.abs(o.reduce((a, c) => a + c.share, 0) - 1) < 1e-9);
});

test('identity', 'high', 'service worker deletes only bloom- caches, no global caches.match, manifest is network first', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(!/caches\.match\(/.test(sw));
  assert.ok(/filter\(k => k\.startsWith\('bloom-shell-'\) && k !== SHELL\)/.test(sw));
  assert.ok(/manifest\.webmanifest'\)\) \{\s*return e\.respondWith\(fetch\(req\)/.test(sw));
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.deepStrictEqual([m.id, m.scope, m.start_url], ['/Bloom/', './', './']);
});
test('identity', 'medium', 'every script and stylesheet in index.html is precached', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="((?:js|css|fonts|icons)\/[^"]+)"/g)) assert.ok(sw.includes("'" + m[1] + "'"), m[1]);
});
