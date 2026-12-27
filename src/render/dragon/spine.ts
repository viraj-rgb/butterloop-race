import { clamp, lerp, smoothstep } from '../../core/math.ts';

/** The dragon's body follows the way its head has gone, like a train on its rails, with a swimming wave on top. */

export const NODES = 96;
/** The dragon is modelled in its own units; this many metres each. All `u` below are in those units, counted from the neck joint towards the tail. */
export const SIZE = 1.5;
/** Between nodes, and where node 0 lies: ahead of the joint, at the tip of the snout. */
export const NODE_STEP = 0.61, FIRST_U = -8;
export const BODY_LENGTH = (NODES - 1) * NODE_STEP + FIRST_U;
/** The part that bends when the head looks aside. */
const NECK = 11, NECK_NODE = Math.ceil((NECK - FIRST_U) / NODE_STEP), JOINT_NODE = Math.round(-FIRST_U / NODE_STEP);
const TRAIL_STEP = 0.5, TRAIL = 220, GAP = NODE_STEP * SIZE;

export interface Vec { x: number; y: number; z: number }
export const vec = (x = 0, y = 0, z = 0): Vec => ({ x, y, z });
export const unit = (v: Vec): Vec => { const l = Math.hypot(v.x, v.y, v.z) || 1; v.x /= l; v.y /= l; v.z /= l; return v; };

export interface Swim { /** Sideways and up-and-down size of the wave, metres. */ readonly side: number; readonly lift: number; /** Where the wave is in its cycle, radians. */ readonly phase: number }

export class Spine {
  /** Three rows of NODES texels: place and size, right-hand side, upwards. Feeds the vertex shaders. */
  readonly data = new Float32Array(NODES * 4 * 3);
  /** Where the head joins the neck, and which way it points. */
  readonly joint = vec(); readonly forward = vec(0, 0, 1); readonly up = vec(0, 1, 0); readonly right = vec(1, 0, 0);
  private readonly trail = new Float32Array(TRAIL * 3); private at = 0;
  private readonly tip = vec(); private left = 0;
  private readonly p = new Float32Array(NODES * 3); private readonly q = vec(); private readonly dir = vec();

  /** Lays the whole body along a line of points, first the tail, last the neck. */
  lay(points: readonly Vec[]): void {
    let k = points.length - 1, a = points[k]!, room = 0; this.tip.x = a.x; this.tip.y = a.y; this.tip.z = a.z; this.left = 0; this.at = 0;
    const cursor = vec(a.x, a.y, a.z);
    for (let i = 0; i < TRAIL; i++) {
      this.put(-i, cursor.x, cursor.y, cursor.z); let need = TRAIL_STEP;
      while (need > 0) {
        const b = points[Math.max(0, k - 1)]!, first = k <= 0, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
        if (first) { const c = points[0]!, d = points[1] ?? vec(c.x, c.y, c.z - 1), l = Math.hypot(d.x - c.x, d.y - c.y, d.z - c.z) || 1; cursor.x -= ((d.x - c.x) / l) * need; cursor.y -= ((d.y - c.y) / l) * need; cursor.z -= ((d.z - c.z) / l) * need; need = 0; break; }
        if (len - room > need) { room += need; const f = room / len; cursor.x = a.x + dx * f; cursor.y = a.y + dy * f; cursor.z = a.z + dz * f; need = 0; } else { need -= len - room; room = 0; a = b; k--; cursor.x = a.x; cursor.y = a.y; cursor.z = a.z; }
      }
    }
  }
  private put(i: number, x: number, y: number, z: number): void { const o = (((i % TRAIL) + TRAIL) % TRAIL) * 3; this.trail[o] = x; this.trail[o + 1] = y; this.trail[o + 2] = z; }

  /** Moves the neck to a new place; the body will follow the same way. */
  advance(x: number, y: number, z: number): void {
    const { tip } = this; let dx = x - tip.x, dy = y - tip.y, dz = z - tip.z, d = Math.hypot(dx, dy, dz); if (d < 1e-5) return;
    dx /= d; dy /= d; dz /= d;
    while (this.left + d >= TRAIL_STEP) { const go = TRAIL_STEP - this.left; tip.x += dx * go; tip.y += dy * go; tip.z += dz * go; this.at++; this.put(this.at, tip.x, tip.y, tip.z); this.left = 0; d -= go; }
    tip.x = x; tip.y = y; tip.z = z; this.left += d;
  }

