// Shared steps for tools/build-cars.mjs: place the source, split wheels, subdivide, texture, bake occlusion, write detail levels.
import fs from 'node:fs';
import path from 'node:path';
import { CAR_SHAPES } from '../src/core/car-shapes.ts';
import { bakeAO, Bvh } from './build-cars-ao.mjs';
import { buildAtlas, Textures } from './build-cars-atlas.mjs';
import { appendPrim, frame, KIND, Out, readSource, simplify, Soup, subdivideTo } from './build-cars-mesh.mjs';
import { paintLivery } from './build-cars-livery.mjs';
import { lathe } from './build-cars-parts.mjs';

export const OUT = path.join(import.meta.dirname, '..', 'public', 'assets', 'cars');

/** Tyres found by the recipe, grouped into four wheels in the rotated, unscaled frame. */
function findWheels(items, rot) {
  const tyres = items.filter((it) => it.role === 'tyre');
  if (tyres.length < 4) throw new Error(`expected four tyres, found ${tyres.length}`);
  const c = tyres.map((t) => rot(t.centre)), mx = c.reduce((s, p) => s + p[0], 0) / c.length, mz = c.reduce((s, p) => s + p[2], 0) / c.length;
  const groups = { FL: [], FR: [], RL: [], RR: [] };
  tyres.forEach((t, i) => { const k = (c[i][2] < mz ? 'F' : 'R') + (c[i][0] < mx ? 'L' : 'R'); groups[k].push(t); t.wheel = k; });
  const centre = (k) => { const g = groups[k]; const lo = [0, 1, 2].map((a) => Math.min(...g.map((t) => Math.min(rot(t.lo)[a], rot(t.hi)[a])))), hi = [0, 1, 2].map((a) => Math.max(...g.map((t) => Math.max(rot(t.lo)[a], rot(t.hi)[a])))); return { lo, hi, c: lo.map((v, a) => (v + hi[a]) / 2) }; };
  return Object.fromEntries(Object.keys(groups).map((k) => [k, centre(k)]));
}

/** Assigns non-tyre wheel parts to the nearest wheel. */
function nearestWheel(it, wheels, rot) {
  const p = rot(it.centre); let best = null, d = Infinity;
  for (const [k, w] of Object.entries(wheels)) { const e = Math.hypot(p[0] - w.c[0], p[1] - w.c[1], p[2] - w.c[2]); if (e < d) { d = e; best = k; } }
  return best;
}

/** Brake disc stand-in for the AO of the wheel; not exported. */
function discProxy(r, x) { return lathe(new Soup(), [[0.02, x - 0.01], [r, x - 0.01], [r, x + 0.01], [0.02, x + 0.01]], { kind: 0, c: [0.3, 0.3, 0.3], r: 0.4, m: 1 }, 24); }

