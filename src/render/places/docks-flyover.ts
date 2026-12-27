import { QUAY } from '../../core/lands.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { LightField } from '../light-field.ts';
import { type Chunks, decal, NEON_UV, pose, SLOT, type V3 } from './docks-chunks.ts';
import { type Beams, type Halos, lamp } from './docks-lights.ts';
import { SIGNS } from './docks-labels.ts';
import { wall } from './docks-parts.ts';
import { type Crop, face } from './docks-port.ts';
import { clearance, EXPRESS_X, wallAt, zoneRuns } from './docks-plan.ts';

const PANEL = 4, ART = ['koi', 'stax', 'neko'] as const;

/** The raised section of road and the city expressway that strides over the port. */

/** Retaining walls under the raised road: panels, pilasters, joints and small lights. */
export function buildRetaining(chunks: Chunks, track: Track, field: LightField, halos: Halos): void {
  for (const [a, b] of zoneRuns(track, 'flyover')) for (const side of [-1, 1]) {
    let lightAt = a + 12;
    for (let s = a - 20, k = 0; s < b + 20; s += PANEL, k++) {
      const top0 = track.surfaceHeight(s, side * wallAt(track, s, side)), top1 = track.surfaceHeight(s + PANEL, side * wallAt(track, s + PANEL, side));
      if (Math.min(top0, top1) - QUAY.deck < 0.35) continue;
      const out = (t: number) => side * (wallAt(track, t, side) + 0.62), p = track.pointAt(s, out(s)), q = track.pointAt(s + PANEL, out(s + PANEL)), kit = chunks.kit(p.x, p.z), foot = QUAY.deck - 0.4;
      // Cast panels eight metres long, two steps each; now and then a painting four panels wide.
      const A: V3 = [p.x, foot, p.z], B: V3 = [q.x, foot, q.z], C: V3 = [q.x, top1 + 0.92, q.z], D: V3 = [p.x, top0 + 0.92, p.z], high = Math.min(1, (top0 + 0.92 - foot) / 5), run = Math.floor(k / 4), art = run % 5 === 2 && Math.min(top0, top1) - foot > 3 ? ART[Math.floor(run / 5) % 3]! : null, i = side > 0 ? k % 4 : 3 - (k % 4), crop: Crop = art ? [i / 4, 0, (i + 1) / 4, 1] : [(i % 2) / 2, 0, (i % 2) / 2 + 0.5, high];
      const iron = kit.get(SLOT.iron).colour(art ? '#ffffff' : '#c9c5bb'); if (side > 0) face(iron, A, B, C, D, art ?? 'cast0', 2, 2, 0.8, 1, crop); else face(iron, B, A, D, C, art ?? 'cast0', 2, 2, 0.8, 1, crop);
      const paint = kit.get('paint'); paint.colour('#8f8b82').bar([p.x, top0 + 0.95, p.z], [q.x, top1 + 0.95, q.z], 0.16, 4);
      if (k % 2 === 0) paint.colour('#85827a').box(p.x, foot, p.z, 0.55, top0 - foot + 0.9, 0.55, 0.6, 0.95); if (k % 6 === 3) { const e = track.pointAt(s, out(s) + side * 0.18); paint.colour('#5c6165').bar([e.x, foot, e.z], [e.x, top0 + 0.4, e.z], 0.1, 7); }
      if (s > lightAt && top0 - QUAY.deck > 1.3) {
        lightAt = s + 24; const o = track.pointAt(s, out(s) + side * 0.3), y = QUAY.deck + (top0 - QUAY.deck) * 0.55;
        kit.get('paint').colour('#26282c').box(o.x, y - 0.1, o.z, 0.45, 0.3, 0.45); kit.get('glow').colour('#ffd2a0', 3).box(o.x, y - 0.12, o.z, 0.36, 0.05, 0.36);
        halos.add(o.x, y - 0.2, o.z, 0.8, '#ffc890', 0.8); const g = track.pointAt(s, out(s) + side * 3); lamp(field, g.x, y, g.z, 'sodium', 3.5, 12);
      }
    }
  }
}

const RAMP = { from: 380, to: 545 } as const, TOP = 19.2;
const deckY = (z: number): number => (z < RAMP.from ? TOP : TOP + (QUAY.deck + 0.6 - TOP) * Math.min(1, (z - RAMP.from) / (RAMP.to - RAMP.from)));

