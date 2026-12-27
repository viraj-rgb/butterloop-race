import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { FAST_NOISE_GLSL, NOISE_UNIFORMS } from './shader-chunks.ts';

/** Pieces kept before the oldest go, about four kilometres of marks. */
const MAX = 9000;

const FRAGMENT = /* glsl */ `
${FAST_NOISE_GLSL}
varying vec3 vI; varying float vD;
void main() {
  float x = vI.x, run = vI.z, w = max(fwidth(x), 0.001), fine = 1.0 - smoothstep(0.10, 0.45, w);
  // The shoulders press hardest; four grooves leave the road bare between the ribs.
  float edge = 1.0 - smoothstep(1.0 - max(0.10, w), 1.0, abs(x) + (vnoise(vec2(run * 9.0, x * 2.0 + 7.0)) - 0.5) * 0.10), shoulder = 0.80 + 0.30 * smoothstep(0.35, 0.85, abs(x)), rib = mix(0.86, 0.60 + 0.40 * smoothstep(-0.75, -0.35, cos(x * 13.0)), fine);
  // Rubber smears in streaks and skips over the hollows between the stones.
  float streak = 0.62 + 0.55 * vnoise(vec2(x * 7.0 + 3.0, run * 0.55)), hollow = vnoise(vec2(x * 11.0, run * 34.0)), bite = mix(1.0, smoothstep(0.10, 0.55, hollow + vI.y * 0.75), fine), chatter = 0.90 + 0.10 * sin(run * 21.0);
  gl_FragColor = vec4(vec3(0.0125, 0.0118, 0.0122), clamp(vI.y * edge * shoulder * rib * streak * bite * chatter, 0.0, 0.93) * (1.0 - smoothstep(130.0, 260.0, vD)));
}`;

/** Rubber laid by sliding tyres: a ring buffer of quads just above the road. */
export class SkidMarks {
  readonly mesh: Mesh;
  private readonly pos = new Float32Array(MAX * 12); private readonly info = new Float32Array(MAX * 12);
  private readonly geo = new BufferGeometry(); private head = 0; private used = 0; private dirtyFrom = MAX; private dirtyTo = 0;
  private readonly last = new Map<number, { x: number; y: number; z: number; lx: number; ly: number; lz: number; rx: number; ry: number; rz: number; a: number; run: number }>();
  private readonly a: BufferAttribute; private readonly b: BufferAttribute;

  constructor() {
    const idx = new Uint32Array(MAX * 6); for (let i = 0; i < MAX; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    this.a = new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage); this.b = new BufferAttribute(this.info, 3).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('position', this.a); this.geo.setAttribute('info', this.b); this.geo.setIndex(new BufferAttribute(idx, 1)); this.geo.setDrawRange(0, 0);
    const mat = new ShaderMaterial({ transparent: true, depthWrite: false, side: 2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: 'attribute vec3 info; varying vec3 vI; varying float vD; void main() { vI = info; vec4 mv = viewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      uniforms: NOISE_UNIFORMS, fragmentShader: FRAGMENT });
    this.mesh = new Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.matrixAutoUpdate = false;
  }

  /** Extends the mark under one wheel. `strength` 0 lifts the tyre. */
  lay(key: number, x: number, y: number, z: number, vx: number, vz: number, strength: number, width = 0.125): void {
    const prev = this.last.get(key);
    if (strength < 0.04) { if (prev) this.last.delete(key); return; }
    const l = Math.hypot(vx, vz); if (l < 1) return;
    const w = width, sx = (-vz / l) * w, sz = (vx / l) * w, yy = y + 0.012;
    if (prev) {
      const step = Math.hypot(x - prev.x, z - prev.z); if (step < 0.34) return;
      if (step < 9) {
        const i = this.head, o = i * 12; this.head = (this.head + 1) % MAX; if (this.used < MAX) this.geo.setDrawRange(0, ++this.used * 6);
        const alpha = Math.min(0.82, strength * 0.85), run = prev.run + step;
        this.pos.set([prev.lx, prev.ly, prev.lz, prev.rx, prev.ry, prev.rz, x - sx, yy, z - sz, x + sx, yy, z + sz], o);
        this.info.set([-1, prev.a, prev.run, 1, prev.a, prev.run, -1, alpha, run, 1, alpha, run], o);
        this.dirtyFrom = Math.min(this.dirtyFrom, i); this.dirtyTo = Math.max(this.dirtyTo, i + 1);
        this.last.set(key, { x, y, z, lx: x - sx, ly: yy, lz: z - sz, rx: x + sx, ry: yy, rz: z + sz, a: alpha, run }); return;
      }
    }
    this.last.set(key, { x, y, z, lx: x - sx, ly: yy, lz: z - sz, rx: x + sx, ry: yy, rz: z + sz, a: 0, run: 0 });
  }
  flush(): void { if (this.dirtyTo <= this.dirtyFrom) return; for (const t of [this.a, this.b]) { t.clearUpdateRanges(); t.addUpdateRange(this.dirtyFrom * 12, (this.dirtyTo - this.dirtyFrom) * 12); t.needsUpdate = true; } this.dirtyFrom = MAX; this.dirtyTo = 0; }
  clear(): void { this.pos.fill(0); this.info.fill(0); this.last.clear(); this.head = this.used = 0; this.geo.setDrawRange(0, 0); this.dirtyFrom = 0; this.dirtyTo = MAX; this.flush(); }
}