export async function buildCar(recipe, srcDir) {
  const shape = CAR_SHAPES[recipe.id], t0 = Date.now();
  if (!recipe.file) return modelled(recipe, shape, srcDir, t0);
  const src = await readSource(path.join(srcDir, recipe.dir ? `../${recipe.dir}` : 'glb', recipe.file));
  if (recipe.prepare) src.items = recipe.prepare(src.items);
  for (const it of src.items) it.role = recipe.role(it);
  const rot0 = frame(recipe.forward, recipe.up, 1, [0, 0, 0]).rot;
  const wheels = findWheels(src.items, rot0);
  const fz = (wheels.FL.c[2] + wheels.FR.c[2]) / 2, rz = (wheels.RL.c[2] + wheels.RR.c[2]) / 2;
  const s = recipe.scale ?? (shape.frontAxle + shape.rearAxle) / (rz - fz);
  const ground = Math.min(...Object.values(wheels).map((w) => w.lo[1]));
  const cx = (wheels.FL.c[0] + wheels.FR.c[0] + wheels.RL.c[0] + wheels.RR.c[0]) / 4, cz = (fz + rz) / 2;
  const xf = frame(recipe.forward, recipe.up, s, [-cx * s, -ground * s, -cz * s]);
  const game = (k) => ({ c: wheels[k].c.map((v, a) => v * s - [cx, ground, cz][a] * s), size: wheels[k].hi.map((v, a) => (v - wheels[k].lo[a]) * s) });
  const W = Object.fromEntries(['FL', 'FR', 'RL', 'RR'].map((k) => [k, game(k)]));
  for (const it of src.items) if (it.role === 'rim' || it.role === 'wheelpart') it.wheel = nearestWheel(it, wheels, rot0);

  const textures = new Textures(); if (recipe.sampleTex) await textures.predecode(new Set(src.items.map((it) => it.material?.getBaseColorTexture()).filter(Boolean)));
  const body = new Soup(), glass = new Soup(), soups = { rimF: new Soup(), tyreF: new Soup(), rimR: new Soup(), tyreR: new Soup() };
  const ctx = { recipe, shape, xf, W, body, glass, soups, textures, s, srcDir, extra: {} };
  for (const it of src.items) {
    if (it.role === 'skip') continue;
    if (recipe.custom?.(it, ctx)) continue;
    const lk = recipe.look(it, ctx), opts = { keep: recipe.keep?.(it) ?? undefined, ratio: recipe.ratio?.(it), triLook: recipe.triLook ? (p, n, L, rgb) => recipe.triLook(p, n, L, it, ctx, rgb) : undefined };
    if (it.role === 'body') appendPrim(body, it, xf, lk, textures, opts);
    else if (it.role === 'glass') appendPrim(glass, it, xf, { ...lk, tex: false }, textures, { ratio: opts.ratio });
    else if (it.wheel === recipe.wheelFront || it.wheel === recipe.wheelRear) {
      const front = it.wheel === recipe.wheelFront, hub = W[it.wheel].c;
      const local = { ...xf, point: (p) => { const q = xf.point(p); return [q[0] - hub[0], q[1] - hub[1], q[2] - hub[2]]; } };
      const tyreLike = it.role === 'tyre';
      const target = front ? (tyreLike ? soups.tyreF : soups.rimF) : (tyreLike ? soups.tyreR : soups.rimR);
      if (recipe.splitWheel && tyreLike) recipe.splitWheel(it, local, lk, textures, front ? soups.rimF : soups.rimR, target, opts);
      else appendPrim(target, it, local, lk, textures, opts);
    }
  }
  return finish(ctx, t0);
}

/** A car without a source file: its recipe makes the wheels, then everything else in `extra`. */
function modelled(recipe, shape, srcDir, t0) {
  const at = (x, y, z, w) => ({ c: [x, y, z], size: [w, y * 2, y * 2] }), soups = { rimF: new Soup(), tyreF: new Soup(), rimR: new Soup(), tyreR: new Soup() };
  const W = Object.fromEntries([['F', shape.trackFront, shape.radiusFront, -shape.frontAxle, shape.tyreFront], ['R', shape.trackRear, shape.radiusRear, shape.rearAxle, shape.tyreRear]].flatMap(([k, x, r, z, w]) => [[`${k}L`, at(-x, r, z, w)], [`${k}R`, at(x, r, z, w)]]));
  const ctx = { recipe, shape, xf: null, W, body: new Soup(), glass: new Soup(), soups, textures: new Textures(), s: 1, srcDir, extra: {} };
  recipe.model(ctx); return finish(ctx, t0);
}

