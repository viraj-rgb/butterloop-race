import { type Matrix4 } from 'three';
import { DIVIDER_HALF, LANE_OFFSET } from '../../core/drag.ts';
import { mulberry32 } from '../../core/math.ts';
import type { Track } from '../../core/track.ts';
import type { LightField } from '../light-field.ts';
import { type Halos, lamp } from './docks-lights.ts';
import { type Atlas, at, type Chunks, printed, type V3 } from './ring-kit.ts';
import { type ParkedKind, parkedCar } from './strip-cars.ts';
import { person, type Pose, VESTS } from './strip-crew.ts';
import { DECK, NET, WALL } from './strip-plan.ts';

/** Everything between the walls and right beside them: centre wall, start line crew, queueing cars, the net at the far end. */

const NOSE = 2, TAIL = 640, PIECE = 4;

/** The low concrete wall between the lanes, in cast lengths with painted ends and small lamps on top. */
export function buildDivider(chunks: Chunks, atlas: Atlas, lamps: LightField, halos: Halos): void {
  const h = DIVIDER_HALF, shape: readonly V3[] = [[h, 0, 0.55], [h * 0.94, 0.10, 0.75], [h * 0.52, 0.34, 0.95], [h * 0.40, 0.80, 1]];
  for (let s = NOSE; s < TAIL; s += PIECE) {
    const z0 = -s - 0.03, z1 = -(s + PIECE) + 0.03, k = chunks.kit(0, z0), c = k.get('concrete'), old = Math.round((s - NOSE) / PIECE);
    c.colour(old % 7 === 3 ? '#a9a498' : '#c6c1b5');
    for (let j = 0; j + 1 < shape.length; j++) { const [xa, ya, la] = shape[j]!, [xb, yb, lb] = shape[j + 1]!; c.quad([xa, DECK + ya, z0], [xa, DECK + ya, z1], [xb, DECK + yb, z1], [xb, DECK + yb, z0], la, lb); c.quad([-xa, DECK + ya, z1], [-xa, DECK + ya, z0], [-xb, DECK + yb, z0], [-xb, DECK + yb, z1], la, lb); }
    const t = shape[3]!; c.quad([-t[0], DECK + 0.8, z0], [t[0], DECK + 0.8, z0], [t[0], DECK + 0.8, z1], [-t[0], DECK + 0.8, z1]);
    // Orange over white up to the sixty foot mark, tyre scrapes further on, a reflector on every length.
    const p = k.get('paint'); if (s < 20) for (const e of [-1, 1]) for (let q = 0; q < 2; q++) { p.colour(q ? '#ece9e2' : '#e4581a'); const a = z0 - q * 2, b = a - 2 + 0.03, x0 = e * (h * 0.52 + 0.004), x1 = e * (h * 0.40 + 0.004); if (e > 0) p.quad([x0, DECK + 0.36, a], [x0, DECK + 0.36, b], [x1, DECK + 0.78, b], [x1, DECK + 0.78, a]); else p.quad([x0, DECK + 0.36, b], [x0, DECK + 0.36, a], [x1, DECK + 0.78, a], [x1, DECK + 0.78, b]); }
    for (const e of [-1, 1]) k.get('glow').colour('#ffb53c', 0.7).box(e * h * 0.46, DECK + 0.58, z0 - 2, 0.03, 0.05, 0.12);
    if (old % 5 === 4) { p.colour('#1a1c21').box(0, DECK + 0.8, z0 - 2, 0.12, 0.09, 0.26); k.get('glow').colour('#ffd9a0', 3.4).box(0, DECK + 0.89, z0 - 2, 0.09, 0.07, 0.2); halos.add(0, DECK + 0.95, z0 - 2, 0.75, '#ffc98a', 0.5); lamp(lamps, 0, DECK + 1.25, z0 - 2, '#ffc98a', 1.3, 6); }
  }
  // The nose: a stack of painted tyres and a striped board in front of the first length.
  const k = chunks.kit(0, -NOSE), p = k.get('paint'); for (let q = 0; q < 3; q++) p.colour(q % 2 ? '#ece9e2' : '#e4581a').cylinder(0, DECK + q * 0.25, -NOSE + 0.34, 0.31, 0.31, 0.24, 14);
  p.colour('#16181d').box(0, DECK + 0.76, -NOSE + 0.34, 0.6, 0.62, 0.06); const b = chunks.sign(0, -NOSE); printed(b, atlas.cell('marks', 14), 0, DECK + 1.07, -NOSE + 0.38, 0.56, 0.56);
}

