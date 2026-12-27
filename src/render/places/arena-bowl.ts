import type { Kit } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import type { CardRow } from './arena-crowd.ts';
import { OVAL, type OvalPoint, ovalPoints, TUNNEL } from './arena-layout.ts';
import { type Atlas, SPONSORS, type V3 } from './ring-kit.ts';
import { face } from './ring-stands.ts';

/**
 * The bowl of Oni Dome: an advertising wall round the clay, a lower tier, a ring of glazed
 * boxes, a steep upper tier and a roof carried on radial trusses. All built from the oval's
 * points outwards, so the stands follow its rounded corners.
 */

export const WALL_H = 4.2;
export const LOWER = { g: 1.6, rows: 16, tread: 0.85, rise: 0.45 } as const;
export const BOX = { g: LOWER.g + LOWER.rows * LOWER.tread, depth: 3, y: WALL_H + LOWER.rows * LOWER.rise, h: 4.4, /** Height of the fascia that carries the LED ribbon, above the last row's heads. */ fascia: 2.5 } as const;
export const UPPER = { g: BOX.g + BOX.depth, rows: 20, tread: 0.85, rise: 0.62, y: BOX.y + BOX.h } as const;
export const BACK = UPPER.g + UPPER.rows * UPPER.tread;
export const ROOF = { y: UPPER.y + UPPER.rows * UPPER.rise + 6, inner: -6, centreR: 32 } as const;
const ROOF_EDGE_Y = ROOF.y + 2, CENTRE_Y = ROOF.y + 13;
export const roofEdge = { g: ROOF.inner, y: ROOF_EDGE_Y } as const;
const TRUSSES = 24;


export interface Bowl { readonly rows: CardRow[]; readonly points: readonly OvalPoint[] }

