import { CylinderGeometry, Group, Mesh } from 'three';
import { mulberry32 } from '../../core/math.ts';
import { QUAY } from '../../core/lands.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Kit, KitMaterials } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { Chunks, pose, type V3 } from './docks-chunks.ts';
import { container, lookOf } from './docks-containers.ts';
import { type Beams, type Halos, lamp } from './docks-lights.ts';
import { ladder, put, railing, spool, stairs, wheel, type Yard } from './docks-parts.ts';
import { clearance } from './docks-plan.ts';
import { QUAY_FACE } from './docks-quay.ts';
import { driver } from './docks-vehicles.ts';

/** Ship-to-shore cranes. The frame stands still and is baked; trolley, cabin, ropes and spreader travel slowly out over the ship and back. */

const GAUGE = { land: -14.5, sea: QUAY_FACE.x + 1.6 } as const, TOP = 36, BOOM = 42, DECK = QUAY.deck;
const COLOURS = ['#c9cdd1', '#b8402f', '#d3d0c6', '#3d6f9e'] as const;

/** Box girder with stiffener plates, so long beams do not read as sticks. */
function girder(k: Kit, d: Kit, a: V3, len: number, high: number, wide: number, colour: string): void {
  const p = k.get('paint').colour(colour); p.box(a[0] + len / 2, a[1], a[2], len, high, wide, 0.72, 1); p.colour(colour, 0.82).box(a[0] + len / 2, a[1] - 0.05, a[2], len, 0.12, wide + 0.24).box(a[0] + len / 2, a[1] + high - 0.07, a[2], len, 0.12, wide + 0.24);
  for (let x = 2; x < len; x += 4) d.get('paint').colour(colour, 0.8).box(a[0] + x, a[1], a[2], 0.08, high, wide + 0.16);
}

