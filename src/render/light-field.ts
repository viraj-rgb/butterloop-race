import { BufferAttribute, type BufferGeometry, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, Mesh, type Object3D, Vector3 } from 'three';

/** A lamp whose light is baked into the scenery. Colour carries intensity, in the same units as the sun. */
export interface Lamp { readonly x: number; readonly y: number; readonly z: number; readonly r: number; readonly g: number; readonly b: number; readonly range: number; /** Points straight down within a cone when set: cosine of the cone's edge. */ readonly cone?: number }

const CELL = 24;

/**
 * Hundreds of night lamps for the price of one vertex attribute. Light from every lamp near a
 * vertex is added up once, while the place is built; moving cars look it up by position.
 */
export class LightField {
  private readonly cells = new Map<number, Lamp[]>();
  readonly lamps: Lamp[] = [];
  private key(i: number, j: number): number { return i * 8192 + j; }

  add(...lamps: Lamp[]): void {
    for (const l of lamps) {
      this.lamps.push(l);
      for (let j = Math.floor((l.z - l.range) / CELL); j <= Math.floor((l.z + l.range) / CELL); j++) for (let i = Math.floor((l.x - l.range) / CELL); i <= Math.floor((l.x + l.range) / CELL); i++) {
        const k = this.key(i, j), c = this.cells.get(k); if (c) c.push(l); else this.cells.set(k, [l]);
      }
    }
  }

  /** Light arriving at a point facing (nx, ny, nz). `wrap` softens the falloff around the form. */
  at(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: [number, number, number], wrap = 0.15): void {
    out[0] = out[1] = out[2] = 0;
    const near = this.cells.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!near) return;
    for (const l of near) {
      const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > l.range * l.range) continue;
      const d = Math.sqrt(d2) || 1, face = ((dx * nx + dy * ny + dz * nz) / d + wrap) / (1 + wrap); if (face <= 0) continue;
      const edge = 1 - (d2 / (l.range * l.range)) ** 2, cone = l.cone === undefined ? 1 : Math.min(1, Math.max(0, (dy / d - l.cone) / (1 - l.cone) * 2.2));
      const k = (face * edge * edge * cone) / (1 + d2 * 0.02 + d2 * d2 * 0.00002);
      out[0] += l.r * k; out[1] += l.g * k; out[2] += l.b * k;
    }
  }

  /** Bakes the light into everything under `root` that is not already lit. Scattered things take no more than `most`, or a figure right at a bright window would burn out. */
  bake(root: Object3D, most = Infinity): void {
    const p = new Vector3(), n = new Vector3(), m = new Matrix4(), c: [number, number, number] = [0, 0, 0];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const g = o.geometry as BufferGeometry; if (g.attributes.aGlow || !g.attributes.normal) return;
      if (o instanceof InstancedMesh) {
        const a = new Float32Array(o.count * 3);
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); p.setFromMatrixPosition(m); this.at(p.x, p.y + 0.8, p.z, 0, 0.5, 0, c, 1); const k = Math.min(1, most / Math.max(c[0], c[1], c[2], 1e-6)); a[i * 3] = c[0] * k; a[i * 3 + 1] = c[1] * k; a[i * 3 + 2] = c[2] * k; }
        o.geometry = g.clone(); o.geometry.setAttribute('aGlow', new InstancedBufferAttribute(a, 3)); g.dispose(); return; // it may have been drawn for a probe; whoever else holds it uploads it again
      }
      const P = g.attributes.position!, N = g.attributes.normal!, a = new Float32Array(P.count * 3), e = o.matrixWorld.elements;
      for (let i = 0; i < P.count; i++) {
        const u = P.getX(i), v = P.getY(i), w = P.getZ(i), x = e[0]! * u + e[4]! * v + e[8]! * w + e[12]!, z = e[2]! * u + e[6]! * v + e[10]! * w + e[14]!;
        if (!this.cells.has(this.key(Math.floor(x / CELL), Math.floor(z / CELL)))) continue; // most of a place lies in the dark
        n.fromBufferAttribute(N, i).transformDirection(o.matrixWorld); this.at(x, e[1]! * u + e[5]! * v + e[9]! * w + e[13]!, z, n.x, n.y, n.z, c); a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2];
      }
      g.setAttribute('aGlow', new BufferAttribute(a, 3));
    });
  }
}

/** Lets a lit material receive baked lamps. Wraps whatever patch it already has. */
export function withGlow<T extends Material>(material: T): T {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    if (shader.vertexShader.includes('attribute vec3 aGlow')) return; // made from a material that already has it
    const swap = (src: string, token: string, text: string): string => { if (!src.includes(token)) throw new Error(`Lamp patch target missing: ${token}`); return src.replace(token, () => text); };
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;'), '#include <begin_vertex>', '#include <begin_vertex>\n vGlow = aGlow;');
    shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vGlow;'), '#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse += vGlow * diffuseColor.rgb * (1.0 - 0.6 * metalnessFactor); reflectedLight.indirectSpecular += vGlow * mix(vec3(0.04), diffuseColor.rgb, metalnessFactor) * (0.25 + 0.75 * roughnessFactor);');
  };
  material.customProgramCacheKey = () => `${key.call(material)}+glow`;
  return material;
}
