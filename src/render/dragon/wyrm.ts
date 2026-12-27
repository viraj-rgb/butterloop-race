import { BufferGeometry, DataTexture, FloatType, Group, InstancedMesh, type Material, Matrix4, Mesh, NearestFilter, Quaternion, RGBAFormat, Vector3 } from 'three';
import { clamp, lerp } from '../../core/math.ts';
import type { MeshAsset } from '../assets.ts';
import { MIRRORED_LAYER, mood, SUN_DIRECTION } from '../environment.ts';
import type { QualityProfile } from '../quality.ts';
import type { DragonNow } from './director.ts';
import { bodyGeometry, eyeGeometry, hairGeometry } from './ribbons.ts';
import { eyeMaterial, hairMaterial, hideMaterial, sculptMaterial, wyrmUniforms } from './skin.ts';
import { FIRST_U, NODE_STEP, NODES, SIZE, type Vec, vec } from './spine.ts';
import { wingGeometry, wingMaterial } from './wings.ts';
import { WYRM_POINTS, WYRM_UNIFORMS } from './wyrm-light.ts';

/** The dragon's body in the scene: puts every part where the director says. */

const HINGE = new Vector3(0, -0.35, 1.3), JAW_OPEN = 0.72;
/** How far behind the neck the legs join, and which foot moves first. */
const LEGS = [{ u: 10, side: -1, beat: 0 }, { u: 10, side: 1, beat: 2.4 }, { u: 30, side: -1, beat: 3.4 }, { u: 30, side: 1, beat: 5.4 }] as const;
/** Farther than this the simple sculpt will do. */
const NEAR = 60;

const UNHINGE = new Matrix4().makeTranslation(-HINGE.x, -HINGE.y, -HINGE.z);
const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);

export class Wyrm {
  readonly group = new Group();
  private readonly u = wyrmUniforms(); private readonly tex: DataTexture; private readonly now: DragonNow; private readonly sculpt: ReadonlyMap<string, MeshAsset>;
  private eyes!: Mesh; private heads!: [Mesh, Mesh]; private jaws!: [Mesh, Mesh]; private legs!: [InstancedMesh, InstancedMesh, InstancedMesh]; private own: (BufferGeometry | Material)[] = []; private reach = NEAR; private clock = 0; private beat = 0;
  private readonly m = new Matrix4(); private readonly j = new Matrix4(); private readonly q = new Quaternion(); private readonly a = new Vector3(); private readonly b = new Vector3(); private readonly c = new Vector3(); private readonly one = new Vector3(1, 1, 1);
  private readonly at = vec(); private readonly r = vec(); private readonly up = vec(); private readonly f = vec();

  constructor(sculpt: ReadonlyMap<string, MeshAsset>, now: DragonNow, quality: QualityProfile) {
    this.sculpt = sculpt; this.now = now; this.tex = new DataTexture(now.spine.data, NODES, 3, RGBAFormat, FloatType); this.tex.minFilter = this.tex.magFilter = NearestFilter; this.tex.generateMipmaps = false; this.u.tSpine.value = this.tex; this.build(quality);
  }

  /** (Re)makes everything that depends on the quality level. */
  build(quality: QualityProfile): void {
    this.clear(); const low = quality.particles < 0.5, u = this.u, geo = (n: string): BufferGeometry => { const g = this.sculpt.get(n)?.geometry; if (!g) throw new Error(`Dragon part missing: ${n}`); return g; };
    const keep = <T extends BufferGeometry | Material>(x: T): T => { this.own.push(x); return x; }, fine = keep(sculptMaterial(u, low)), part = (g: BufferGeometry, m: Material): Mesh => { const o = new Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; o.matrixAutoUpdate = false; o.layers.enable(MIRRORED_LAYER); this.group.add(o); return o; };
    this.reach = NEAR * quality.lod;
    part(keep(low ? bodyGeometry(12, 1) : bodyGeometry(quality.particles >= 1 ? 28 : 20, 1)), keep(hideMaterial(u, false))); part(keep(hairGeometry(low ? 0.6 : 1)), keep(hairMaterial(u))); part(keep(wingGeometry(!low)), keep(wingMaterial(u))); this.eyes = part(keep(eyeGeometry()), keep(eyeMaterial(u)));
    this.heads = [part(geo('head0'), fine), part(geo('head1'), fine)]; this.jaws = [part(geo('jaw0'), fine), part(geo('jaw1'), fine)];
    const limb = (n: string): InstancedMesh => { const o = new InstancedMesh(geo(n), fine, LEGS.length); o.frustumCulled = false; o.receiveShadow = true; o.layers.enable(MIRRORED_LAYER); this.group.add(o); return o; };
    this.legs = [limb('thigh'), limb('shin'), limb('foot')];
  }
  private clear(): void { for (const o of [...this.group.children]) { if (o instanceof InstancedMesh) o.dispose(); o.removeFromParent(); } for (const x of this.own) x.dispose(); this.own = []; }
  /** The sculpted parts are shared files and stay. */
  dispose(): void { this.clear(); this.tex.dispose(); WYRM_UNIFORMS.uWyrmBox.value.set(0, 0, -1, -1); }

