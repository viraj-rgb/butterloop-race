/**
 * Screenshots of the interface harness (dev/ui.html) at desktop, phone and tablet sizes,
 * over a bright and a dark backdrop. Needs the harness server on port 5295
 * (`npx vite --config dev/vite.harness.ts`) and Chrome installed.
 *   node tools/ui-shots.mts [outDir] [filter] [views]
 * filter keeps only shots whose file name contains it, e.g. "race" or "844x390".
 * views is a comma list of sizes to take, e.g. "1920x1080,844x390" (default: all).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import type { Browser } from 'playwright-core';

const BASE = process.env.UI_HARNESS ?? 'http://localhost:5295/dev/ui.html';
const out = process.argv[2] ?? 'ui-shots';
const filter = process.argv[3] ?? '';
const only = (process.argv[4] ?? '').split(',').filter(Boolean);
mkdirSync(out, { recursive: true });

interface View { w: number; h: number; touch: boolean }
const VIEWS: View[] = [
  { w: 1920, h: 1080, touch: false },
  { w: 1600, h: 900, touch: false },
  { w: 1366, h: 768, touch: false },
  { w: 1280, h: 720, touch: false },
  { w: 844, h: 390, touch: true },
  { w: 768, h: 1024, touch: true },
  { w: 390, h: 844, touch: true },
].filter((v) => !only.length || only.includes(`${v.w}x${v.h}`));

const SHOTS: [string, string][] = [
  ['loading', 'screen=loading&f=0.64'],
  ['placeload-docks', 'screen=placeload&mode=drift&map=docks'],
  ['title', 'screen=title'],
  ['menu', 'screen=menu'],
  ['play-mode', 'screen=play&step=mode'],
  ['play-place', 'screen=play&step=place&mode=race&map=ring'],
  ['play-car', 'screen=play&step=car&mode=race'],
  ['play-race', 'screen=play&step=race&mode=race&records=1'],
  ['garage', 'screen=garage'],
  ['garage-formula', 'screen=garage&car=fv10'],
  ['garage-street', 'screen=garage&car=coupe'],
  ['garage-hyper', 'screen=garage&car=hyper'],
  ['garage-electric', 'screen=garage&car=electric'],
  ['race-electric', 'screen=race&still=1&car=electric'],
  ['play-car-monster', 'screen=play&step=car&mode=monster&car=van'],
  ['play-car-gp', 'screen=play&step=car&mode=grandprix&car=f67'],
  ['records', 'screen=records&records=1'],
  ['records-empty', 'screen=records&mode=grandprix'],
  ['settings', 'screen=settings'],
  ['controls', 'screen=controls'],
  ['credits', 'screen=credits'],
  ['pause', 'screen=pause&still=1'],
  ['results-position', 'screen=results&mode=race'],
  ['results-drift', 'screen=results&mode=drift&map=docks'],
  ['results-trial', 'screen=results&mode=trial&map=mesa&car=rally'],
  ['unsupported', 'screen=unsupported'],
  ['race', 'screen=race&still=1&banner=best'],
  ['race-gp-lights', 'screen=race&still=1&mode=grandprix&phase=countdown&cd=1.6'],
  ['race-countdown', 'screen=race&still=1&mode=rally&phase=countdown&cd=1.6'],
  ['race-drift', 'screen=race&still=1&mode=drift&map=docks&chain=1&banner=bank'],
  ['race-driftbattle', 'screen=race&still=1&mode=driftrace&map=dragon&chain=1'],
  ['race-monster', 'screen=race&still=1&mode=monster&banner=jump'],
  ['race-trial', 'screen=race&still=1&mode=trial&map=ring&car=formula'],
  ['race-wrong', 'screen=race&still=1&wrong=1&banner=place'],
  ['race-stuck', 'screen=race&still=1&stuck=1&mode=rally'],
];

async function shoot(browser: Browser, v: View, name: string, query: string, bg: string): Promise<string> {
  const ctx = await browser.newContext({
    viewport: { width: v.w, height: v.h },
    deviceScaleFactor: 1,
    hasTouch: v.touch,
    isMobile: v.touch,
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text()); });
  const device = v.touch ? 'touch' : 'keyboard';
  await page.goto(`${BASE}?${query}&device=${device}&bg=${bg}&noprompt=1`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  if (v.touch && name.startsWith('race')) {
    // Touch controls show while racing on a touch device; the harness mirrors main.ts.
    await page.evaluate(() => (window as unknown as { __ui: { input: { setRacing(on: boolean): void } } }).__ui.input.setRacing(true));
  }
  await page.waitForTimeout(500);
  const file = join(out, `${name}-${bg}-${v.w}x${v.h}.png`);
  await page.screenshot({ path: file });
  await ctx.close();
  return errors.length ? `${file}  ERRORS: ${errors.join(' | ')}` : file;
}

const browser = await chromium.launch({ channel: 'chrome' });
const jobs: (() => Promise<string>)[] = [];
for (const v of VIEWS) for (const [name, query] of SHOTS) for (const bg of ['bright', 'dark']) {
  if (filter && !`${name}-${bg}-${v.w}x${v.h}`.includes(filter)) continue;
  jobs.push(() => shoot(browser, v, name, query, bg));
}
// Bounded parallelism keeps one browser responsive.
const results: string[] = [];
const queue = [...jobs];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) results.push(await queue.shift()!()); }));
await browser.close();
for (const r of results.sort()) console.log(r);
