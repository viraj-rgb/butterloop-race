import { getBounds, type Node, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { CAR_IDS, CARS, type CarShape } from '../src/core/cars.ts';

/** Just what the test needs from node:fs; the project has no Node type definitions. */
interface Fs { existsSync(p: URL): boolean; statSync(p: URL): { size: number }; readFileSync(p: URL): Uint8Array }
const fileOf = (id: string) => new URL(`../public/assets/cars/${id}.glb`, import.meta.url);
let fs: Fs;
const PARTS = ['body0', 'body1', 'body2', 'rim0', 'rim1', 'rim2', 'tyre0', 'tyre2'];
const MAX_BYTES = 1.6 * 1024 * 1024;
/** Triangle budgets. Only the player's own car draws body0, and not on the lowest setting; the sports car keeps its original, denser file. */
const BUDGET = { body0: 80500, body1: 18000, body2: 5200 }, SPORTS_BUDGET = { body0: 95000, body1: 26500, body2: 6500 };

interface Car { nodes: Map<string, Node>; info: { measured: Record<string, number> } }
const cars = new Map<string, Car>();

beforeAll(async () => {
  fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const id of CAR_IDS) {
    const file = fileOf(id);
    if (!fs.existsSync(file)) continue;
    const doc = await io.readBinary(fs.readFileSync(file));
    cars.set(id, { nodes: new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n])), info: doc.getRoot().listScenes()[0]!.getExtras() as Car['info'] });
  }
});

const tris = (n: Node) => n.getMesh()!.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const near = (got: number, want: number, share: number) => expect(Math.abs(got - want) / want, `${got.toFixed(3)} vs ${want}`).toBeLessThanOrEqual(share);

describe.each(CAR_IDS)('%s car file', (id) => {
  const shape: CarShape = CARS[id].shape;
  const car = () => { const c = cars.get(id); if (!c) throw new Error(`${id}.glb missing`); return c; };

  it('exists and is small enough to download', () => {
    const file = fileOf(id);
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.statSync(file).size).toBeLessThan(MAX_BYTES);
  });

  it('has every part the renderer looks up', () => {
    const need = id === 'monster' ? [...PARTS, 'axleF0', 'axleR0'] : PARTS;
    for (const p of need) expect(car().nodes.has(p), p).toBe(true);
  });

  it('wheels match the axles, track and radius the physics uses', () => {
    const m = car().info.measured;
    for (const k of ['frontAxle', 'rearAxle', 'trackFront', 'trackRear', 'radiusFront', 'radiusRear'] as const) near(m[k]!, shape[k], 0.03);
    // The tyre itself: centred on its hub, as big as the physics wheel.
    for (const [name, want] of [['tyre0', shape.radiusFront], ['rtyre0', shape.radiusRear]] as const) {
      const n = car().nodes.get(name); if (!n) continue;
      const b = getBounds(n);
      near((b.max[1] - b.min[1]) / 2, want, 0.03);
      expect(Math.abs((b.max[1] + b.min[1]) / 2)).toBeLessThan(0.01);
      expect(Math.abs((b.max[2] + b.min[2]) / 2)).toBeLessThan(0.01);
    }
  });

  it('fits the size of the car in the garage', () => {
    const b = getBounds(car().nodes.get('body0')!), m = car().info.measured;
    const halfWidth = Math.max(Math.abs(b.min[0]), b.max[0], shape.trackFront + m.tyreFront! / 2, shape.trackRear + m.tyreRear! / 2);
    near(halfWidth, shape.halfWidth, 0.08);
    near((b.max[2] - b.min[2]) / 2, shape.halfLength, 0.08);
    near(b.max[1], shape.height, 0.08);
    expect(b.min[1]).toBeGreaterThan(0.02); // nothing scrapes the ground
  });

  it('stays inside the triangle budgets', () => {
    const budget = id === 'sports' ? SPORTS_BUDGET : BUDGET;
    for (const [part, max] of Object.entries(budget)) expect(tris(car().nodes.get(part)!), part).toBeLessThanOrEqual(max);
    expect(tris(car().nodes.get('body1')!)).toBeLessThan(tris(car().nodes.get('body0')!));
    expect(tris(car().nodes.get('body2')!)).toBeLessThan(tris(car().nodes.get('body1')!));
    for (const p of ['rim0', 'tyre0']) expect(tris(car().nodes.get(p)!), p).toBeLessThanOrEqual(8000);
    for (const p of ['rim2', 'tyre2']) expect(tris(car().nodes.get(p)!), p).toBeLessThanOrEqual(400);
  });
});