/** A concrete box-girder expressway crossing the port on tall piers, lit along its underside. */
export function buildExpressway(chunks: Chunks, terrain: Terrain, field: LightField, halos: Halos, beams: Beams): void {
  const x = EXPRESS_X, half = 9;
  for (let z = -900; z < RAMP.to; z += 16) {
    const z1 = Math.min(RAMP.to, z + 16), y0 = deckY(z), y1 = deckY(z1), kit = chunks.kit(x, z + 8), c = kit.get('paint').colour('#94918a');
    // Underside, top, both edges, parapets.
    c.quad([x - half, y0 - 2.2, z], [x + half, y0 - 2.2, z], [x + half, y1 - 2.2, z1], [x - half, y1 - 2.2, z1], 0.5, 0.5);
    for (const g of [-6.6, -2.2, 2.2, 6.6]) kit.get('metal').colour('#4f6f78').bar([x + g, y0 - 2.75, z], [x + g, y1 - 2.75, z1], 0.34, 4); for (const o of [0, 8]) kit.get('metal').colour('#456069').box(x, (o ? (y0 + y1) / 2 : y0) - 2.7, z + o, half * 2 - 0.8, 0.42, 0.3);
    kit.get('paint').colour('#2a2b2e').quad([x - half, y1, z1], [x + half, y1, z1], [x + half, y0, z], [x - half, y0, z]);
    for (const e of [-1, 1]) {
      const X = x + e * half, f = (yy0: number, yy1: number): [V3, V3, V3, V3] => [[X, yy0 + (y0 - TOP), z], [X, yy0 + (y1 - TOP), z1], [X, yy1 + (y1 - TOP), z1], [X, yy1 + (y0 - TOP), z]];
      const [A, B, C, D] = f(TOP - 2.2, TOP + 1.1); if (e > 0) c.quad(B, A, D, C, 0.55, 0.95); else c.quad(A, B, C, D, 0.55, 0.95);
      c.colour('#a5a299').box(X - e * 0.25, (y0 + y1) / 2, (z + z1) / 2, 0.5, 1.1, z1 - z + 0.02, 0.8, 1);
      // Joints, a cable tray, and see-through noise screens on part of the way.
      kit.get('metal').colour('#3a3d42').box(X + e * 0.04, y0 - 2.2, z, 0.1, 3.3, 0.12).colour('#6d747b').bar([X + e * 0.12, y0 - 1.3, z], [X + e * 0.12, y1 - 1.3, z1], 0.09, 5); if (z < RAMP.from && Math.floor((z + 900) / 80) % 3 !== 1) for (let i = 0; i < 4; i++) kit.get('metal').colour('#7d848a').box(X - e * 0.2, y0 + 1.1, z + i * 4, 0.12, 2.0, 0.12).box(X - e * 0.2, y0 + 2.0, z + i * 4 + 2, 0.05, 1.1, 4).colour('#38566a').box(X - e * 0.2, y0 + 1.1, z + i * 4 + 2, 0.04, 0.9, 4);
    }
    // Lights under the deck where it crosses land, and lamp heads along the top.
    if (z > QUAY.z && Math.round(z / 16) % 2 === 0) {
      kit.get('glow').colour('#ffbf7a', 3).box(x, y0 - 2.25, z + 8, 3, 0.04, 0.3);
      halos.add(x, y0 - 2.4, z + 8, 1.6, '#ffb060', 0.6); beams.add(x, y0 - 2.4, z + 8, y0 - 2.4 - QUAY.deck, 7, '#ffb060', 0.35);
      lamp(field, x, y0 - 2.6, z + 8, 'sodium', 18, 30, 0.3);
    }
    if (Math.round(z / 16) % 3 === 0) for (const e of [-1, 1]) {
      const X = x + e * (half - 0.4); kit.get('metal').colour('#6d747b').cylinder(X, y0 + 1.1, z, 0.1, 0.08, 7, 6).bar([X, y0 + 8, z], [X - e * 2, y0 + 8.3, z], 0.05, 4);
      kit.get('glow').colour('#ffb060', 3).box(X - e * 2.2, y0 + 8.1, z, 0.7, 0.06, 0.25); halos.add(X - e * 2.2, y0 + 8.0, z, 1.8, '#ffa040', 0.6);
    }
  }
  // Piers: wherever the ground below is free of the track; on the water they stand in it.
  for (let z = -880; z < RAMP.from + 40; z += 32) {
    const wet = z < QUAY.z - 3, base = wet ? -3 : terrain.height(x, z), top = deckY(z) - 2.2;
    if (!wet && clearance(terrain, { x, z, yaw: 0, hx: 1.6, hz: 1.6 }) < 1.2) continue;
    if (top - base < 3) continue;
    chunks.at(pose(x, base, z, 0), (kit) => {
      const h = top - base - 2.6, c = kit.get(SLOT.iron).colour('#c9c5bb'); for (const e of [1, -1] as const) for (const o of ['x', 'z'] as const) { const w = wall(o, e, 1.3); for (let y = 0; y < h - 0.01; y += 5) { const y1 = Math.min(h, y + 5); w.cell(c, -1.3, 1.3, y, y1, 0, 'cast0', 1, 3, 0.75, 1, [0.1, 0, 0.42, (y1 - y) / 5]); } }
      kit.get('paint').colour('#8b8880').box(0, h - 0.1, 0, 15.6, 2.1, 3, 0.7, 0.95); if (!wet) { const s = kit.get('paint'); for (let i = 0; i < 5; i++) s.colour(i % 2 ? '#17181a' : '#d9b11c').box(0, 0.3 + i * 0.32, 0, 2.66, 0.32, 2.66); kit.get('metal').colour('#8b9196').bar([1.45, 0, 0.6], [1.45, h, 0.6], 0.11, 7); decal(kit.get(SLOT.neon).colour('#ffffff', 1.9), [-1.0, 4.2, 1.36], [1.0, 4.2, 1.36], [1.0, 12.2, 1.36], [-1.0, 12.2, 1.36], SIGNS.upright[Math.abs(Math.round(z / 32)) % SIGNS.upright.length]!, NEON_UV); lamp(field, x, base + 8, z + 3.6, SIGNS.colours[Math.abs(Math.round(z / 32)) % SIGNS.upright.length]!, 6, 15); }
      if (wet) kit.get('paint').colour('#1e2b2c').box(0, -0.5, 0, 3.4, 3.6, 3.4, 0.5, 0.7);
    });
  }
}
