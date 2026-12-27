// Takes the menu pictures. node tools/thumbs.mts cars|maps|modes|og [only,these,ids]  Needs the harness server on port 5295.
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import sharp from 'sharp';
import { CAR_IDS } from '../src/core/cars.ts';
const [kind = 'cars', list] = process.argv.slice(2), only = list?.split(','), root = 'http://localhost:5295/dev/';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const save = async (p: Page, file: string, w: number, h: number, clear = false): Promise<void> => {
  mkdirSync(file.replace(/\/[^/]+$/, ''), { recursive: true });
  const shot = await p.screenshot({ type: 'png', omitBackground: clear });
  // Cut-outs are cropped to the car and its shadow, then fill the frame with a small margin.
  const img = clear ? sharp(await sharp(shot).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 3 }).toBuffer()).resize(w - 40, h - 40, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).extend({ top: 20, bottom: 20, left: 20, right: 20, background: { r: 0, g: 0, b: 0, alpha: 0 } }) : sharp(shot).resize(w, h, { fit: 'cover' });
  await (file.endsWith('.jpg') ? img.jpeg({ quality: 86, mozjpeg: true }) : img.webp({ quality: 82, alphaQuality: 88, effort: 6 })).toFile(file); console.log(file);
};
const open = async (url: string, w: number, h: number, dpr = 1): Promise<Page> => {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }); p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
  await p.goto(root + url); await p.waitForFunction('window.ready', null, { timeout: 60000 }); return p;
};
const wants = (id: string): boolean => !only || only.includes(id);

/** Seconds of autopilot, then a low camera beside the player: angle from behind, distance, height, aim height, lens. */
interface Scene { page: string; seconds: number; near: [number, number, number, number, number] }
const MAPS: Record<string, Scene | { page: string; view: [number, number, number, number, number] }> = {
  dragon: { page: 'map=dragon&mode=race&car=sports', view: [2010, -2, 3.2, 0, 2] },
  docks: { page: 'map=docks&mode=driftrace&car=drift', view: [2330, 0, 2.2, 0, 4] },
  ring: { page: 'map=ring&mode=grandprix&car=formula', view: [4060, -3, 3.4, 0, 1] },
  mesa: { page: 'map=mesa&mode=rally&car=rally', view: [1360, 0, 3.2, 0, 4] },
  arena: { page: 'map=arena&mode=monster&car=monster', view: [40, 0, 5, 0, 1] },
  strip: { page: 'map=strip&mode=drag&car=sports&rivals=1', view: [-14, -1.5, 3, 0, 1] },
};
const MODES: Record<string, Scene> = {
  race: { page: 'map=dragon&mode=race&car=sports', seconds: 21, near: [20, 8, 1.6, 0.8, 46] },
  drift: { page: 'map=docks&mode=drift&car=drift&rivals=0', seconds: 12, near: [140, 6.5, 0.9, 0.6, 42] },
  driftrace: { page: 'map=docks&mode=driftrace&car=drift', seconds: 24, near: [145, 8, 1.3, 0.7, 46] },
  monster: { page: 'map=arena&mode=monster&car=monster', seconds: 7, near: [145, 11, 1.4, 1.7, 46] },
  rally: { page: 'map=mesa&mode=rally&car=rally', seconds: 24, near: [155, 8, 1.3, 0.8, 42] },
  grandprix: { page: 'map=ring&mode=grandprix&car=formula', seconds: 27, near: [35, 8, 1.1, 0.5, 42] },
  drag: { page: 'map=strip&mode=drag&car=vintage&rivals=1', seconds: 9.4, near: [28, 8, 1.3, 0.9, 50] },
  trial: { page: 'map=ring&mode=trial&car=vintage&rivals=0', seconds: 24, near: [140, 6.5, 1.0, 0.7, 42] },
};
if (kind === 'cars') {
  const p = await open('cutout.html', 960, 540, 2);
  for (const id of CAR_IDS.filter(wants)) { await p.evaluate(`shoot('${id}')`); await save(p, `public/ui/cars/${id}.webp`, 960, 540, true); }
} else for (const [id, s] of Object.entries(kind === 'modes' ? MODES : kind === 'og' ? { race: { ...MODES.race!, seconds: 4.8, near: [18, 7.5, 1.5, 1.5, 55] as Scene['near'] } } : MAPS).filter(([id]) => wants(id))) {
  const [w, h] = kind === 'maps' ? [1280, 720] : kind === 'og' ? [1200, 630] : [960, 540], p = await open(`world.html?q=ultra&${s.page}`, w * 1.5, h * 1.5);
  if ('view' in s) await p.evaluate(`view(${s.view.join(',')})`); else await p.evaluate(`run(${Math.max(0, s.seconds - 1)}, undefined, ${kind === 'og'}); run(1); near(${s.near.join(',')})`);
  await save(p, kind === 'og' ? './og-picture.jpg' : `public/ui/${kind}/${id}.webp`, w, h); await p.close();
}
await b.close();