/** Builds the stands, the wall and the roof. `sign` takes the printed wall adverts. */
export function buildBowl(stands: Kit, roof: Kit, sign: MeshBuilder, atlas: Atlas): Bowl {
  const pts = ovalPoints(), n = pts.length, rows: CardRow[] = [];
  const P = (p: OvalPoint, g: number, y: number): V3 => [p.x + p.nx * g, y, p.z + p.nz * g];
  const inward = (p: OvalPoint): V3 => [-p.nx, 0, -p.nz], outward = (p: OvalPoint): V3 => [p.nx, 0, p.nz], up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
  const con = stands.get('concrete'), paint = stands.get('paint'), glass = stands.get('glass'), glow = stands.get('glow'), metal = stands.get('metal');
  const lowerRows: V3[][] = Array.from({ length: LOWER.rows }, () => []), upperRows: V3[][] = Array.from({ length: UPPER.rows }, () => []);
  const flush = (list: V3[][], empty: number, shade: number) => { for (const r of list) if (r.length > 1) rows.push({ points: r.splice(0), facing: 1, empty, shade }); else r.length = 0; };
  const seatBlock = ['#7c1a0c', '#1b1c20', '#7c1a0c', '#3a3d42'];
  for (let k = 0; k <= n; k++) {
    const i = k % n, a = pts[i]!, b = pts[(i + 1) % n]!;
    // The lower tier and the boxes break for the tunnel; the upper tier carries on over it.
    const inTunnel = Math.abs(i - TUNNEL.index) < TUNNEL.half, cut = inTunnel || Math.abs(i + 1 - TUNNEL.index) < TUNNEL.half;
    if (inTunnel) flush(lowerRows, 0.12, 0.85);
    else for (let r = 0; r < LOWER.rows; r++) lowerRows[r]!.push(P(a, LOWER.g + r * LOWER.tread + 0.68, WALL_H + (r + 1) * LOWER.rise));
    for (let r = 0; r < UPPER.rows; r++) upperRows[r]!.push(P(a, UPPER.g + r * UPPER.tread + 0.68, UPPER.y + (r + 1) * UPPER.rise));
    if (k === n) continue;
    if (!cut) lowerStand(a, b, i);
    upperStand(a, b, i);
  }
  flush(lowerRows, 0.12, 0.85); flush(upperRows, 0.18, 0.75);
  buildRoof(roof, pts, P, down, inward);
  tunnelPortal(stands, pts, P);
  return { rows, points: pts };

  function lowerStand(a: OvalPoint, b: OvalPoint, i: number): void {
    // Advertising wall with a padded top.
    con.colour('#c9c4b8'); face(con, P(a, 0, -0.5), P(b, 0, -0.5), P(b, 0, WALL_H), P(a, 0, WALL_H), inward(a), 0.75, 1);
    paint.colour('#1b1c20'); face(paint, P(a, -0.05, WALL_H - 0.5), P(b, -0.05, WALL_H - 0.5), P(b, -0.05, WALL_H), P(a, -0.05, WALL_H), inward(a));
    con.colour('#bdb8ad'); face(con, P(a, 0, WALL_H), P(b, 0, WALL_H), P(b, LOWER.g, WALL_H), P(a, LOWER.g, WALL_H), up);
    metal.colour('#9aa1a8').bar(P(a, 0.1, WALL_H + 1.1), P(b, 0.1, WALL_H + 1.1), 0.04, 4);
    // Adverts bend with the wall: each covers three segments, one quad per segment.
    { const k3 = i % 3, [u0, v0, u1, v1] = atlas.row(SPONSORS[Math.floor(i / 3) % SPONSORS.length]!.text), ua = u0 + ((u1 - u0) * k3) / 3, ub = u0 + ((u1 - u0) * (k3 + 1)) / 3;
      sign.colour('#ffffff'); const nrm: V3 = [-a.nx, 0, -a.nz], A = P(a, -0.03, 1.55), B = P(b, -0.03, 1.55);
      const i0 = sign.vertex(A, nrm, ua, v0), i1 = sign.vertex(B, nrm, ub, v0), i2 = sign.vertex([B[0], 2.65, B[2]], nrm, ub, v1), i3 = sign.vertex([A[0], 2.65, A[2]], nrm, ua, v1);
      sign.tri(i0, i1, i2); sign.tri(i0, i2, i3); }
    terraces(con, paint, P, a, b, LOWER, WALL_H, seatBlock[Math.floor(i / 9) % 4]!, inward(a), up);
    // The ring of boxes: a fascia for the LED ribbon, glass, a dark interior line of lights.
    con.colour('#2a2c30'); face(con, P(a, BOX.g, BOX.y), P(b, BOX.g, BOX.y), P(b, BOX.g, BOX.y + BOX.fascia), P(a, BOX.g, BOX.y + BOX.fascia), inward(a));
    glass.colour('#1d262e'); face(glass, P(a, BOX.g + 0.3, BOX.y + BOX.fascia), P(b, BOX.g + 0.3, BOX.y + BOX.fascia), P(b, BOX.g + 0.3, BOX.y + BOX.h - 0.3), P(a, BOX.g + 0.3, BOX.y + BOX.h - 0.3), inward(a));
    glow.colour('#ffd9a0', 0.7); face(glow, P(a, BOX.g + 1.6, BOX.y + BOX.h - 0.35), P(b, BOX.g + 1.6, BOX.y + BOX.h - 0.35), P(b, BOX.g + 2.2, BOX.y + BOX.h - 0.35), P(a, BOX.g + 2.2, BOX.y + BOX.h - 0.35), down);
    con.colour('#3a3d42'); face(con, P(a, BOX.g, BOX.y + BOX.h - 0.3), P(b, BOX.g, BOX.y + BOX.h - 0.3), P(b, BOX.g, UPPER.y), P(a, BOX.g, UPPER.y), inward(a));
  }
  function upperStand(a: OvalPoint, b: OvalPoint, i: number): void {
    face(con, P(a, BOX.g, UPPER.y), P(b, BOX.g, UPPER.y), P(b, UPPER.g, UPPER.y), P(a, UPPER.g, UPPER.y), up);
    terraces(con, paint, P, a, b, UPPER, UPPER.y, seatBlock[(Math.floor(i / 9) + 1) % 4]!, inward(a), up);
    // Back wall up to the roof, and the roof over the stands.
    const top = UPPER.y + UPPER.rows * UPPER.rise;
    con.colour('#45484e'); face(con, P(a, BACK, top), P(b, BACK, top), P(b, BACK, ROOF.y + 0.4), P(a, BACK, ROOF.y + 0.4), inward(a), 0.6, 0.7);
    face(con, P(a, BACK, -0.5), P(b, BACK, -0.5), P(b, BACK, ROOF.y + 0.4), P(a, BACK, ROOF.y + 0.4), outward(a), 0.6, 0.8);
  }
}

