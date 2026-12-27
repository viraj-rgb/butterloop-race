// Plays the real page in Chrome. node tools/play.mts <out dir> [key=value ...]
// mode=race, map=dragon, car=sports, url, size=1600x900, laps=1, rivals=7, quality=auto, touch=1, uncapped=1, seconds=20 (0 = to the results), shots=4,12
import { chromium } from 'playwright-core';
const [out = '.', ...rest] = process.argv.slice(2), o = Object.fromEntries(rest.map((r) => r.split(/=(.*)/s).slice(0, 2))) as Record<string, string>;
const [w, h] = (o.size ?? '1600x900').split('x').map(Number) as [number, number], name = o.name ?? 'play';
const args = ['--enable-gpu', '--use-angle=d3d11', process.env.LUID ? `--use-adapter-luid=${process.env.LUID}` : '--force_high_performance_gpu', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required', ...(o.uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])];
// A simple on/off driver that follows the racing line through the real input path (key events, or touches on the pads).
const DRIVER = `(() => { const g = window.game, line = g.sim.racingLine(), t = g.track, down = new Set(); let id = 1;
  const key = (code, on) => { if (on === down.has(code)) return; on ? down.add(code) : down.delete(code); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true })); };
  // Touch: the same decisions as thumbs on the pads, sent as pointer events through the control layer.
  const thumbs = {}; const at = (ctl, x) => { const r = document.querySelector('[data-ctl="' + ctl + '"]').getBoundingClientRect(); return [r.left + r.width * x, r.top + r.height / 2]; };
  const thumb = (id, ctl, x) => { const was = thumbs[id]; const send = (type, c, px) => { const [cx, cy] = at(c, px); document.querySelector('[data-ctl="' + c + '"]').dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 40 + id, pointerType: 'touch', isPrimary: id === 0, clientX: cx, clientY: cy })); };
    if (was && was[0] === ctl) { if (Math.abs(was[1] - x) > 0.02) { send('pointermove', ctl, x); was[1] = x; } return; } if (was) { send('pointerup', was[0], was[1]); delete thumbs[id]; } if (ctl) { send('pointerdown', ctl, x); thumbs[id] = [ctl, x]; } };
  const TOUCH = 'MODE' === 'touch'; if (TOUCH) document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 39, pointerType: 'touch', clientX: 400, clientY: 100 }));
  const drive = () => { const p = g.sim.state.player; if (g.ui.screen !== 'race') { if (TOUCH) { for (const i of [0, 1, 2]) if (thumbs[i]) delete thumbs[i]; } for (const k of [...down]) key(k, false); setTimeout(drive, 100); return; }
    const v = Math.max(0, p.speed), look = 7 + v * 0.42, q = t.pointAt(p.s + look, line.d[t.index(p.s + look)]), want = Math.atan2(-(q.x - p.x), -(q.z - p.z)); let e = want - p.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
    const err = e - p.yawRate * 0.14; if (!TOUCH) { key('KeyA', err > 0.022); key('KeyD', err < -0.022); }
    let limit = 99; for (let a = 0; a < v * 2.4; a += 6) limit = Math.min(limit, Math.sqrt(line.speed[t.index(p.s + a)] ** 2 * 0.86 + 2 * 11 * a)); const boost = p.boost > 0.25 && limit > v + 5; if (TOUCH) { thumb(0, 'steer', 0.5 - Math.max(-0.45, Math.min(0.45, err * 5))); thumb(1, v > limit + 1.5 ? 'brake' : v < limit ? 'throttle' : null, 0.5); thumb(2, boost ? 'boost' : null, 0.5); } else { key('KeyW', v < limit); key('KeyS', v > limit + 1.5); key('ShiftLeft', boost); }
    setTimeout(drive, 16); }; setTimeout(drive, TOUCH ? 400 : 0); })()`;
const b = await chromium.launch({ channel: 'chrome', headless: true, args });
const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(o.dpr ?? 1), hasTouch: !!o.touch, isMobile: !!o.touch });
const p = await ctx.newPage(); const problems: string[] = [];
p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('X3595')) problems.push(`[${m.type()}] ${m.text().slice(0, 500)}`); });
p.on('pageerror', (e) => problems.push(`[pageerror] ${e.message.slice(0, 500)}`)); p.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
const g = <T,>(code: string) => p.evaluate(code) as Promise<T>, shot = (n: string) => p.screenshot({ path: `${out}/${name}-${n}.jpg`, type: 'jpeg', quality: 86 });
await p.addInitScript(`localStorage.setItem('dragonpass.save.v1', JSON.stringify({ version: 2, settings: { quality: '${o.quality ?? 'auto'}', showFps: true, muted: ${o.sound ? 'false' : 'true'} }, config: { mode: '${o.mode ?? 'race'}', map: '${o.map ?? 'dragon'}', car: '${o.car ?? 'sports'}', laps: ${o.laps ?? 1}, rivals: ${o.rivals ?? 7}, difficulty: 'medium' } }))`);
const t0 = Date.now(); await p.goto(`${o.url ?? 'http://localhost:5295/'}?debug`); await p.waitForTimeout(700); await shot('loading');
await p.waitForFunction('window.game && window.game.debug.ready', null, { timeout: 40000 }).catch(async () => { console.log('never ready\n' + problems.join('\n')); await b.close(); process.exit(1); });
console.log('ready after', Date.now() - t0, 'ms', JSON.stringify(await g('window.game?.debug')));
await p.keyboard.press('Enter'); await p.waitForTimeout(1300); if (o.portrait) { await shot('turn'); await p.getByText('Continue in portrait').tap(); await p.waitForTimeout(400); } await shot('title');
await p.keyboard.press('Enter'); await p.waitForTimeout(900); await shot('menu'); await g('game.ui.startRace(game.save.config)');
await p.waitForTimeout(1700); await shot('intro');
await p.waitForFunction("window.game.sim.state.phase === 'racing'", null, { timeout: 40000 });
if (o.drive === 'keys' || o.drive === 'touch') await g(DRIVER.replace('MODE', o.drive)); else await g('window.game.sim.setAutopilot(true)');
await g(`window.ft = []; window.slow = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > 45) window.slow.push(Math.round(e.duration) + 'ms s=' + (game.sim.state.player.s | 0) + ' programs ' + game.renderer.renderer.info.programs.length + ' ' + (e.scripts || []).map((x) => x.sourceFunctionName + '@' + x.sourceURL.split('/').pop().split('?')[0] + ' ' + Math.round(x.duration)).join(', ')); }).observe({ type: 'long-animation-frame' }); (() => { let l = performance.now(); const f = (n) => { window.ft.push([n - l, window.game.sim.state.player.s | 0]); l = n; requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
const start = Date.now(); let k = 0; const at = (o.shots ?? '4,12').split(',').map(Number), limit = Number(o.seconds ?? 20) || 400;
while ((Date.now() - start) / 1000 < limit) {
  await p.waitForTimeout(200);
  if (k < at.length && (Date.now() - start) / 1000 > at[k]!) await shot(`race${at[k++]}`);
  if (await g<string>('window.game.ui.screen') === 'results') { await p.waitForTimeout(900); await shot('results'); break; }
}
const s = await g<{ [k: string]: unknown }>(`(() => { const f = window.ft.slice(5), a = f.map((x) => x[0]).sort((x, y) => x - y), q = (v) => +a[Math.floor(a.length * v)].toFixed(1); return { frames: a.length, mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), p50: q(.5), p95: q(.95), p99: q(.99), worst: f.sort((x, y) => y[0] - x[0]).slice(0, 5).map((x) => x[0].toFixed(0) + '@' + x[1]) }; })()`);
console.log('frames', JSON.stringify(s), JSON.stringify(await g('window.slow'))); console.log(JSON.stringify(await g('({ ...window.game.debug, s: game.sim.state.player.s | 0, place: game.sim.state.player.place, laps: game.sim.state.player.lapTimes })')));
console.log(problems.length ? [...new Set(problems)].join('\n') : 'no problems'); await b.close();
