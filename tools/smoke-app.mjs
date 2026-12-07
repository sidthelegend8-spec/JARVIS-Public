/**
 * Launches the packaged app and checks it really starts: the built-in server comes up and serves the page and its
 * routes. Used on Windows locally and on the macOS runner in CI.
 *
 *   node tools/smoke-app.mjs <path to the app's executable>
 */
import { spawn } from 'node:child_process';

const exe = process.argv[2];
if (!exe) {
  console.error('usage: node tools/smoke-app.mjs <executable>');
  process.exit(2);
}

let failed = 0;
const check = (label, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

const app = spawn(exe, [], { env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
const port = await new Promise((resolve) => {
  const timer = setTimeout(() => resolve(null), 90_000);
  const read = (d) => {
    log += d.toString();
    const m = log.match(/Server running on port (\d+)/);
    if (m) { clearTimeout(timer); resolve(Number(m[1])); }
  };
  app.stdout.on('data', read);
  app.stderr.on('data', read);
  app.on('exit', (code) => { clearTimeout(timer); resolve(null); console.log(`app exited early with code ${code}`); });
});

check('the app starts its server', Boolean(port), port ? `port ${port}` : 'no port within 90 s');
if (port) {
  const base = `http://127.0.0.1:${port}`;
  const page = await fetch(base).then((r) => r.text()).catch(() => '');
  check('it serves the app page', /<title>/i.test(page) && /<script/i.test(page));
  const apps = await fetch(`${base}/api/apps`).then((r) => r.json()).catch(() => null);
  check('the API answers', Array.isArray(apps?.apps));
  const canvas = await fetch(`${base}/api/canvas/read`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ what: 'courses', url: '', token: '' })
  });
  check('Canvas without a token is refused without asking Canvas', canvas.status === 400);
  // Give the window time to draw, then (on a Mac, when asked) photograph the screen.
  await new Promise((r) => setTimeout(r, Number(process.env.SMOKE_HOLD_MS || 0)));
  if (process.env.SMOKE_SHOT && process.platform === 'darwin') {
    await new Promise((r) => spawn('screencapture', ['-x', process.env.SMOKE_SHOT]).on('exit', r));
  }
}

app.kill();
const errors = log.split('\n').filter((l) => /uncaught|fatal|crash|Cannot find module/i.test(l));
check('no crash or missing-module errors in the log', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${failed ? 'FAILED' : 'PASSED'}`);
process.exit(failed ? 1 : 0);
