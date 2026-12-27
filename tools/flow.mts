// Pokes at everything a player can interrupt: pause, blur, hidden tab, restart spam, quit, settings, garage, travel, resize. node tools/flow.mts <out dir> [play|travel]
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const [out = '.', part = 'play'] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), bad: string[] = [];
p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('X3595'))) bad.push(m.text().slice(0, 400)); }); p.on('pageerror', (e) => bad.push('pageerror ' + e.message));
const g = <T,>(c: string) => p.evaluate(c) as Promise<T>, wait = (ms: number) => p.waitForTimeout(ms), shot = (n: string) => p.screenshot({ path: `${out}/flow-${n}.jpg`, type: 'jpeg', quality: 84 });
let failed = 0; const check = (name: string, ok: boolean, info: unknown = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(info)); };
const st = () => g<{ screen: string; phase: string; clock: number; ctx: string; gl: number[]; v: number }>(`({ screen: game.ui.screen, phase: game.sim.state.phase, clock: game.sim.state.clock, ctx: game.audio?.debug.contextState, v: game.sim.state.player.speed, gl: [game.renderer.renderer.info.memory.geometries, game.renderer.renderer.info.memory.textures, game.renderer.renderer.info.programs.length] })`);
const config = (mode: string, map: string, car: string, rivals = 3): string => `{ mode: '${mode}', map: '${map}', car: '${car}', laps: 1, rivals: ${rivals}, difficulty: 'medium', playerColour: 0, countdown: 4 }`;
const go = (c: string) => g(`void game.ui.startRace(${c})`), until = (c: string, ms = 30000) => p.waitForFunction(c, null, { timeout: ms }).then(() => true, () => false);
await p.addInitScript("localStorage.setItem('dragonpass.save.v1', JSON.stringify({ version: 2, config: { mode: 'race', map: 'dragon', car: 'sports', laps: 1, rivals: 3, difficulty: 'medium' } }))");
await p.goto(`${process.env.URL ?? 'http://localhost:5295/'}?debug`); await p.keyboard.press('KeyJ'); /* an impatient tap before sound has loaded */ await p.waitForFunction('window.game?.debug.ready', null, { timeout: 60000 });
await p.keyboard.press('Enter'); await wait(600); const base = await st(); check('one key leaves the title for the menu', base.screen === 'menu', base); await wait(500); check('early tap does not cost the sound', (await st()).ctx === 'running', await st());
let s = await st();
if (part === 'play') {
await go(config('race', 'dragon', 'sports')); await until("game.ui.screen === 'race' && game.sim.state.phase === 'countdown'"); await wait(300); s = await st(); check('race starts', s.screen === 'race', s);
await p.keyboard.press('Escape'); await wait(300); const c1 = await st(); await wait(700); const c2 = await st(); check('pause freezes the countdown', c1.screen === 'pause' && c1.clock === c2.clock, [c1, c2]); await shot('pause');
await p.keyboard.press('Escape'); await wait(300); await p.waitForFunction("game.sim.state.phase === 'racing'", null, { timeout: 9000 }); await p.keyboard.down('KeyW'); await wait(1500); s = await st(); check('throttle drives', s.v > 10, s);
await g("window.dispatchEvent(new Event('blur'))"); await wait(250); s = await st(); check('losing focus pauses', s.screen === 'pause', s); await p.keyboard.up('KeyW');
await p.keyboard.press('Escape'); await wait(700); const v0 = (await st()).v; await wait(700); s = await st(); check('no key stuck after focus loss', s.v < v0 + 0.5, [v0, s.v]);
await g("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))"); await wait(300); s = await st(); check('hidden tab pauses and silences', s.screen === 'pause' && s.ctx === 'suspended', s);
await g("Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'))"); await wait(400); s = await st(); check('sound returns, still paused', s.screen === 'pause' && s.ctx === 'running', s);
await p.keyboard.press('Escape'); await wait(200); for (let i = 0; i < 3; i++) { await g("game.tick(8, 8000)"); } s = await st(); check('long frame gaps are survivable', Number.isFinite(s.v), s);
for (let i = 0; i < 5; i++) await g("game.startRace(game.sim.state.config)"); await wait(900); s = await st(); check('five restarts at once leave one race', s.phase === 'countdown' && s.clock < 1.5, s);
for (const c of ['far', 'bonnet', 'chase']) { await p.keyboard.press('KeyC'); await wait(350); if (c !== 'chase') await shot(c); check(`camera ${c}`, await g<string>('game.save.settings.camera') === c); }
await p.setViewportSize({ width: 500, height: 900 }); await wait(500); await shot('portrait'); await p.setViewportSize({ width: 1280, height: 720 }); await wait(300);
await p.keyboard.press('KeyM'); await wait(100); check('mute key', await g('game.save.settings.muted') === true); await p.keyboard.press('KeyM');
await p.keyboard.press('Escape'); await wait(200); await g("game.ui.quit('menu')"); await wait(900); s = await st(); check('quit to menu', s.screen === 'menu' && s.phase === 'idle', s);
let warm = await st(); for (let i = 0; i < 4; i++) { if (i === 2) warm = await st(); await go(config('race', 'dragon', 'sports')); await wait(600); await g("game.ui.quit('menu')"); await wait(500); }
check('no GPU memory growth over races', (await st()).gl[0]! <= warm.gl[0]! + 1, [warm.gl, (await st()).gl]);
const seen: Record<string, number[]> = {}; for (const round of [0, 1]) for (const q of ['low', 'medium', 'ultra', 'high']) { await g(`game.renderer.setQuality('${q}')`); await wait(500); const m = (await st()).gl; if (round) check(`quality ${q} leaks nothing`, m[0]! <= seen[q]![0]! + 4 && m[1]! <= seen[q]![1]! + 4, [seen[q], m]); else seen[q] = m; }
} else {
  for (const [mode, map, car] of [['driftrace', 'docks', 'drift'], ['grandprix', 'ring', 'formula'], ['rally', 'mesa', 'vintage'], ['monster', 'arena', 'monster'], ['drag', 'strip', 'rally'], ['race', 'dragon', 'sports']] as const) {
    await go(config(mode, map, car)); const there = await until(`game.ui.screen === 'race' && game.sim.state.phase !== 'idle' && game.track.def.id === '${map}'`); s = await st();
    check(`travel to ${map} for ${mode}`, there && await g(`game.sim.state.player.car === '${car}' && game.sim.state.cars.length === ${mode === 'drag' ? 2 : 4}`) as boolean, s); await wait(2600); await shot(`grid-${map}`);
    await until("game.sim.state.phase === 'racing'"); await g('game.sim.setAutopilot(true)'); await wait(mode === 'drag' ? 9500 : 2500); check(`${map} moves`, (await st()).v > 6, await st()); const lit = await sharp(await shot(`go-${map}`)).extract({ left: 320, top: 200, width: 640, height: 400 }).stats(); check(`${map} is drawn`, lit.entropy > 3, lit.entropy);
    await g("game.ui.show('pause')"); await wait(150); await g("game.ui.quit('menu')"); await wait(800); s = await st(); check(`back to the menu from ${map}`, s.screen === 'menu' && s.phase === 'idle', s);
  }
  const first = await st(); for (const map of ['docks', 'mesa', 'dragon']) { await go(config('trial', map, 'sports', 0)); await until(`game.ui.screen === 'race' && game.track.def.id === '${map}'`); await wait(500); await g("game.ui.quit('menu')"); await wait(700); }
  const again = await st(); check('places are released when left', again.gl[0]! <= first.gl[0]! + 12 && again.gl[1]! <= first.gl[1]! + 12, [first.gl, again.gl]);
  await go(config('trial', 'docks', 'sports', 0)); await wait(60); await go(config('trial', 'mesa', 'sports', 0)); await until("game.ui.screen === 'race'"); await wait(1200); s = await st(); check('a second start while loading is ignored', s.screen === 'race' && await g("game.track.def.id === 'docks'") as boolean, s); await g("game.ui.quit('menu')"); await wait(700);
  await g("game.ui.openGarage()"); for (const id of ['drift', 'vintage', 'rally', 'monster', 'formula', 'sports', 'vintage']) { await g(`void game.showCar('${id}')`); await wait(40); } await wait(1500); check('fast browsing ends on the last car', await g("game.sim.state.player.car === 'vintage'") as boolean, await g('game.sim.state.player.car')); await shot('garage');
  await g("game.setColour('vintage', 3)"); check('paint is saved per car', await g("game.save.colours.vintage === 3 && game.save.colours.sports === 0 && game.sim.state.player.colour === 3") as boolean);
  await p.route('**/cars/**', (r) => r.abort()); await p.reload(); await until('window.game?.ui.screen === "unsupported"', 20000); check('a dead connection says so', await g("game.ui.screen === 'unsupported'") as boolean); bad.length = 0;
}
console.log(bad.length ? 'CONSOLE\n' + [...new Set(bad)].join('\n') : 'console clean'); console.log(failed, 'failed'); await b.close();
