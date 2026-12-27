export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => clamp01((v - a) / (b - a));
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = invLerp(a, b, v);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach: `rate` is in 1/s. */
export const damp = (current: number, target: number, rate: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-rate * dt));
/** Same bits as `((v % n) + n) % n`, without the slow division for values within one turn: laps and ghosts depend on them. */
export function mod(v: number, n: number): number {
  if (v > -n && v < n) { const t = v + n; return t < n ? t : t < 2 * n ? t - n : 0; }
  return ((v % n) + n) % n;
}
export const TAU = Math.PI * 2;
export const wrapAngle = (a: number): number => mod(a + Math.PI, TAU) - Math.PI;

/** Small seeded generator so the world is identical on every load. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise with quintic interpolation, range 0..1. */
export function noise2(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x: number, z: number, octaves: number, gain = 0.5, lacunarity = 2.03): number {
  let sum = 0, amp = 0.5, norm = 0, fx = x, fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(fx, fz);
    norm += amp;
    amp *= gain;
    // Rotate between octaves to hide the lattice.
    const nx = (fx * 0.8 - fz * 0.6) * lacunarity + 17.3;
    fz = (fx * 0.6 + fz * 0.8) * lacunarity - 9.1;
    fx = nx;
  }
  return sum / norm;
}

export function ridged(x: number, z: number, octaves: number): number {
  let sum = 0, amp = 0.5, norm = 0, fx = x, fz = z, prev = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(fx, fz) * 2 - 1);
    const v = n * n * prev;
    prev = clamp01(n * 1.4);
    sum += amp * v;
    norm += amp;
    amp *= 0.5;
    const nx = (fx * 0.8 - fz * 0.6) * 2.07 + 31.7;
    fz = (fx * 0.6 + fz * 0.8) * 2.07 + 11.9;
    fx = nx;
  }
  return sum / norm;
}
