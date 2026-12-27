import { Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import { CRUSH_DEPTH, type Track } from '../../core/track.ts';
import type { Kit } from '../kit.ts';
import { peopleMesh } from './arena-crowd.ts';
import { CAR_KINDS, CAR_TOP, carGeometry, SCRAP_COLOURS } from './arena-cars.ts';
import type { Prop } from './arena-layout.ts';
import { inside } from './docks-chunks.ts';
import { at } from './ring-kit.ts';

/** Things on the clay: mounds, tyre stacks, the loader, the crew, and the cars waiting to be crushed. */

export function buildProps(kit: Kit, props: readonly Prop[]): InstancedMesh {
  const rnd = mulberry32(66), crew: Matrix4[] = [];
  for (const p of props) {
    if (p.kind === 'mound') kit.get('stone').colour('#8a5b3e').sphere(p.x, -p.r * 0.2, p.z, p.r, 14, 0.42);
    else if (p.kind === 'tyres') { const k = 3 + Math.floor(rnd() * 3); for (let i = 0; i < k; i++) kit.get('paint').colour(i % 2 ? '#141516' : '#1b1c1e').cylinder(p.x + (rnd() - 0.5) * 0.06, i * 0.27, p.z + (rnd() - 0.5) * 0.06, 0.4, 0.4, 0.26, 12); }
    else if (p.kind === 'pile') kit.at(at(p.x, 0, p.z, p.yaw), () => { for (let i = 0; i < 4; i++) { const c = SCRAP_COLOURS[Math.floor(rnd() * SCRAP_COLOURS.length)]!; kit.get('paint').colour(c, 0.8).box((rnd() - 0.5) * 0.5, i * 0.5, (rnd() - 0.5) * 0.6, 1.8, 0.48, 4.3).colour('#1a1c1f').box((rnd() - 0.5) * 0.3, i * 0.5 + 0.48, 0.3, 1.4, 0.02, 1.6); } })
    else if (p.kind === 'loader') kit.at(at(p.x, 0, p.z, p.yaw), () => loader(kit));
    else if (p.kind === 'crew') for (let i = 0; i < 2; i++) crew.push(at(p.x + i * 0.8, 0, p.z + (rnd() - 0.5), p.yaw + rnd()));
  }
  return peopleMesh(crew, false, [new Color('#ff6a12'), new Color('#e8f04a')]);
}

/** A yellow wheel loader with its bucket down. Faces +z. */
function loader(kit: Kit): void {
  const y = kit.get('paint').colour('#e2a91a'), d = kit.get('paint');
  // Wheels: drums laid on their sides, closed on the outside, with a painted hub.
  for (const z of [-1.6, 1.6]) for (const side of [-1, 1]) inside(kit, new Matrix4().makeRotationZ(-side * Math.PI / 2).setPosition(side * 1.25, 0.85, z), () => {
    d.colour('#151617').cylinder(0, -0.35, 0, 0.85, 0.85, 0.7, 14).colour('#c99512').cylinder(0, 0.35, 0, 0.4, 0.34, 0.05, 10);
  });
  y.colour('#e2a91a').box(0, 0.9, -1.4, 2.0, 1.4, 3.0).box(0, 0.9, 1.0, 1.7, 0.9, 1.8);
  kit.get('glass').colour('#2b3843').box(0, 2.3, -0.6, 1.5, 1.3, 1.5); y.colour('#e2a91a').box(0, 3.6, -0.6, 1.7, 0.12, 1.7);
  d.colour('#2a2c30').box(0, 2.0, -2.8, 1.4, 1.0, 0.25);
  for (const x of [-0.7, 0.7]) y.colour('#c99512').bar([x, 1.6, 0.6], [x, 1.0, 3.0], 0.16, 6);
  d.colour('#3a3d42').box(0, 0.05, 3.3, 2.6, 0.9, 0.8);
}

/**
 * Old cars parked across the course in rows. Each is squashed down as `track.crushed` rises; the
 * roof follows the track's own `featureHeight`, so trucks drive on what they see.
 */
export class Crushables {
  readonly group = new Group();
  private readonly meshes: InstancedMesh[] = [];
  private readonly slot: { mesh: number; index: number; base: Matrix4 }[] = [];
  private readonly last: Float32Array;
  private readonly track: Track;
  constructor(track: Track) {
    this.track = track;
    const rnd = mulberry32(24), lists: number[][] = Array.from({ length: CAR_KINDS }, () => []), parked = track.parkedCars;
    // The ground under a car is the driving surface with the cars taken away.
    track.parkedCars = false;
    const bases = track.crushables.map((c) => {
      const p = track.pointAt(c.s, c.d), kind = Math.floor(rnd() * CAR_KINDS);
      lists[kind]!.push(c.id);
      const yaw = Math.atan2(p.tx, p.tz) + (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.06;
      return { kind, base: new Matrix4().compose(new Vector3(p.x, p.y, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(1, 1, 1)) };
    });
    track.parkedCars = parked;
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.2 }), col = new Color();
    lists.forEach((ids, kind) => {
      const mesh = new InstancedMesh(carGeometry(kind, 4.5), mat, Math.max(1, ids.length)); mesh.count = ids.length;
      ids.forEach((id, i) => { this.slot[id] = { mesh: kind, index: i, base: bases[id]!.base }; mesh.setColorAt(i, col.set(SCRAP_COLOURS[Math.floor(rnd() * SCRAP_COLOURS.length)]!)); });
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
      this.meshes.push(mesh); this.group.add(mesh);
    });
    this.last = new Float32Array(track.crushables.length).fill(-1);
    this.update();
  }
  /** Rebuilds only the cars whose crush changed. */
  update(): void {
    const t = this.track, s = new Matrix4(), dirty = new Set<number>(), height = t.features.find((f) => f.kind === 'cars')?.height ?? 0.85;
    this.group.visible = t.parkedCars;
    if (!t.parkedCars) return;
    for (let id = 0; id < t.crushed.length; id++) {
      const c = t.crushed[id]!; if (c === this.last[id]) continue;
      this.last[id] = c; const sl = this.slot[id]; if (!sl) continue;
      // Roof height matches the ramp the physics uses: `height` whole, less CRUSH_DEPTH of it when flat.
      const k = (height / CAR_TOP) * (1 - CRUSH_DEPTH * c);
      s.makeScale(1 + 0.06 * c, k, 1 + 0.04 * c); this.meshes[sl.mesh]!.setMatrixAt(sl.index, sl.base.clone().multiply(s)); dirty.add(sl.mesh);
    }
    for (const m of dirty) this.meshes[m]!.instanceMatrix.needsUpdate = true;
  }
}
