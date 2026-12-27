import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import type { CardRow } from './arena-crowd.ts';
import { type Atlas, type Chunks, SPONSORS, type V3 } from './ring-kit.ts';
import type { Span } from './ring-layout.ts';

/**
 * Grandstands that follow the track: stepped concrete terraces with benches, a back wall,
 * and on the bigger ones a cantilevered roof. Built straight from world points so a stand on
 * a bend curves with it.
 */

const TREAD = 0.85, RISE = 0.5, STEP = 4;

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
    for (let o = 0; o <= depth; o += depth / 4) { const x = c.x + ox * (sp.wall + sp.off + o), z = c.z + oz * (sp.wall + sp.off + o), h = terrain.height(x, z); hi = Math.max(hi, h); lo = Math.min(lo, h); }
    out.push({ s, x: c.x, z: c.z, ox, oz, base: hi, low: lo });
  }
  // Level the stand out a little so it does not ripple with every bump.
  const base = out.map((_, i) => Math.max(...out.slice(Math.max(0, i - 2), i + 3).map((f) => f.base)));
  out.forEach((f, i) => { f.base = base[i]! + 0.05; });
  return out;
}

export interface StandOut { readonly rows: CardRow[]; /** Bases for flagpoles along the back of the roof. */ readonly flags: { x: number; y: number; z: number; yaw: number }[] }

