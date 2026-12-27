/**
 * How quick the rivals are on each difficulty: node tools/pace.mts [mode] [map] [difficulties]
 * The player's car stands in the pits, so nobody waits for it and nothing but the rivals is measured.
 */
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MODES, MODE_IDS } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { NEUTRAL_INPUT, type Difficulty } from '../src/core/types.ts';
import { Simulation } from '../src/sim/simulation.ts';

const [wantMode, wantMap, levels = 'hard,extreme'] = process.argv.slice(2), SEEDS = [3, 11];
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
for (const mode of MODE_IDS) for (const map of MODES[mode].maps) {
  if (mode === 'drag' || MODES[mode].defaultRivals === 0 || (wantMode && wantMode !== '-' && wantMode !== mode) || (wantMap && wantMap !== '-' && wantMap !== map)) continue;
  const track = new Track(TRACK_DEFS[map]);
  for (const car of MODES[mode].cars) {
    const said: string[] = [];
    for (const difficulty of levels.split(',') as Difficulty[]) {
      const best: number[] = [], all: number[] = [], win: number[] = [], score: number[] = []; let walls = 0, resets = 0, spins = 0, boost = 0, out = 0;
      for (const seed of SEEDS) {
        const sim = new Simulation(track, seed), m = MODES[mode], spun = new Set<number>();
        sim.setup({ mode, map, car, laps: 3, rivals: m.defaultRivals, difficulty, playerColour: 0, countdown: 0.5 }); sim.setAutopilot(true); sim.start();
        const rivals = sim.state.cars.slice(1);
        for (let i = 0; i < 120 * 420 && !rivals.every((c) => c.finished); i++) {
          sim.step(NEUTRAL_INPUT);
          for (const c of rivals) { if (c.boosting) boost++; const s = Math.abs(Math.atan2(c.lateralSpeed, Math.max(0.1, c.speed))) > 1.1 && Math.hypot(c.speed, c.lateralSpeed) > 4; if (s && !spun.has(c.id)) { spins++; spun.add(c.id); } else if (!s) spun.delete(c.id); }
          for (const e of sim.drainEvents()) { if (e.type === 'reset' && e.car > 0) resets++; if (e.type === 'impact' && e.car > 0 && !e.scrape && e.other === null) walls++; }
        }
        out += rivals.filter((c) => !c.finished).length;
        const laps = rivals.flatMap((c) => c.lapTimes.slice(1)); best.push(Math.min(...laps)); all.push(...laps); win.push(Math.min(...rivals.map((c) => c.finishTime || Infinity))); score.push(Math.max(...rivals.map((c) => c.score)));
      }
      said.push(`${difficulty}: best ${mean(best).toFixed(1)} mean ${mean(all).toFixed(1)} win ${mean(win).toFixed(1)}${mode === 'driftrace' ? ` score ${mean(score).toFixed(0)}` : ''} walls ${walls} spins ${spins} resets ${resets} out ${out} boost ${(boost / 120 / SEEDS.length / MODES[mode].defaultRivals).toFixed(0)}s`);
    }
    process.stdout.write(`${mode}/${map}/${car}\n  ${said.join('\n  ')}\n`);
  }
}