function frame(k: Kit, d: Kit, colour: string, number: number): void {
  const s = k.get('paint').colour(colour), dark = k.get('metal'), mid = (GAUGE.land + GAUGE.sea) / 2, seaward = GAUGE.sea - GAUGE.land;
  for (const x of [GAUGE.land, GAUGE.sea]) for (const z of [-9, 9]) {
    s.colour(colour).box(x, DECK + 2.2, z, 1.5, TOP - DECK - 2.2, 1.5, 0.62, 1).colour(colour, 0.8).box(x, 12.2, z, 1.75, 0.2, 1.75).box(x, 24, z, 1.7, 0.16, 1.7);
    // Bogies: two pairs of wheels under a rocker, buffers and a storm brake.
    s.colour('#c9a227').box(x, DECK + 1.2, z, 1.1, 1.1, 4.6, 0.6, 1); for (const e of [-1.5, 1.5]) { s.colour('#c9a227').box(x, DECK + 0.55, z + e, 0.8, 0.75, 1.9, 0.6, 0.9); for (const w of [-0.5, 0.5]) for (const o of [-1, 1]) wheel(k, x + o * 0.34, z + e + w, 0.38, 0.16, o, '#6d7276'); } dark.colour('#1b1c1f').bar([x, DECK + 0.8, z + Math.sign(z) * 2.4], [x, DECK + 0.8, z + Math.sign(z) * 3.1], 0.2, 8, true);
    d.get('paint').colour('#141518').box(x, DECK + 3.0, z, 1.54, 0.5, 1.54).colour('#d9b11c').box(x, DECK + 3.5, z, 1.54, 0.5, 1.54).colour('#141518').box(x, DECK + 4.0, z, 1.54, 0.5, 1.54);
  }
  for (const x of [GAUGE.land, GAUGE.sea]) { s.colour(colour).box(x, 11.6, 0, 1.3, 1.6, 19.4, 0.7, 1).box(x, TOP, 0, 1.7, 2.1, 19.4, 0.7, 1); s.bar([x, 13.2, -8.4], [x, TOP, 8.4], 0.34, 7).bar([x, 13.2, 8.4], [x, TOP, -8.4], 0.34, 7); }
  for (const z of [-9, 9]) { s.colour(colour).box(mid, TOP, z, -seaward + 1.4, 2.1, 1.6, 0.7, 1).box(mid, 11.9, z, -seaward - 1, 1.1, 0.9, 0.7, 1).bar([GAUGE.land, 13, z], [GAUGE.sea, TOP - 0.5, z], 0.3, 7); }
  // Twin boom girders from the back reach over the road to far beyond the ship's middle, tied by cross beams and lined with walkways.
  for (const z of [-2.7, 2.7]) girder(k, d, [-82, BOOM, z], 104, 2.5, 1.0, colour); for (let x = -81; x <= 21; x += 8.5) s.colour(colour, 0.85).box(x, BOOM + 1.7, 0, 0.5, 0.7, 5.2);
  for (const z of [-4.1, 4.1]) { dark.colour('#6d7276').box(-30, BOOM + 0.1, z, 104, 0.08, 0.95); railing(d.get('metal').colour('#d9b11c'), [[-82, BOOM + 0.18, z + Math.sign(z) * 0.45], [22, BOOM + 0.18, z + Math.sign(z) * 0.45]], 1.05, 4, 0.03); }
  // Apex frame, its cross tie, and the forestays and backstays as flat links.
  const apex: V3 = [GAUGE.land - 4, 71, 0]; for (const z of [-7, 7]) s.colour(colour).bar([GAUGE.land, TOP + 2, z], [apex[0], apex[1], z * 0.35], 0.55, 7).bar([GAUGE.sea, TOP + 2, z], [apex[0] - 0.6, apex[1] - 1, z * 0.35], 0.5, 7); s.box(apex[0], apex[1] - 0.8, 0, 1.6, 1.4, 6.4).box(GAUGE.land - 2.2, 55, 0, 0.9, 0.9, 9.6);
  for (const z of [-2.7, 2.7]) for (const [x, r] of [[-79, 0.16], [-50, 0.16], [19, 0.18]] as const) { const e: V3 = [x, BOOM + 2.5, z]; dark.colour(colour, 0.9).bar([apex[0], apex[1] - 0.2, z * 0.9], e, r, 5); s.colour(colour).box(x, BOOM + 2.4, z, 1.0, 0.9, 0.4); }
  // Machinery house with louvres and roof hoist, electrical room, floodlights below the girders.
  s.colour('#d8d5cb').box(11, BOOM + 2.7, 0, 13, 4.6, 7.2, 0.78, 1).colour('#a9a69b').box(11, BOOM + 7.3, 0, 13.6, 0.3, 7.8); for (const z of [-3.62, 3.62]) for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) d.get('metal').colour('#55595d').box(6.8 + i * 2.8, BOOM + 3.6 + j * 0.36, z, 1.7, 0.2, 0.08); s.colour(colour).box(11, BOOM + 7.6, 0, 0.5, 1.6, 7.6); k.get('glow').colour('#ffe2b0', 1.2).box(4.47, BOOM + 4.2, 1.8, 0.05, 1.2, 1.4);
  // Stairs zigzag up the land leg inside a cage of rails; the lift shaft runs beside them.
  const steps = k.get('metal').colour('#8b9196'), rails = d.get('metal').colour('#d9b11c'); let y = DECK + 0.1, dir = 1; for (let i = 0; y < BOOM; i++) { const y1 = Math.min(BOOM, y + 4.3), a: V3 = [GAUGE.land + 2.0, y, -9 - dir * 1.7], b: V3 = [GAUGE.land + 2.0, y1, -9 + dir * 1.7]; stairs(steps, rails, a, b, [0.42, 0, 0]); steps.box(GAUGE.land + 1.7, y1 - 0.06, -9 + dir * 2.3, 1.7, 0.08, 1.2); y = y1; dir = -dir; }
  for (const z of [-11.5, -6.5]) steps.box(GAUGE.land + 2.6, DECK, z, 0.12, BOOM - DECK, 0.12, 0.7, 1); s.colour('#a9aeb1').box(GAUGE.land + 1.6, DECK, 9, 1.5, BOOM - DECK, 1.4, 0.6, 1);
  // Cable reel that feeds the crane, sign with its number, a spare spreader on trestles.
  const reel = k.get('metal'); reel.colour('#c9502c').bar([GAUGE.land + 1.0, 8, 4.5], [GAUGE.land + 1.35, 8, 4.5], 2.5, 20, true); reel.colour('#1b1c1f').bar([GAUGE.land + 0.95, 8, 4.5], [GAUGE.land + 1.4, 8, 4.5], 1.9, 18, true); reel.colour('#c9502c').bar([GAUGE.land + 0.9, 8, 4.5], [GAUGE.land + 1.5, 8, 4.5], 0.5, 10, true); d.get('paint').colour('#111214').bar([GAUGE.land + 1.2, 8, 6.4], [GAUGE.land + 1.2, DECK, 6.4], 0.05, 5);
  s.colour('#16202e').box(GAUGE.land + 0.86, 13.6, 0, 0.12, 2.6, 5.4); for (let i = 0; i <= number; i++) k.get('glow').colour('#ffd23a', 1.6).box(GAUGE.land + 0.95, 14.2, -1.8 + i * 1.2, 0.05, 1.4, 0.5);
  for (const x of [-56, -44, -8, 6]) for (const z of [-3.3, 3.3]) { k.get('paint').colour('#2a2c30').box(x, BOOM - 0.75, z, 1.0, 0.5, 0.5); k.get('glow').colour('#f4f0e2', 3).box(x, BOOM - 0.79, z, 0.85, 0.05, 0.4); } ladder(rails, [GAUGE.sea + 0.85, 13, 9], TOP - 13, [0, 0, 0.24], [1, 0, 0]);
}