  /** A place that many metres behind the neck, along the way it came. */
  private behind(u: number, out: Vec): void {
    const f = clamp((u - this.left) / TRAIL_STEP, -1, TRAIL - 3), T = this.trail;
    if (f < 0) { const o = (((this.at % TRAIL) + TRAIL) % TRAIL) * 3, k = this.left > 1e-4 ? u / this.left : 0; out.x = lerp(this.tip.x, T[o]!, k); out.y = lerp(this.tip.y, T[o + 1]!, k); out.z = lerp(this.tip.z, T[o + 2]!, k); return; }
    const i = Math.floor(f), t = f - i, a = (((this.at - i) % TRAIL) + TRAIL) % TRAIL * 3, b = (((this.at - i - 1) % TRAIL) + TRAIL) % TRAIL * 3;
    out.x = lerp(T[a]!, T[b]!, t); out.y = lerp(T[a + 1]!, T[b + 1]!, t); out.z = lerp(T[a + 2]!, T[b + 2]!, t);
  }

  /**
   * Works out every node. `look` is the way the head should point, or null for straight ahead;
   * `size(u)` the body's radius at u metres behind the neck.
   */
  solve(look: Vec | null, lookWeight: number, swim: Swim, radius: Float32Array): void {
    const { p, q, dir, data } = this;
    for (let i = JOINT_NODE; i < NODES; i++) { const u = FIRST_U + i * NODE_STEP; this.behind(Math.max(0, u) * SIZE, q); p[i * 3] = q.x; p[i * 3 + 1] = q.y; p[i * 3 + 2] = q.z; }
    this.smooth(); this.wave(swim); this.bend(look, lookWeight);
    // Frames, carried along from the neck so the body never twists suddenly, and always drawn back upright.
    let ux = 0, uy = 1, uz = 0;
    for (let i = 0; i < NODES; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(NODES - 1, i + 1) * 3, o = i * 3; dir.x = p[a]! - p[b]!; dir.y = p[a + 1]! - p[b + 1]!; dir.z = p[a + 2]! - p[b + 2]!; unit(dir);
      // Lean into bends: the second difference points to the inside.
      const cx = p[a]! + p[b]! - 2 * p[o]!, cz = p[a + 2]! + p[b + 2]! - 2 * p[o + 2]!, pull = i === 0 ? 1 : 0.10 * (1 - dir.y * dir.y) + 0.004, lean = i > 0 && i < NODES - 1 ? 9 : 0;
      ux += (cx * lean - ux) * pull; uy += (1 - uy) * pull; uz += (cz * lean - uz) * pull;
      const k = ux * dir.x + uy * dir.y + uz * dir.z; ux -= dir.x * k; uy -= dir.y * k; uz -= dir.z * k; let l = Math.hypot(ux, uy, uz);
      if (l < 1e-3) { ux = -dir.y * dir.x; uy = 1 - dir.y * dir.y; uz = -dir.y * dir.z + 0.01; l = Math.hypot(ux, uy, uz) || 1; } ux /= l; uy /= l; uz /= l;
      const rx = uy * dir.z - uz * dir.y, ry = uz * dir.x - ux * dir.z, rz = ux * dir.y - uy * dir.x, w = i * 4, r = NODES * 4 + w, t = NODES * 8 + w;
      data[w] = p[o]!; data[w + 1] = p[o + 1]!; data[w + 2] = p[o + 2]!; data[w + 3] = radius[i]! * SIZE; data[r] = rx; data[r + 1] = ry; data[r + 2] = rz; data[t] = ux; data[t + 1] = uy; data[t + 2] = uz;
      if (i === JOINT_NODE) { this.joint.x = p[o]!; this.joint.y = p[o + 1]!; this.joint.z = p[o + 2]!; this.forward.x = dir.x; this.forward.y = dir.y; this.forward.z = dir.z; this.up.x = ux; this.up.y = uy; this.up.z = uz; this.right.x = rx; this.right.y = ry; this.right.z = rz; }
    }
  }

  /** The trail is made of straight pieces; a light smoothing makes it a curve. */
  private smooth(): void { const { p } = this; for (let n = 0; n < 2; n++) for (let i = JOINT_NODE + 1; i < NODES - 1; i++) for (let k = 0; k < 3; k++) { const o = i * 3 + k; p[o] = p[o]! * 0.5 + (p[o - 3]! + p[o + 3]!) * 0.25; } }

