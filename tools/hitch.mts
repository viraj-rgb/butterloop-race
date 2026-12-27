// Finds what stalls the first seconds of a race. node tools/hitch.mts [tier] [seconds] [mode] [map] [car]
import { chromium } from 'playwright-core';
const [tier = 'auto', seconds = '9', mode = 'race', map = 'dragon', car = 'sports'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
await p.addInitScript(`localStorage.setItem('dragonpass.save.v1', JSON.stringify({ version: 2, settings: { quality: '${tier}' }, config: { mode: '${mode}', map: '${map}', car: '${car}', laps: 1, rivals: 7, difficulty: 'medium' } }))`);
await p.goto(`${process.env.URL ?? 'http://localhost:5295/'}?debug`); await p.waitForFunction('window.game?.debug.ready', null, { timeout: 60000 });
const cdp = await p.context().newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
await p.keyboard.press('Enter'); await p.waitForTimeout(900); await p.evaluate('void game.ui.startRace(game.save.config)'); await p.waitForFunction("game.sim.state.phase === 'countdown'", null, { timeout: 40000 }); await cdp.send('Profiler.start');
await p.evaluate("game.sim.setAutopilot(true)"); await p.waitForTimeout(Number(seconds) * 1000);
type Node = { id: number; children?: number[]; callFrame: { functionName: string; url: string; lineNumber: number } };
const { profile } = await cdp.send('Profiler.stop') as { profile: { nodes: Node[]; samples: number[]; timeDeltas: number[]; startTime: number } };
const node = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map<number, number>(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const label = (id: number) => { const c = node.get(id)!.callFrame; return `${c.functionName || 'anon'}@${c.url.split('/').pop()?.split('?')[0]}:${c.lineNumber + 1}`; };
const stack = (id: number) => { const s = []; for (let i: number | undefined = id; i !== undefined && s.length < 14; i = parent.get(i)) s.push(label(i)); return s; };
// A stall is one call that keeps the thread for more than 25 ms without the stack leaf changing much.
let t = 0; const runs: { at: number; ms: number; id: number }[] = []; profile.samples.forEach((id, i) => { t += profile.timeDeltas[i]!; const l = runs.at(-1); if (l && l.id === id) l.ms += profile.timeDeltas[i]! / 1000; else runs.push({ at: t / 1000, ms: profile.timeDeltas[i]! / 1000, id }); });
for (const r of runs.filter((r) => r.ms > 14 && !/idle|program\)/.test(label(r.id))).slice(0, 30)) console.log(`${r.at.toFixed(0)} ms: ${r.ms.toFixed(0)} ms  ${stack(r.id).slice(0, 9).join(' < ')}`);
await b.close();