const COLOURS = ['#b3260f', '#e9e7e1', '#24486f', '#d79a34', '#1b1c20', '#5a2a7a', '#2f6148', '#c65a11', '#8f98a0', '#7c1a0c'] as const;
export const parkedColour = (r: number): string => COLOURS[Math.floor(r * COLOURS.length) % COLOURS.length]!;

/** People, cones, hoses and the queue behind the arch. */
export function buildStartArea(chunks: Chunks, people: Matrix4[], lamps: LightField, halos: Halos): void {
  const k = chunks.kit(0, 1), p = k.get('paint'), m = k.get('metal');
  // Beam boxes on tripods at both ends of each beam, and the cable that joins them.
  for (const e of [-1, 1]) for (const x of [e * (DIVIDER_HALF + 0.05), e * (WALL - 0.02)]) for (const z of [0, 0.18]) { p.colour('#f2b632').box(x, DECK + 0.06, z, 0.16, 0.15, 0.11); k.get('glow').colour('#ff3a1e', 2.4).box(x - Math.sign(x) * (Math.abs(x) > 2 ? 0.085 : -0.085), DECK + 0.115, z, 0.012, 0.03, 0.03); }
  // The starter and his button behind the first wall length; the water crew by the box; photographers along the walls.
  let n = 0; const stand = (x: number, z: number, yaw: number, pose: Pose, vest: string): void => person(chunks, x, DECK, z, yaw, pose, vest, n++);
  stand(0.05, 3.0, 3.0, 'point', VESTS.crew); p.colour('#1a1c21').box(0.0, DECK, 2.35, 0.36, 1.0, 0.28); k.get('glow').colour('#1cff62', 2).box(0, DECK + 1.0, 2.35, 0.1, 0.03, 0.1);
  for (const e of [-1, 1]) {
    stand(e * 7.75, 13.6, -e * 1.9, 'hose', VESTS.blue); stand(e * 8.5, 5.4, -e * 1.25, 'arms', VESTS.crew); stand(e * 8.45, -5.4, -e * 0.75, 'camera', VESTS.press); stand(e * 8.5, -7.2, -e * 0.7, e > 0 ? 'crouch' : 'camera', VESTS.press); stand(e * 1.35, 18.5, e * 0.5 + Math.PI, 'stand', VESTS.safety);
    // A water tank on a trolley and the hose to the box.
    p.colour('#24648f').box(e * 8.4, DECK + 0.34, 12.6, 0.95, 0.92, 1.35).colour('#1a1c21').box(e * 8.4, DECK + 0.22, 12.6, 1.0, 0.12, 1.5); for (const dz of [-0.5, 0.5]) for (const dx of [-0.42, 0.42]) p.colour('#121316').cylinder(e * 8.4 + dx, DECK, 12.6 + dz, 0.13, 0.13, 0.22, 8);
    p.colour('#2f9a4a'); const hose: V3[] = [[e * 7.9, DECK + 0.5, 12.6], [e * 7.7, DECK + 0.05, 12.1], [e * 7.3, DECK + 0.03, 12.9], [e * 6.9, DECK + 0.03, 12.2]]; for (let i = 0; i + 1 < hose.length; i++) p.bar(hose[i]!, hose[i + 1]!, 0.028, 5);
    for (let i = 0; i < 5; i++) cone(p, e * 7.7, 20 + i * 4.4); m.colour('#c9ced3').box(e * 8.6, DECK, 8.9, 0.5, 0.82, 0.8); p.colour('#b3260f').box(e * 8.6, DECK + 0.82, 8.9, 0.54, 0.06, 0.84); // tool chest
  }
  for (const [x, z, pose] of [[-2.5, 27, 'arms'], [2.7, 28, 'point'], [0.4, 34, 'stand'], [-0.6, 41, 'stand']] as const) stand(x, z, 0.2, pose, VESTS.safety);
  queue(chunks, people);
  lamp(lamps, 0, DECK + 5.4, 44, 'led', 16, 26); halos.add(0, DECK + 6.6, 43, 2.2, '#ffe6b0', 0.25);
}