function terraces(con: MeshBuilder, paint: MeshBuilder, P: (p: OvalPoint, g: number, y: number) => V3, a: OvalPoint, b: OvalPoint, tier: { g: number; rows: number; tread: number; rise: number }, y0: number, seat: string, inward: V3, up: V3): void {
  for (let r = 0; r < tier.rows; r++) {
    const o = tier.g + r * tier.tread, y = y0 + r * tier.rise;
    con.colour(r % 2 ? '#8f8b82' : '#97938a'); face(con, P(a, o, y), P(b, o, y), P(b, o, y + tier.rise), P(a, o, y + tier.rise), inward, 0.55, 0.8);
    face(con, P(a, o, y + tier.rise), P(b, o, y + tier.rise), P(b, o + tier.tread, y + tier.rise), P(a, o + tier.tread, y + tier.rise), up);
    paint.colour(seat); face(paint, P(a, o + 0.3, y + tier.rise), P(b, o + 0.3, y + tier.rise), P(b, o + 0.3, y + tier.rise + 0.42), P(a, o + 0.3, y + tier.rise + 0.42), inward, 0.7, 0.9);
  }
}

/** The ring roof over the stands, then a shallow cone of trusses and panels over the clay. */
function buildRoof(roof: Kit, pts: readonly OvalPoint[], P: (p: OvalPoint, g: number, y: number) => V3, down: V3, inward: (p: OvalPoint) => V3): void {
  const n = pts.length, paint = roof.get('paint'), metal = roof.get('metal');
  const centre = (p: OvalPoint): V3 => { const dx = p.x - OVAL.x, dz = p.z - OVAL.z, l = Math.hypot(dx, dz) || 1; return [OVAL.x + (dx / l) * ROOF.centreR, CENTRE_Y, OVAL.z + (dz / l) * ROOF.centreR]; };
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!, tone = Math.floor(i / 6) % 2 ? '#24262a' : '#1e2023';
    paint.colour(tone); face(paint, P(a, ROOF.inner, ROOF_EDGE_Y), P(b, ROOF.inner, ROOF_EDGE_Y), P(b, BACK + 0.6, ROOF.y), P(a, BACK + 0.6, ROOF.y), down);
    paint.colour(Math.floor(i / 12) % 2 ? '#1c1d21' : '#17181b'); face(paint, centre(a), centre(b), P(b, ROOF.inner, ROOF_EDGE_Y + 0.2), P(a, ROOF.inner, ROOF_EDGE_Y + 0.2), down);
    paint.colour('#1b1c20'); face(paint, P(a, ROOF.inner, ROOF_EDGE_Y - 2.4), P(b, ROOF.inner, ROOF_EDGE_Y - 2.4), P(b, ROOF.inner, ROOF_EDGE_Y + 0.2), P(a, ROOF.inner, ROOF_EDGE_Y + 0.2), inward(a));
    // Rings of work lights on the underside.
    if (i % 2 === 0) for (const f of [0.3, 0.65]) { const A = P(a, ROOF.inner, ROOF_EDGE_Y + 0.1), B = centre(a), q: V3 = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f - 0.05, A[2] + (B[2] - A[2]) * f]; roof.get('glow').colour('#fff0d8', 2.2).box(q[0], q[1] - 0.15, q[2], 0.5, 0.12, 0.5); }
    if (i % 4 === 0) metal.colour('#4a4e54').bar(P(a, BACK - 0.4, ROOF.y - 0.6), P(a, ROOF.inner + 1, ROOF_EDGE_Y - 1.6), 0.18, 5);
  }
  // Disc in the middle and the radial trusses: a top chord under the panels, a bottom chord 4 m lower, zigzags between.
  for (let i = 0; i < n; i += 4) { const a = centre(pts[i]!), b = centre(pts[(i + 4) % n]!); paint.colour('#141518').quad(a, b, [OVAL.x, CENTRE_Y + 0.3, OVAL.z], [OVAL.x, CENTRE_Y + 0.3, OVAL.z]); }
  for (let t = 0; t < TRUSSES; t++) {
    const p = pts[Math.round((t / TRUSSES) * n) % n]!, A = P(p, ROOF.inner, ROOF_EDGE_Y - 0.1), B = centre(p), steps = 14;
    metal.colour('#5d6168');
    const at = (f: number, drop: number): V3 => [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f - 0.2 - drop, A[2] + (B[2] - A[2]) * f];
    const depth = (f: number) => 3.6 * Math.sin(Math.PI * (0.15 + 0.7 * f));
    metal.bar(at(0, 0), at(1, 0), 0.16, 5);
    for (let k = 0; k < steps; k++) { const f0 = k / steps, f1 = (k + 1) / steps; metal.bar(at(f0, depth(f0)), at(f1, depth(f1)), 0.14, 5).bar(at(k % 2 ? f0 : f1, 0), at(k % 2 ? f1 : f0, depth(k % 2 ? f1 : f0)), 0.06, 4); }
  }
  // Ring beam round the middle.
  for (let i = 0; i < n; i += 4) metal.colour('#62666d').bar(centre(pts[i]!), centre(pts[(i + 4) % n]!), 0.35, 6);
}

