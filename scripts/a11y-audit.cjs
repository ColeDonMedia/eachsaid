// Accessibility audit of the packaged app (run `npm run package` first).
// Starts the app on a throwaway profile and call folder with one sample call,
// runs axe-core (WCAG 2.0/2.1/2.2 A and AA plus best practice) on the main
// page, the consent dialog, an opened call, its analysis and the subtitle bar,
// and checks that nothing scrolls sideways at 320 px. Exits 1 on any finding.
const { chromium } = require('playwright-core');
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const exe = path.join(
  __dirname,
  '..',
  'out',
  'EachSaid-win32-x64',
  'EachSaid.exe',
);
const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-a11y-'));
const calls = path.join(work, 'calls');
const call = path.join(calls, '2026-12-01T10-00-00-000Z');
fs.mkdirSync(call, { recursive: true });
fs.writeFileSync(
  path.join(call, 'meta.json'),
  '{"status":"finished","startedAt":"2026-12-01T10:00:00.000Z","endedAt":"2026-12-01T10:05:00.000Z","audioBytes":0}',
);
fs.writeFileSync(path.join(call, 'audio.webm'), '');
fs.writeFileSync(
  path.join(call, 'transcript.jsonl'),
  '{"side":"others","text":"When is the report due?","startSec":3,"endSec":5}\n{"side":"you","text":"I will send it by Friday.","startSec":6,"endSec":8}\n',
);

let failures = 0;
(async () => {
  const port = 9340 + Math.floor(Math.random() * 50);
  const child = spawn(
    exe,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${path.join(work, 'profile')}`,
    ],
    { env: { ...process.env, CT_CALLS_DIR: calls }, stdio: 'ignore' },
  );
  try {
    let browser;
    for (let i = 0; i < 40 && !browser; i++) {
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      } catch {
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    // The captions window is a second page; audit the main one first.
    let page;
    for (let i = 0; i < 40 && !page; i++) {
      page = browser
        .contexts()[0]
        .pages()
        .find((p) => !p.url().endsWith('#bar'));
      if (!page) await new Promise((r) => setTimeout(r, 500));
    }
    const show = (tabs, part) =>
      page.click(`[data-tabs="${tabs}"] [data-part="${part}"]`);
    await page.waitForFunction(
      () => document.getElementById('folder-current').textContent !== '',
    );
    const audit = async (label) => {
      await page.evaluate(axeSrc);
      const r = await page.evaluate(() =>
        axe.run(document, {
          runOnly: {
            type: 'tag',
            values: [
              'wcag2a',
              'wcag2aa',
              'wcag21a',
              'wcag21aa',
              'wcag22aa',
              'best-practice',
            ],
          },
        }),
      );
      console.log(`${label}: ${r.violations.length} violation(s)`);
      for (const v of r.violations) {
        failures++;
        console.log(
          `  - ${v.id} (${v.impact}): ${v.help} @ ${v.nodes.map((n) => n.target.join(' ')).join(' ; ')}`,
        );
      }
    };
    await audit('record screen');
    await show('screen', 'settings');
    for (const part of ['general', 'captions', 'privacy', 'ai']) {
      await show('settings', part);
      await audit(`settings, ${part}`);
    }
    await show('screen', 'calls');
    await audit('past calls');
    await page.evaluate(() => document.getElementById('consent').showModal());
    await audit('consent dialog');
    await page.evaluate(() => document.getElementById('consent').close());
    await page.waitForSelector('#call-list button');
    await page.click('#call-list button');
    await page.waitForSelector('#call-lines li');
    await audit('opened call');
    await show('call', 'tasks');
    await page.click('#analyse-call');
    await page.waitForTimeout(500);
    await audit('call analysis');
    await page.setViewportSize({ width: 320, height: 700 });
    await page.waitForTimeout(300);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    console.log(`320 px wide: page is ${w} px wide`);
    if (w > 320) failures++;
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(page.url().split('#')[0] + '#bar');
    await page.reload();
    await page.waitForTimeout(800);
    await audit('subtitle bar');
  } finally {
    execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 1000));
    // The app's helper processes can hold the profile for a while after the
    // kill, and rmSync's own retries do not cover that on Windows.
    for (let i = 1; ; i++) {
      try {
        fs.rmSync(work, { recursive: true, force: true });
        break;
      } catch (error) {
        if (i === 240) throw error;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }
  console.log(
    failures === 0 ? 'ACCESSIBILITY AUDIT PASSED' : `FAILED: ${failures}`,
  );
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
