// Monster truck: the tractor-tyre chassis of "Game Ready Monster Truck Chassis" with the shaped
// pickup shell of "Monster Truck", repainted, on a tube cage with a blower and zoomie pipes.
import path from 'node:path';
import { appendPrim, frame, KIND as P, look, readSource, smoothNormals, Soup } from './build-cars-mesh.mjs';
import { box, cylinder, tube } from './build-cars-parts.mjs';

const has = (s, ...w) => w.some((x) => s.includes(x));
const BODY_SCALE = 0.8, BODY_BOTTOM = 2.0;

/**
 * Weights each axle vertex between the frame (0) and the axle (1): parts with both ends on the
 * axle ride on it, links and shocks stretch from their frame end to their axle end.
 */
export function axleWeights(soup, hubY, zAxle) {
  // Connected parts, by shared positions.
  const key = (i) => `${Math.round(soup.pos[i * 3] * 1e4)},${Math.round(soup.pos[i * 3 + 1] * 1e4)},${Math.round(soup.pos[i * 3 + 2] * 1e4)}`;
  const parent = new Int32Array(soup.count).map((_, i) => i), find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const byPos = new Map();
  for (let i = 0; i < soup.count; i++) { const k = key(i); if (byPos.has(k)) join(i, byPos.get(k)); else byPos.set(k, i); }
  for (let t = 0; t < soup.idx.length; t += 3) { join(soup.idx[t], soup.idx[t + 1]); join(soup.idx[t], soup.idx[t + 2]); }
  const groups = new Map();
  for (let i = 0; i < soup.count; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  const P3 = (i) => [soup.pos[i * 3], soup.pos[i * 3 + 1], soup.pos[i * 3 + 2]];
  const onAxle = (p) => Math.abs(p[1] - hubY) < 0.32 && Math.abs(p[2] - zAxle) < 0.34;
  for (const list of groups.values()) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of list) { const p = P3(i); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
    let axis = 0; for (let k = 1; k < 3; k++) if (hi[k] - lo[k] > hi[axis] - lo[axis]) axis = k;
    let a = list[0], b = list[0];
    for (const i of list) { if (soup.pos[i * 3 + axis] < soup.pos[a * 3 + axis]) a = i; if (soup.pos[i * 3 + axis] > soup.pos[b * 3 + axis]) b = i; }
    const na = onAxle(P3(a)), nb = onAxle(P3(b)), len = soup.pos[b * 3 + axis] - soup.pos[a * 3 + axis] || 1;
    for (const i of list) {
      const t = (soup.pos[i * 3 + axis] - soup.pos[a * 3 + axis]) / len;
      soup.w[i] = na && nb ? 1 : na ? 1 - t : nb ? t : 0;
    }
  }
  return soup;
}

/** Keeps the rim (inside `share` of the radius) and the tyre apart from one wheel mesh. */
function splitWheel(it, local, lk, textures, rim, tyre, opts) {
  const all = appendPrim(new Soup(), it, local, lk, textures, opts), b = all.bounds(), R = (b.hi[1] - b.lo[1]) / 2;
  const r = (i) => Math.hypot(all.pos[i * 3 + 1], all.pos[i * 3 + 2]);
  const inner = (a, bb, c) => (r(a) + r(bb) + r(c)) / 3 < R * 0.56;
  rim.append(all.filter(inner)); tyre.append(all.filter((a, bb, c) => !inner(a, bb, c)));
}

