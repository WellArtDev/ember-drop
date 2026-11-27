// Ember Drop — Playwright self-test. Serves game/, loads it headless, and
// plays the core loop through the real keyboard plus the window.__game
// debug hook: takeoff, lake scoop, fire drop, runway landing. Prints
// PASS/FAIL per check and exits non-zero on any failure.
//
// Usage: node test-play.mjs [--port 8123]

import { spawn } from 'node:child_process';
import { chromium } from '/tmp/ember-test-tools/node_modules/playwright-core/index.mjs';

const PORT = Number(process.argv.find((a, i, arr) => a === '--port' && arr[i + 1])?.[1] ?? 8123) || 8123;
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux/chrome`;
const BASE = `http://127.0.0.1:${PORT}`;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(page, fn, timeout = 15000, label = 'condition') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await page.evaluate(fn)) return true;
    } catch { /* page still loading */ }
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function main() {
  const server = spawn('node', ['serve.ts', '--port', String(PORT)], {
    cwd: new URL('.', import.meta.url).pathname,
    stdio: 'ignore',
  });
  let browser = null;
  try {
    await sleep(1200);
    browser = await chromium.launch({
      executablePath: CHROME,
      args: [
        '--no-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });
    const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    const consoleErrors = [];
    const failedRequests = [];
    const externalRequests = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));
    page.on('requestfailed', (req) => failedRequests.push(req.url()));
    page.on('request', (req) => {
      if (!req.url().startsWith(BASE) && !req.url().startsWith('data:')) {
        externalRequests.push(req.url());
      }
    });

    await page.goto(`${BASE}/?seed=7&quality=low`, { waitUntil: 'load' });
    await waitFor(page, () => window.__game !== undefined, 15000, '__game hook');
    await sleep(1500);

    check('game boots with no console errors', consoleErrors.length === 0, consoleErrors.join(' | ') || 'clean');
    check('no failed requests', failedRequests.length === 0, failedRequests.join(' | ') || 'clean');
    check('zero network requests outside localhost', externalRequests.length === 0, externalRequests.join(' | ') || 'clean');
    check('starts on the title screen', (await page.evaluate(() => window.__game.phase)) === 'start');

    // --- takeoff: full throttle, pull up, climb away ----------------------
    await page.keyboard.press('KeyW'); // any key starts the sortie
    await page.keyboard.down('KeyW');
    await sleep(4000);
    await page.keyboard.down('ArrowUp');
    await sleep(2500);
    await page.keyboard.up('ArrowUp');
    await page.keyboard.up('KeyW');
    const climbed = await waitFor(
      page,
      () => {
        const f = window.__game.flight;
        return !f.onGround && f.y > 60 && f.speed > 30;
      },
      25000,
      'takeoff and climb',
    ).catch(() => false);
    const climbState = await page.evaluate(() => {
      const f = window.__game.flight;
      return { y: Math.round(f.y), speed: Math.round(f.speed * 1.94), onGround: f.onGround };
    });
    check('takeoff: airborne and climbing', climbed, `y=${climbState.y}m speed=${climbState.speed}kt onGround=${climbState.onGround}`);

    // --- scoop: low over the lake, fast, tank fills ------------------------
    await page.evaluate(() => {
      window.__game.teleport(-1400, 4, 1400, 0.15, 45);
      window.__game.setTank(0);
      window.__game.setFuel(80);
    });
    await page.keyboard.down('KeyW');
    await sleep(4000);
    await page.keyboard.up('KeyW');
    const tank = await page.evaluate(() => Math.round(window.__game.flight.tank));
    check('scoop: tank fills over the lake', tank >= 40, `tank=${tank}%`);

    // --- drop: full tank onto Miller Creek, intensity falls ----------------
    // Southbound (heading PI) and low, so the plume lands on the ring.
    await page.evaluate(() => {
      window.__game.setFire(1, 85);
      window.__game.teleport(-420, 90, -420, Math.PI, 45);
      window.__game.setTank(100);
    });
    const before = await page.evaluate(() => window.__game.fires.zones[1].intensity);
    await page.evaluate(() => window.__game.drop());
    await sleep(6000);
    const after = await page.evaluate(() => window.__game.fires.zones[1].intensity);
    check('drop: fire intensity falls where the water lands', after <= before - 20, `${before} -> ${after}`);

    // --- landing: gentle final onto runway 01, fuel refills ----------------
    // A short ArrowDown tap sets a shallow descent trim; the trim holds.
    // Teleport just south of the strip so touchdown happens on the runway.
    await page.evaluate(() => {
      window.__game.teleport(1400, 8, 200, 0, 34);
      window.__game.setFuel(30);
      window.__game.flight.throttle = 0.25;
    });
    await page.keyboard.down('ArrowDown');
    await sleep(300);
    await page.keyboard.up('ArrowDown');
    const landed = await waitFor(
      page,
      () => window.__game.flight.landed && window.__game.flight.onGround,
      25000,
      'touchdown on the runway',
    ).catch(() => false);
    await sleep(4000);
    const fuel = await page.evaluate(() => Math.round(window.__game.flight.fuel));
    const landState = await page.evaluate(() => {
      const f = window.__game.flight;
      return { crashed: f.crashed, reason: f.crashReason, onGround: f.onGround, landed: f.landed };
    });
    check('landing: wheels down on the strip', landed, JSON.stringify(landState));
    check('landing: refuel to full on the strip', fuel >= 99, `fuel=${fuel}%`);

    // --- mission: put all fires out, land, complete -------------------------
    await page.evaluate(() => {
      window.__game.setFire(0, 0);
      window.__game.setFire(1, 0);
      window.__game.setFire(2, 0);
      window.__game.teleport(1400, 24, 400, 0, 34);
      window.__game.flight.throttle = 0.25;
    });
    await page.keyboard.down('ArrowDown');
    await sleep(300);
    await page.keyboard.up('ArrowDown');
    const done = await waitFor(page, () => window.__game.phase === 'complete', 25000, 'mission complete').catch(() => false);
    const finalPhase = await page.evaluate(() => window.__game.phase);
    check('mission: all fires out + landing completes the sortie', done, `phase=${finalPhase}`);
  } finally {
    if (browser) await browser.close();
    server.kill();
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(`FAIL  harness error — ${err.message}`);
  process.exit(1);
});
