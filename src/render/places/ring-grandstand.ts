import { Color as Tint } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import type { FlagSpot } from './ring-flags.ts';
import { type Atlas, type Chunks, SPONSORS, type V3 } from './ring-kit.ts';
import type { Span } from './ring-layout.ts';
import type { Person, Pose } from './ring-people.ts';

/**
 * Grandstands that follow the track: a panelled front wall with a walkway behind it, stepped terraces with
 * tip-up seats, aisles with steps and rails, and on the bigger ones a roof on steel trusses.
 * Built straight from world points, so a stand on a bend curves with it.
 */

const TREAD = 0.85, RISE = 0.5, STEP = 4, SEAT = 0.55;
/** Sections between aisles, and the clear width of one. */
const BLOCK = 5, AISLE = 1.25;

/** Four corners, wound so the face looks along `want`. */
export function face(b: MeshBuilder, a: V3, c: V3, d: V3, e: V3, want: V3, low = 1, high = 1): void {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * want[0] + ny * want[1] + nz * want[2] >= 0) b.quad(a, c, d, e, low, high); else b.quad(c, a, e, d, low, high);
}

interface Frame { s: number; x: number; z: number; /** Unit vector from the track towards the stand. */ ox: number; oz: number; base: number; low: number }

/** Sample points along the stand with the level of the ground under each. */
function frames(track: Track, terrain: Terrain, sp: Span, depth: number): Frame[] {
  const out: Frame[] = [], n = Math.max(2, Math.round((sp.to - sp.from) / STEP));
  for (let i = 0; i <= n; i++) {
    const s = sp.from + ((sp.to - sp.from) * i) / n, c = track.pointAt(s, 0), ox = -c.tz * sp.side, oz = c.tx * sp.side;
    let hi = -Infinity, lo = Infinity;
    // The rows climb faster than the bank behind them, so only the front half has to clear the ground.
    for (let o = 0; o <= depth; o += depth / 6) { const x = c.x + ox * (sp.wall + sp.off + o), z = c.z + oz * (sp.wall + sp.off + o), h = terrain.height(x, z); hi = Math.max(hi, h - Math.max(0, o - 1.4) * (RISE / TREAD) * 0.9); lo = Math.min(lo, h); }
    out.push({ s, x: c.x, z: c.z, ox, oz, base: hi, low: lo });
  }
  // Level the stand out a little so it does not ripple with every bump.
  const base = out.map((_, i) => { const near = out.slice(Math.max(0, i - 6), i + 7).map((f) => f.base); return Math.max(...near); });
  out.forEach((f, i) => { f.base = base[i]! + 0.05; });
  return out;
}

export interface StandOptions { readonly main?: boolean; /** Seats and club colours. */ readonly seats: readonly string[]; readonly trim: string; readonly fans: readonly string[]; readonly seed: number }
export interface StandOut { readonly people: Person[]; readonly flags: FlagSpot[] }

const SEATED: readonly (readonly [Pose, number])[] = [['sit', 0.50], ['clap', 0.64], ['sitphone', 0.76], ['sitarms', 0.84], ['stand', 0.88], ['cheer', 0.94], ['wave', 0.97], ['phone', 1]];

