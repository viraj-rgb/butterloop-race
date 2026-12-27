import { BufferAttribute, BufferGeometry, Group, type Material, Mesh } from 'three';
import { clamp, mod } from '../core/math.ts';
import type { Terrain } from '../core/terrain.ts';
import { KERB_WIDTH, TRAP_START, type Track } from '../core/track.ts';
import { buildStones } from './ground-stones.ts';
import { splatAt } from './terrain-mesh.ts';

const CHUNK = 84;

/** Lap distances of the cross-sections: every sample, plus close ones over ramps so lips stay crisp. */
function stations(track: Track): number[] {
  const at = new Set<number>(Array.from({ length: track.count + 1 }, (_, i) => i * track.step));
  for (const f of track.features) {
    if (f.kind === 'cars') continue;
    const end = f.s + f.up + f.flat + f.down;
    for (let s = f.s; s < end; s += 1) at.add(s);
    for (const s of [f.s, f.s + f.up, f.s + f.up + f.flat, end]) at.add(s);
  }
  const sorted = [...at].filter((s) => s >= 0 && s <= track.count * track.step + 1e-6).sort((a, b) => a - b);
  return sorted.filter((s, i) => i === 0 || i === sorted.length - 1 || s - sorted[i - 1]! > 0.05);
}
/** Metres left to the lip of a ramp, or a large number away from one: a small one would pass through zero on the way in and draw a stray painted line. */
function lipDistance(track: Track, s: number): number {
  for (const f of track.features) if (f.kind === 'ramp') { const x = mod(s - f.s, track.length); if (x <= f.up + 1e-6) return f.up - x; }
  return track.def.id === 'arena' ? -1 : 999; // the dome stays exactly as it is
}

/** Speeds a quick car would hold, m/s, and how it slows down. Only for where rubber ends up. */
const GRIP = 21, TOP = 88, BRAKE = 19, PUSH = 7;
/** How hard cars brake at every sample, 0 to 1. Tyre marks lie where this is high. */
export function brakingAt(track: Track): Float32Array {
  const n = track.count, step = track.step, v = Float32Array.from({ length: n }, (_, i) => Math.min(TOP, Math.sqrt(GRIP / Math.max(Math.abs(track.curvature[i]!), 1e-4)))), out = new Float32Array(n);
  // Twice round, so that the start line is no edge.
  for (let k = 2 * n; k > 0; k--) { const i = k % n, next = v[(i + 1) % n]!; v[i] = Math.min(v[i]!, Math.sqrt(next * next + 2 * BRAKE * step)); }
  for (let k = 1; k <= 2 * n; k++) { const i = k % n, prev = v[(i + n - 1) % n]!; v[i] = Math.min(v[i]!, Math.sqrt(prev * prev + 2 * PUSH * step)); }
  for (let i = 0; i < n; i++) { const next = v[(i + 1) % n]!; out[i] = clamp((v[i]! * v[i]! - next * next) / (2 * step * BRAKE), 0, 1); }
  return out;
}

/**
 * The drivable ribbon: asphalt, kerbs and verge out to the barriers, from the same
 * height function the physics uses. `line` is the racing line offset per track sample.
 */
export function buildRoad(track: Track, terrain: Terrain, material: Material, line: Float32Array): Group {
  const group = new Group(), at = stations(track), parked = track.parkedCars, braking = brakingAt(track);
  track.parkedCars = false; // cars to flatten are models, not ground
  for (let start = 0; start < at.length - 1;) {
    let end = start + 1; while (end < at.length - 1 && at[end]! - at[start]! < CHUNK) end++;
    const pos: number[] = [], nor: number[] = [], road: number[] = [], flags: number[] = [], extra: number[] = [], spl: number[] = [], idx: number[] = [];
    let width = 0;
    for (let i = start; i <= end; i++) {
      const s = at[i]!, k = track.index(s), h = track.sample(track.half, s), zone = track.zone[k]!;
      const deck = zone === 'tunnel' || zone === 'bridge', over = deck ? 0.35 : 2.4;
      const wl = track.sample(track.wallL, s), wr = track.sample(track.wallR, s), kw = KERB_WIDTH;
      const lat = [-wl - over, -wl, -(wl + h + kw) / 2, -h - kw, -h - kw * 0.66, -h - kw * 0.33, -h, -h * 0.66, -h * 0.33, 0, h * 0.33, h * 0.66, h, h + kw * 0.33, h + kw * 0.66, h + kw, (wr + h + kw) / 2, wr, wr + over];
      width = lat.length;
      const c = track.pointAt(s, 0), px = c.x, pz = c.z, tx = c.tx, tz = c.tz;
      const height = (ss: number, d: number): number => track.surfaceHeight(ss, d);
      const hy = lat.map((d, j) => {
        if ((j === 0 || j === width - 1) && !deck) { const g = terrain.height(px - tz * d, pz + tx * d); return g - 0.12; }
        return height(s, d);
      });
      const lip = lipDistance(track, s), brake = track.sample(braking, s);
      lat.forEach((d, j) => {
        const x = px - tz * d, z = pz + tx * d, y = hy[j]!;
        pos.push(x, y, z);
        const a = Math.max(0, j - 1), b = Math.min(width - 1, j + 1), slope = (hy[b]! - hy[a]!) / (lat[b]! - lat[a]!);
        // Normal from along-road grade and cross slope.
        const dd = clamp(d, -wl, wr), grade = (height(s + 1, dd) - height(s - 1, dd)) / 2;
        const nx = -grade * tx + slope * tz, nz = -grade * tz - slope * tx, l = Math.hypot(nx, 1, nz);
        nor.push(nx / l, 1 / l, nz / l);
        road.push(d, i === at.length - 1 ? track.length : s, h, track.sample(line, s));
        const orange = zone === 'maples' || zone === 'shrine' || zone === 'cliff' || zone === 'tunnel' || zone === 'village' || zone === 'flyover' ? 1 : 0;
        flags.push(track.kerbL[k]!, track.kerbR[k]!, deck || zone === 'village' ? 1 : 0, orange);
        extra.push(track.inTrap(s, -h - TRAP_START - 1) ? 1 : 0, track.inTrap(s, h + TRAP_START + 1) ? 1 : 0, lip, brake);
        spl.push(...splatAt(terrain, x, z, Math.max(y, 3), s, Math.abs(d) - (d < 0 ? wl : wr)));
      });
    }
    const n = end - start;
    for (let r = 0; r < n; r++) for (let c = 0; c < width - 1; c++) {
      const a = r * width + c, b = a + 1, e = a + width, f = e + 1;
      idx.push(a, b, e, b, f, e); // forward is up the page, right is +c
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3));
    g.setAttribute('road', new BufferAttribute(Float32Array.from(road), 4));
    g.setAttribute('flags', new BufferAttribute(Float32Array.from(flags), 4));
    g.setAttribute('extra', new BufferAttribute(Float32Array.from(extra), 4));
    g.setAttribute('splat', new BufferAttribute(Float32Array.from(spl), 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new Mesh(g, material);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh); start = end;
  }
  track.parkedCars = parked; group.add(buildStones(track));
  return group;
}