/** Builds one stand into the chunks; returns the rows its crowd sits on. */
export function buildStand(track: Track, terrain: Terrain, sp: Span, chunks: Chunks, atlas: Atlas, opts: { main?: boolean } = {}): StandOut {
  const front = sp.wall + sp.off, depth = 1.4 + sp.rows * TREAD + 2.2, fr = frames(track, terrain, sp, depth);
  const P = (f: Frame, o: number, y: number): V3 => [f.x + f.ox * (front + o), f.base + y, f.z + f.oz * (front + o)];
  const out = (f: Frame): V3 => [f.ox, 0, f.oz], toward = (f: Frame): V3 => [-f.ox, 0, -f.oz], up: V3 = [0, 1, 0];
  const flags: StandOut['flags'] = [], rows: CardRow[] = [], seatCol = opts.main ? ['#b3260f', '#ece6da', '#b3260f', '#24486f'] : ['#2d6fb0', '#e4e0d6', '#2d6fb0', '#e2c23a'];
  const top = 1.1 + sp.rows * RISE, roofY = top + 3.6;
  for (let r = 0; r < sp.rows; r++) rows.push({ points: fr.map((f) => P(f, 1.4 + r * TREAD + 0.68, 1.1 + (r + 1) * RISE)), facing: sp.side > 0 ? -1 : 1, empty: opts.main ? 0.08 : 0.2, shade: sp.roof ? (r < 2 ? 0.8 : 0.6) : 1 });

  for (let i = 0; i + 1 < fr.length; i++) {
    const a = fr[i]!, b = fr[i + 1]!, mid = P(a, depth / 2, 0), kit = chunks.kit(mid[0], mid[2]), con = kit.get('concrete'), paint = kit.get('paint'), metal = kit.get('metal');
    const dn = Math.min(a.low, b.low) - a.base - 1;
    // Front wall with boards, then the terraces.
    con.colour('#bdb8ad'); face(con, P(a, 0, dn), P(b, 0, dn), P(b, 0, 1.1), P(a, 0, 1.1), toward(a), 0.7, 1);
    con.colour('#cfcabe'); face(con, P(a, 0, 1.1), P(b, 0, 1.1), P(b, 1.4, 1.1), P(a, 1.4, 1.1), up);
    for (let r = 0; r < sp.rows; r++) {
      const o = 1.4 + r * TREAD, y = 1.1 + r * RISE;
      con.colour(r % 2 ? '#aaa69c' : '#b2aea3'); face(con, P(a, o, y), P(b, o, y), P(b, o, y + RISE), P(a, o, y + RISE), toward(a), 0.55, 0.8);
      face(con, P(a, o, y + RISE), P(b, o, y + RISE), P(b, o + TREAD, y + RISE), P(a, o + TREAD, y + RISE), up);
      // Bench seats in blocks of colour.
      paint.colour(seatCol[(Math.floor(i / 5) + (r > sp.rows / 2 ? 1 : 0)) % seatCol.length]!);
      face(paint, P(a, o + 0.3, y + RISE + 0.42), P(b, o + 0.3, y + RISE + 0.42), P(b, o + 0.62, y + RISE + 0.42), P(a, o + 0.62, y + RISE + 0.42), up);
      face(paint, P(a, o + 0.3, y + RISE), P(b, o + 0.3, y + RISE), P(b, o + 0.3, y + RISE + 0.42), P(a, o + 0.3, y + RISE + 0.42), toward(a), 0.6, 0.85);
    }
    // Back wall and walkway at the top.
    const ob = 1.4 + sp.rows * TREAD;
    con.colour('#c9c4b8'); face(con, P(a, ob, top), P(b, ob, top), P(b, depth, top), P(a, depth, top), up);
    face(con, P(a, ob, top), P(b, ob, top), P(b, ob, top + 1.1), P(a, ob, top + 1.1), toward(a), 0.8, 0.9);
    face(con, P(a, depth, dn), P(b, depth, dn), P(b, depth, top + 1.1), P(a, depth, top + 1.1), out(a), 0.65, 0.95);
    metal.colour('#9aa1a8').bar(P(a, -0.05, 2.1), P(b, -0.05, 2.1), 0.035, 4);
    if (opts.main) { // a glazed hospitality level behind the terraces
      kit.get('glass').colour('#33414d'); face(kit.get('glass'), P(a, depth + 0.02, top + 1.2), P(b, depth + 0.02, top + 1.2), P(b, depth + 0.02, top + 3.4), P(a, depth + 0.02, top + 3.4), out(a));
      con.colour('#d9d5cb'); face(con, P(a, depth, top + 1.1), P(b, depth, top + 1.1), P(b, depth, top + 1.2), P(a, depth, top + 1.2), out(a));
      face(con, P(a, ob, top + 1.1), P(b, ob, top + 1.1), P(b, ob, top + 3.6), P(a, ob, top + 3.6), toward(a), 0.5, 0.6);
      kit.get('glass').colour('#3b4a57'); face(kit.get('glass'), P(a, ob - 0.02, top + 1.5), P(b, ob - 0.02, top + 1.5), P(b, ob - 0.02, top + 3.3), P(a, ob - 0.02, top + 3.3), toward(a));
    }
    if (sp.roof) {
      const y0 = roofY + (opts.main ? 1.4 : 0), lip = -0.8, rise = 1.2;
      paint.colour('#eeeae0'); face(paint, P(a, lip, y0), P(b, lip, y0), P(b, depth + 0.6, y0 + rise), P(a, depth + 0.6, y0 + rise), up);
      paint.colour('#8d8a83'); face(paint, P(a, lip, y0 - 0.12), P(b, lip, y0 - 0.12), P(b, depth + 0.6, y0 + rise - 0.12), P(a, depth + 0.6, y0 + rise - 0.12), [0, -1, 0], 0.7, 0.7);
      paint.colour(opts.main ? '#b3260f' : '#24486f'); face(paint, P(a, lip, y0 - 0.9), P(b, lip, y0 - 0.9), P(b, lip, y0 + 0.05), P(a, lip, y0 + 0.05), toward(a));
      kit.get('glow').colour('#fff2d8', 1.4); face(kit.get('glow'), P(a, 2, y0 - 0.02 + rise * 0.1), P(b, 2, y0 - 0.02 + rise * 0.1), P(b, 2.4, y0 - 0.02 + rise * 0.1), P(a, 2.4, y0 - 0.02 + rise * 0.1), [0, -1, 0]);
      if (i % 4 === 0) { // columns at the back, a truss arm out over the crowd
        metal.colour('#a9b0b6').bar(P(a, depth - 0.4, top), P(a, depth - 0.4, y0 + rise * 0.95), 0.2, 8).bar(P(a, depth - 0.4, y0 + rise - 0.4), P(a, lip + 0.4, y0 - 0.25), 0.13, 6).bar(P(a, depth - 0.4, y0 - 2.4), P(a, depth * 0.45, y0 - 0.2), 0.08, 5);
        if (opts.main && i % 8 === 0) { const q = P(a, depth - 0.2, y0 + rise); flags.push({ x: q[0], y: q[1], z: q[2], yaw: Math.atan2(-a.ox, -a.oz) + Math.PI / 2 }); }
      }
    }
    // Sponsor boards along the front wall, one to every three sections and bent with them.
    const k = i % BOARD_SPAN, bay = Math.floor(i / BOARD_SPAN);
    if ((bay + 1) * BOARD_SPAN < fr.length) boardPiece(chunks.sign(mid[0], mid[2]), atlas.row(SPONSORS[(bay + (opts.main ? 0 : 5)) % SPONSORS.length]!.text), k, (t, y) => { const A = P(a, -0.03, y), C = P(b, -0.03, y); return [A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t, A[2] + (C[2] - A[2]) * t]; }, toward(a), sp.side);
  }
  // End walls.
  for (const [f, sign] of [[fr[0]!, -1], [fr[fr.length - 1]!, 1]] as const) {
    const c = track.pointAt(f.s, 0), along: V3 = [c.tx * sign, 0, c.tz * sign], kit = chunks.kit(f.x, f.z), con = kit.get('concrete').colour('#c2bdb1');
    const dn = f.low - f.base - 1, steps: V3[] = [P(f, 0, 1.1), P(f, 1.4, 1.1)];
    for (let r = 0; r < sp.rows; r++) steps.push(P(f, 1.4 + r * TREAD, 1.1 + (r + 1) * RISE), P(f, 1.4 + (r + 1) * TREAD, 1.1 + (r + 1) * RISE));
    for (let k = 0; k + 1 < steps.length; k++) { const p = steps[k]!, q = steps[k + 1]!; face(con, [p[0], f.base + dn, p[2]], [q[0], f.base + dn, q[2]], q, p, along, 0.7, 0.9); }
    face(con, P(f, 1.4 + sp.rows * TREAD, f.low - f.base - 1), P(f, depth, dn), P(f, depth, top + (opts.main ? 3.6 : 1.1)), P(f, 1.4 + sp.rows * TREAD, top + (opts.main ? 3.6 : 1.1)), along, 0.7, 0.9);
  }
  return { rows, flags };
}