export function buildStand(track: Track, terrain: Terrain, sp: Span, chunks: Chunks, atlas: Atlas, opts: StandOptions): StandOut {
  const front = sp.wall + sp.off, depth = 1.4 + sp.rows * TREAD + 2.2, fr = frames(track, terrain, sp, depth), rnd = mulberry32(opts.seed);
  const plinth = opts.main ? 1.9 : 1.5, top = plinth + sp.rows * RISE, lip = opts.main ? -0.4 : 0.6, y0 = top + (opts.main ? 5.4 : 3.6), pitch = opts.main ? 1.5 : 1.1, deep = depth + 0.8;
  const roofAt = (o: number): number => y0 + pitch * ((o - lip) / (deep - lip));
  const P = (f: Frame, o: number, y: number): V3 => [f.x + f.ox * (front + o), f.base + y, f.z + f.oz * (front + o)];
  const between = (f: Frame, g: Frame, t: number, o: number, y: number): V3 => { const a = P(f, o, y), b = P(g, o, y); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const out = (f: Frame): V3 => [f.ox, 0, f.oz], toward = (f: Frame): V3 => [-f.ox, 0, -f.oz], up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
  const people: Person[] = [], flags: FlagSpot[] = [], fans = opts.fans.map((c) => new Tint(c));

  for (let i = 0; i + 1 < fr.length; i++) {
    const a = fr[i]!, b = fr[i + 1]!, mid = P(a, depth / 2, 0), kit = chunks.kit(mid[0], mid[2]), con = kit.get('concrete'), paint = kit.get('paint'), metal = kit.get('metal');
    const len = Math.hypot(P(b, 0, 0)[0] - P(a, 0, 0)[0], P(b, 0, 0)[2] - P(a, 0, 0)[2]), dn = Math.min(a.low, b.low) - Math.max(a.base, b.base) - 1, aisle = i % BLOCK === 0, gate = aisle ? AISLE / len : 0;
    const Q = (t: number, o: number, y: number): V3 => between(a, b, t, o, y), tw = toward(a), aw = out(a);
    // Front wall in cast panels: a dark shadow gap between them, a base course that has soaked up dirt, a coping.
    con.colour('#8f8b81'); face(con, P(a, 0.05, dn), P(b, 0.05, dn), P(b, 0.05, plinth), P(a, 0.05, plinth), tw, 0.5, 0.6);
    con.colour('#c3beb2'); face(con, Q(0.008, 0, 0.35), Q(0.992, 0, 0.35), Q(0.992, 0, plinth), Q(0.008, 0, plinth), tw, 0.82, 1);
    con.colour('#8b867b'); face(con, P(a, -0.03, Math.max(dn, -2)), P(b, -0.03, Math.max(dn, -2)), P(b, -0.03, 0.35), P(a, -0.03, 0.35), tw, 0.55, 0.8);
    con.colour('#d4cfc3'); face(con, P(a, -0.08, plinth), P(b, -0.08, plinth), P(b, 0.24, plinth), P(a, 0.24, plinth), up); face(con, P(a, -0.08, plinth - 0.14), P(b, -0.08, plinth - 0.14), P(b, -0.08, plinth), P(a, -0.08, plinth), tw);
    con.colour('#a9a598'); face(con, P(a, 0.24, plinth), P(b, 0.24, plinth), P(b, 1.4, plinth), P(a, 1.4, plinth), up);
    metal.colour('#b4babf').bar(P(a, 0.08, plinth + 1.05), P(b, 0.08, plinth + 1.05), 0.028, 5).bar(P(a, 0.08, plinth + 0.55), P(b, 0.08, plinth + 0.55), 0.016, 4);
    for (const t of [0, 0.5]) metal.bar(Q(t, 0.08, plinth), Q(t, 0.08, plinth + 1.05), 0.022, 4);

    for (let r = 0; r < sp.rows; r++) {
      const o = 1.4 + r * TREAD, y = plinth + r * RISE;
      con.colour(r % 2 ? '#a19d92' : '#a7a398'); face(con, P(a, o, y), P(b, o, y), P(b, o, y + RISE), P(a, o, y + RISE), tw, 0.45, 0.72);
      face(con, P(a, o, y + RISE), P(b, o, y + RISE), P(b, o + TREAD, y + RISE), P(a, o + TREAD, y + RISE), up, 0.92, 0.72);
      if (aisle) { // steps up the aisle, with a yellow edge
        const w = gate; con.colour('#c9c4b7'); face(con, Q(0, o - 0.42, y + RISE / 2), Q(w, o - 0.42, y + RISE / 2), Q(w, o, y + RISE / 2), Q(0, o, y + RISE / 2), up); face(con, Q(0, o - 0.42, y), Q(w, o - 0.42, y), Q(w, o - 0.42, y + RISE / 2), Q(0, o - 0.42, y + RISE / 2), tw, 0.7, 0.8);
        paint.colour('#d9b53a'); face(paint, Q(0, o + 0.005, y + RISE + 0.006), Q(w, o + 0.005, y + RISE + 0.006), Q(w, o + 0.08, y + RISE + 0.006), Q(0, o + 0.08, y + RISE + 0.006), up);
      }
      // Seats: a pan and a back each, tipped up where nobody sits.
      const block = Math.floor(i / BLOCK), n = Math.floor((len * (1 - gate)) / SEAT), colour = opts.seats[(block + (r >= sp.rows / 2 ? 1 : 0)) % opts.seats.length]!, busy = opts.main ? 0.93 : 0.62 + 0.3 * Math.abs(Math.sin(block * 2.3 + opts.seed));
      for (let k = 0; k < n; k++) {
        const t0 = gate + ((k + 0.05) / n) * (1 - gate), t1 = gate + ((k + 0.95) / n) * (1 - gate), gap = rnd() > busy * (r === 0 ? 0.8 : 1), h = y + RISE;
        paint.colour(colour, 0.86 + rnd() * 0.2);
        if (gap) face(paint, Q(t0, o + 0.50, h + 0.40), Q(t1, o + 0.50, h + 0.40), Q(t1, o + 0.56, h + 0.82), Q(t0, o + 0.56, h + 0.82), tw, 0.6, 1);
        else {
          face(paint, Q(t0, o + 0.62, h + 0.40), Q(t1, o + 0.62, h + 0.40), Q(t1, o + 0.68, h + 0.82), Q(t0, o + 0.68, h + 0.82), tw, 0.6, 1);
          const roll = rnd(), pose = SEATED.find(([, upTo]) => roll < upTo)![0], up2 = pose !== 'sit' && pose !== 'clap' && pose !== 'sitphone' && pose !== 'sitarms', q = Q((t0 + t1) / 2 + (rnd() - 0.5) * 0.02, o + (up2 ? 0.28 : 0.42), h);
          const keen = rnd() < 0.42, club = fans[(block + Math.floor(r / 6)) % fans.length]!;
          people.push({ x: q[0], y: q[1] - (up2 ? 0 : 0.02), z: q[2], yaw: Math.atan2(-a.ox, -a.oz) + (rnd() - 0.5) * 0.5, pose, ...(keen ? { shirt: club } : {}), ...(sp.roof ? { roof: [roofAt(lip) - 0.9 - h - 0.7, o + 0.4 - lip] as const } : {}) });
          if (rnd() < (opts.main ? 0.012 : 0.02)) flags.push({ x: q[0], y: q[1] + 0.8, z: q[2], yaw: rnd() * 6.28, size: 0.26 + rnd() * 0.1, tone: rnd() });
        }
        if (k === 0 || k === n - 1) { metal.colour('#6f757b'); const e = k === 0 ? t0 : t1; face(metal, Q(e, o + 0.3, h), Q(e, o + 0.66, h), Q(e, o + 0.70, h + 0.62), Q(e, o + 0.3, h + 0.44), [b.x - a.x, 0, b.z - a.z]); }
      }
    }
    if (aisle) for (let r = 0; r < sp.rows; r += 2) { // rails up the middle of the aisle
      const o = 1.4 + r * TREAD, y = plinth + (r + 1) * RISE, t = gate / 2, o2 = Math.min(o + TREAD * 1.45, 1.4 + (sp.rows - 1) * TREAD), y2 = y + ((o2 - o) / TREAD) * RISE;
      metal.colour('#c9ced2').bar(Q(t, o + 0.2, y), Q(t, o + 0.2, y + 0.95), 0.022, 5).bar(Q(t, o2 + 0.1, y2), Q(t, o2 + 0.1, y2 + 0.95), 0.022, 5).bar(Q(t, o + 0.2, y + 0.95), Q(t, o2 + 0.1, y2 + 0.95), 0.024, 5);
    }
    // People at the front rail, on the walkway and on the stairs.
    for (let q = 0; q < 4; q++) if (rnd() < 0.62) { const p = Q((q + rnd() * 0.8) / 4, 0.48, plinth); people.push({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(-a.ox, -a.oz) + (rnd() - 0.5) * 0.7, pose: (['lean', 'lean', 'phone', 'cheer', 'wave', 'stand'] as const)[Math.floor(rnd() * 6)]!, ...(rnd() < 0.4 ? { shirt: fans[Math.floor(rnd() * fans.length)]! } : {}), ...(sp.roof ? { roof: [y0 - 0.9 - plinth - 1, 0.5 - lip] as const } : {}) }); }
    if (aisle && rnd() < 0.7) { const r = Math.floor(rnd() * sp.rows), p = Q(gate * 0.25, 1.4 + r * TREAD + 0.4, plinth + (r + 1) * RISE); people.push({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(-a.ox, -a.oz) + (rnd() < 0.5 ? Math.PI : 0), pose: 'stand', ...(sp.roof ? { roof: [y0 - 0.9 - p[1] + a.base - 1, 1.8 + r * TREAD - lip] as const } : {}) }); }

    backOfStand(kit, a, b, i, { P, Q, tw, aw, up, dn, top, depth, rows: sp.rows, main: !!opts.main, roof: sp.roof, trim: opts.trim });
    if (sp.roof) roofPiece(chunks, atlas, a, b, i, fr.length, { P, Q, tw, aw, up, down, top, depth, deep, lip, y0, pitch, roofAt, trim: opts.trim, main: !!opts.main, side: sp.side, plinth }, flags);
    // Sponsor boards along the front wall, one to every three sections and bent with them.
    const k = i % BOARD_SPAN, bay = Math.floor(i / BOARD_SPAN);
    if ((bay + 1) * BOARD_SPAN < fr.length) boardPiece(chunks.sign(mid[0], mid[2]), atlas.row(SPONSORS[(bay * 5 + opts.seed) % SPONSORS.length]!.text), k, (t, y) => Q(t, -0.05, y), tw, sp.side, plinth - 1.2, plinth - 0.22);
  }
  endWalls(track, chunks, fr, sp, { P, depth, top, plinth, main: !!opts.main });
  return { people, flags };
}

type At = (f: Frame, o: number, y: number) => V3;
interface Back { P: At; Q: (t: number, o: number, y: number) => V3; tw: V3; aw: V3; up: V3; dn: number; top: number; depth: number; rows: number; main: boolean; roof: boolean; trim: string }

/** The walkway at the top, the back wall, and behind the big stand a glazed concourse with stair towers. */
function backOfStand(kit: ReturnType<Chunks['kit']>, a: Frame, b: Frame, i: number, c: Back): void {
  const { P, Q, tw, aw, up, dn, top, depth } = c, con = kit.get('concrete'), metal = kit.get('metal'), paint = kit.get('paint'), glass = kit.get('glass'), ob = 1.4 + c.rows * TREAD;
  con.colour('#b9b4a8'); face(con, P(a, ob, top), P(b, ob, top), P(b, depth, top), P(a, depth, top), up, 0.8, 0.7);
  // Back wall: panels between buttresses, windows of the kiosks below, streaks under the coping.
  con.colour('#bab5a9'); face(con, P(a, depth, dn), P(b, depth, dn), P(b, depth, top + 1.1), P(a, depth, top + 1.1), aw, 0.6, 0.95); face(con, P(a, depth - 0.18, top), P(b, depth - 0.18, top), P(b, depth - 0.18, top + 1.1), P(a, depth - 0.18, top + 1.1), tw, 0.6, 0.8);
  con.colour('#d4cfc3'); face(con, P(a, depth - 0.24, top + 1.1), P(b, depth - 0.24, top + 1.1), P(b, depth + 0.1, top + 1.1), P(a, depth + 0.1, top + 1.1), up); face(con, P(a, depth + 0.1, top + 0.9), P(b, depth + 0.1, top + 0.9), P(b, depth + 0.1, top + 1.1), P(a, depth + 0.1, top + 1.1), aw);
  if (i % 2 === 0) { con.colour('#a8a398'); for (const [t0, t1] of [[-0.05, 0.05]] as const) { face(con, Q(t0, depth + 0.45, dn), Q(t1, depth + 0.45, dn), Q(t1, depth + 0.12, top + 0.8), Q(t0, depth + 0.12, top + 0.8), aw, 0.6, 1); const along: V3 = [b.x - a.x, 0, b.z - a.z]; face(con, Q(t1, depth, dn), Q(t1, depth + 0.45, dn), Q(t1, depth + 0.12, top + 0.8), Q(t1, depth, top + 0.8), along, 0.6, 0.9); face(con, Q(t0, depth, dn), Q(t0, depth + 0.45, dn), Q(t0, depth + 0.12, top + 0.8), Q(t0, depth, top + 0.8), [-along[0], 0, -along[2]], 0.6, 0.9); } }
  if (i % 5 === 2) { // food hatch with an awning
    paint.colour('#1c1f24'); face(paint, Q(0.15, depth + 0.02, 1.0), Q(0.85, depth + 0.02, 1.0), Q(0.85, depth + 0.02, 2.3), Q(0.15, depth + 0.02, 2.3), aw);
    kit.get('glow').colour('#ffe2b0', 0.7); face(kit.get('glow'), Q(0.18, depth + 0.03, 2.1), Q(0.82, depth + 0.03, 2.1), Q(0.82, depth + 0.03, 2.22), Q(0.18, depth + 0.03, 2.22), aw);
    paint.colour(c.trim); face(paint, Q(0.1, depth + 1.5, 2.3), Q(0.9, depth + 1.5, 2.3), Q(0.9, depth, 2.8), Q(0.1, depth, 2.8), up, 1, 0.9); face(paint, Q(0.1, depth + 1.5, 2.1), Q(0.9, depth + 1.5, 2.1), Q(0.9, depth + 1.5, 2.3), Q(0.1, depth + 1.5, 2.3), aw);
  }
  if (!c.main) return;
  // Hospitality boxes: glass in frames over the top row, lit rooms behind.
  con.colour('#8d8a82'); face(con, P(a, ob, top + 0.02), P(b, ob, top + 0.02), P(b, ob, top + 0.9), P(a, ob, top + 0.9), tw, 0.6, 0.8);
  glass.colour('#2d3a45'); face(glass, P(a, ob - 0.02, top + 0.9), P(b, ob - 0.02, top + 0.9), P(b, ob - 0.02, top + 3.6), P(a, ob - 0.02, top + 3.6), tw); face(glass, P(a, depth + 0.02, top + 1.2), P(b, depth + 0.02, top + 1.2), P(b, depth + 0.02, top + 3.6), P(a, depth + 0.02, top + 3.6), aw);
  metal.colour('#d2d6d9'); for (const t of [0, 0.5]) metal.bar(Q(t, ob - 0.05, top + 0.9), Q(t, ob - 0.05, top + 3.6), 0.045, 4).bar(Q(t, depth + 0.05, top + 1.2), Q(t, depth + 0.05, top + 3.6), 0.045, 4);
  metal.bar(P(a, ob - 0.06, top + 2.1), P(b, ob - 0.06, top + 2.1), 0.03, 4).bar(P(a, ob - 0.06, top + 0.92), P(b, ob - 0.06, top + 0.92), 0.05, 4);
  paint.colour('#e7e3da'); face(paint, P(a, ob - 0.3, top + 3.6), P(b, ob - 0.3, top + 3.6), P(b, ob - 0.3, top + 3.95), P(a, ob - 0.3, top + 3.95), tw); face(paint, P(a, ob - 0.3, top + 3.95), P(b, ob - 0.3, top + 3.95), P(b, depth + 0.4, top + 3.95), P(a, depth + 0.4, top + 3.95), up); face(paint, P(a, depth + 0.4, top + 3.6), P(b, depth + 0.4, top + 3.6), P(b, depth + 0.4, top + 3.95), P(a, depth + 0.4, top + 3.95), aw); face(paint, P(a, ob - 0.3, top + 3.6), P(b, ob - 0.3, top + 3.6), P(b, ob, top + 3.6), P(a, ob, top + 3.6), [0, -1, 0], 0.5, 0.5);
  if (i % 3 !== 1) { kit.get('glow').colour('#ffdfae', 0.42); face(kit.get('glow'), Q(0.1, ob - 0.035, top + 3.2), Q(0.9, ob - 0.035, top + 3.2), Q(0.9, ob - 0.035, top + 3.3), Q(0.1, ob - 0.035, top + 3.3), tw); }
  if (i % 16 === 8) { // stair tower
    const T = (t: number, o: number, y: number): V3 => Q(t, depth + o, y), along: V3 = [b.x - a.x, 0, b.z - a.z], back: V3 = [-along[0], 0, -along[2]], h = top + 5.2;
    con.colour('#c6c1b5'); face(con, T(-0.3, 4.6, dn), T(1.3, 4.6, dn), T(1.3, 4.6, h), T(-0.3, 4.6, h), aw, 0.65, 1); face(con, T(1.3, 0, dn), T(1.3, 4.6, dn), T(1.3, 4.6, h), T(1.3, 0, h), along, 0.65, 1); face(con, T(-0.3, 0, dn), T(-0.3, 4.6, dn), T(-0.3, 4.6, h), T(-0.3, 0, h), back, 0.65, 1); face(con, T(-0.3, 0, h), T(1.3, 0, h), T(1.3, 4.6, h), T(-0.3, 4.6, h), up);
    glass.colour('#33424e'); face(glass, T(0.15, 4.63, 1), T(0.85, 4.63, 1), T(0.85, 4.63, h - 1), T(0.15, 4.63, h - 1), aw);
    metal.colour('#cfd4d8'); for (let y = 2; y < h - 1; y += 1.6) metal.bar(T(0.12, 4.68, y), T(0.88, 4.68, y), 0.05, 4);
  }
}

interface Roof extends Omit<Back, 'dn' | 'rows' | 'roof'> { down: V3; deep: number; lip: number; y0: number; pitch: number; roofAt: (o: number) => number; side: 1 | -1; plinth: number }

/** One section of roof: ribbed sheet on purlins, a truss every fourth section, lamps, loudspeakers and gutters. */
function roofPiece(chunks: Chunks, atlas: Atlas, a: Frame, b: Frame, i: number, count: number, c: Roof, flags: FlagSpot[]): void {
  const { P, Q, tw, aw, up, down, top, depth, deep, lip, y0, roofAt } = c, mid = P(a, depth / 2, 0), kit = chunks.kit(mid[0], mid[2]), paint = kit.get('paint'), metal = kit.get('metal'), R = (t: number, o: number, off = 0): V3 => Q(t, o, roofAt(o) + off), clear = lip + 2.6;
  // Sheet: the front strip lets light through, the rest is ribbed steel that has weathered in bands.
  for (let k = 0; k < 4; k++) {
    const t0 = k / 4, t1 = (k + 1) / 4, edge = t1 - 0.05;
    paint.colour('#d3d2cb', 0.9 + ((i * 7 + k * 3) % 5) * 0.025); face(paint, R(t0, clear), R(edge, clear), R(edge, deep), R(t0, deep), up); paint.colour('#b4b3ad'); face(paint, R(edge, clear, 0.05), R(t1, clear, 0.05), R(t1, deep, 0.05), R(edge, deep, 0.05), up);
    paint.colour(k % 2 ? '#bfc1c0' : '#c6c8c7'); face(paint, R(t0, clear, -0.1), R(t1, clear, -0.1), R(t1, deep, -0.1), R(t0, deep, -0.1), down, 0.95, 0.75);
    kit.get('glass').colour('#9fb4bd', 0.9); face(kit.get('glass'), R(t0 + 0.01, lip + 0.3), R(t1 - 0.01, lip + 0.3), R(t1 - 0.01, clear), R(t0 + 0.01, clear), up); paint.colour('#dfe6e6'); face(paint, R(t0 + 0.01, lip + 0.3, -0.05), R(t1 - 0.01, lip + 0.3, -0.05), R(t1 - 0.01, clear, -0.05), R(t0 + 0.01, clear, -0.05), down);
  }
  // Fascia, gutter behind it, and the closing strip at the back.
  const fh = c.main ? 1.5 : 1.05;
  paint.colour(c.trim); face(paint, P(a, lip, y0 - fh + 0.2), P(b, lip, y0 - fh + 0.2), P(b, lip, y0 + 0.2), P(a, lip, y0 + 0.2), tw, 0.9, 1); face(paint, P(a, lip, y0 + 0.2), P(b, lip, y0 + 0.2), P(b, lip + 0.32, y0 + 0.2), P(a, lip + 0.32, y0 + 0.2), up); paint.colour('#6d6a64'); face(paint, P(a, lip + 0.12, y0 - fh + 0.2), P(b, lip + 0.12, y0 - fh + 0.2), P(b, lip + 0.12, y0 + 0.1), P(a, lip + 0.12, y0 + 0.1), aw, 0.6, 0.8); face(paint, P(a, lip, y0 - fh + 0.2), P(b, lip, y0 - fh + 0.2), P(b, lip + 0.12, y0 - fh + 0.2), P(a, lip + 0.12, y0 - fh + 0.2), down);
  paint.colour('#ece8de'); face(paint, P(a, lip - 0.015, y0 - fh + 0.2), P(b, lip - 0.015, y0 - fh + 0.2), P(b, lip - 0.015, y0 - fh + 0.34), P(a, lip - 0.015, y0 - fh + 0.34), tw);
  paint.colour('#8f8d86'); face(paint, P(a, deep, roofAt(deep) - 0.5), P(b, deep, roofAt(deep) - 0.5), P(b, deep, roofAt(deep) + 0.1), P(a, deep, roofAt(deep) + 0.1), aw);
  const purlins = c.main ? 8 : 6; metal.colour('#9aa1a7');
  for (let k = 1; k <= purlins; k++) { const o = lip + ((deep - lip) * k) / (purlins + 0.6); face(metal, R(0, o, -0.34), R(1, o, -0.34), R(1, o, -0.1), R(0, o, -0.1), tw, 0.7, 0.8); face(metal, R(0, o, -0.34), R(1, o, -0.34), R(1, o + 0.1, -0.34), R(0, o + 0.1, -0.34), down, 0.7, 0.7); }
  // Lamps in a line under the front, one every four metres.
  metal.colour('#3b3f45'); const L = R(0.5, lip + 3.1, -0.42); metal.bar(R(0.32, lip + 3.1, -0.42), R(0.68, lip + 3.1, -0.42), 0.09, 5); void L;
  kit.get('glow').colour('#fff0d6', 1.5); face(kit.get('glow'), R(0.34, lip + 3.02, -0.52), R(0.66, lip + 3.02, -0.52), R(0.66, lip + 3.18, -0.52), R(0.34, lip + 3.18, -0.52), down);
  if (i % 4 === 0) {
    const back = depth - 0.35, steel = metal.colour('#d8dbdd'), low = (o: number): number => roofAt(o) - 0.42 - (c.main ? 1.9 : 1.4) * ((o - lip) / (back - lip)) ** 0.8, seg = c.main ? 7 : 5;
    steel.bar(P(a, back, top), P(a, back, roofAt(back) - 0.3), c.main ? 0.22 : 0.17, 9).bar(P(a, back, top + 0.02), P(a, back, top + 0.12), 0.4, 9);
    for (let k = 0; k < seg; k++) {
      const o0 = lip + 0.3 + ((back - lip - 0.3) * k) / seg, o1 = lip + 0.3 + ((back - lip - 0.3) * (k + 1)) / seg;
      steel.bar(P(a, o0, roofAt(o0) - 0.42), P(a, o1, roofAt(o1) - 0.42), 0.085, 6).bar(P(a, o0, low(o0)), P(a, o1, low(o1)), 0.085, 6).bar(P(a, o1, low(o1)), P(a, k % 2 ? o0 : o1, roofAt(k % 2 ? o0 : o1) - 0.42), 0.045, 5).bar(P(a, o0, low(o0)), P(a, o1, roofAt(o1) - 0.42), 0.045, 5);
    }
    // Loudspeakers hang from every second truss, a rain pipe runs down every other column.
    if (i % 8 === 4) { paint.colour('#1a1c20'); for (const q of [0, 1, 2]) { const p = P(a, lip + 4.2, low(lip + 4.2) - 0.4 - q * 0.42); paint.sphere(p[0], p[1], p[2], 0.27, 6, 0.8); } } else metal.colour('#7d8389').bar(P(a, depth + 0.14, 0.2), P(a, depth + 0.14, roofAt(depth) - 0.2), 0.07, 5);
    if (c.main && i % 8 === 0) { // masts and stays carry the long roof
      const foot = P(a, depth - 0.35, roofAt(depth)), head = P(a, depth + 0.5, roofAt(depth) + 8.5); metal.colour('#e4e6e7').bar(foot, head, 0.2, 9);
      for (const o of [lip + 1.6, lip + (deep - lip) * 0.45]) metal.bar(head, P(a, o, roofAt(o) + 0.1), 0.045, 5); metal.bar(head, P(a, depth + 1.2, top + 3.9), 0.045, 5);
      flags.push({ x: head[0], y: head[1] - 0.2, z: head[2], yaw: Math.atan2(-a.ox, -a.oz) + Math.PI / 2, size: 0.62, tone: ((i / 8) * 0.37) % 1 });
    }
  }
  // Plant on the roof: ducts, hatches and panels, seen from the air and the hills.
  if (c.main && i % 6 === 3 && i + 2 < count) { const u = R(0.5, deep - 3.4, 0.05); paint.colour('#c9ccce').box(u[0], u[1], u[2], 1.8, 1.0, 1.8, 0.7, 1); metal.colour('#8d9399').cylinder(u[0], u[1] + 1.0, u[2], 0.55, 0.55, 0.12, 10); }
  if (c.main && i % 6 !== 3) { kit.get('glass').colour('#141f33'); for (const o of [6.4, 9.0]) face(kit.get('glass'), R(0.06, o, 0.16), R(0.94, o, 0.16), R(0.94, o + 2.1, 0.32), R(0.06, o + 2.1, 0.32), up); }
  if (c.main) { const every = 27, k = i % every; if (k >= 6 && k < 18 && i - k + every < count) boardPiece(chunks.sign(mid[0], mid[2]), atlas.row('fascia'), k - 6, (t, y) => Q(t, lip - 0.03, y), tw, c.side, y0 - fh + 0.4, y0 + 0.14, 12); }
}

function endWalls(track: Track, chunks: Chunks, fr: readonly Frame[], sp: Span, c: { P: At; depth: number; top: number; plinth: number; main: boolean }): void {
  const { P, depth, top, plinth } = c;
  for (const [f, sign] of [[fr[0]!, -1], [fr[fr.length - 1]!, 1]] as const) {
    const q = track.pointAt(f.s, 0), along: V3 = [q.tx * sign, 0, q.tz * sign], kit = chunks.kit(f.x, f.z), con = kit.get('concrete').colour('#b9b4a8'), metal = kit.get('metal').colour('#b4babf'), dn = f.low - f.base - 1, ob = 1.4 + sp.rows * TREAD, h = top + (c.main ? 3.6 : 1.1);
    const steps: V3[] = [P(f, 0, plinth), P(f, 1.4, plinth)];
    for (let r = 0; r < sp.rows; r++) steps.push(P(f, 1.4 + r * TREAD, plinth + (r + 1) * RISE), P(f, 1.4 + (r + 1) * TREAD, plinth + (r + 1) * RISE));
    for (let k = 0; k + 1 < steps.length; k++) { const p = steps[k]!, e = steps[k + 1]!; if (p[0] !== e[0] || p[2] !== e[2]) face(con, [p[0], f.base + dn, p[2]], [e[0], f.base + dn, e[2]], e, p, along, 0.6, 0.95); }
    face(con, P(f, ob, dn), P(f, depth, dn), P(f, depth, h), P(f, ob, h), along, 0.6, 0.95);
    // Rail down the open side.
    metal.bar(P(f, 0.1, plinth + 1.05), P(f, 1.4, plinth + 1.05), 0.028, 5).bar(P(f, 1.4, plinth + 1.55), P(f, ob, top + 1.05), 0.028, 5).bar(P(f, 1.4, plinth + 1.05), P(f, ob, top + 0.55), 0.018, 4);
    for (let r = 0; r <= sp.rows; r += 2) metal.bar(P(f, 1.4 + r * TREAD, plinth + r * RISE), P(f, 1.4 + r * TREAD, plinth + r * RISE + 1.55), 0.02, 4);
  }
}

/** Clear wall at each end of a sponsor board, and how many stand sections one board spans. */
const BOARD_GAP = 0.8, BOARD_SPAN = 3;

/** One section's share of a sign that spans `span` sections. `at` gives the point a fraction of the way along the section at a height. */
function boardPiece(b: MeshBuilder, uv: readonly [number, number, number, number], k: number, at: (t: number, y: number) => V3, normal: V3, side: 1 | -1, y0: number, y1: number, span = BOARD_SPAN): void {
  const t0 = k === 0 ? BOARD_GAP / STEP : 0, t1 = k === span - 1 ? 1 - BOARD_GAP / STEP : 1, long = span * STEP - 2 * BOARD_GAP;
  const u = (t: number) => { const f = ((k + t) * STEP - BOARD_GAP) / long, g = side > 0 ? 1 - f : f; return uv[0] + (uv[2] - uv[0]) * g; };
  b.colour('#ffffff');
  // Lap distance runs right to left for someone facing a stand on the right of the road.
  const [l, r] = side > 0 ? [t1, t0] : [t0, t1], i0 = b.vertex(at(l, y0), normal, u(l), uv[1]), i1 = b.vertex(at(r, y0), normal, u(r), uv[1]), i2 = b.vertex(at(r, y1), normal, u(r), uv[3]), i3 = b.vertex(at(l, y1), normal, u(l), uv[3]);
  b.tri(i0, i1, i2); b.tri(i0, i2, i3);
}
