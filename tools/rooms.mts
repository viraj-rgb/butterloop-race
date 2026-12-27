// A live room with two browsers: opening, joining by link, ready, the race seen from both sides, results, a second race, a lost connection, leaving.
// Start the harness (port 5295) and the server (cd worker; npm run dev) first, then: node tools/rooms.mts race|leave [folder for pictures]; CARS=hyper,wedge picks the two cars
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';

const [part = 'race', folder] = process.argv.slice(2), [CAR_A = 'sports', CAR_B = 'vintage'] = (process.env.CARS ?? '').split(',').filter(Boolean), SITE = (process.env.URL ?? 'http://localhost:5295/').replace(/\/$/, ''), API = process.env.API ?? 'http://localhost:5296', SAVE = 'dragonpass.save.v1';
if (folder) mkdirSync(folder, { recursive: true });
let failed = 0; const check = (name: string, good: boolean, more: unknown = ''): void => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, more); };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });

async function open(path: string, car: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(([key, c]) => { if (!localStorage.getItem(key!)) localStorage.setItem(key!, JSON.stringify({ version: 2, settings: { quality: 'low', muted: true }, config: { mode: 'race', map: 'dragon', car: c, laps: 1 } })); }, [SAVE, car]);
  // FILES: take the page from another address, to try the live server before the site's own address works.
  if (process.env.FILES) await context.route(`${SITE}/**`, async (route) => { const u = new URL(route.request().url()); await route.fulfill({ response: await route.fetch({ url: process.env.FILES + u.pathname }) }); });
  const page = await context.newPage(); page.setDefaultTimeout(10_000); page.on('pageerror', (e) => check('no errors on the page', false, e.message));
  await page.goto(`${SITE}${path}?debug&api=${API}`); await page.waitForFunction('window.game?.debug.ready', null, { timeout: 90_000 }); await page.keyboard.press('Enter'); await page.waitForTimeout(500); return page;
}
const shot = async (page: Page, name: string): Promise<void> => { if (folder) { await page.waitForTimeout(350); await page.screenshot({ path: `${folder}/${name}.jpg`, type: 'jpeg', quality: 88 }); } };
const screenIs = (page: Page, name: string, timeout = 60_000): Promise<unknown> => page.waitForFunction(`game.ui.screen === '${name}'`, null, { timeout });
const text = (page: Page, where: string): Promise<string> => page.evaluate(`(document.querySelector('${where}')?.innerText ?? '').replace(/\\s*\\n+\\s*/g, ' | ')`);
type Car = { name: string; x: number; z: number; vx: number; vz: number; place: number; finished: boolean; colour: number };
const look = (page: Page): Promise<{ clock: number; phase: string; fps: number; cars: Car[] }> => page.evaluate(`({ clock: game.sim.raceTime, phase: game.sim.state.phase, fps: game.debug.fps, cars: game.sim.state.cars.map((c) => ({ name: c.name, x: c.x, z: c.z, vx: c.vx, vz: c.vz, place: c.place, finished: c.finished, colour: c.colour })) })`);
/** Distance between where a car is and where the other screen shows it, with the difference between the two clocks taken out. */
const apart = (real: Car, t: number, seen: Car, u: number): number => Math.hypot(real.x + real.vx * (u - t) - seen.x, real.z + real.vz * (u - t) - seen.z);

