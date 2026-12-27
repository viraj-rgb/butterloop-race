/**
 * Pictures of the race display from dev/hud.html (start `npx vite --config dev/vite.harness.ts` first).
 *   node tools/hud-shot.mts <file.png> "<query>" [1920x1080] [zoom=x,y,w,h] [scale=2] [wait=300]
 * Several pictures at once: separate the jobs with a lone "--".
 */
import { chromium } from 'playwright-core';
const jobs: string[][] = [[]]; for (const a of process.argv.slice(2)) if (a === '--') jobs.push([]); else jobs.at(-1)!.push(a);
const b = await chromium.launch({ channel: 'chrome', headless: true });
await Promise.all(jobs.map(async ([file, query = '', ...rest]) => {
  const opt = (k: string): string | undefined => rest.find((r) => r.startsWith(`${k}=`))?.slice(k.length + 1), [w, h] = (rest.find((r) => /^\d+x\d+$/.test(r)) ?? '1920x1080').split('x').map(Number) as [number, number], zoom = opt('zoom')?.split(',').map(Number);
  const touch = query.includes('device=touch'), c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('scale') ?? 1), hasTouch: touch, isMobile: touch }), p = await c.newPage();
  p.on('pageerror', (e) => console.log(`[${file}] ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') console.log(`[${file}] ${m.text()}`); });
  await p.goto(`${process.env.HARNESS ?? 'http://localhost:5295'}/dev/hud.html?${query}`); await p.waitForFunction('window.hudReady', null, { timeout: 30000 }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(Number(opt('wait') ?? 300));
  await p.screenshot({ path: file!, ...(zoom ? { clip: { x: zoom[0]!, y: zoom[1]!, width: zoom[2]!, height: zoom[3]! } } : {}) }); console.log(file); await c.close();
}));
await b.close();
