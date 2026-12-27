import { BufferAttribute, BufferGeometry, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, RGBAFormat, ShaderMaterial, type Texture, type WebGLCubeRenderTarget } from 'three';
import { smoothstep } from '../core/math.ts';
import { type Terrain, WATER_LEVEL } from '../core/terrain.ts';
import { MOOD_UNIFORMS, mood, SUN_COLOUR } from './environment.ts';
import { HAZE_GLSL, NOISE_GLSL } from './shader-chunks.ts';

/** Tiling ripple normals built from a sum of whole-number waves, so the seams vanish. */
export function rippleTexture(): DataTexture {
  const n = 256, data = new Uint8Array(n * n * 4), waves: [number, number, number, number][] = [];
  let seed = 11; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) { const k = 2 + Math.pow(r(), 1.6) * 30, a = r() * 6.283; waves.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r() * 6.283, 1 / (k + 3)]); }
  // Every wave fits the picture a whole number of times, so one turn of it holds all the values it ever takes.
  const sx = new Float32Array(n * n), sy = new Float32Array(n * n), turn = new Float32Array(n);
  for (const [kx, ky, p, a] of waves) {
    for (let i = 0; i < n; i++) turn[i] = Math.cos((i * 2 * Math.PI) / n + p) * a;
    for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o++) { const c = turn[(kx * x + ky * y) & (n - 1)]!; sx[o]! += c * kx; sy[o]! += c * ky; }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = sx[y * n + x]!, dy = sy[y * n + x]!;
    const o = (y * n + x) * 4; data[o] = 128 + Math.max(-127, Math.min(127, dx * 20)); data[o + 1] = 128 + Math.max(-127, Math.min(127, dy * 20)); data[o + 2] = 255; data[o + 3] = 255;
  }
  const t = new DataTexture(data, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Foam and shallows are painted, so they have to be told how dark it is. The docks were painted for the night. */
const dim = (): number => { if (mood.lamps === undefined) return 1; const k = mood.haze[0] * 0.3 + mood.haze[1] * 0.6 + mood.haze[2] * 0.1; return Math.min(1.25, 0.06 + (k + mood.sunPower * 0.03) * 1.55); };
export function waterMaterial(ripples: Texture, probe: WebGLCubeRenderTarget, flow: boolean, chop = 1): ShaderMaterial {
  return new ShaderMaterial({
    transparent: false, uniforms: { ...MOOD_UNIFORMS, uDim: { value: dim() }, uGlint: { value: SUN_COLOUR.clone().multiplyScalar(mood.sunPower * (mood.rain || mood.snow || mood.fog ? 0.08 : 0.55)) }, tRipple: { value: ripples }, tProbe: { value: probe.texture }, uTime: { value: 0 }, fogDensity: MOOD_UNIFORMS.uHazeDensity },
    vertexShader: /* glsl */ `attribute vec2 water; varying vec3 vW; varying vec2 vD; varying vec2 vUv; void main() { vW = position; vD = water; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform sampler2D tRipple; uniform samplerCube tProbe; uniform float uTime, fogDensity, uDim; uniform vec3 uGlint; varying vec3 vW; varying vec2 vD; varying vec2 vUv;
${HAZE_GLSL}${NOISE_GLSL}
vec2 rip(vec2 p) { return texture2D(tRipple, p).xy * 2.0 - 1.0; }
void main() {
  vec3 rel = vW - cameraPosition; float dist = length(rel); vec3 V = -rel / dist;
  ${flow ? `vec2 p = vec2(vUv.x * 0.12, vUv.y * 0.05); float t = uTime;
  vec2 n = rip(p * 1.4 + vec2(0.0, -t * 0.16)) * 0.6 + rip(p * 3.1 + vec2(0.13, -t * 0.25)) * 0.5;` : `vec2 p = vW.xz; float t = uTime;
  vec2 n = rip(p * 0.011 + t * vec2(0.004, 0.002)) * 0.55 + rip(p * vec2(0.043, 0.037) + t * vec2(-0.010, 0.006)) * 0.55 + rip(p * 0.17 + t * vec2(0.02, 0.026)) * 0.35;`}
  float gusts = smoothstep(0.35, 0.7, fbm3(vW.xz * 0.006 + uTime * 0.004));
  float calm = mix(0.07, 0.17, gusts) * ${(flow ? 2.6 : chop).toFixed(2)};
  ${flow ? '' : 'n += rip(p * 0.71 + t * vec2(-0.05, 0.036)) * 0.42 * smoothstep(46.0, 6.0, dist);'}
  // Far away the ripples average out: the surface turns flat but rough, and what it loses in slope the glitter gains in width.
  float flatten = smoothstep(60.0, 800.0, dist), rough = calm * (0.35 + 0.65 * flatten);
  vec3 N = normalize(vec3(n.x * calm, 1.0, n.y * calm)), Nr = normalize(mix(N, vec3(0.0, 1.0, 0.0), flatten * 0.6));
  float nv = clamp(dot(Nr, V), 0.0, 1.0);
  // Seen at a low angle, rough water shows its near faces, which mirror less and look higher into the sky.
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));
  vec3 R = reflect(-V, Nr); R.y = abs(R.y) + 0.004 + rough * 0.25 * (1.0 - nv);
  vec3 refl = textureLod(tProbe, R, 0.0).rgb * 0.5 + (textureLod(tProbe, R + vec3(0.004, rough * 0.55, 0.0), 0.0).rgb + textureLod(tProbe, R + vec3(-0.004, rough * 0.16 + 0.004, 0.0), 0.0).rgb) * 0.25;
  vec3 L = uSunDir, H = normalize(L + V); float nh = clamp(dot(N, H), 0.0, 1.0), a2 = 0.0016 + rough * rough * 0.75, den = nh * nh * (a2 - 1.0) + 1.0;
  float spec = min(a2 / (3.14159 * den * den) * (0.02 + 0.98 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0)) * 0.25 / (nv + 0.10 + rough), 26.0);
  // The bed shows through the shallows, tinted more the deeper it lies; waves lean light towards the viewer.
  float depth = vD.x, below = max(depth, 0.0) * (0.6 + 0.8 / (nv + 0.35));
  vec3 bed = vec3(0.150, 0.128, 0.092) * exp(-below * vec3(1.30, 0.52, 0.62)), body = mix(vec3(0.011, 0.040, 0.049), vec3(0.030, 0.074, 0.066), exp(-below * 0.35));
  body = (body * (1.0 + 1.8 * max(dot(N.xz, -V.xz), 0.0)) + bed) * uDim;
  vec3 c = mix(body, refl, F) + uGlint * spec * ${flow ? '0.4' : '1.0'};
  // Swash: a thin bright lip that runs up the shore and back, trailing lace.
  float lap = 0.5 + 0.5 * sin(uTime * 0.75 + fbm3(vW.xz * 0.09) * 11.0), torn = vnoise(vW.xz * 1.7 + 3.0) * 0.10, reach = 0.05 + 0.17 * lap + torn;
  float lace = smoothstep(0.40, 0.68, vnoise(vW.xz * 3.1 + vec2(uTime * 0.22, 0.0)) * 0.6 + vnoise(vW.xz * 7.7 - uTime * 0.15) * 0.4);
  float lip = exp(-pow((depth - reach) / 0.045, 2.0)), foam = max(lip * 0.75, (1.0 - smoothstep(reach * 0.4, reach + 0.03, depth)) * lace * 0.65) * smoothstep(-0.02, 0.03, depth) * smoothstep(260.0, 90.0, dist);
  ${flow ? `float wild = vD.y; foam = max(foam, smoothstep(0.62 - 0.35 * wild, 0.95, fbm3(vec2(vUv.x * 0.9, vUv.y * 0.28 - uTime * 1.6)) + 0.25 * wild) * 0.8);` : ''}
  c = mix(c, vec3(0.62, 0.62, 0.61) * uDim, foam);
  c = mix(c, hazeColour(-V), hazeVeil(rel, cameraPosition.y, fogDensity));
  gl_FragColor = vec4(c, 1.0);
}`,
  });
}

function sheet(xs: number[], zs: number[], terrain: Terrain, skip: (x: number, z: number) => boolean): BufferGeometry {
  const pos: number[] = [], water: number[] = [], idx: number[] = [], depth: number[] = [];
  for (const z of zs) for (const x of xs) { const b = terrain.bounds, h = x > b.x0 && z > b.z0 && z < b.z1 ? terrain.height(x, z) : terrain.natural(x, z); pos.push(x, WATER_LEVEL, z); water.push(WATER_LEVEL - h, 0); depth.push(WATER_LEVEL - h); }
  const W = xs.length;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (Math.max(depth[a]!, depth[b]!, depth[c]!, depth[d]!) < -0.4 || skip((xs[i]! + xs[i + 1]!) / 2, (zs[j]! + zs[j + 1]!) / 2)) continue;
    idx.push(a, c, b, b, c, d);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setAttribute('water', new BufferAttribute(Float32Array.from(water), 2)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
const range = (a: number, b: number, step: number) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step);

export class Water {
  readonly group = new Group();
  private readonly mats: ShaderMaterial[] = [];

  constructor(terrain: Terrain, probe: WebGLCubeRenderTarget) {
    const ripples = rippleTexture(), lake = waterMaterial(ripples, probe, false), stream = waterMaterial(ripples, probe, true), fall = fallMaterial();
    this.mats.push(lake, stream, fall);
    const near = sheet(range(-240, 40, 5), range(-800, 960, 5.5), terrain, () => false);
    const far = sheet(range(-2320, -240, 65), range(-1125, 1215, 65), terrain, () => false);
    // Stream down the gorge.
    const g = terrain.gorge, pos: number[] = [], uv: number[] = [], water: number[] = [], idx: number[] = [];
    let row = 0, run = 0, prev: { x: number; y: number; z: number } | null = null;
    for (let along = -106; along <= 560; along += 5, row++) {
      const y = terrain.gorgeFloor(along) - 0.1 - Math.max(0, (along - 300) * 0.002);
      for (let k = -4; k <= 4; k++) {
        const across = k * 3.4 + Math.sin(along * 0.05) * 1.5, x = g.x + g.ax * along - g.az * across, z = g.z + g.az * along + g.ax * across;
        pos.push(x, y, z); uv.push(across, run); water.push(y - terrain.height(x, z), 1 - smoothstep(-100, -60, along) * 0.75);
        if (k === 0) { if (prev) run += 5; prev = { x, y, z }; }
      }
      if (row > 0) for (let k = 0; k < 8; k++) { const a = (row - 1) * 9 + k, b = a + 1, c = a + 9, d = c + 1; idx.push(a, b, c, b, d, c); }
    }
    const s = new BufferGeometry(); s.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); s.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); s.setAttribute('water', new BufferAttribute(Float32Array.from(water), 2)); s.setIndex(idx); s.computeBoundingSphere();
    stream.side = 2;
    for (const [geo, mat] of [[near, lake], [far, lake], [s, stream]] as const) { const m = new Mesh(geo, mat); m.matrixAutoUpdate = false; this.group.add(m); }
    this.group.add(waterfall(terrain, fall));
  }
  update(time: number): void { for (const m of this.mats) m.uniforms.uTime!.value = time % 1000; }
}

function fallMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: 2, uniforms: { ...MOOD_UNIFORMS, uDim: { value: dim() }, uTime: { value: 0 }, fogDensity: MOOD_UNIFORMS.uHazeDensity },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `uniform float uTime, fogDensity, uDim; varying vec2 vUv; varying vec3 vW; ${HAZE_GLSL}${NOISE_GLSL}
void main() {
  float x = vUv.x, y = vUv.y; // 0 at the lip, 1 at the pool
  float speed = uTime * 1.5; float fall = sqrt(y + 0.05) * 5.0 - speed;
  float strands = fbm3(vec2(x * 26.0 + sin(y * 5.0) * 0.4, fall * 1.1)) * 0.65 + fbm3(vec2(x * 70.0, fall * 2.6)) * 0.45;
  float edge = smoothstep(0.0, 0.16, x + (vnoise(vec2(fall, 1.0)) - 0.5) * 0.12) * smoothstep(0.0, 0.16, 1.0 - x + (vnoise(vec2(fall, 9.0)) - 0.5) * 0.12);
  float a = clamp(smoothstep(0.22, 0.62, strands) * 0.95 + 0.25, 0.0, 1.0) * edge * smoothstep(0.0, 0.02, y);
  vec3 c = mix(vec3(0.20, 0.27, 0.34), vec3(0.78, 0.80, 0.86), smoothstep(0.35, 0.85, strands));
  float mist = smoothstep(0.62, 1.0, y); c = mix(c, vec3(0.70, 0.72, 0.78), mist * 0.6); a = max(a, mist * edge * 0.7); c *= uDim;
  vec3 rel = vW - cameraPosition; c = mix(c, hazeColour(normalize(rel)), hazeAmount(rel, cameraPosition.y, fogDensity));
  gl_FragColor = vec4(c, a);
}`,
  });
}

/** A tall curtain at the head of the gorge, in view from the bridge. */
function waterfall(terrain: Terrain, mat: ShaderMaterial): Mesh {
  const g = terrain.gorge, pos: number[] = [], uv: number[] = [], idx: number[] = [], base = terrain.gorgeFloor(-104) - 0.2;
  const lip = Math.max(base + 22, terrain.height(g.x - g.ax * 124, g.z - g.az * 124) + 0.6), rows = 16, cols = 14;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const v = j / rows, u = i / cols, along = -121 + 13 * Math.pow(v, 0.45) + Math.sin(u * 7) * 0.4, across = (u - 0.5) * (15 + 5 * v), y = lip + (base - lip) * v;
    pos.push(g.x + g.ax * along - g.az * across, y, g.z + g.az * along + g.ax * across); uv.push(u, v);
    if (i < cols && j < rows) { const a = j * (cols + 1) + i; idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1); }
  }
  const b = new BufferGeometry(); b.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); b.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); b.setIndex(idx); b.computeBoundingSphere();
  const m = new Mesh(b, mat); m.matrixAutoUpdate = false; m.renderOrder = 2; return m;
}