export const monster = {
  id: 'monster', file: '112.glb', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR',
  credit: 'Game Ready Monster Truck Chassis by Jorma Rysky and Monster Truck by metallic_roughness, CC BY 4.0', defines: ['FLAMES'], disc: false,
  lods: [56000, 17500, 4800], shellMid: 0.6, aoReach: 0.9, wheelTris: 6000, rim2: 220, tyre2: 400, atlasScale: 1, exactRadius: true,
  role(it) {
    const n = it.name;
    if (has(n, '001', 'MudTire')) return 'skip'; // the second, red set and the spare tyres
    if (has(n, 'MonsterTire')) return 'tyre';
    if (has(n, 'Axle')) return 'axle';
    return 'body';
  },
  look(it) {
    if (has(it.name, 'MonsterTire')) return look(P.part, [1, 1, 1], 0.85, 0, { texWeight: 1 });
    if (has(it.name, 'Axle')) return look(P.part, [1, 1, 1], 0.45, 0.8, { texWeight: 1 });
    return look(P.part, [1, 1, 1], 0.45, 0.4, { texWeight: 0.7 });
  },
  splitWheel,
  custom(it, ctx) {
    if (it.role !== 'axle') return false;
    const front = has(it.name, 'Front'), key = front ? 'axleF0' : 'axleR0';
    ctx.parts ??= {}; ctx.parts[key] ??= new Soup();
    appendPrim(ctx.parts[key], it, ctx.xf, monster.look(it), ctx.textures, { ratio: 0.62 });
    return true;
  },
  async extra(ctx) {
    const { shape, wheel, parts } = ctx;
    axleWeights(parts.axleF0, wheel.F.R, -shape.frontAxle); axleWeights(parts.axleR0, wheel.R.R, shape.rearAxle);
    ctx.axles = [parts.axleF0, parts.axleR0];
    await addShell(ctx);
    addCage(ctx);
    addTailgate(ctx);
  },
};

/** Cab glass on the one-piece shell: side windows, windscreen and back light, found by place and facing. */
function isWindow([, , z], n, y) {
  if (y < 0.8 || y > 1.07) return false;
  if (Math.abs(n[0]) > 0.55 && z > -0.8 && z < 0.86) return true;
  if (z > -1.4 && z < -0.78 && n[2] < -0.3 && n[1] > 0.15) return true;
  return z > 0.8 && z < 1.15 && n[2] > 0.35;
}

/** The pickup shell, scaled to sit high over the tyres; decals and the toy chassis are left behind. */
async function addShell(ctx) {
  const { items } = await readSource(path.join(ctx.srcDir, 'glb', '228.glb'));
  const shell = items.find((it) => it.name === 'Object_26');
  const s = BODY_SCALE, archMid = (-2.34 + 2.08) / 2;
  const xf = frame([-1, 0, 0], [0, 1, 0], s, [0, BODY_BOTTOM - shell.lo[1] * s, -archMid * s]);
  const PAINT = look(P.paint, [1, 1, 1], 0.28, 0.6), LOWER = look(P.accent, [1, 1, 1], 0.3, 0.4);
  const GLASS = look(P.part, [0.004, 0.005, 0.006], 0.04, 0.2);
  const b = { lo: xf.point(shell.lo), hi: xf.point(shell.hi) }, yLo = Math.min(b.lo[1], b.hi[1]);
  const triLook = (c, n) => {
    // Cab glass: the inset band between the belt line and the roof.
    const y = c[1] - yLo;
    if (isWindow(c, n, y)) return GLASS;
    return y < 0.16 ? LOWER : PAINT;
  };
  const skin = appendPrim(new Soup(), shell, xf, PAINT, ctx.textures, { ratio: 0.82, triLook });
  smoothNormals(skin, 38); ctx.body.append(skin); // the source shades every facet flat
  for (const it of items) {
    if (it.name === 'Object_70') appendPrim(ctx.body, it, xf, look(P.part, [0.02, 0.02, 0.022], 0.5, 0.2), null, {});
    if (it.name === 'Object_72' || it.name === 'Object_74') appendPrim(ctx.body, it, xf, look(P.head, [0.9, 0.85, 0.6], 0.1, 0), null, {});
  }
  ctx.shellBounds = { lo: [Math.min(b.lo[0], b.hi[0]), yLo, Math.min(b.lo[2], b.hi[2])], hi: [Math.max(b.lo[0], b.hi[0]), Math.max(b.lo[1], b.hi[1]), Math.max(b.lo[2], b.hi[2])] };
}

