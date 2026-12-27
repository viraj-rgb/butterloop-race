import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import { at, type Chunks, type V3 } from './ring-kit.ts';

/** The people who stand close enough to be looked at: starter, water crew, photographers, mechanics. Jointed figures, about 1.8 m tall, facing +z. */
export type Pose = 'stand' | 'point' | 'camera' | 'crouch' | 'arms' | 'hose';

const SKIN = ['#c98f6b', '#8d5a3c', '#e2b08c', '#6e4630'] as const, HAIR = ['#17120e', '#3b2616', '#7a5a34', '#22262b'] as const;
/** Joints: shoulder offset, elbow and hand per arm; hip to knee to foot per leg. Right arm first. */
interface Rig { readonly hip: number; readonly lean: number; readonly arms: readonly (readonly [V3, V3])[]; readonly legs: readonly (readonly [V3, V3])[] }
const RIGS: Readonly<Record<Pose, Rig>> = {
  stand: { hip: 0.92, lean: 0.02, arms: [[[0.29, 1.16, 0.03], [0.25, 0.92, 0.13]], [[-0.29, 1.16, 0.03], [-0.25, 0.92, 0.11]]], legs: [[[0.12, 0.50, 0.03], [0.14, 0.07, -0.02]], [[-0.12, 0.50, 0.03], [-0.15, 0.07, 0.02]]] },
  point: { hip: 0.92, lean: 0.04, arms: [[[0.34, 1.36, 0.22], [0.36, 1.46, 0.50]], [[-0.30, 1.16, 0.0], [-0.20, 0.98, 0.14]]], legs: [[[0.13, 0.50, 0.08], [0.16, 0.07, 0.10]], [[-0.13, 0.50, -0.02], [-0.17, 0.07, -0.12]]] },
  camera: { hip: 0.90, lean: 0.08, arms: [[[0.26, 1.22, 0.24], [0.08, 1.50, 0.34]], [[-0.26, 1.22, 0.24], [-0.06, 1.46, 0.40]]], legs: [[[0.14, 0.48, 0.10], [0.17, 0.07, 0.12]], [[-0.13, 0.48, 0.02], [-0.18, 0.07, -0.12]]] },
  crouch: { hip: 0.42, lean: 0.26, arms: [[[0.28, 0.72, 0.44], [0.16, 0.62, 0.72]], [[-0.28, 0.72, 0.44], [-0.12, 0.60, 0.72]]], legs: [[[0.17, 0.46, 0.40], [0.17, 0.07, 0.26]], [[-0.16, 0.16, 0.34], [-0.17, 0.10, -0.12]]] },
  arms: { hip: 0.92, lean: -0.02, arms: [[[0.40, 1.60, 0.04], [0.32, 1.92, 0.06]], [[-0.40, 1.60, 0.04], [-0.32, 1.92, 0.06]]], legs: [[[0.14, 0.50, 0.03], [0.20, 0.07, 0.0]], [[-0.14, 0.50, 0.03], [-0.20, 0.07, 0.0]]] },
  hose: { hip: 0.90, lean: 0.10, arms: [[[0.28, 1.10, 0.16], [0.12, 0.98, 0.40]], [[-0.28, 1.10, 0.20], [-0.04, 0.94, 0.52]]], legs: [[[0.14, 0.48, 0.10], [0.17, 0.07, 0.12]], [[-0.14, 0.48, 0.0], [-0.18, 0.07, -0.14]]] },
};

function limb(b: MeshBuilder, from: V3, joint: V3, to: V3, r0: number, r1: number): void { b.bar(from, joint, r0, 7).sphere(joint[0], joint[1], joint[2], r0 * 1.02, 7).bar(joint, to, r1, 7); }

