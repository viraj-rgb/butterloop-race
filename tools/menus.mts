// Drives the menus with mouse, keys, touch and a stand-in gamepad, at several window sizes. URL=http://localhost:5295/ node tools/menus.mts <folder>
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
const out = process.argv[2] ?? 'menus', url = `${process.env.URL ?? 'http://localhost:5295/'}?debug`; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let failed = 0; const check = (ok: boolean, what: string, got?: unknown): void => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || got === undefined ? '' : ` (${JSON.stringify(got)})`}`); };
const open = async (w: number, h: number, touch = false, init = ''): Promise<Page> => {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }), p = await c.newPage(); p.on('pageerror', (e) => check(false, `page error: ${e.message}`));
  await p.addInitScript(`if (!localStorage.getItem('dragonpass.save.v1')) localStorage.setItem('dragonpass.save.v1', JSON.stringify({ version: 2, races: 3, settings: { quality: 'low', masterVolume: 0.02 }, config: { mode: 'race', map: 'dragon', car: 'sports' }, best: { 'race|dragon|sports': { lap: 91.2, time: { 3: 280 }, score: {} } } })); ${init}`);
  await p.goto(url); await p.waitForFunction('window.game?.debug.ready', null, { timeout: 60000 }); return p;
};
const focus = (p: Page): Promise<string> => p.evaluate("document.activeElement?.innerText?.replace(/\\s+/g, ' ') || document.activeElement?.getAttribute('aria-label') || ''") as Promise<string>;
const inView = (p: Page, sel: string): Promise<boolean> => p.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return e.contains(document.elementFromPoint(x, y)); })()`) as Promise<boolean>;
const ui = (p: Page, call: string): Promise<unknown> => p.evaluate(`game.ui.${call}`);