  private wave({ side, lift, phase }: Swim): void {
    if (side === 0 && lift === 0) return;
    const { p } = this;
    for (let i = JOINT_NODE; i < NODES; i++) {
      const u = FIRST_U + i * NODE_STEP, k = smoothstep(0, 20, u), a = phase - u * 0.29, b = Math.min(NODES - 1, i + 3) * 3, c = Math.max(JOINT_NODE, i - 3) * 3;
      const dx = p[c]! - p[b]!, dz = p[c + 2]! - p[b + 2]!, l = Math.hypot(dx, dz) || 1, s = Math.sin(a) * side * k; this.wx[i] = (-dz / l) * s; this.wz[i] = (dx / l) * s; this.wy[i] = Math.sin(a * 0.83 + 1.3) * lift * k;
    }
    for (let i = JOINT_NODE; i < NODES; i++) { const o = i * 3; p[o] = p[o]! + this.wx[i]!; p[o + 1] = p[o + 1]! + this.wy[i]!; p[o + 2] = p[o + 2]! + this.wz[i]!; }
  }
  private readonly wx = new Float32Array(NODES); private readonly wy = new Float32Array(NODES); private readonly wz = new Float32Array(NODES);

  /** Rebuilds the neck node by node so that it turns evenly from the body's direction to the head's. */
  private bend(look: Vec | null, weight: number): void {
    const { p, dir, q } = this, n = NECK_NODE * 3; dir.x = p[n - 3]! - p[n]!; dir.y = p[n - 2]! - p[n + 1]!; dir.z = p[n - 1]! - p[n + 2]!; unit(dir);
    const j = JOINT_NODE * 3; q.x = p[j]! - p[j + 3]!; q.y = p[j + 1]! - p[j + 4]!; q.z = p[j + 2]! - p[j + 5]!; if (Math.hypot(q.x, q.y, q.z) < 1e-4) { q.x = dir.x; q.y = dir.y; q.z = dir.z; } unit(q);
    if (look && weight > 0) {
      for (let i = NECK_NODE - 1; i >= JOINT_NODE; i--) {
        const f = (NECK_NODE - i) / (NECK_NODE - JOINT_NODE), o = i * 3, w = weight * smoothstep(0, 1, f);
        // Straight ahead at the body, all the way round at the head.
        dir.x = p[o]! - p[o + 3]!; dir.y = p[o + 1]! - p[o + 4]!; dir.z = p[o + 2]! - p[o + 5]!; unit(dir); dir.x = lerp(dir.x, look.x, w); dir.y = lerp(dir.y, look.y, w); dir.z = lerp(dir.z, look.z, w); unit(dir);
        this.wx[i] = dir.x; this.wy[i] = dir.y; this.wz[i] = dir.z;
      }
      for (let i = NECK_NODE - 1; i >= JOINT_NODE; i--) { const o = i * 3; p[o] = p[o + 3]! + this.wx[i]! * GAP; p[o + 1] = p[o + 4]! + this.wy[i]! * GAP; p[o + 2] = p[o + 5]! + this.wz[i]! * GAP; }
      q.x = this.wx[JOINT_NODE]!; q.y = this.wy[JOINT_NODE]!; q.z = this.wz[JOINT_NODE]!;
    }
    for (let i = JOINT_NODE - 1; i >= 0; i--) { const o = i * 3; p[o] = p[o + 3]! + q.x * GAP; p[o + 1] = p[o + 4]! + q.y * GAP; p[o + 2] = p[o + 5]! + q.z * GAP; }
  }

  /** Place, right, up and forward at `u` behind the neck, for the legs. */
  frame(u: number, at: Vec, right: Vec, up: Vec, fwd: Vec): void {
    const f = clamp((u - FIRST_U) / NODE_STEP, 0, NODES - 1.001), i = Math.floor(f), t = f - i, D = this.data, a = i * 4, r = NODES * 4 + a, w = NODES * 8 + a;
    at.x = lerp(D[a]!, D[a + 4]!, t); at.y = lerp(D[a + 1]!, D[a + 5]!, t); at.z = lerp(D[a + 2]!, D[a + 6]!, t);
    right.x = D[r]!; right.y = D[r + 1]!; right.z = D[r + 2]!; up.x = D[w]!; up.y = D[w + 1]!; up.z = D[w + 2]!;
    fwd.x = right.y * up.z - right.z * up.y; fwd.y = right.z * up.x - right.x * up.z; fwd.z = right.x * up.y - right.y * up.x;
  }
}

/** How thick the dragon is along its length, metres of radius. Zero on the head, which is a mesh of its own. */
export function girth(u: number): number {
  if (u < -1.6) return 0.05;
  const neck = lerp(1.02, 1.18, smoothstep(-1.6, 3, u)), chest = lerp(neck, 1.62, smoothstep(4, 13, u)), hip = lerp(chest, 1.40, smoothstep(20, 32, u));
  const tail = smoothstep(BODY_LENGTH - 0.5, 30, u); return u < 30 ? hip : 1.40 * Math.pow(tail, 0.72) + 0.06;
}
export function girths(): Float32Array { return Float32Array.from({ length: NODES }, (_, i) => girth(FIRST_U + i * NODE_STEP)); }