try {
  const [a, b0] = await Promise.all([open('/', CAR_A), open('/', CAR_B)]); await b0.close();
  await shot(a, 'menu'); await a.click('.dp-item:has-text("With friends")'); await shot(a, 'friends');
  await a.click('.dp-room__way .dp-btn'); check('a name is asked for', await a.isVisible('#dp-room-name')); await a.fill('#dp-room-name', 'Late Braker'); await a.keyboard.press('Enter');
  await screenIs(a, 'room', 15_000); await shot(a, 'room-alone'); const link = await (async () => { await a.click('.dp-room__share button'); await a.waitForTimeout(150); return a.evaluate('navigator.clipboard.readText()') as Promise<string>; })();
  check('the link is short', /\/r\/[A-Z]{5}$/.test(link), link);
  const b = await open(new URL(link).pathname, CAR_B); await shot(b, 'invited'); await b.keyboard.press('Enter'); await b.fill('#dp-room-name', 'Flat Out Fox'); await b.keyboard.press('Enter'); await screenIs(b, 'room', 15_000);
  await a.waitForFunction('game.live.room.players.length === 2'); await shot(a, 'host'); await shot(b, 'guest');
  check('the host cannot start yet', await a.isDisabled('.dp-screen--room .dp-btn--start'));
  if (part === 'race') {
  await a.evaluate("game.live.setSettings({ ...game.live.room.settings, map: 'dragon', laps: 1 })"); await a.waitForTimeout(900); check('settings reach the guest', /1 LAP/i.test(await text(b, '.dp-screen--room .dp-specs')), await text(b, '.dp-screen--room .dp-specs'));
  await b.click('.dp-screen--room .dp-btn--start'); await a.waitForFunction("!document.querySelector('.dp-screen--room .dp-btn--start').disabled", null, { timeout: 5000 }); await a.click('.dp-screen--room .dp-btn--start');
  await Promise.all([screenIs(a, 'race'), screenIs(b, 'race')]); await Promise.all([a, b].map((p) => p.evaluate('game.sim.setAutopilot(true)'))); await shot(a, 'countdown');
  await a.waitForFunction("game.sim.state.phase === 'racing'"); await a.waitForTimeout(4000);
  const errors: number[] = [], clocks: number[] = [];
  for (let i = 0; i < 24; i++) { const [p, q] = await Promise.all([look(a), look(b)]); errors.push(apart(p.cars[0]!, p.clock, q.cars[1]!, q.clock), apart(q.cars[0]!, q.clock, p.cars[1]!, p.clock)); clocks.push(Math.abs(p.clock - q.clock)); if (i === 6) { await shot(a, 'race-a'); await shot(b, 'race-b'); console.log('fps', p.fps.toFixed(0), q.fps.toFixed(0), p.cars[1]!.name, '|', q.cars[1]!.name); } await a.waitForTimeout(350); }
  errors.sort((x, y) => x - y); check('both see the same race', errors[Math.floor(errors.length * 0.9)]! < 3, `middle ${errors[errors.length >> 1]!.toFixed(2)} m, nine in ten under ${errors[Math.floor(errors.length * 0.9)]!.toFixed(2)} m, worst ${errors.at(-1)!.toFixed(2)} m`);
  check('the clocks agree', Math.max(...clocks) < 0.35, `${Math.max(...clocks).toFixed(3)} s`);
  await b.keyboard.press('Escape'); await screenIs(b, 'pause', 3000); const t0 = (await look(b)).clock; await shot(b, 'pause'); await b.waitForTimeout(1000); check('the menu does not stop the race', (await look(b)).clock > t0 + 0.7); await b.keyboard.press('Escape');
  await b.evaluate('game.live.socket.close()'); await b.waitForFunction("game.live.state === 'again'", null, { timeout: 8000 }); await b.waitForFunction("game.live.state === 'in'", null, { timeout: 8000 }); check('a lost connection comes back', true);
  await Promise.all([screenIs(a, 'results', 200_000), screenIs(b, 'results', 200_000)]); await a.waitForTimeout(1500); await shot(a, 'results-a'); await shot(b, 'results-b');
  const [ra, rb] = await Promise.all([look(a), look(b)]); check('both agree on the winner', ra.cars[0]!.place + rb.cars[0]!.place === 3, `${await text(a, '.dp-res__head')} / ${await text(b, '.dp-res__head')}`);
  await Promise.all([a.click('.dp-btn:has-text("Back to the room")'), b.click('.dp-btn:has-text("Back to the room")')]); await Promise.all([screenIs(a, 'room', 5000), screenIs(b, 'room', 5000)]); await shot(a, 'room-after');
  } else {
  // Another place, and somebody leaves in the middle.
  await a.evaluate("game.live.setSettings({ ...game.live.room.settings, mode: 'monster', map: 'arena', laps: 3 })"); await b.waitForFunction("game.live.room.settings.mode === 'monster'"); await b.waitForTimeout(800); await b.click('.dp-screen--room .dp-btn--start'); await a.waitForFunction("!document.querySelector('.dp-screen--room .dp-btn--start').disabled"); await a.click('.dp-screen--room .dp-btn--start');
  await Promise.all([screenIs(a, 'race', 90_000), screenIs(b, 'race', 90_000)]); await a.waitForFunction("game.sim.state.phase === 'racing' && game.sim.state.clock > 3"); await shot(a, 'arena');
  await b.keyboard.press('Escape'); await b.click('.dp-screen--pause .dp-item:has-text("Leave")'); await screenIs(b, 'room', 5000); await a.waitForTimeout(800); check('a driver who left is off the road', (await a.evaluate('game.sim.isAway(1)')) === true); check('and waits in the room', /race is on/i.test(await text(b, '.dp-room__status')), await text(b, '.dp-room__status')); await shot(b, 'waiting');
  await a.keyboard.press('Escape'); await a.click('.dp-screen--pause .dp-item:has-text("Leave")'); await screenIs(a, 'room', 5000); await a.waitForTimeout(500); check('the room is open again', (await a.evaluate('game.live.room.phase')) === 'lobby');
  await a.click('.dp-screen--room .dp-btn:has-text("Leave room")'); await screenIs(a, 'friends', 5000); await b.waitForFunction('game.live.isHost', null, { timeout: 5000 }); check('the room passes to the next one', true); check('the address is clean', !a.url().includes('/r/'), a.url());
  await a.fill('.dp-room__code', 'zzzzz'); await a.keyboard.press('Enter'); await a.waitForTimeout(1200); check('an unknown room says so', /no room/i.test(await text(a, '.dp-room__fault')), await text(a, '.dp-room__fault')); await shot(a, 'no-room');
  await a.keyboard.press('Escape'); await a.waitForTimeout(300); check('and out', (await a.evaluate('game.ui.screen')) === 'menu');
  }
} catch (e) { check('the run', false, (e as Error).message.split('\n')[0]); } finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'all good'); process.exitCode = failed ? 1 : 0;
