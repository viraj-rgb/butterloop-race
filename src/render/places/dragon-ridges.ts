import { Box3, type Group, InstancedMesh, Mesh, type Object3D, type Vector3 } from 'three';
import type { Terrain } from '../../core/terrain.ts';

/** Metres: size of a height cell, step along a line of sight, how far roofs must lie below it, how high above the camera to look from. */
const CELL = 8, STEP = 8, MARGIN = 1.5, RAISE = 2.5;
/** Nearer than this things are always drawn, and larger things are judged one mesh at a time. */
const NEAR = 110, LARGE = 160;
/** From this close to its mouths one can see through the tunnel. */
const MOUTH = 170, PER_FRAME = 14;

interface Unit { readonly what: Object3D; /** Points over its top, as x, y, z. */ readonly top: Float32Array; readonly x: number; readonly z: number; readonly reach: number; hidden: boolean }

/** Knows which scenery stands behind a hill as seen from the car, so that it need not be drawn at all. */
export class Ridges {
  private readonly units: Unit[] = []; private readonly hidden = new Set<Object3D>(); private readonly low: Float32Array; private readonly cols: number; private readonly mouths: { x: number; z: number }[]; private turn = 0;

  /** `root` must stand where it will stay. `land` is the ground as drawn: only what surely hides something counts. */
  constructor(root: Group, land: Object3D, private readonly terrain: Terrain) {
    const { x0, x1, z0, z1 } = terrain.bounds, cols = this.cols = Math.ceil((x1 - x0) / CELL), rows = Math.ceil((z1 - z0) / CELL), low = this.low = new Float32Array(cols * rows).fill(Infinity);
    this.mouths = [terrain.tunnel.from, terrain.tunnel.to].map((s) => terrain.track.pointAt(s, 0));
    land.traverse((o) => {
      if (!(o instanceof Mesh)) return; const p = (o.geometry.attributes.position as { array: Float32Array }).array;
      for (let i = 0; i < p.length; i += 3) {
        // The lowest corner of every cell it touches.
        const u = (p[i]! - x0) / CELL, v = (p[i + 2]! - z0) / CELL, y = p[i + 1]!;
        for (let b = Math.max(0, Math.ceil(v - 1.01)); b <= Math.min(rows - 1, Math.floor(v + 0.01)); b++) for (let a = Math.max(0, Math.ceil(u - 1.01)); a <= Math.min(cols - 1, Math.floor(u + 0.01)); a++) { const k = b * cols + a; if (y < low[k]!) low[k] = y; }
      }
    });
    for (let k = 0; k < low.length; k++) if (low[k] === Infinity) low[k] = -Infinity;
    root.traverse((o) => { if (o.children.length && o.children.every((c) => c instanceof Mesh)) this.add(o); });
  }

  private add(group: Object3D): void {
    const box = new Box3().setFromObject(group), single = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) < LARGE;
    for (const what of single ? [group] : group.children) {
      const b = single ? box : new Box3().setFromObject(what), nx = Math.ceil((b.max.x - b.min.x) / 25), nz = Math.ceil((b.max.z - b.min.z) / 25), top: number[] = [];
      if (what instanceof InstancedMesh && !single) continue; // spread along the whole lap
      if (b.isEmpty() || nx * nz > 200) continue;
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) top.push(b.min.x + ((b.max.x - b.min.x) * i) / Math.max(1, nx), b.max.y + MARGIN, b.min.z + ((b.max.z - b.min.z) * j) / Math.max(1, nz));
      this.units.push({ what, top: new Float32Array(top), x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, reach: Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z) / 2, hidden: false });
    }
  }

  private ground(x: number, z: number): number {
    const { x0, z0 } = this.terrain.bounds, a = Math.floor((x - x0) / CELL), b = Math.floor((z - z0) / CELL); return a < 0 || b < 0 || a >= this.cols ? -Infinity : this.low[b * this.cols + a] ?? -Infinity;
  }

  private behind(u: Unit, x: number, y: number, z: number): boolean {
    if (Math.hypot(u.x - x, u.z - z) - u.reach < NEAR) return false;
    for (let i = 0; i < u.top.length; i += 3) {
      const dx = u.top[i]! - x, dy = u.top[i + 1]! - y, dz = u.top[i + 2]! - z, n = Math.ceil(Math.hypot(dx, dz) / STEP); let shut = false;
      for (let k = 1; k < n && !shut; k++) { const f = k / n; shut = y + dy * f < this.ground(x + dx * f, z + dz * f); }
      if (!shut) return false;
    }
    return true;
  }

  /** Looks at a few things per frame, or at all of them when the view jumped. `open` shows everything. */
  update(eye: Vector3, all: boolean, open: boolean): void {
    const y = eye.y + RAISE, free = open || this.ground(eye.x, eye.z) > eye.y || this.mouths.some((m) => Math.hypot(m.x - eye.x, m.z - eye.z) < MOUTH);
    for (let i = free || all ? this.units.length : PER_FRAME; i > 0; i--) {
      const u = this.units[this.turn = (this.turn + 1) % this.units.length]!, hide = !free && this.behind(u, eye.x, y, eye.z); if (hide === u.hidden) continue;
      u.hidden = hide; u.what.visible = !hide; if (hide) this.hidden.add(u.what); else this.hidden.delete(u.what);
    }
  }

  /** For those who switch the same meshes on and off for another reason. */
  hides(o: Object3D): boolean { return this.hidden.has(o); }
}
