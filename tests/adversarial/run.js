#!/usr/bin/env node
'use strict';
/* node tests/adversarial/run.js [filter]   filter matches group, severity or name */
const L = require('./lib');
require('./t-logic');
require('./t-app');
require('./t-sync');

(async () => {
  const filter = (process.argv[2] || '').toLowerCase();
  const list = L.tests.filter(t => !filter || (t.group + ' ' + t.sev + ' ' + t.name).toLowerCase().includes(filter));
  let pass = 0; const failed = [];
  try {
    await L.startApp();
    for (const t of list) {
      let timer;
      try {
        await Promise.race([t.fn(), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timed out after 60 s')), 60000); })]);
        pass++; console.log('PASS  [' + t.group + '] ' + t.name);
      } catch (e) {
        failed.push(t); console.log('FAIL  [' + t.group + '] (' + t.sev + ') ' + t.name + '\n        ' + String(e.message).split('\n')[0].slice(0, 220));
      } finally { clearTimeout(timer); await L.closeContexts(); }
    }
  } finally { await L.teardown(); }
  console.log('\n' + pass + ' passed, ' + failed.length + ' failed, ' + list.length + ' run');
  process.exit(failed.length ? 1 : 0);
})().catch(async e => { console.error(e); await L.teardown(); process.exit(2); });
