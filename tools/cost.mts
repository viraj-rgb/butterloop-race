// Where a frame goes: switches parts of the picture off and reports the difference.
// MAP=dragon CAR=sports MODE=race LUID=<adapter> URL=http://localhost:5295/ PARTS=1 node tools/cost.mts [tier] [WxH] [lap distance]
import { chromium } from 'playwright-core';
const [tier = 'low', size = '1280x720', s = '37'] = process.argv.slice(2), [w, h] = size.split('x').map(Number) as [number, number];
const { MAP = 'dragon', CAR = 'sports', MODE = 'race', URL: url = 'http://localhost:5295/', LUID } = process.env;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', LUID ? `--use-adapter-luid=${LUID}` : '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.addInitScript(`localStorage.setItem('dragonpass.save.v1', JSON.stringify({ version: 2, settings: { quality: '${tier}', muted: true }, config: { mode: '${MODE}', map: '${MAP}', car: '${CAR}' } }))`);
await p.goto(`${url}?debug`); await p.waitForFunction('window.game?.debug.ready', null, { timeout: 60000 });
await p.evaluate(`game.ui.show('race'); game.startRace({ ...game.save.config, mode: '${MODE}', map: '${MAP}', car: '${CAR}', playerColour: 0, countdown: 4, laps: 2, rivals: 5 })`);
await p.evaluate(`(() => { const g = window.game, r = g.renderer, gl = r.renderer.getContext(), px = new Uint8Array(4);
  cancelAnimationFrame(g.raf); g.frame = () => {}; const input = g.frameInput({ kind: 'race', mode: 'chase', lookBack: false }, 1 / 60);
  const drain = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), q = g.track.pointAt(${s}, 0);
  r.pose = (c) => { c.position.set(q.x, q.y + 1.8, q.z); c.lookAt(q.x + q.tx * 10, q.y + 1.6, q.z + q.tz * 10); };
  window.cost = (n = 10) => { for (let i = 0; i < 4; i++) r.render(input); drain(); const all = []; for (let i = 0; i < n; i++) { const t = performance.now(); r.render(input); drain(); all.push(performance.now() - t); } return all.sort((x, y) => x - y)[n >> 1]; };
  window.parts = [...r.world.group.children.flatMap((c) => c === r.world.vegetation?.group ? c.children : [c]), ...r.models.map((m) => (m.model ?? m).root)].filter((o) => o.visible); cost(20); })()`);
const base = await p.evaluate('cost(20)') as number; console.log(MAP, tier, size, `s=${s}`, 'everything', base.toFixed(1), 'ms');
const run = async (label: string, off: string, on: string) => { await p.evaluate(off); const t = await p.evaluate('cost()') as number; await p.evaluate(on); console.log(`${(base - t).toFixed(1).padStart(6)} ms  ${label}`); };
await run('sun shadows', 'game.renderer.shadows.keep = game.renderer.shadows.update; game.renderer.shadows.update = () => {}', 'game.renderer.shadows.update = game.renderer.shadows.keep');
await run('all scenery', 'game.renderer.world.group.visible = false', 'game.renderer.world.group.visible = true');
for (const n of [1, 2, 4]) await run(`texture filtering ${n}`, `parts.forEach((o) => o.traverse((m) => { const u = m.material?.userData?.patchUniforms; if (u) for (const v of Object.values(u)) if (v.value?.isTexture && v.value.anisotropy > 1) { v.value.was ??= v.value.anisotropy; v.value.anisotropy = ${n}; v.value.needsUpdate = true; } })); cost(4)`, 'void 0');
if (!process.env.PARTS) { await b.close(); process.exit(0); }
const names = await p.evaluate(`parts.map((o, i) => i + ' ' + (o.name || o.type) + ' ' + (o.children.map((c) => c.name || c.material?.name || c.material?.type).slice(0, 3).join(',') || o.material?.name || o.material?.type))`) as string[], cost: [number, string][] = [];
for (let i = 0; i < names.length; i++) { await p.evaluate(`parts[${i}].visible = false`); cost.push([base - (await p.evaluate('cost(8)') as number), names[i]!]); await p.evaluate(`parts[${i}].visible = true`); }
for (const [t, n] of cost.sort((a, c) => c[0] - a[0]).slice(0, 14)) console.log(`${t.toFixed(1).padStart(6)} ms  ${n}`);
await b.close();
