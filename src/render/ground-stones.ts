import { Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { fbm, mulberry32 } from '../core/math.ts';
import type { MapId } from '../core/modes.ts';
import type { Track } from '../core/track.ts';
import { FINE } from './ground-textures.ts';

/** Stones for every ten metres of road side, their size in metres, and their colours. */
interface Litter { count: number; size: readonly [number, number]; colours: readonly string[] }
const LITTER: Partial<Record<MapId, Litter>> = {
  dragon: { count: 9, size: [0.012, 0.045], colours: ['#77736b', '#5d5a55', '#8d8778', '#6a5f52'] },
  mesa: { count: 22, size: [0.018, 0.095], colours: ['#8c4a30', '#6d3524', '#a86a48', '#7a5140'] },
  arena: { count: 20, size: [0.020, 0.085], colours: ['#6b3a22', '#55301f', '#7d4a30'] },
};
const CHUNK_M = 60;

/** Loose stones and clods along the edges: too small to hit, big enough to catch the light. */
export function buildStones(track: Track): Group {
  const group = new Group(), kind = LITTER[track.def.id], share = [0, 0.5, 1][FINE.uFine.value] ?? 1; if (!kind || share === 0) return group;
  const shape = new IcosahedronGeometry(1, 0), p = shape.getAttribute('position'), rnd = mulberry32(811);
  // The same corner appears in several faces, so its push depends on where it is.
  for (let i = 0; i < p.count; i++) { const k = 0.78 + 0.44 * fbm(p.getX(i) * 3 + 9, p.getY(i) * 3 + p.getZ(i) * 5 + 9, 1); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.68, p.getZ(i) * k); }
  shape.computeVertexNormals();
  const material = new MeshStandardMaterial({ roughness: 0.95 }), m = new Matrix4(), q = new Quaternion(), at = new Vector3(), size = new Vector3(), up = new Vector3(0, 1, 0), tint = new Color();
  for (let from = 0; from < track.length; from += CHUNK_M) {
    const n = Math.round((CHUNK_M / 10) * kind.count * 2 * share), mesh = new InstancedMesh(shape, material, n); let used = 0;
    for (let i = 0; i < n; i++) {
      const s = (from + rnd() * CHUNK_M) % track.length, side = rnd() < 0.5 ? -1 : 1, half = track.sample(track.half, s), wall = track.sample(side < 0 ? track.wallL : track.wallR, s), a = rnd(), b = rnd(), c = rnd(), zone = track.zone[track.index(s)]!;
      const d = half + 0.45 + (wall - half - 0.5) * a * a; if (d > wall - 0.08 || zone === 'tunnel' || zone === 'bridge' || zone === 'village' || fbm(s / 6, side * 7 + 20, 2) < 0.36 + 0.2 * b) continue;
      const r = kind.size[0] + (kind.size[1] - kind.size[0]) * c ** 4, g = track.pointAt(s, side * d);
      q.setFromAxisAngle(up, b * 6.283); m.compose(at.set(g.x, g.y + r * 0.18, g.z), q, size.set(r, r * (0.7 + 0.5 * b), r * (0.65 + 0.5 * a)));
      mesh.setMatrixAt(used, m); mesh.setColorAt(used++, tint.set(kind.colours[i % kind.colours.length]!).multiplyScalar(0.75 + 0.5 * rnd()));
    }
    if (!used) { mesh.dispose(); continue; }
    mesh.count = used; mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh);
  }
  return group;
}
