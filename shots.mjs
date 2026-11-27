// Ember Drop — screenshot runner. Serves game/, loads each ?shot= scene from
// shots.json, waits for the game to signal it is staged, and captures a
// 1280x720 JPEG into screenshots/. Verifies every file is at most 256 KiB.
//
// Usage: node shots.mjs [--port 8124]

import { spawn } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '/tmp/ember-test-tools/node_modules/playwright-core/index.mjs';

const PORT = Number(process.argv.find((a, i, arr) => a === '--port' && arr[i + 1])?.[1] ?? 8124) || 8124;
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux/chrome`;
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = new URL('.', import.meta.url).pathname;
const MAX_BYTES = 262144;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const shots = JSON.parse(readFileSync(join(ROOT, 'shots.json'), 'utf8'));
  const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  let browser = null;
  let failed = 0;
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
    for (const shot of shots) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors = [];
      page.on('pageerror', (err) => errors.push(String(err)));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      await page.goto(`${BASE}/${shot.query}`, { waitUntil: 'load' });
      try {
        await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 20000 });
      } catch {
        console.log(`FAIL  ${shot.name} — __shotReady never fired`);
        failed += 1;
        await page.close();
        continue;
      }
      await sleep(700); // let the chase camera settle and the gauges draw
      const target = join(ROOT, 'screenshots', shot.name);
      await page.screenshot({ path: target, type: 'jpeg', quality: 80 });
      const bytes = statSync(target).size;
      const ok = bytes <= MAX_BYTES && errors.length === 0;
      if (!ok) failed += 1;
      console.log(
        `${ok ? 'PASS' : 'FAIL'}  ${shot.name} — ${bytes} bytes (${(bytes / 1024).toFixed(1)} KiB)${errors.length ? ` errors: ${errors.join(' | ')}` : ''}`,
      );
      await page.close();
    }
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  console.log(failed === 0 ? '\nAll screenshots within the 256 KiB cap.' : `\n${failed} screenshot(s) failed.`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(`FAIL  harness error — ${err.message}`);
  process.exit(1);
});