/** What rides on the boom: trolley with its sheaves, the glazed cabin and the festoon of cables it drags along. */
function trolley(k: Kit, colour: string): void {
  const m = k.get('metal').colour('#4a4f54'); m.box(0, BOOM - 1.4, 0, 7, 0.7, 5.6, 0.8, 1).box(0, BOOM - 0.7, 0, 5.6, 0.6, 3.2); for (const x of [-2.4, 2.4]) for (const z of [-1.4, 1.4]) m.colour('#2c2e31').bar([x, BOOM - 0.4, z - 0.25], [x, BOOM - 0.4, z + 0.25], 0.55, 12, true);
  const p = k.get('paint').colour(colour), x = 3.6, z = 3.9, y = BOOM - 5; p.box(x, y, z, 3, 0.25, 2.9).box(x, y + 2.9, z, 3.2, 0.3, 3.1).bar([x, y + 3.2, z], [x - 1, BOOM - 1.2, 2.4], 0.16, 5).box(x + 1.1, y + 0.25, z, 0.7, 2.7, 2.7, 0.8, 1); k.get('glow').colour('#ffd9a8', 0.75).box(x - 0.35, y + 0.3, z, 2.15, 2.5, 2.55); for (const e of [-1.35, 0.7]) for (const o of [-1.3, 1.3]) m.colour('#1b1c1f').box(x + e, y + 0.25, z + o, 0.1, 2.7, 0.1); driver(k, x - 0.6, y + 0.9, z);
  k.get('glow').colour('#ff8a2a', 2.6).box(-3.3, BOOM - 0.6, 2.6, 0.25, 0.3, 0.25);
}
function spreader(k: Kit, loaded: boolean, seed: number): void {
  const p = k.get('paint').colour('#d9a21e'); p.box(0, 0.6, 0, 2.4, 0.5, 5.4, 0.8, 1).box(0, 0.1, 0, 0.7, 0.5, 12.1, 0.8, 1); for (const z of [-5.95, 5.95]) { p.box(0, 0.05, z, 2.5, 0.4, 0.36); for (const x of [-1.2, 1.2]) p.box(x, -0.3, z, 0.22, 0.5, 0.3); } p.colour('#c43a22').box(0, 1.3, 0, 3.2, 0.7, 2.2, 0.8, 1); for (const x of [-1.2, 1.2]) k.get('metal').colour('#2c2e31').bar([x, 2.1, -0.3], [x, 2.1, 0.3], 0.45, 12, true); for (const z of [-5.6, 5.6]) k.get('glow').colour('#40ff70', 2.2).box(0.9, 0.55, z, 0.16, 0.12, 0.16);
  if (loaded) { const box = pose(0, -2.62, 0), was = k.get('tile').matrix.clone().multiply(box); k.at(was, () => container(k, k, 12.19, lookOf(seed, false), 0, true)); }
}

export interface CraneRig { readonly live: Group; update(time: number): void }
interface Mover { readonly car: Group; readonly hook: Group; readonly ropes: Group; readonly phase: number; readonly speed: number }

