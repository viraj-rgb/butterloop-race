// Cost of a frame per quality tier, GPU drained, at places round the lap. MAP=dragon TIME=night WEATHER=rain CAR=sports RIVALS=5 LUID=<adapter> node tools/perf.mts <tier> [WxH] ; a third argument adds load timings
import { chromium } from 'playwright-core';
const [tier = 'high', size = '1920x1080', trace] = process.argv.slice(2), [w, h] = size.split('x').map(Number) as [number, number];
const { MAP = 'dragon', CAR = 'sports', MODE = { arena: 'monster', mesa: 'rally' }[MAP] ?? 'race' } = process.env, LOOK = `${process.env.TIME ? `, time: '${process.env.TIME}'` : ''}${process.env.WEATHER ? `, weather: '${process.env.WEATHER}'` : ''}`;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', process.env.LUID ? `--use-adapter-luid=${process.env.LUID}` : '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.addInitScript(`localStorage.setItem('dragonpass.save.v1', JSON.stringify({ version: 2, settings: { quality: '${tier}', muted: true }, config: { mode: '${MODE}', map: '${MAP}', car: '${CAR}'${LOOK} } }))`);
if (trace) await p.addInitScript(`window.marks = []; const T = performance.now(); let last = ''; new MutationObserver(() => { const t = document.querySelector('.dp-load__label, [class*=load]')?.textContent?.replace(/\\s+/g, ' ').slice(0, 90); if (t && t !== last) { last = t; window.marks.push(Math.round(performance.now()) + ' ' + t); } }).observe(document, { subtree: true, childList: true, characterData: true });`);
if (process.env.THROTTLE) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) });
await p.goto(`${process.env.URL ?? 'http://localhost:5295/'}?debug`); await p.waitForFunction('window.game?.debug.ready', null, { timeout: 60000 });
if (trace) console.log((await p.evaluate('window.marks') as string[]).join('\n'));
const own = MODE === 'monster' ? 'monster' : CAR; await p.evaluate(`game.ui.show('race'); game.startRace({ ...game.save.config, mode: '${MODE}', map: '${MAP}', car: '${own}'${LOOK}, playerColour: 0, countdown: 4, laps: 2, rivals: ${process.env.RIVALS ?? 5} })`);
console.log(MAP, tier, size, await p.evaluate(`(() => {
  const g = window.game, r = g.renderer, gl = r.renderer.getContext(), px = new Uint8Array(4), out = [], input = g.frameInput({ kind: 'race', mode: 'chase', lookBack: false }, 1 / 60);
  for (let k = 0; k < 9; k++) { const s = Math.round(g.track.length * (k + 0.1) / 9);
    r.pose = (c) => { const q = g.track.pointAt(s, 0); c.position.set(q.x, q.y + 1.8, q.z); c.lookAt(q.x + q.tx * 10, q.y + 1.6, q.z + q.tz * 10); };
    for (let i = 0; i < 6; i++) r.render(input); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let cpu = 0; const t = performance.now(); for (let i = 0; i < 12; i++) { const c = performance.now(); r.render(input); cpu += performance.now() - c; } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out.push(s + ': ' + ((performance.now() - t) / 12).toFixed(1) + 'ms (cpu ' + (cpu / 12).toFixed(1) + ') ' + r.renderer.info.render.calls + ' calls ' + (r.renderer.info.render.triangles / 1e6).toFixed(1) + 'M');
  }
  return '\\n' + out.join('\\n');
})()`));
await b.close();
