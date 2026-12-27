import { BufferAttribute, BufferGeometry, Color, ConeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { Track } from '../core/track.ts';
import { mood } from './environment.ts';
import { tweakShader } from './shader-chunks.ts';

/** Balloons and birds over the pass. The dragon that shares the sky with them lives in render/dragon. */
export class SkyLife {
  readonly group = new Group();
  private readonly balloons: { mesh: Mesh; x: number; y: number; z: number; p: number }[] = []; private readonly birds: InstancedMesh;
  private readonly m = new Matrix4(); private readonly clock = { value: 0 };

  constructor(track: Track) {
    const P = (s: number, d: number, y: number) => { const p = track.pointAt(s, d); return new Vector3(p.x, y, p.z); };
    const env = new SphereGeometry(8, 28, 20), pa = env.attributes.position!, col = new Float32Array(pa.count * 3), tones = [['#b3260f', '#f2dcb4'], ['#d79a34', '#7a2414'], ['#24486f', '#f0e6d2']];
    [[P(120, 260, 95), 0], [P(700, 330, 150), 1], [P(420, -420, 120), 2]].forEach(([v, k]) => {
      const s = env.clone(), p = s.attributes.position!, A = new Color(tones[k as number]![0]), B = new Color(tones[k as number]![1]);
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 8, f = y < 0 ? 1 - 0.62 * y * y : 1; const ang = Math.atan2(p.getZ(i), p.getX(i)), c = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 14 + 0.01) % 2 ? A : B; p.setXYZ(i, p.getX(i) * f, p.getY(i) * 1.15, p.getZ(i) * f); col.set([c.r, c.g, c.b], i * 3); }
      s.setAttribute('color', new BufferAttribute(col.slice(), 3)); s.computeVertexNormals();
      const mesh = new Mesh(s, new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: 0x331100, emissiveIntensity: 0.6 })), basket = new Mesh(new ConeGeometry(1.0, 1.5, 4).rotateX(Math.PI), new MeshStandardMaterial({ color: 0x5a3a22 })); basket.position.y = -13.2; mesh.add(basket);
      const w = v as Vector3; mesh.position.copy(w); this.group.add(mesh); this.balloons.push({ mesh, x: w.x, y: w.y, z: w.z, p: (k as number) * 2.1 });
    });
    const bird = new BufferGeometry(); bird.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, -0.35, 0, 0, 0.3, 1.1, 0.1, 0.1, 0, 0, -0.35, -1.1, 0.1, 0.1, 0, 0, 0.3]), 3)); bird.computeVertexNormals();
    const bm = new MeshBasicMaterial({ color: 0x14161c, side: 2 }); tweakShader(bm, (s) => { s.uniforms.uT = this.clock; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += abs(position.x) * 0.62 * sin(uT * 8.0 + float(gl_InstanceID) * 1.7);'); });
    this.birds = new InstancedMesh(bird, bm, 22); this.birds.frustumCulled = false; this.group.add(this.birds);
    // Nobody flies a balloon in bad weather, and birds sleep at night.
    const rough = !!(mood.rain || mood.snow || mood.fog); this.birds.visible = !rough && (mood.lamps ?? 0) < 1; for (const b of this.balloons) b.mesh.visible = !rough;
  }

  update(time: number): void {
    this.clock.value = time % 1000;
    for (const b of this.balloons) { b.mesh.position.set(b.x + Math.sin(time * 0.02 + b.p) * 30, b.y + Math.sin(time * 0.05 + b.p) * 6, b.z + Math.cos(time * 0.017 + b.p) * 30); b.mesh.rotation.y = time * 0.03 + b.p; }
    for (let i = 0; i < 22; i++) { const g = Math.floor(i / 11), k = i % 11, ang = time * 0.05 * (g ? -1 : 1) + g * 2, R = 150 + g * 90, cx = g ? 520 : -60, cz = g ? 120 : 150, side = (k % 2 ? 1 : -1) * Math.ceil(k / 2), h = ang - Math.abs(side) * 0.018 * (g ? -1 : 1); this.m.makeRotationY(-h + (g ? Math.PI : 0)).setPosition(cx + Math.cos(h) * (R + side * 2.6), 62 + g * 48 + Math.sin(time * 0.6 + i) * 0.7, cz + Math.sin(h) * (R + side * 2.6)); this.birds.setMatrixAt(i, this.m); }
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