function cone(p: ReturnType<ReturnType<Chunks['kit']>['get']>, x: number, z: number): void { p.colour('#ff6a12').cylinder(x, DECK, z, 0.16, 0.03, 0.66, 10).colour('#f1efe8').cylinder(x, DECK + 0.32, z, 0.105, 0.082, 0.13, 10).colour('#1b1c20').box(x, DECK, z, 0.4, 0.035, 0.4); }

/** Two rows of cars waiting their turn behind the arch. */
function queue(chunks: Chunks, people: Matrix4[]): void {
  const rnd = mulberry32(77), kinds: readonly ParkedKind[] = ['coupe', 'fastback', 'rail', 'pickup', 'fastback', 'coupe', 'coupe', 'rail', 'fastback', 'pickup', 'coupe', 'fastback'];
  kinds.forEach((kind, i) => {
    const e = i % 2 ? 1 : -1, z = 52 + Math.floor(i / 2) * 10.5 + (rnd() - 0.5) * 1.4, x = e * (LANE_OFFSET + (rnd() - 0.5) * 0.5), k = chunks.kit(x, z);
    k.at(at(x, DECK, z, (rnd() - 0.5) * 0.05), () => parkedCar(k, kind, parkedColour(rnd()), rnd() < 0.2));
    if (rnd() < 0.8) people.push(at(x - e * 1.9, DECK, z + (rnd() - 0.5) * 2, rnd() * 6.28)); if (rnd() < 0.4) people.push(at(x + e * 1.8, DECK, z + 1.2, rnd() * 6.28));
  });
}

/** The catch net on its two masts, sand bags, and the tyre wall behind it. */
export function buildNet(chunks: Chunks, track: Track): void {
  const c = track.pointAt(NET, 0), yaw = Math.atan2(-c.tx, -c.tz), k = chunks.kit(c.x, c.z);
  k.at(at(c.x, DECK, c.z, yaw), () => {
    const m = k.get('metal').colour('#9aa1a8'), p = k.get('paint'), half = WALL + 1.2;
    for (const e of [-1, 1]) { m.bar([e * half, -0.4, 0], [e * half, 6.2, 0], 0.16, 8).bar([e * half, 6.0, 0], [e * half, 0, -5], 0.06, 5).bar([e * half, 3.4, 0], [e * half, 0, -3], 0.05, 5); k.get('glow').colour('#ff2a12', 4).box(e * half, 6.25, 0, 0.22, 0.2, 0.22); }
    p.colour('#e4581a').bar([-half, 5.6, 0], [half, 5.6, 0], 0.06, 5).bar([-half, 0.4, 0], [half, 0.4, 0], 0.06, 5).colour('#d8d3c6');
    const n = 26; for (let i = 0; i <= n; i++) { const x = -half + (2 * half * i) / n, belly = 0.9 * Math.cos((x / half) * 1.4); p.bar([x, 0.4, 0], [x, 3, -belly], 0.022, 3).bar([x, 3, -belly], [x, 5.6, 0], 0.022, 3); }
    for (let j = 1; j < 8; j++) { const y = 0.4 + j * 0.65, deep = Math.sin((j / 8) * Math.PI) * 0.9; for (let i = 0; i < 12; i++) { const x0 = -half + (2 * half * i) / 12, x1 = -half + (2 * half * (i + 1)) / 12; p.bar([x0, y, -deep * Math.cos((x0 / half) * 1.4)], [x1, y, -deep * Math.cos((x1 / half) * 1.4)], 0.022, 3); } }
    for (let i = 0; i < 13; i++) for (let q = 0; q < 3; q++) p.colour((i + q) % 4 === 0 ? '#ece9e2' : '#15171a').cylinder(-8.4 + i * 1.4, q * 0.3, -9 + (i % 2) * 0.35, 0.62, 0.62, 0.29, 12);
    for (let i = 0; i < 9; i++) p.colour('#a08a62').box(-8 + i * 2, 0, -6.6, 1.7, 0.42, 0.7, 0.7, 1);
  });
}