/** The players' tunnel: a dark mouth under the stands at the west end. */
function tunnelPortal(kit: Kit, pts: readonly OvalPoint[], P: (p: OvalPoint, g: number, y: number) => V3): void {
  const a = pts[TUNNEL.index - TUNNEL.half]!, b = pts[TUNNEL.index + TUNNEL.half]!, con = kit.get('concrete'), paint = kit.get('paint'), h = 7.5;
  const inward: V3 = [-(a.nx + b.nx) / 2, 0, -(a.nz + b.nz) / 2];
  // Side walls of the cut, a lintel carrying the stand above, and a black interior.
  for (const [p, s] of [[a, 1], [b, -1]] as const) {
    const along: V3 = [(b.x - a.x) * s, 0, (b.z - a.z) * s];
    face(con.colour('#8f8b82'), P(p, 0, -0.5), P(p, BACK, -0.5), P(p, BACK, BOX.y), P(p, 0, BOX.y), along, 0.6, 0.9);
  }
  con.colour('#3a3d42'); face(con, P(a, 0, h), P(b, 0, h), P(b, 0, BOX.y + BOX.h), P(a, 0, BOX.y + BOX.h), inward, 0.7, 0.9);
  face(con, P(a, 0, h), P(b, 0, h), P(b, BACK, h), P(a, BACK, h), [0, -1, 0], 0.5, 0.5);
  paint.colour('#060607'); face(paint, P(a, BACK - 1, -0.5), P(b, BACK - 1, -0.5), P(b, BACK - 1, h), P(a, BACK - 1, h), inward);
  // Upper tier continues over the tunnel.
  const pa = pts[TUNNEL.index - TUNNEL.half]!, pb = pts[TUNNEL.index + TUNNEL.half]!;
  con.colour('#3a3d42'); face(con, P(pa, BOX.g, BOX.y + BOX.h), P(pb, BOX.g, BOX.y + BOX.h), P(pb, BOX.g, UPPER.y), P(pa, BOX.g, UPPER.y), inward);
}