const mouse = async (): Promise<void> => {
  const p = await open(1280, 720); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  await p.mouse.move(900, 600); await ui(p, 'openGarage()'); await p.waitForTimeout(300);
  const card = (id: string) => p.locator(`.dp-screen--garage [data-card=${id}]`), tab = (k: string) => p.locator(`.dp-screen--garage [data-class=${k}]`), swatch = p.locator('.dp-screen--garage .dp-swatch').nth(3);
  await tab('Monster').click(); await card('monster').hover(); await card('monster').click(); const to = (await swatch.boundingBox())!; await p.mouse.move(to.x + 5, to.y + 5, { steps: 30 }); await p.waitForTimeout(100);
  check((await p.locator('.dp-screen--garage .dp-play__name').innerText()).toLowerCase() === 'oni crusher', 'crossing other cards on the way to the finishes keeps the chosen car'); await swatch.click();
  const colours = await p.evaluate('game.save.colours') as Record<string, number>; check(colours.monster === 3 && (colours.sports ?? 0) === 0, 'the chosen car is painted', colours);
  await p.keyboard.press('Escape'); await p.mouse.move(900, 600); await p.waitForTimeout(200); await ui(p, 'openPlay()'); await p.waitForTimeout(400); check(/street race/i.test(await focus(p)), 'a resting mouse does not take the focus', await focus(p));
  await p.locator('.dp-screen--play .dp-card').nth(3).click(); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);
  check(await p.evaluate("game.sim.state.player.car === 'sports'") as boolean, 'backing out of setup brings back the saved car');
  await ui(p, "open('settings')"); await p.evaluate("[...document.querySelectorAll('.dp-screen--settings button')].find((x) => /reset best/i.test(x.innerText)).click()"); await p.waitForTimeout(200); check(await inView(p, '.dp-confirm .dp-btn:not(.dp-btn--danger)') && await inView(p, '.dp-confirm p'), 'the reset question is on screen');
  await p.keyboard.press('Escape'); await ui(p, "show('controls')"); await p.waitForTimeout(100);
  await ui(p, "show('garage')"); const before = await p.evaluate('JSON.stringify(game.save.colours)'); for (const k of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown']) await p.keyboard.press(k); check(await p.evaluate('JSON.stringify(game.save.colours)') === before, 'walking through the finishes does not repaint');
  await p.context().route('**/cars/vintage.glb*', (r) => r.abort()); await tab('Street').click(); await card('vintage').click(); await p.waitForTimeout(5200); const note = await p.evaluate("document.querySelector('.dp-notice')?.innerText") as string; check(/could not load that car/i.test(note), 'a car that fails to load says so', note);
  await p.context().unrouteAll(); await card('coupe').hover(); await card('vintage').click(); check(await p.waitForFunction("game.sim.state.player.car === 'vintage'", null, { timeout: 15000 }).then(() => true, () => false), 'and loads when chosen again');
  await p.context().close();
};
/** Every car by the arrows alone, the classes by their own keys, and the step to the car row and back. */
const classes = async (): Promise<void> => {
  const p = await open(1366, 768); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await ui(p, 'openGarage()'); await p.waitForTimeout(300);
  const name = (screen = 'garage'): Promise<string> => p.locator(`.dp-screen--${screen} .dp-play__name`).innerText(), seen: string[] = [await name()];
  for (let i = 0; i < 22; i++) { await p.keyboard.press('ArrowRight'); seen.push(await name()); } check(new Set(seen).size === 23, 'the arrows reach all twenty-three cars', seen);
  for (let i = 0; i < 22; i++) await p.keyboard.press('ArrowLeft'); check(/^ryu gt$/i.test(await name()), 'and come all the way back', await name());
  for (const k of ['e', 'e', 'e', 'e', 'e']) await p.keyboard.press(k); check(/hayate 01/i.test(await name()), 'E turns to the next class', await name()); await p.keyboard.press('e'); await p.keyboard.press('q'); check(/hayate 01/i.test(await name()), 'and goes round, and Q back', await name());
  await p.keyboard.press('ArrowUp'); check(/^formula/i.test(await focus(p)), 'up from a car reaches its class', await focus(p)); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowDown'); check(/oni crusher/i.test(await focus(p)), 'down from a class reaches its cars', await focus(p));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.waitForTimeout(100); check(/daruma van/i.test(await name()) && await p.evaluate("document.activeElement.classList.contains('dp-swatch')") as boolean, 'choosing a car goes on to its finishes', await name());
  await p.keyboard.press('Escape'); await ui(p, 'openPlay()'); await p.waitForTimeout(200); await p.evaluate("[...document.querySelectorAll('.dp-screen--play .dp-card')].find((x) => /grand prix/i.test(x.innerText)).click()"); await p.waitForTimeout(300);
  check(await p.locator('.dp-screen--play .dp-tabs').isHidden() && await p.locator('.dp-screen--play .dp-rail:nth-child(3) .dp-card:visible').count() === 5, 'one class needs no tabs: Grand Prix shows its five cars'); await p.context().close();
};
const small = async (): Promise<void> => {
  const p = await open(1024, 600); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await ui(p, 'openPlay()'); await p.waitForTimeout(400);
  const last = await p.locator('.dp-screen--play .dp-rail').first().locator('.dp-card').last().boundingBox(); check(!!last && last.x + last.width <= 1024, 'all eight modes fit at 1024 wide', last); await p.screenshot({ path: `${out}/modes-1024.png` });
  await p.keyboard.press('Escape'); await ui(p, 'openGarage()'); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(300); check(await inView(p, '.dp-screen--garage .dp-swatch[aria-pressed="true"]'), 'the finishes are visible after choosing a car'); await p.screenshot({ path: `${out}/garage-1024.png` });
  await p.evaluate("game.startRace({ ...game.save.config, rivals: 7, laps: 1, countdown: 0 })"); await p.waitForTimeout(700);
  await p.evaluate("(() => { game.sim.setAutopilot(true); const s = game.sim; for (let i = 0; i < 120 * 400 && !s.state.player.finished; i++) s.step({ steer: 0, throttle: 1, brake: 0, handbrake: false, boost: false }); })()"); await p.keyboard.down('ArrowRight');
  await p.waitForFunction("game.ui.screen === 'results'", null, { timeout: 20000 }); for (let i = 0; i < 6; i++) { await p.keyboard.down('ArrowRight'); await p.waitForTimeout(40); } check(/race again/i.test(await focus(p)), 'steering held over the line does not move the choice', await focus(p)); await p.keyboard.up('ArrowRight');
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(500); check((await p.evaluate("document.querySelector('.dp-screen--results .dp-sheet__body').scrollTop") as number) > 20, 'results scroll with the arrow keys'); await p.screenshot({ path: `${out}/results-1024.png` }); await p.context().close();
};
const phone = async (): Promise<void> => {
  const p = await open(390, 844, true); await p.touchscreen.tap(200, 400); await p.waitForTimeout(500); await p.locator('.dp-portrait button').tap().catch(() => undefined); await p.waitForTimeout(900);
  if (await p.evaluate("game.ui.screen === 'title'")) await p.touchscreen.tap(200, 400); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/menu-phone.png` });
  await ui(p, 'openGarage()'); await p.waitForTimeout(1500); await p.locator('.dp-screen--garage [data-class=Formula]').tap(); await p.waitForTimeout(200); check(/hayate 01/i.test(await p.locator('.dp-screen--garage .dp-play__name').innerText()) && await p.evaluate('scrollX === 0 && document.documentElement.scrollWidth <= innerWidth') as boolean, 'a tap on a class shows its cars and nothing slides sideways'); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/garage-phone.png` }); await ui(p, 'back()'); await ui(p, 'openRecords()'); await p.waitForTimeout(300); check(await p.locator('.dp-recs th', { hasText: 'Best race' }).isVisible(), 'records show the race time on a phone'); await p.screenshot({ path: `${out}/records-phone.png` });
  await p.evaluate("game.startRace({ ...game.save.config, mode: 'driftrace', map: 'dragon', car: 'drift', rivals: 3, laps: 2, countdown: 0 })"); await p.waitForFunction("(game.ui.screen === 'pause' && game.ui.action('back'), game.ui.screen === 'race' && game.sim.state.clock > 6)", null, { timeout: 40000 }); await p.screenshot({ path: `${out}/race-phone.png` }); await p.context().close();
};
const pad = async (): Promise<void> => {
  const p = await open(1280, 720, false, "window.pad = { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.pad]; setTimeout(() => window.dispatchEvent(new Event('gamepadconnected')), 500);");
  const press = async (i: number): Promise<void> => { await p.evaluate(`pad.buttons[${i}] = { pressed: true, value: 1 }`); await p.waitForTimeout(80); await p.evaluate(`pad.buttons[${i}] = { pressed: false, value: 0 }`); await p.waitForTimeout(80); };
  check(await p.evaluate("game.audio.debug.contextState") === 'none', 'no sound before the first press'); await press(0); await p.waitForTimeout(700); check(await p.evaluate("game.audio.debug.contextState") === 'running', 'a gamepad press starts the sound'); check(await p.evaluate("game.ui.screen") === 'menu', 'and leaves the title'); await ui(p, 'openGarage()'); await p.waitForTimeout(400); await press(5); await press(5); await press(5); check(/yama b4/i.test(await p.locator('.dp-screen--garage .dp-play__name').innerText()), 'the shoulder buttons turn through the classes'); await press(4); check(/tofu 86/i.test(await p.locator('.dp-screen--garage .dp-play__name').innerText()), 'both ways'); await p.context().close();
};
// One after another: several games loading at once starve each other. A second argument runs only some, e.g. "classes,pad".
const wanted = (process.argv[3] ?? '').split(',').filter(Boolean);
for (const [name, job] of Object.entries({ mouse, classes, small, phone, pad })) if (!wanted.length || wanted.includes(name)) await job().catch((e: Error) => check(false, `${name}: ${e.message.slice(0, 300)}`));
console.log(`${failed} failed`); await b.close(); process.exit(failed ? 1 : 0);
