// Takes the README pictures and clip frames. node tools/readme-pictures.mts stills|clip|menus [only,these] [frames folder]
// Needs the harness server on port 5295 (npx vite --config dev/vite.harness.ts).
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
const [kind = 'stills', list = '', frames = 'frames'] = process.argv.slice(2), only = list ? list.split(',') : null, root = 'http://localhost:5295/';
const wants = (id: string): boolean => !only || only.includes(id);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const world = async (query: string, w: number, h: number): Promise<Page> => {
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
  await p.goto(`${root}dev/world.html?q=ultra&${query}`); await p.waitForFunction('window.ready', null, { timeout: 90000 }); return p;
};
/** Seconds of autopilot, then a camera beside the player: angle from behind, distance, height, aim height, lens. Without one, the driver's own view. */
const STILLS: Record<string, { query: string; seconds: number; near?: [number, number, number, number, number] }> = {
  hero: { query: 'map=dragon&mode=race&car=hyper', seconds: 4 },
  docks: { query: 'map=docks&mode=race&car=tuner&weather=rain', seconds: 7 },
  mesa: { query: 'map=mesa&mode=rally&car=rally', seconds: 24, near: [155, 8, 1.3, 0.8, 42] },
  ring: { query: 'map=ring&mode=grandprix&car=fground', seconds: 27, near: [35, 8, 1.1, 0.5, 42] },
  arena: { query: 'map=arena&mode=monster&car=monster', seconds: 7, near: [145, 11, 1.4, 1.7, 46] },
  strip: { query: 'map=strip&mode=drag&car=muscle&rivals=1', seconds: 9.4, near: [28, 8, 1.3, 0.9, 50] },
  snow: { query: 'map=dragon&mode=race&car=gt3&weather=snow', seconds: 12 },
};
const stills = async (): Promise<void> => {
  for (const [id, s] of Object.entries(STILLS).filter(([id]) => wants(id))) {
    const p = await world(s.query, 1600, 900); await p.evaluate(`run(${s.seconds})${s.near ? `; near(${s.near.join(',')})` : ''}`);
    await p.screenshot({ path: `docs/${id}.jpg`, type: 'jpeg', quality: 86 }); console.log(id); await p.close();
  }
};
/** Steps the game by hand, so every frame is there however slow the picture is taken. */
const CLIPS: Record<string, { query: string; skip: number; seconds: number }> = {
  dragon: { query: 'map=dragon&mode=race&car=hyper', skip: 2, seconds: 5 },
  docks: { query: 'map=docks&mode=driftrace&car=drift', skip: 20, seconds: 4 },
  mesa: { query: 'map=mesa&mode=rally&car=rally', skip: 20, seconds: 4 },
};
const clip = async (): Promise<void> => {
  const fps = 15; mkdirSync(frames, { recursive: true });
  for (const [id, c] of Object.entries(CLIPS).filter(([id]) => wants(id))) {
    const p = await world(c.query, 960, 540); await p.evaluate(`run(${c.skip})`);
    for (let i = 0; i < c.seconds * fps; i++) { await p.evaluate(`run(${1 / fps - 0.001})`); await p.screenshot({ path: `${frames}/${id}-${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 92 }); }
    console.log(id); await p.close();
  }
};
const menus = async (): Promise<void> => {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.addInitScript(`localStorage.setItem('dragonpass.save.v1', JSON.stringify({ version: 2, races: 3, settings: { quality: 'high', muted: true }, config: { mode: 'race', map: 'dragon', car: 'hyper' } }))`);
  await p.goto(`${root}?debug`); await p.waitForFunction('window.game?.debug.ready', null, { timeout: 90000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  await p.evaluate('game.ui.openGarage()'); await p.waitForTimeout(3000); await p.screenshot({ path: 'docs/garage.jpg', type: 'jpeg', quality: 86 });
  await p.evaluate('game.ui.startRace(game.save.config)'); await p.waitForFunction("game.sim.state.phase === 'racing'", null, { timeout: 60000 }); await p.evaluate('game.sim.setAutopilot(true)'); await p.waitForTimeout(12000);
  await p.screenshot({ path: 'docs/race.jpg', type: 'jpeg', quality: 86 });
};
await ({ stills, clip, menus } as Record<string, () => Promise<void>>)[kind]!(); await b.close();