/** Builds one figure at the kit's current placement. */
export function figure(kit: Kit, pose: Pose, vest: string, seed: number): void {
  const rnd = mulberry32(900 + seed * 13), p = kit.get('paint'), rig = RIGS[pose], { hip, lean } = rig, skin = SKIN[Math.floor(rnd() * 4)]!, trousers = ['#23262d', '#343a46', '#4b4336', '#1a1c22'][Math.floor(rnd() * 4)]!, shirt = ['#2b2f38', '#5b6470', '#1d3a5c', '#6b2a22'][Math.floor(rnd() * 4)]!, chest: V3 = [0, hip + 0.48, lean];
  p.colour(trousers).sphere(0, hip, 0, 0.17, 10, 0.8); rig.legs.forEach(([knee, foot], i) => { const e = i ? -1 : 1; p.colour(trousers); limb(p, [e * 0.09, hip, 0], knee, foot, 0.082, 0.062); p.colour('#111215').box(foot[0], Math.max(0, foot[1] - 0.07), foot[2] + 0.05, 0.10, 0.09, 0.26); });
  // Torso as stacked rounds, broader at the shoulders, with a bright vest and its two reflecting bands.
  const y = (t: number): number => hip + 0.02 + t * 0.52, z = (t: number): number => lean * t, wide: readonly number[] = [0.150, 0.155, 0.172, 0.188, 0.150], N = 12, rings = wide.map((w, j) => { const t = j / (wide.length - 1); return Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return p.colour(vest).vertex([Math.cos(a) * w, y(t), z(t) + Math.sin(a) * w * 0.66], [Math.cos(a), 0.1, Math.sin(a)], 0, 0); }); });
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < N; i++) { const a = rings[j]![i]!, b = rings[j]![i + 1]!, c = rings[j + 1]![i]!, d = rings[j + 1]![i + 1]!; p.tri(a, c, b); p.tri(b, c, d); }
  p.sphere(0, y(1), z(1), 0.150, 10, 0.42).colour('#dfe6ea', 1.5); for (const t of [0.28, 0.62]) p.cylinder(0, y(t), z(t), 0.172 + t * 0.022, 0.174 + t * 0.022, 0.045, 12, false);
  rig.arms.forEach(([elbow, hand], i) => { const e = i ? -1 : 1, sh: V3 = [e * 0.205, chest[1] - 0.02, chest[2]]; p.colour(shirt).sphere(sh[0], sh[1], sh[2], 0.070, 7); limb(p, sh, elbow, hand, 0.052, 0.042); p.colour(skin).sphere(hand[0], hand[1], hand[2], 0.050, 7); });
  const hy = hip + 0.76, hz = lean * 1.35; p.colour(skin).cylinder(0, hip + 0.52, lean, 0.055, 0.052, 0.12, 8, false).sphere(0, hy, hz, 0.104, 12, 1.16);
  if (rnd() < 0.62) { p.colour(vest).sphere(0, hy + 0.045, hz - 0.006, 0.112, 12, 0.86).box(0, hy + 0.045, hz + 0.115, 0.15, 0.016, 0.12); } else p.colour(HAIR[Math.floor(rnd() * 4)]!).sphere(0, hy + 0.032, hz - 0.022, 0.110, 12, 1.05);
  if (pose !== 'camera') { p.colour('#15171b'); for (const e of [-1, 1]) p.sphere(e * 0.108, hy, hz, 0.036, 6); } // ear defenders
  else p.colour('#101114').box(0.0, 1.44, 0.36, 0.17, 0.12, 0.09).bar([0, 1.50, 0.42], [0, 1.50, 0.68], 0.055, 10);
}

export const VESTS = { crew: '#e4581a', safety: '#c9e02a', press: '#2f6fb0', blue: '#24486f', red: '#b3260f' } as const;
/** One figure standing on the ground at (x, y, z), turned by `yaw`. */
export function person(chunks: Chunks, x: number, y: number, z: number, yaw: number, pose: Pose, vest: string, seed: number): void { const k = chunks.kit(x, z); k.at(at(x, y, z, yaw), () => figure(k, pose, vest, seed)); }