/** Radius where the rim ends and rubber begins. */
const bead = (rim) => { if (!rim.tris) return 0; const b = rim.bounds(); return Math.max(b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2; };

const isPainted = (body) => (i) => body.kind(i) === KIND.paint || body.kind(i) === KIND.accent;

/**
 * Drops the lining of a moulded shell: a copy of the outer face turned inwards at the same place, which would poke
 * through the outer one once both are simplified. The materials draw both sides, so nothing goes missing.
 */
function outerSkin(body) {
  const painted = isPainted(body), { lo, hi } = body.filter((a) => painted(a)).bounds(), floor = lo[1] + (hi[1] - lo[1]) * 0.2;
  return body.filter((...tri) => {
    if (!painted(tri[0])) return true;
    const sum = (list, k) => tri.reduce((t, i) => t + list[i * 3 + k], 0), p = [0, 1, 2].map((k) => sum(body.pos, k) / 3);
    const middle = [0, floor, Math.max(lo[2] + 0.6, Math.min(hi[2] - 0.6, p[2]))];
    return [0, 1, 2].reduce((t, k) => t + sum(body.nor, k) * (p[k] - middle[k]), 0) >= 0;
  });
}

/** The middle level of a car whose busy chassis would eat the budget: the painted shell keeps a share of its own. */
function middle(body, budget, share) {
  const painted = isPainted(body);
  const shell = simplify(body.filter((a) => painted(a)), Math.round(budget * share), { error: 0.02, sloppy: false });
  return shell.append(simplify(body.filter((a) => !painted(a)), budget - shell.tris, { error: 0.05 }));
}

/** Subdivision, atlas, occlusion and detail levels, shared by every car. */
export async function finish(ctx, t0 = Date.now()) {
  const { recipe, shape, W, glass, soups, textures } = ctx;
  // Wheels: scale to the exact radius, sit the tyre on the ground, mirror the right wheel into the +x convention.
  const wheel = {};
  for (const end of ['F', 'R']) {
    const tyre = soups[`tyre${end}`], rim = soups[`rim${end}`];
    if (!tyre.tris) continue;
    const b = tyre.bounds(), R = Math.max(b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2, width = b.hi[0] - b.lo[0];
    const wantR = end === 'F' ? shape.radiusFront : shape.radiusRear, wantW = end === 'F' ? shape.tyreFront : shape.tyreRear;
    const k = recipe.exactRadius === false ? 1 : wantR / R, kx = recipe.fitWidth ? wantW / width : k;
    const mid = (b.hi[0] + b.lo[0]) / 2;
    for (const sp of [tyre, rim]) sp.transform((p) => [(p[0] - mid) * kx, p[1] * k, p[2] * k], (n) => [n[0] / kx, n[1] / k, n[2] / k]);
    wheel[end] = { R: R * k, width: width * kx };
  }
  wheel.R ??= wheel.F; ctx.wheel = wheel;
  // Added parts may depend on the final wheel size.
  await recipe.extra?.(ctx);
  for (const sp of [ctx.body, ...Object.values(soups)]) sp.rewind();
  const sameWheel = !soups.tyreR.tris || (Math.abs(wheel.F.R - wheel.R.R) < 0.004 && Math.abs(wheel.F.width - wheel.R.width) < 0.004 && soups.tyreR.tris === soups.tyreF.tris);
  if (sameWheel) { soups.tyreR = new Soup(); soups.rimR = new Soup(); wheel.R = wheel.F; }

  // Detail for the occlusion bake, within the budget.
  const lods = recipe.lods ?? [56000, 15000, 4200];
  let body0 = ctx.body.tris > lods[0] ? simplify(ctx.body, lods[0], { error: 0.01 }) : subdivideTo(ctx.body, lods[0] * 0.97, recipe.curve ?? 0);
  // Rounding a flat underside makes it sag: keep it off the road.
  if (recipe.clearance) body0.transform(([x, y, z]) => [x, Math.max(y, recipe.clearance), z]);
  const glass0 = glass.tris > 6000 ? simplify(glass, 6000) : recipe.curve ? subdivideTo(glass, 2600, recipe.curve) : glass;
  const wheelSoups = Object.entries(soups).filter(([, sp]) => sp.tris).map(([k, sp]) => { const r = subdivideTo(sp, Math.max(sp.tris, recipe.wheelTris ?? 3200), recipe.wheelCurve ?? 0); soups[k] = r; return r; });
  const atlas = await buildAtlas(textures, [body0, ...wheelSoups, ...(ctx.axles ?? [])], { maxScale: recipe.atlasScale ?? 1 });

  // Occlusion: the shell sees itself, the wheels, the axles and the ground.
  const placed = [];
  for (const k of Object.keys(W)) {
    const front = k[0] === 'F', tyre = (front || sameWheel ? soups.tyreF : soups.tyreR).clone(), side = k[1] === 'R' ? 1 : -1;
    const hubY = front ? wheel.F.R : wheel.R.R, x = side * (front ? shape.trackFront : shape.trackRear), z = front ? -shape.frontAxle : shape.rearAxle;
    tyre.transform((p) => [x + side * p[0], hubY + p[1], z + p[2]]); placed.push(tyre);
  }
  const reach = recipe.aoReach ?? 0.45;
  bakeAO(body0, new Bvh([body0, ...placed, ...(ctx.axles ?? [])]), { reach, rays: recipe.aoRays ?? 40, ground: 0, colourShare: recipe.aoColour ?? 0.5 });
  for (const ax of ctx.axles ?? []) bakeAO(ax, new Bvh([body0, ...placed, ...ctx.axles]), { reach, rays: 32, ground: 0, colourShare: 0.5 });
  for (const end of ['F', 'R']) {
    const rim = soups[`rim${end}`], tyre = soups[`tyre${end}`]; if (!tyre.tris) continue;
    const disc = discProxy(wheel[end].R * 0.5, -wheel[end].width * 0.15), bvh = new Bvh([rim, tyre, disc]);
    for (const sp of [rim, tyre]) bakeAO(sp, bvh, { reach: wheel[end].R * 0.5, rays: 32, ground: null, colourShare: 0.6 });
  }

  const out = new Out({ colourBits: recipe.colourBits }); if (atlas) out.setAtlas(atlas.webp);
  const livery = recipe.livery ? await paintLivery(recipe.livery, shape) : null; if (livery) out.setLivery(livery.webp);
  const whole = recipe.shellMid ? outerSkin(body0) : body0;
  const far = whole.filter((a, b, c) => ![a, b, c].some((i) => whole.kind(i) === KIND.interior) && !(recipe.dropFar?.(whole, a) ?? false));
  out.add('body0', body0); out.add('body1', recipe.shellMid ? middle(whole, lods[1], recipe.shellMid) : simplify(body0, lods[1], { error: 0.05 })); if (ctx.farBody) { ctx.farBody.rewind(); bakeAO(ctx.farBody, new Bvh([ctx.farBody, ...placed]), { reach, rays: 48, ground: 0, colourShare: recipe.aoColour ?? 0.5 }); }
  out.add('body2', ctx.farBody ? ctx.farBody : recipe.shellMid ? middle(far, lods[2], 0.4) : simplify(far, lods[2], { error: 0.2, prune: true }));
  if (glass0.tris) { out.add('glass0', glass0); if (glass0.tris > 1200) out.add('glass1', simplify(glass0, 900, { error: 0.1 })); }
  for (const [pre, end] of [['', 'F'], ['r', 'R']]) {
    const rim = soups[`rim${end}`], tyre = soups[`tyre${end}`]; if (!tyre.tris) continue;
    out.add(`${pre}rim0`, rim); out.add(`${pre}rim1`, simplify(rim, Math.max(200, Math.round(rim.tris / 3)), { error: 0.05 })); out.add(`${pre}rim2`, ctx.farRim?.[end] ?? simplify(rim, recipe.rim2 ?? 160, { error: 0.3, prune: true }));
    out.add(`${pre}tyre0`, tyre); out.add(`${pre}tyre2`, simplify(tyre, recipe.tyre2 ?? 140, { error: 0.3 }));
  }
  if (ctx.caliper) out.add('caliper0', ctx.caliper);
  for (const [name, sp] of Object.entries(ctx.parts ?? {})) out.add(name, sp, { skin: name.startsWith('axle') });
  const measured = {
    frontAxle: -(W.FL.c[2] + W.FR.c[2]) / 2, rearAxle: (W.RL.c[2] + W.RR.c[2]) / 2,
    trackFront: (W.FR.c[0] - W.FL.c[0]) / 2, trackRear: (W.RR.c[0] - W.RL.c[0]) / 2,
    radiusFront: wheel.F.R, radiusRear: wheel.R.R, tyreFront: wheel.F.width, tyreRear: wheel.R.width,
  };
  // A reshaped car has its wheels where the shape puts them, not where the source had them.
  if (recipe.placed) Object.assign(measured, { trackFront: shape.trackFront, trackRear: shape.trackRear });
  const file = path.join(OUT, `${recipe.id}.glb`);
  await out.write(file, { car: recipe.id, source: recipe.credit, measured, defines: recipe.defines ?? [], double: true, disc: recipe.disc ?? true, tyre: recipe.tyre ?? 'plain', ...(recipe.band ? { band: recipe.band } : {}), ...(livery ? { livery: livery.box } : {}), ...(wheel.F ? { bead: [bead(soups.rimF), bead(sameWheel ? soups.rimF : soups.rimR)] } : {}), ...ctx.extra });
  const kb = (fs.statSync(file).size / 1024).toFixed(0);
  console.log(`${recipe.id}: ${kb} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s, atlas ${atlas ? `${atlas.cells} cells at ${atlas.scale.toFixed(2)}` : 'none'}`);
  console.log('  tris', JSON.stringify(out.stats));
  console.log('  measured', Object.entries(measured).map(([k, v]) => `${k} ${v.toFixed(3)} (${shape[k]})`).join(', '));
  const bb = body0.bounds(); console.log('  body', bb.lo.map((v) => v.toFixed(2)).join(','), '..', bb.hi.map((v) => v.toFixed(2)).join(','), `shape ${shape.halfWidth} ${shape.halfLength} ${shape.height}`);
  return file;
}

