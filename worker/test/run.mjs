// Resets local D1 state, starts `wrangler dev`, runs the API tests, then stops the worker.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
const PORT = process.env.PORT || '8787';
rmSync('.wrangler/state', { recursive: true, force: true });
const mig = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'bloom-sync', '--local'], { env, stdio: 'inherit' });
if (mig.status !== 0) process.exit(mig.status || 1);

const dev = spawn('npx', ['wrangler', 'dev', '--local', '--port', PORT], { env, stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-dev.pid); } catch {} };
process.on('exit', stop);

const base = `http://127.0.0.1:${PORT}`;
let up = false;
for (let i = 0; i < 60 && !up; i++) {
  try { up = (await fetch(base + '/health')).ok; } catch { await new Promise((r) => setTimeout(r, 500)); }
}
if (!up) { console.error('worker did not start'); stop(); process.exit(1); }
const t = spawnSync(process.execPath, ['--test', 'test/api.test.mjs'], { env: { ...env, BASE: base }, stdio: 'inherit' });
stop();
process.exit(t.status ?? 1);
