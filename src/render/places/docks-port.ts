import { MeshStandardMaterial } from 'three';
import { mood } from '../environment.ts';
import type { ScanSet } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import { FAST_NOISE_GLSL, NOISE_UNIFORMS, patchMaterial } from '../shader-chunks.ts';
import { ATLAS, type AtlasCell } from './docks-atlas.ts';
import type { V3 } from './docks-chunks.ts';

/** The harbour's own materials: one painted atlas for steel, brick, shop fronts and glass, and a weathered paint for everything plain. */

/** Share of the night's light that is switched on, as the lamps see it. */
const lit = (): number => mood.lamps ?? 1;

/**
 * Reads tools/build-docks-art.mjs: colour with a tint mask in alpha, and normal, roughness and glow.
 * Vertex colour paints the masked parts, so one sheet of folded steel makes a container of any line.
 */
export function portMaterial(files: ScanSet): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ map: files.map, vertexColors: true, metalness: 0.12, roughness: 1 }), {
    key: 'docks-port', uniforms: { tNr: { value: files.nr }, uLit: { value: [lit(), 1.25 * (mood.glow ?? 1)] } },
    fragmentPars: 'uniform sampler2D tNr; uniform float uLit[2]; vec4 port;',
    fragment: [
      ['map_fragment', `vec4 tx = texture2D(map, vMapUv); port = texture2D(tNr, vMapUv); port.a = clamp((port.a - 0.1) / 0.9, 0.0, 1.0);
        diffuseColor.rgb = tx.rgb * mix(1.0, 0.16, port.a * (1.0 - uLit[0]));`],
      ['color_fragment', 'diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, clamp((tx.a - 0.1) / 0.9, 0.0, 1.0));'],
      ['roughnessmap_fragment', 'float roughnessFactor = clamp(port.z, 0.05, 1.0);'],
      ['normal_fragment_maps', `{ vec3 p = -vViewPosition, dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(vMapUv), du2 = dFdy(vMapUv);
        vec3 a = cross(dp2, normal), b = cross(normal, dp1), T = a * du1.x + b * du2.x, B = a * du1.y + b * du2.y; float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-18));
        vec2 k = (port.xy * 2.0 - 1.0) * 1.1; normal = normalize(normal + (T * k.x + B * k.y) * inv); }`],
      ['emissivemap_fragment', 'totalEmissiveRadiance += tx.rgb * tx.rgb * port.a * uLit[0] * uLit[1];'],
    ],
  });
}

/** Paint that has stood by the sea: blotches, runs and rust specks from the object's own coordinates. */
export function weatheredPaint(): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }), {
    key: 'docks-paint', uniforms: NOISE_UNIFORMS, vertexPars: 'varying vec3 vP;', vertex: [['begin_vertex', '#self\n vP = position;']],
    fragmentPars: `varying vec3 vP; float grime; ${FAST_NOISE_GLSL}`,
    fragment: [
      ['color_fragment', `#self
        vec2 gq = vec2(vP.x + vP.z * 1.03, vP.y); float gn = vnoise(gq * vec2(1.7, 0.6)), gf = vnoise(gq * vec2(9.0, 2.6) + 31.0), gr = vnoise(gq * 5.3 + 77.0) * vnoise(gq * 21.0 + 13.0);
        grime = 0.55 * gn + 0.45 * gf; diffuseColor.rgb *= 0.82 + 0.26 * grime;
        float rust = smoothstep(0.62, 0.78, gr) * 0.6; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.040, 0.016), rust); grime += rust;`],
      ['roughnessmap_fragment', 'float roughnessFactor = clamp(0.30 + 0.30 * grime, 0.1, 1.0);'],
    ],
  });
}

export type Crop = readonly [number, number, number, number];
const WHOLE: Crop = [0, 0, 1, 1];
/**
 * A flat quad showing a cell of the atlas (or the part `crop` of it), cut into a grid so lamp light can pool on it.
 * Corners run counter-clockwise from the bottom left as seen from outside.
 */
export function face(b: MeshBuilder, a: V3, c: V3, d: V3, e: V3, name: AtlasCell, nu = 1, nv = 1, lo = 1, hi = 1, crop: Crop = WHOLE): void {
  const cell = ATLAS[name], ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const n: V3 = [nx, ny, nz], U = (k: number) => cell[0] + (cell[2] - cell[0]) * (crop[0] + (crop[2] - crop[0]) * k), V = (k: number) => cell[1] + (cell[3] - cell[1]) * (crop[1] + (crop[3] - crop[1]) * k);
  const first: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    // Bilinear between the corners, so gables and leaning sheets work too.
    const u = i / nu, v = j / nv, q = (k: 0 | 1 | 2): number => (a[k] * (1 - u) + c[k] * u) * (1 - v) + (e[k] * (1 - u) + d[k] * u) * v;
    first.push(b.vertex([q(0), q(1), q(2)], n, U(u), V(v), lo + (hi - lo) * v));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = j * (nu + 1) + i, r = p + nu + 1; b.tri(first[p]!, first[p + 1]!, first[r + 1]!); b.tri(first[p]!, first[r + 1]!, first[r]!); }
}
