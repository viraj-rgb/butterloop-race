import { describe, expect, it } from 'vitest';
import { buildCourseTable } from '../tools/course-table.ts';
import { CAR_IDS } from '../src/core/cars.ts';
import table from '../src/core/course-table.json';
import { checkGhost, checkGhostBytes, type CourseTable } from '../src/core/ghost-check.ts';
import { decodeGhost, encodeGhost } from '../src/core/ghost-codec.ts';
import { type Ghost, GHOST_PLACES, type GhostTrace, newTrace, samplesFor } from '../src/core/ghost-format.ts';
import type { MapId } from '../src/core/modes.ts';
import { mulberry32 } from '../src/core/math.ts';
import { drive } from './ghost-helpers.ts';

const courses: CourseTable = table;
const honest = new Map<MapId, Ghost>();
const ghostOf = (r: ReturnType<typeof drive>, i: number): Ghost => decodeGhost(encodeGhost({ ...r.meta, cuts: r.laps[i]!.cuts }, r.laps[i]!.micros, r.laps[i]!.trace)!)!;

describe('the course table', () => {
  it('still matches the roads and cars (if not: node tools/build-course-table.mts)', () => { expect(JSON.parse(JSON.stringify(buildCourseTable()))).toEqual(table); }, 30_000);
});

describe('honest laps', () => {
  for (const place of GHOST_PLACES) it(`every car at ${place} is believed`, () => {
    for (const car of CAR_IDS) { const r = drive(place, car); for (let i = 0; i < r.laps.length; i++) { const g = ghostOf(r, i); expect([car, i, checkGhost(g, courses)]).toEqual([car, i, null]); if (car === 'sports') honest.set(place, g); } }
  }, 60_000);
  it('in rain and snow too', () => {
    for (const [place, weather] of [['dragon', 'rain'], ['ring', 'snow'], ['mesa', 'snow'], ['docks', 'clear']] as const) for (const car of ['sports', 'formula', 'monster'] as const) expect([place, car, checkGhost(ghostOf(drive(place, car, { weather }), 1), courses)]).toEqual([place, car, null]);
  }, 60_000);
  it('a clumsy driver who hits the barriers is believed', () => {
    for (const [place, car, seed] of [['dragon', 'sports', 3], ['ring', 'formula', 4], ['docks', 'drift', 5], ['mesa', 'rally', 6], ['arena', 'monster', 7]] as const) {
      const rnd = mulberry32(seed); let hits = 0, clean = 0;
      // Every eight seconds the wheel is wrenched aside for half a second at full throttle.
      const r = drive(place, car, { watch: (sim, i) => {
        const clumsy = i % 960 > 900; if (i % 960 === 901) hits++; sim.setAutopilot(!clumsy);
        if (clumsy) { const side = rnd() > 0.5 ? 1 : -1, step = sim.step.bind(sim); step({ steer: side, throttle: 1, brake: 0, handbrake: false, boost: true, lookBack: false } as never); }
      } });
      expect(hits).toBeGreaterThan(4);
      for (let i = 0; i < r.laps.length; i++) if (!r.laps[i]!.cuts) { clean++; expect([place, i, checkGhost(ghostOf(r, i), courses)]).toEqual([place, i, null]); }
      expect([place, clean > 0]).toEqual([place, true]);
    }
  }, 60_000);
});

/** The same lap with every sample passed through `edit`, at `speed` times the pace. */
function forge(g: Ghost, { speed = 1, edit }: { speed?: number; edit?: (t: GhostTrace, i: number, at: number) => void } = {}): Ghost {
  const micros = Math.round(g.micros / speed), t = newTrace(samplesFor(micros)), a = g.trace;
  for (let i = 0; i < t.count; i++) {
    const at = Math.min(a.count - 1, (i === t.count - 1 ? a.count - 1 : i * speed)), k = Math.min(a.count - 2, Math.floor(at)), f = at - k;
    for (const c of ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'speed', 'steer', 'brake'] as const) t[c][i] = a[c][k]! + (a[c][k + 1]! - a[c][k]!) * f;
    edit?.(t, i, i / t.count);
  }
  const out = decodeGhost(encodeGhost(g.meta, micros, t)!); if (!out) throw new Error('forged lap does not encode'); return out;
}

