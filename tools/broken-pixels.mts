// Goes round each map, and round the dragon and its fire, looking for pixels that are not numbers; bloom would spread one over the whole screen. node tools/broken-pixels.mts [maps] [tier] [metres between looks] [time] [weather] ; CAR=hyper drives another car  Needs the harness server on port 5295.
import { chromium } from 'playwright-core';
const [maps = 'dragon,docks,ring,mesa,arena', tier = 'high', step = '12', time = '', weather = ''] = process.argv.slice(2);
const MODE: Record<string, string> = { dragon: 'race&car=sports', docks: 'driftrace&car=drift', ring: 'grandprix&car=formula', mesa: 'rally&car=rally', arena: 'monster&car=monster' };
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
let total = 0;
for (const map of maps.split(',')) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); await p.goto(`http://localhost:5295/dev/world.html?q=${tier}&map=${map}&mode=${process.env.CAR ? MODE[map].replace(/car=.*/, 'car=' + process.env.CAR) : MODE[map]}${time && `&time=${time}`}${weather && `&weather=${weather}`}`); await p.waitForFunction('window.ready', null, { timeout: 90000 });
  const bad = await p.evaluate(`(async () => {
    const w = 1280, h = 720, rt = r.post.composer.inputBuffer.clone(); rt.setSize(w, h); const px = new Uint16Array(w * h * 4), found = []; let looks = 0;
    const look = (where) => { looks++; r.renderer.setRenderTarget(rt); r.renderer.render(r.scene, r.camera); r.renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); r.renderer.setRenderTarget(null); let n = 0, at = 0; for (let i = 0; i < px.length; i++) if ((px[i] & 0x7c00) === 0x7c00) { n++; at = i >> 2; } if (n) found.push(where + ': ' + n + ' near ' + (at % w) + ',' + (h - Math.floor(at / w))); };
    const length = r.track.length; run(3, undefined, false);
    for (let s = 0; s < length; s += ${step}) { view(s, 3 * Math.sin(s), 1.2 + 2 * Math.abs(Math.sin(s * 0.7)), Math.sin(s * 0.13) * 40, 3); look('s ' + Math.round(s)); }
    for (let i = 0; i < 40; i++) { run(0.6, undefined, false); run(0.05); near(i * 47, 2.5 + (i % 4) * 2, 0.8 + (i % 3)); look('car ' + i); }
    // The living dragon and its fire: from beside the head, under the jaw, in the open lane and in the flames, through every stop of the last lap.
    if (r.dragon) {
      sim.start(); sim.setAutopilot(true); run(1, undefined, false); sim.state.clock = 90; sim.setFireCue({ seed: 9, lastLapStartClock: 90, lapTime: 88 });
      const cam = r.camera, d = r.dragon, aim = (x, y, z, at) => { cam.position.set(x, y, z); cam.lookAt(at.x, at.y, at.z); cam.updateMatrixWorld(true); };
      for (const v of sim.state.fire.visits) { sim.state.clock = v.arrive - 5; const road = r.track.pointAt((v.s0 + v.s1) / 2, v.side * 2);
        for (let t = 0; t < 14; t++) { run(0.75, undefined, false); run(0.05); const m = { ...d.mouth }, name = 'fire ' + v.place + ' at ' + (t * 0.8).toFixed(1) + ' ';
          aim(m.x + 9 * Math.sin(t), m.y + 2, m.z + 9 * Math.cos(t), m); look(name + 'head'); aim(m.x + 1, m.y - 5, m.z + 3, m); look(name + 'jaw');
          const lane = r.track.pointAt(v.s0 - 6, -v.side * 3); aim(lane.x, lane.y + 1.5, lane.z, road); look(name + 'lane'); aim(road.x + 0.5, road.y + 1.2, road.z, m); look(name + 'flames'); } }
    }
    return { looks, found };
  })()`) as { looks: number; found: string[] };
  total += bad.found.length; console.log(`${map}: ${bad.looks} looks, ${bad.found.length} with broken pixels`, bad.found.slice(0, 12).join(' | ')); await p.close();
}
await b.close(); process.exit(total ? 1 : 0);
