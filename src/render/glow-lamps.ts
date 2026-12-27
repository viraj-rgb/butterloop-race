import { type BufferGeometry, Color, Mesh, MeshBasicMaterial, type Object3D, Vector3 } from 'three';
import type { LightField } from './light-field.ts';
import type { Halos } from './places/docks-lights.ts';

const CELL = 2.6, FAINTEST = 0.35, BRIGHTEST = 8;

/**
 * Every lit window, lantern and strip light becomes a lamp. Faces that glow are gathered per patch of
 * wall, so a paper lantern throws a small warm pool and a row of screens washes the street.
 */
export function lampsFromGlow(root: Object3D, field: LightField, halos: Halos, gain: number, skip: (x: number, y: number, z: number) => boolean): void {
  const cells = new Map<string, { w: number; x: number; y: number; z: number; r: number; g: number; b: number; nx: number; nz: number; size: number }>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.material instanceof MeshBasicMaterial) || !o.material.vertexColors || o.material.map) return;
    const g = o.geometry as BufferGeometry, P = g.attributes.position!, C = g.attributes.color, I = g.index; if (!C || !I) return;
    for (let i = 0; i < I.count; i += 3) {
      const ia = I.getX(i); a.fromBufferAttribute(P, ia).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, I.getX(i + 1)).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, I.getX(i + 2)).applyMatrix4(o.matrixWorld);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a)); const area = n.length() / 2; if (area < 1e-5) continue; n.normalize();
      const r = C.getX(ia), gr = C.getY(ia), bl = C.getZ(ia), w = area * (0.3 * r + 0.6 * gr + 0.1 * bl), key = `${Math.floor(a.x / CELL)},${Math.floor(a.y / CELL)},${Math.floor(a.z / CELL)}`;
      let k = cells.get(key); if (!k) { k = { w: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, nx: 0, nz: 0, size: 0 }; cells.set(key, k); }
      k.w += w; k.x += (a.x + b.x + c.x) / 3 * w; k.y += (a.y + b.y + c.y) / 3 * w; k.z += (a.z + b.z + c.z) / 3 * w; k.nx += n.x * w; k.nz += n.z * w; k.size += area; k.r += r * area; k.g += gr * area; k.b += bl * area;
    }
  });
  const tint = new Color();
  for (const k of cells.values()) {
    if (k.w <= 0) continue; const x = k.x / k.w + (k.nx / k.w) * 0.5, y = k.y / k.w, z = k.z / k.w + (k.nz / k.w) * 0.5, power = Math.min(BRIGHTEST, k.w * 1.9) * gain; if (power < FAINTEST || skip(x, y, z)) continue;
    const top = Math.max(k.r, k.g, k.b), r = k.r / top, g = k.g / top, bl = k.b / top;
    field.add({ x, y, z, r: r * power, g: g * power, b: bl * power, range: 7 + 3.2 * Math.sqrt(power) });
    halos.add(x, y, z, 0.7 + 0.35 * Math.sqrt(power), `#${tint.setRGB(r, g, bl).getHexString()}`, 0.16 * Math.min(1, power / 2));
  }
}