/** Body mounts, bumpers, a supercharger through the bonnet and zoomie pipes. */
function addCage(ctx) {
  const { body, shellBounds: sb } = ctx;
  const TUBE = look(P.part, [0.03, 0.03, 0.032], 0.35, 0.8), CHROME = look(P.part, [0.9, 0.9, 0.92], 0.07, 1), ALLOY = look(P.part, [0.55, 0.56, 0.58], 0.25, 1);
  // Tube bumpers front and back, bolted to the ends of the frame rails.
  for (const sg of [-1, 1]) {
    const z = sg > 0 ? sb.hi[2] + 0.1 : sb.lo[2] - 0.08, zz = sg * 2.5, yb = 1.74;
    tube(body, [[-0.98, yb + 0.05, zz], [-0.95, yb, z], [0.95, yb, z], [0.98, yb + 0.05, zz]], 0.055, TUBE, { seg: 12 });
    for (const x of [-0.45, 0.45]) cylinder(body, [x, yb, z * 0.99], [x, 1.84, sg * 2.5], 0.045, TUBE, { seg: 10 });
  }
  // Supercharger on the bonnet: case, pulley face and scoop.
  const hood = ctx.recipe.hoodTop ?? sb.lo[1] + 0.85, zc = -1.55;
  box(body, [0, hood + 0.1, zc], [0.24, 0.12, 0.32], ALLOY);
  box(body, [0, hood + 0.25, zc], [0.19, 0.035, 0.26], CHROME);
  box(body, [0, hood + 0.4, zc + 0.03], [0.2, 0.12, 0.19], look(P.accent, [1, 1, 1], 0.3, 0.3));
  box(body, [0, hood + 0.4, zc - 0.165], [0.17, 0.09, 0.008], look(P.part, [0.01, 0.01, 0.01], 0.6, 0));
  for (let k = -2; k <= 2; k++) box(body, [k * 0.065, hood + 0.4, zc - 0.17], [0.006, 0.085, 0.004], CHROME);
  // Zoomie pipes: four a side, kicking up and back.
  for (const sg of [-1, 1]) for (let k = 0; k < 4; k++) {
    const z = zc - 0.24 + k * 0.16, a = [sg * 0.24, hood + 0.06, z], b = [sg * 0.42, hood + 0.1, z + 0.02], c = [sg * 0.5, hood + 0.32, z + 0.16];
    tube(body, [a, b, c], 0.035, CHROME, { seg: 12, caps: false });
    tube(body, [c, [c[0], c[1] + 0.001, c[2] + 0.001]], [0.035, 0.026], look(P.part, [0.02, 0.02, 0.02], 0.8, 0), { seg: 12, caps: true });
  }
}

/** Louvres, a chrome frame and three round lamps a side, laid on the sloping tail that was a bare sheet. */
function addTailgate({ body }) {
  const DARK = look(P.part, [0.010, 0.010, 0.011], 0.6, 0), SLAT = look(P.part, [0.035, 0.035, 0.037], 0.35, 0.7), CHROME = look(P.part, [0.9, 0.9, 0.92], 0.09, 1);
  const LAMP = look(P.tail, [0.55, 0.02, 0.015], 0.12, 0), slope = 0.196;
  const at = (y, out = 0) => 2.507 - (y - 2.25) * slope + out;
  const lay = (x, y, hw, hh, d, out, L) => box(body, [x, y, at(y, out)], [hw, hh, d], L, { pitch: -Math.atan(slope) });
  lay(0, 2.47, 0.52, 0.17, 0.008, 0.004, DARK);
  for (let k = -3; k <= 3; k++) lay(0, 2.47 + k * 0.045, 0.505, 0.008, 0.012, 0.018, SLAT);
  for (const y of [2.295, 2.645]) lay(0, y, 0.54, 0.010, 0.012, 0.012, CHROME);
  for (const x of [-0.53, 0.53]) lay(x, 2.47, 0.010, 0.185, 0.012, 0.012, CHROME);
  box(body, [0, 2.165, 2.556], [0.90, 0.022, 0.010], CHROME);
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) {
    const x = sg * 0.72, y = 2.34 + k * 0.13, z = at(y);
    const tip = (d) => [x, y + d * slope, z + d];
    cylinder(body, tip(-0.01), tip(0.030), 0.056, CHROME, { seg: 24 });
    cylinder(body, tip(0.0), tip(0.040), 0.045, LAMP, { seg: 24 });
  }
}
