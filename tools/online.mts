// Ghosts, links and leaderboards in the real game: a lap, its ghost, posting it, the board, a friend with the link, no server, a silent server.
// Start the harness (port 5295) and the server (cd worker; npm run migrate:local; npm run dev) first, then: node tools/online.mts [folder for pictures]
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core';

const [folder] = process.argv.slice(2), SITE = process.env.URL ?? 'http://localhost:5295/', API = process.env.API ?? 'http://localhost:5296', SILENT = 5299, SAVE = 'dragonpass.save.v1';
/** A lap cannot be posted twice and the computer always drives the same one, so every run of this file starts by deleting its own times. */
const CAR = process.env.CAR ?? 'vintage', BOARD = `${API}/boards/laps?place=arena&car=${CAR}&surface=dry`;
if (folder) mkdirSync(folder, { recursive: true });
let failed = 0;
const check = (name: string, good: boolean, more: unknown = ''): void => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, more); };

async function open(browser: Browser, path = '/', api = API, old?: BrowserContext): Promise<{ page: Page; context: BrowserContext }> {
  const context = old ?? await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['clipboard-read', 'clipboard-write'] });
  if (!old) await context.addInitScript(([key, car]) => { if (!localStorage.getItem(key!)) localStorage.setItem(key!, JSON.stringify({ version: 2, settings: { quality: 'low', muted: true }, config: { mode: 'trial', map: 'arena', car, laps: 3, rivals: 0 } })); }, [SAVE, CAR]);
  // FILES: take the page from another address, to try the live server before the site's own address works.
  if (process.env.FILES && !old) await context.route(`${SITE.replace(/\/$/, '')}/**`, async (route) => { await route.fulfill({ response: await route.fetch({ url: process.env.FILES + new URL(route.request().url()).pathname }) }); });
  const page = await context.newPage(); page.on('pageerror', (e) => check('no errors on the page', false, e.message));
  const [way, hash] = path.split('#'); await page.goto(`${SITE.replace(/\/$/, '')}${way}?debug${api ? `&api=${api}` : ''}${hash ? `#${hash}` : ''}`);
  await page.waitForFunction('window.game?.debug.ready', null, { timeout: 90_000 }); return { page, context };
}
const race = (page: Page, laps: number): Promise<void> => page.evaluate(`(async () => { game.ui.show('race'); await game.startRace({ mode: 'trial', map: 'arena', car: '${CAR}', laps: ${laps}, rivals: 0, difficulty: 'medium', countdown: 1, playerColour: 0 }); game.sim.setAutopilot(true); })()`);
/** Race time, faster than the clock. */
const run = (page: Page, seconds: number): Promise<number[]> => page.evaluate(`(async () => { for (let i = 0; i < ${seconds * 10}; i++) { game.tick(0.1, 16); if (i % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } return [...game.sim.state.player.lapTimes]; })()`);
async function laps(page: Page, count: number): Promise<number[]> { /* a second at a time: a new ghost only takes over early in a lap */ for (let i = 0; i < 320; i++) { const done = await run(page, 1); if (done.length >= count) return done; } throw new Error('the lap never ended'); }
const text = (page: Page, where: string): Promise<string> => page.evaluate(`(document.querySelector('${where}')?.innerText ?? '').replace(/\\s*\\n+\\s*/g, ' | ')`);
const shot = async (page: Page, name: string): Promise<void> => { if (folder) { await page.waitForTimeout(400); await page.screenshot({ path: `${folder}/${name}.jpg`, type: 'jpeg', quality: 88 }); } };
const state = (page: Page, ...kinds: string[]): Promise<unknown> => page.waitForFunction(`${JSON.stringify(kinds)}.includes(game.times.state.kind)`, null, { timeout: 40_000 });
const copied = async (page: Page): Promise<string> => { await page.click('.dp-post .dp-copy button'); await page.waitForTimeout(200); return page.evaluate('navigator.clipboard.readText()'); };
const total = async (): Promise<number> => ((await (await fetch(BOARD)).json()) as { data: { total: number } }).data.total;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const silent = createServer((q, r) => { if (q.method === 'OPTIONS') { r.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }).end(); } }).listen(SILENT);
try {
  const before = await total(), a = await open(browser);
  await race(a.page, 2); await laps(a.page, 1); await a.page.waitForTimeout(1300); await run(a.page, 6); await shot(a.page, 'second-lap');
  const seen = await a.page.evaluate('({ ...game.ghosts.status(game.sim.state) })') as { name?: string; gap?: number };
  check('the first lap is a ghost in the second', seen.name === 'Your best' && Number.isFinite(seen.gap), JSON.stringify(seen));
  await laps(a.page, 2); await run(a.page, 6); await state(a.page, 'name'); await shot(a.page, 'ask'); check('a nickname is asked for', /nickname/i.test(await text(a.page, '.dp-post')));
  await a.page.fill('#dp-post-name', 'sh1t'); await a.page.keyboard.press('Enter'); check('a rude one is refused', /friendlier/i.test(await text(a.page, '.dp-post')));
  await a.page.fill('#dp-post-name', 'Late Braker'); await a.page.keyboard.press('Enter'); await state(a.page, 'posted', 'failed'); await shot(a.page, 'posted');
  check('the lap is on the board', await total() === before + 1, await text(a.page, '.dp-post'));
  const link = await copied(a.page); check('the link is short', /\/g\/[0-9A-Za-z]{10}$/.test(link), link);

  const c = await open(browser, new URL(link).pathname); await c.page.keyboard.press('Enter'); await c.page.waitForSelector('.dp-screen--link .dp-btn--start:not([hidden])', { timeout: 10_000 }); await shot(c.page, 'link'); check('a friend sees who, what and where', /LATE BRAKER/i.test(await text(c.page, '.dp-screen--link')), await text(c.page, '.dp-screen--link'));
  await c.page.click('.dp-screen--link .dp-btn--start'); await c.page.waitForFunction("['countdown', 'racing'].includes(game.debug.phase)", null, { timeout: 40_000 }); await run(c.page, 9);
  check('and races it', (await c.page.evaluate('game.ghosts.status(game.sim.state)?.name')) === 'Late Braker' && !c.page.url().includes('/g/'), await text(c.page, '.rh-tc')); await shot(c.page, 'race-friend');

  check('delete my times', (await a.page.evaluate('game.times.deleteOnline()')) === null && await total() === before);
  const gone = await open(browser, new URL(link).pathname); await gone.page.keyboard.press('Enter'); await gone.page.waitForTimeout(1200); check('its link says so', /taken this lap down/i.test(await text(gone.page, '.dp-screen--link'))); /* many games open at once run out of memory */ for (const x of [a, c, gone]) await x.context.close();

  const s = await open(browser, '/', `http://localhost:${SILENT}`); await s.page.evaluate("(game.times.rename('Slow Snail'), game.times.player.ghost = 'top', 0)"); const t = Date.now(); await race(s.page, 1); check('a silent server holds a race up for a few seconds at most', Date.now() - t < 6000, `${Date.now() - t} ms`);
  await laps(s.page, 1); await run(s.page, 6); await state(s.page, 'failed'); await shot(s.page, 'slow'); check('and is said to be slow', /too long/i.test(await text(s.page, '.dp-post')));
  const packed = await copied(s.page); check('the link then holds the lap', packed.includes('/g/#'), `${packed.length} characters`);
  const alone = await open(browser, packed.slice(new URL(packed).origin.length), ''); await alone.page.keyboard.press('Enter'); await alone.page.waitForTimeout(800); check('and opens with no server at all', /SLOW SNAIL/i.test(await text(alone.page, '.dp-screen--link')));
  await alone.page.evaluate('game.ui.show("menu")'); await alone.page.click('.dp-item:has-text("Leaderboards")'); await alone.page.waitForTimeout(400); await shot(alone.page, 'no-server'); check('the board says it is not there', /not available/i.test(await text(alone.page, '.dp-boards__body'))); await alone.context.close();
  await s.page.close(); const back = await open(browser, '/', API, s.context); for (let i = 0; i < 40 && await total() === before; i++) await back.page.waitForTimeout(250); check('a lap kept on the device is sent when the server is back', await total() === before + 1);
  await back.page.evaluate('game.times.deleteOnline()');
} finally { await browser.close(); silent.closeAllConnections(); silent.close(); }
console.log(failed ? `${failed} failed` : 'all good'); process.exitCode = failed ? 1 : 0;
