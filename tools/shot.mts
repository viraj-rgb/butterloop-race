// Screenshots of the world harness. Usage: node tools/shot.mts <out dir> <quality> <shot> ...
// A shot is either "name:s:d:height:yaw:pitch" (yaw in degrees right of the road direction)
// or "name~javascript" to pose the scene with the harness helpers. Needs the harness server (dev/vite.harness.ts, port 5295).
// ARGS holds extra page parameters, e.g. ARGS='map=docks&car=drift&mode=driftrace'.
import { chromium } from 'playwright-core';
const [out, q, ...shots] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: Number(process.env.W ?? 1600), height: Number(process.env.H ?? 900) } });
const seen = new Set<string>();
p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !seen.has(t)) { seen.add(t); console.log('[' + m.type() + ']', t.slice(0, 2500)); } });
p.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), r.url()); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 900)));
await p.goto(`http://localhost:5295/dev/world.html?q=${q}${process.env.ARGS ? `&${process.env.ARGS}` : ''}`);
await p.waitForFunction('window.ready', null, { timeout: 60000 }).catch(() => console.log('not ready'));
console.log('load ms', await p.evaluate('window.loadMs'));
for (const s of shots) {
  const js = s.indexOf('~'), name = js > 0 ? s.slice(0, js) : s.split(':')[0]!;
  const n = s.split(':').slice(1).map(Number), code = js > 0 ? s.slice(js + 1) : `window.view(${n[0]}, ${n[1] ?? 0}, ${n[2] ?? 1.6}, ${n[3] ?? 0}, ${n[4] ?? 0})`;
  const info = await p.evaluate(code).catch((e: Error) => 'FAILED ' + e.message.slice(0, 600));
  await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 });
  console.log(name, JSON.stringify(info));
}
await b.close();