/** Clear wall at each end of a sponsor board, and how many stand sections one board spans. */
const BOARD_GAP = 0.8, BOARD_SPAN = 3;

/** One section's share of a sponsor board. `at` gives the point a fraction of the way along the section at a height. */
function boardPiece(b: MeshBuilder, uv: readonly [number, number, number, number], k: number, at: (t: number, y: number) => V3, normal: V3, side: 1 | -1): void {
  const t0 = k === 0 ? BOARD_GAP / STEP : 0, t1 = k === BOARD_SPAN - 1 ? 1 - BOARD_GAP / STEP : 1, long = BOARD_SPAN * STEP - 2 * BOARD_GAP;
  const u = (t: number) => { const f = ((k + t) * STEP - BOARD_GAP) / long, g = side > 0 ? 1 - f : f; return uv[0] + (uv[2] - uv[0]) * g; };
  // Lap distance runs right to left for someone facing a stand on the right of the road.
  const [l, r] = side > 0 ? [t1, t0] : [t0, t1], i0 = b.vertex(at(l, 0.145), normal, u(l), uv[1]), i1 = b.vertex(at(r, 0.145), normal, u(r), uv[1]), i2 = b.vertex(at(r, 1.095), normal, u(r), uv[3]), i3 = b.vertex(at(l, 1.095), normal, u(l), uv[3]);
  b.tri(i0, i1, i2); b.tri(i0, i2, i3);
}