export function buildCranes(yard: Yard, terrain: Terrain, mats: KitMaterials, field: LightField, halos: Halos, flash: Halos, beams: Beams): CraneRig {
  const live = new Group(), movers: Mover[] = [], rope = new CylinderGeometry(0.035, 0.035, 1, 4, 1, true).translate(0, -0.5, 0);
  [-128, -52, 24, 96].forEach((z, i) => {
    // Every leg must stand clear of the road.
    for (const x of [GAUGE.land, GAUGE.sea]) for (const dz of [-9, 9]) if (clearance(terrain, { x, z: z + dz, yaw: 0, hx: 1.4, hz: 1.8 }) < 0.75) return;
    const colour = COLOURS[i]!, r = mulberry32(808 + i); put(yard, pose(0, 0, z), (k, d) => frame(k, d, colour, i));
    flash.add(GAUGE.land - 4, 72.4, z, 3.0, '#ff2a1a', 2.2); flash.add(-82, 45.4, z, 2.4, '#ff2a1a', 2); halos.add(22, 45.2, z, 1.4, '#ff2a1a', 1.2);
    for (const x of [-56, -44, -8, 6]) for (const e of [-3.3, 3.3]) halos.add(x, BOOM - 0.9, z + e, 1.7, '#e8f0ff', 0.6); for (const x of [-50, -22, 4]) beams.add(x, BOOM - 1, z, 34, 10, '#dfe8ff', 0.4);
    lamp(field, -22, 40, z, 'led', 95, 78, 0.5); lamp(field, -50, 40, z, 'led', 70, 64, 0.5); lamp(field, 6, 40, z, 'led', 60, 64, 0.55); for (const e of [-9, 9]) lamp(field, GAUGE.land + 4, 14, z + e, '#ffe6c0', 12, 24);
    const car = new Group(), hook = new Group(), ropes = new Group(), make = (fn: (k: Kit) => void): Group => { const c = new Chunks(4000); c.at(pose(0, 0, 0), fn); return c.build(mats); };
    car.position.set(-45, 0, z); car.add(make((k) => trolley(k, '#d8d5cb')), hook, ropes); hook.add(make((k) => spreader(k, i % 4 !== 2, 500 + i * 31))); for (const x of [-1.3, 1.3]) for (const e of [-1.1, 1.1]) { const m = new Mesh(rope, mats.paint); m.position.set(x, BOOM - 1.2, e); ropes.add(m); }
    live.add(car); movers.push({ car, hook, ropes, phase: r() * 100, speed: 0.8 + r() * 0.5 });
  });
  // A spare spreader and reels of cable on the apron between two cranes; crane rails let into the quay.
  for (const x of [GAUGE.land, GAUGE.sea]) for (let z = QUAY.z + 6; z < 540; z += 40) { const k = yard.big.kit(x, z).get('metal').colour('#8f969c'); for (const e of [-0.34, 0.34]) k.box(x + e, DECK - 0.02, z + 20, 0.08, 0.07, 40); yard.big.kit(x, z).get('paint').colour('#26272a').box(x, DECK - 0.03, z + 20, 1.1, 0.055, 40); }
  put(yard, pose(-20.5, DECK, 62, 0.1), (k) => { for (const z of [-4, 4]) k.get('paint').colour('#c9a227').box(0, 0, z, 2.4, 0.7, 0.4); k.at(pose(-20.5, DECK + 0.75, 62, 0.1), () => spreader(k, false, 1)); }); for (const z of [-14, -10.5]) put(yard, pose(-21, DECK, z, 0.4), (k) => spool(k, 0, 0, 0, 1.3, 1.4, z < -12 ? '#1b1c1f' : '#a9402c'));
  return {
    live,
    update(time) {
      for (const m of movers) {
        // Out over the ship, down, up, back over the quay, down, up: one round in about a minute.
        const t = ((time * m.speed + m.phase) % 64) / 64, ease = (a: number, b: number) => { const v = Math.min(1, Math.max(0, (t - a) / (b - a))); return v * v * (3 - 2 * v); };
        const x = -22 - 32 * (ease(0.30, 0.44) - ease(0.80, 0.94)), dip = ease(0.04, 0.12) - ease(0.18, 0.28) + ease(0.48, 0.56) - ease(0.64, 0.74), low = x < -38 ? 33 : 8, y = 36.5 - (36.5 - low) * dip;
        m.car.position.x = x; m.hook.position.y = y; m.hook.position.x = Math.sin(time * 0.7 + m.phase) * 0.12 * (1 + dip); for (const r of m.ropes.children) r.scale.y = BOOM - 1.2 - (y + 2.1);
      }
    },
  };
}