describe('forged laps', () => {
  const real = (p: MapId = 'dragon'): Ghost => honest.get(p)!;
  it('the forger itself is not what gets caught', () => { for (const p of GHOST_PLACES) expect([p, checkGhost(forge(real(p)), courses)]).toEqual([p, null]); });
  it('a lap played too fast', () => { for (const p of GHOST_PLACES) for (const speed of [1.3, 2, 5]) expect(checkGhost(forge(real(p), { speed }), courses)).not.toBeNull(); });
  it('a claimed time that is not the length of the lap', () => { const b = encodeGhost(real().meta, real().micros, real().trace)!; new DataView(b.buffer).setUint32(12, real().micros - 5e6, true); expect(checkGhostBytes(b, courses).fault).toBe('unreadable'); });
  it('a car that stands still', () => { expect(checkGhost(forge(real(), { edit: (t, i) => { t.x[i] = t.x[0]!; t.z[i] = t.z[0]!; } }), courses)).toBe('line'); });
  it('a straight line across the map', () => { const g = real(), h = Math.floor(g.trace.count / 2); expect(checkGhost(forge(g, { edit: (t, i) => { if (i > 100 && i < h) { const f = (i - 100) / (h - 100); t.x[i] = t.x[100]! + (g.trace.x[h]! - t.x[100]!) * f; t.z[i] = t.z[100]! + (g.trace.z[h]! - t.z[100]!) * f; } } }), courses)).not.toBeNull(); });
  it('a jump past a third of the lap', () => { const g = real(), n = g.trace.count; expect(checkGhost(forge(g, { edit: (t, i) => { const k = i < n / 3 ? i : Math.min(n - 1, Math.floor(n / 2 + (i - n / 3) * 0.75)); t.x[i] = g.trace.x[k]!; t.z[i] = g.trace.z[k]!; t.y[i] = g.trace.y[k]!; } }), courses)).not.toBeNull(); });
  it('the lap driven backwards', () => { const g = real(), n = g.trace.count; expect(checkGhost(forge(g, { edit: (t, i) => { t.x[i] = g.trace.x[n - 1 - i]!; t.z[i] = g.trace.z[n - 1 - i]!; } }), courses)).toBe('line'); });
  it('driving through the barriers', () => { expect(checkGhost(forge(real(), { edit: (t, i, at) => { if (at > 0.4 && at < 0.5) t.x[i]! += 40 * Math.sin((at - 0.4) * 10 * Math.PI); } }), courses)).not.toBeNull(); });
  it('flying', () => { expect(checkGhost(forge(real(), { edit: (t, i, at) => { t.y[i]! += 60 * Math.sin(at * Math.PI); } }), courses)).toBe('height'); });
  it('teleporting in small hops', () => { expect(checkGhost(forge(real(), { edit: (t, i) => { if (i % 2) { t.x[i]! += 3; } } }), courses)).not.toBeNull(); });
  it('only part of a lap', () => { const g = real(), micros = 60e6, t = newTrace(samplesFor(micros)); for (const c of ['x', 'y', 'z'] as const) t[c].set(g.trace[c].slice(0, t.count)); expect(checkGhost(decodeGhost(encodeGhost(g.meta, micros, t)!)!, courses)).not.toBeNull(); });
  it('a lap from another place, an old road, or with a reset', () => {
    const g = real(); expect(checkGhost({ ...g, meta: { ...g.meta, place: 'ring', course: courses.places.ring!.hash } }, courses)).not.toBeNull();
    expect(checkGhost({ ...g, meta: { ...g.meta, course: 1 } }, courses)).toBe('course'); expect(checkGhost({ ...g, meta: { ...g.meta, cuts: 1 } }, courses)).toBe('reset');
  });
  it('a fast car claimed as a slow one', () => { const g = ghostOf(drive('dragon', 'formula'), 1); expect(checkGhost({ ...g, meta: { ...g.meta, car: 'monster' } }, courses)).toBe('time'); });
  it('a lap below what the car can do', () => { const g = real(); expect(checkGhost(forge(g, { speed: g.micros / 1e6 / (courses.places.dragon!.floor.sports.dry - 0.1) }), courses)).toBe('time'); });
});