  update(eye: Vector3, time: number, player: Vec): void {
    const { now, u } = this, s = now.spine; this.tex.needsUpdate = true;
    u.uBreath.value = now.breath % (Math.PI * 2); u.uTime.value = time % 1000; u.uThroat.value = now.glow; u.uDark.value = mood.night; u.uLids.value = now.lids;
    // Wings open as it wakes, and beat harder when it hangs in the air than when it glides.
    const step = clamp(time - this.clock, 0, 0.1), awake = 1 - now.asleep; this.clock = time; u.uSpread.value = awake * awake * (3 - 2 * awake); this.beat = (this.beat + step * lerp(3.4, 1.9, clamp(now.speed / 26, 0, 1)) * awake) % (Math.PI * 2); u.uBeat.value = this.beat; now.wing = this.beat;
    const { joint: p, forward: f, up, right: r } = s, m = this.m; m.set(r.x * SIZE, up.x * SIZE, f.x * SIZE, p.x, r.y * SIZE, up.y * SIZE, f.y * SIZE, p.y, r.z * SIZE, up.z * SIZE, f.z * SIZE, p.z, 0, 0, 0, 1);
    const near = Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z) < this.reach ? 0 : 1;
    this.heads.forEach((h, i) => { h.visible = i === near; h.matrix.copy(m); h.matrixWorldNeedsUpdate = true; }); this.eyes.matrix.copy(m); this.eyes.matrixWorldNeedsUpdate = true;
    this.j.makeRotationX(now.jaw * JAW_OPEN).setPosition(HINGE.x, HINGE.y, HINGE.z); this.j.multiply(UNHINGE).premultiply(m); this.jaws.forEach((h, i) => { h.visible = i === near; h.matrix.copy(this.j); h.matrixWorldNeedsUpdate = true; });
    const dx = player.x - p.x, dy = player.y - p.y, dz = player.z - p.z, g = u.uGaze.value as Vector3; g.set(dx * r.x + dy * r.y + dz * r.z, dx * up.x + dy * up.y + dz * up.z, dx * f.x + dy * f.y + dz * f.z).normalize();
    LEGS.forEach((l, i) => this.leg(i, l.u, l.side, Math.sin(time * 1.9 + l.beat), i < 2)); for (const x of this.legs) x.instanceMatrix.needsUpdate = true;
    this.shade();
  }

  /** Thigh, shin and foot, each turned from the one before. Folded back in flight, reaching out when it stops. */
  private leg(i: number, u: number, side: number, swing: number, front: boolean): void {
    const { at, r, up, f, a, b, c, q, m } = this, k = this.now.reach, still = this.now.asleep; this.now.spine.frame(u, at, r, up, f); const w = 1.34 * SIZE;
    const hip = lerp(1.25, front ? -0.55 : 0.15, k) + swing * lerp(0.13, 0.06, k) * (1 - still), knee = lerp(front ? -1.55 : -1.75, front ? 0.35 : -0.75, k) - swing * 0.1, ankle = lerp(1.35, front ? 0.55 : 0.75, k), out = lerp(0.30, 0.62, k);
    a.set(at.x + (r.x * side * 0.86 - up.x * 0.42) * w, at.y + (r.y * side * 0.86 - up.y * 0.42) * w, at.z + (r.z * side * 0.86 - up.z * 0.42) * w);
    m.set(r.x * SIZE, up.x * SIZE, f.x * SIZE, a.x, r.y * SIZE, up.y * SIZE, f.y * SIZE, a.y, r.z * SIZE, up.z * SIZE, f.z * SIZE, a.z, 0, 0, 0, 1); const [thigh, shin, foot] = this.legs, step = this.j;
    step.compose(b.set(0, 0, 0), q.setFromAxisAngle(Z, side * out), this.one); m.multiply(step); step.compose(b, q.setFromAxisAngle(X, hip), this.one); m.multiply(step); thigh.setMatrixAt(i, m);
    step.compose(c.set(0, -2.3, 0), q.setFromAxisAngle(X, knee), this.one); m.multiply(step); shin.setMatrixAt(i, m); step.compose(c.set(0, -2.25, 0), q.setFromAxisAngle(X, ankle), this.one); m.multiply(step); foot.setMatrixAt(i, m);
  }

  /** The spine as the sun sees it, for the soft shadow on the land. */
  private shade(): void {
    const D = this.now.spine.data, sun = SUN_DIRECTION, a = this.a.set(sun.z, 0, -sun.x).normalize(), b = this.b.crossVectors(sun, a), pts = WYRM_UNIFORMS.uWyrm.value; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < WYRM_POINTS; i++) {
      const u = -5.6 + ((i / (WYRM_POINTS - 1)) ** 1.15) * ((NODES - 1) * NODE_STEP + FIRST_U + 5.6), n = clamp((u - FIRST_U) / NODE_STEP, 0, NODES - 1.001), k = Math.floor(n), t = n - k, o = k * 4, x = lerp(D[o]!, D[o + 4]!, t), y = lerp(D[o + 1]!, D[o + 5]!, t), z = lerp(D[o + 2]!, D[o + 6]!, t), w = u < -1 ? (0.75 + 0.14 * (u + 5.6)) * SIZE : lerp(D[o + 3]!, D[o + 7]!, t) * 1.12;
      const px = x * a.x + z * a.z, py = x * b.x + y * b.y + z * b.z; pts[i]!.set(px, py, x * sun.x + y * sun.y + z * sun.z, w); x0 = Math.min(x0, px - w); x1 = Math.max(x1, px + w); y0 = Math.min(y0, py - w); y1 = Math.max(y1, py + w);
    }
    WYRM_UNIFORMS.uWyrmBox.value.set((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 + 1.4, (y1 - y0) / 2 + 1.4);
  }
}
