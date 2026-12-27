import { type CarId, CAR_IDS } from '../src/core/cars.ts';
import { gripFactor, type SurfaceClass, type WeatherId } from '../src/core/conditions.ts';
import type { CarLimit, CourseShape, CourseTable } from '../src/core/ghost-check.ts';
import { courseHash, GHOST_PLACES } from '../src/core/ghost-format.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import type { MapId } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { maxDriveForce } from '../src/sim/powertrain.ts';
import { computeLine, lineBounds, lineGeometry, speedProfile } from '../src/sim/racing-line.ts';
import { G, SPECS } from '../src/sim/specs.ts';

/** Builds the table that ghost-check.ts works from. Used by build-course-table.mts and by the test that notices a changed road or car. */

const EVERY = 2;
const WEATHER: Readonly<Record<SurfaceClass, WeatherId>> = { dry: 'clear', wet: 'rain', snow: 'snow' };
/** Share of the ideal lap that counts as possible: boost, kerbs and a better line than the computer's. */
const FLOOR = 0.9;
const round = (v: number, digits: number): number => Number(v.toFixed(digits));

function limitOf(car: CarId): CarLimit {
  const V = SPECS[car], { lateralMu, tractionMu } = V.capability, grip = Math.max(...Object.values(V.surfaceGrip));
  let top = 1; while (top < 200 && maxDriveForce(V, top) + Math.min(V.boostMaxForce, V.boostPower / top) + V.mass * G * 0.12 > V.drag * top * top) top += 0.5;
  // The tyres and boost on the level, then hills and slides on top.
  return { speed: round(Math.max(top, V.capability.topSpeed) * 1.06, 1), gain: round((G * grip * tractionMu * 1.2 + V.boostMaxForce / V.mass) + G * 0.2, 1), side: round(G * grip * lateralMu * 1.35 + (V.downforce * grip * lateralMu * top * top) / V.mass + 1.5, 1) };
}

export function buildCourseTable(): CourseTable {
  const places: Partial<Record<MapId, CourseShape>> = {};
  for (const id of GHOST_PLACES) {
    const track = new Track(TRACK_DEFS[id]), dm = (a: Float32Array): number[] => { const out: number[] = []; for (let i = 0; i < track.count; i += EVERY) out.push(Math.round(a[i]! * 10)); return out; };
    const steps = (a: number[]): number[] => a.map((v, i) => (i ? v - a[i - 1]! : v)), floor = {} as Record<CarId, Record<SurfaceClass, number>>;
    for (const car of CAR_IDS) {
      const V = SPECS[car], line = computeLine(track, lineBounds(track, V.halfWidth)), { spacing } = lineGeometry(track, line), row = {} as Record<SurfaceClass, number>;
      for (const s of ['dry', 'wet', 'snow'] as const) {
        track.grip = track.def.grip * gripFactor(id, track.def.surface, WEATHER[s]);
        const v = speedProfile(track, line, V, { grip: 1, braking: 1, topSpeed: V.capability.topSpeed }); let t = 0;
        for (let i = 0; i < track.count; i++) t += (2 * spacing[i]!) / (v[i]! + v[(i + 1) % track.count]!);
        row[s] = round(t * FLOOR, 2);
      }
      floor[car] = row;
    }
    places[id] = { hash: courseHash(track), length: round(track.length, 2), step: round(track.step * EVERY, 5), x: steps(dm(track.px)), y: steps(dm(track.py)), z: steps(dm(track.pz)), left: dm(track.wallL), right: dm(track.wallR), floor };
  }
  return { places, cars: Object.fromEntries(CAR_IDS.map((c) => [c, limitOf(c)])) as Record<CarId, CarLimit> };
}
