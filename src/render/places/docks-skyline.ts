import { Mesh, ShaderMaterial, Vector4 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import { mood, MOOD_UNIFORMS, SUN_COLOUR } from '../environment.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import { type Chunks, decal, NEON_UV } from './docks-chunks.ts';
import { SIGNS, TOWER_COUNT } from './docks-labels.ts';
import type { Halos } from './docks-lights.ts';

const hex = (...v: number[]): string => '#' + v.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');

/**
 * The city across the water: a single mesh of towers whose windows are drawn by the shader from
 * the facade coordinates, so thousands of lit rooms cost nothing.
 */
/** Sunlight on the facades, and how much of the window light is left (w). */
const daylight = (): Vector4 => { const k = mood.sunPower * 0.30, lamps = mood.lamps ?? 1; return new Vector4(SUN_COLOUR.r * k, SUN_COLOUR.g * k, SUN_COLOUR.b * k, lamps * lamps); };
function skylineMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uDaylit: { value: daylight() } }, defines: mood.lamps === undefined ? {} : { DAYLIT: 1 },
    vertexShader: /* glsl */ `attribute vec3 color; varying vec3 vSeed; varying vec2 vUv; varying vec3 vW, vN; varying float vSide;
void main() { vN = normal; vSeed = color; vUv = uv; vW = position; vSide = abs(normal.y); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float fogDensity; uniform vec4 uDaylit; varying vec3 vSeed; varying vec2 vUv; varying vec3 vW, vN; varying float vSide; ${HAZE_GLSL}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec3 base = vec3(0.018, 0.022, 0.032) * (0.7 + vSeed.r * 0.6);
  vec3 c = base;
  if (vSide < 0.5) {
    // Floors 3.6 m, bays 3 m; a window fills most of each cell.
    // From far off several rooms share a cell, so a distant tower still shows lit and dark patches.
    vec2 full = vec2(vUv.x / (3.2 + vSeed.r * 1.6), vUv.y / 3.8); float merge = exp2(clamp(ceil(log2(max(max(fwidth(full.x), fwidth(full.y)), 1e-4) * 3.4)), 0.0, 3.0)); vec2 cell = full / merge, id = floor(cell), f = fract(cell);
    float frame = step(0.14, f.x) * step(f.x, 0.86) * step(0.22, f.y) * step(f.y, 0.86);
    float lit = step(1.0 - vSeed.g, h21(id + vSeed.r * 91.0));
    float band = step(0.5, fract(id.y * 0.21 + vSeed.r * 7.0)) * step(0.85, vSeed.b); // whole lit floors in some towers
    lit = max(lit, band * step(0.3, h21(id.yy + 3.1)));
    vec3 warm = vec3(1.0, 0.68, 0.34), cool = vec3(0.62, 0.78, 1.0);
    vec3 room = mix(warm, cool, step(vSeed.b, h21(id * 1.7 + 4.0))) * (0.5 + 1.4 * h21(id + 17.0)) / (0.8 + 0.2 * merge);
    // Far away the cells shrink below a pixel: blend to their average instead of sparkling.
    float px = max(fwidth(full.x), fwidth(full.y)) / merge, avg = vSeed.g * 0.6;
    vec3 near = room * lit * frame, far = mix(warm, cool, vSeed.b) * avg * 0.9;
    c += mix(near, far, smoothstep(0.25, 0.7, px)) * 1.15;
    // Street light washes the feet of the towers; some have lit edges between their floors.
    c += vec3(1.0, 0.52, 0.22) * exp(-max(vUv.y, 0.0) / 11.0) * 0.16 + mix(vec3(0.25, 0.5, 1.0), vec3(1.0, 0.35, 0.6), step(0.5, fract(vSeed.b * 9.0))) * smoothstep(0.90, 0.97, fract(vUv.y / 45.6)) * step(0.72, fract(vSeed.r * 13.0)) * 0.5;
  }
  #ifdef DAYLIT
  {
    // By daylight: concrete and glass with the same windows, dark where nobody left the light on.
    vec3 wall = mix(vec3(0.42, 0.41, 0.40), vec3(0.30, 0.34, 0.39), step(0.5, vSeed.b)) * (0.7 + 0.5 * vSeed.r);
    float sun = max(dot(normalize(vN), uSunDir), 0.0), glass = 0.0;
    if (vSide < 0.5) { vec2 cell = vec2(vUv.x / (3.2 + vSeed.r * 1.6), vUv.y / 3.8), f = fract(cell); float px = max(fwidth(cell.x), fwidth(cell.y)); glass = mix(step(0.14, f.x) * step(f.x, 0.86) * step(0.22, f.y) * step(f.y, 0.86), 0.46, smoothstep(0.25, 0.7, px)); }
    vec3 lit = uDaylit.rgb * sun + uHazeColour * 0.75; vec3 day = mix(wall * lit, uHazeColour * (0.30 + 0.35 * sun), glass * 0.75);
    c = day + max(c - base, 0.0) * uDaylit.a;
  }
  #endif
  vec3 rel = vW - cameraPosition;
  c = mix(c, hazeColour(normalize(rel)), hazeAmount(rel, cameraPosition.y, fogDensity) * 0.85);
  gl_FragColor = vec4(c, 1.0);
}`,
  });
}

const CROWNS = ['#38b8ff', '#ff4fa0', '#ffb03a', '#a070ff', '#40e0b0'] as const;

/** Towers across the water to the west and north, and behind the port to the east and south. Returns the mesh; tower signs and roof lights go to `chunks` and `halos`. */
export function buildSkyline(chunks: Chunks, halos: Halos): Mesh {
  const b = new MeshBuilder(), rnd = mulberry32(2718), own = mulberry32(1618);
  const tower = (x: number, z: number, w: number, d: number, h: number) => {
    const seed = rnd(), lit = 0.16 + rnd() * 0.3, mode = rnd();
    // The vertex colour carries the tower's seed (as stored, after sRGB decoding): pattern, share of lit rooms, mood.
    b.colour(hex(seed, Math.pow(lit, 1 / 2.2), mode));
    b.box(x, -2, z, w, h + 2, d, 1, 1);
    // A stepped top on some.
    if (rnd() < 0.4) b.box(x, h, z, w * 0.62, h * 0.12 + 4, d * 0.62, 1, 1);
    // Wings, plant rooms and masts, so no two outlines are the same box.
    if (h > 34 && own() < 0.55) b.box(x + (own() < 0.5 ? -1 : 1) * w * 0.42, -2, z + d * 0.1, w * 0.4, h * (0.45 + own() * 0.35), d * 0.8, 1, 1); if (own() < 0.7) b.box(x + w * 0.18, h, z - d * 0.1, w * 0.34, 3 + own() * 4, d * 0.4, 1, 1);
    if (h > 80 && own() < 0.6) { const p = chunks.kit(x, z).get('paint').colour('#7d858c'), top = h + (h * 0.12 + 4) * 0.9, up = 14 + own() * 26; p.bar([x, h, z], [x, top + up, z], 0.6, 5); halos.add(x, top + up + 1, z, 4.5, '#ff2a1a', 1.2); }
    if (h > 55 && own() < 0.32) { const g = chunks.kit(x, z).get('glow').colour(CROWNS[Math.floor(own() * CROWNS.length)]!, 1.5), y = h - 1; g.box(x, y, z + d / 2 + 0.2, w, 0.9, 0.3).box(x, y, z - d / 2 - 0.2, w, 0.9, 0.3).box(x + w / 2 + 0.2, y, z, 0.3, 0.9, d).box(x - w / 2 - 0.2, y, z, 0.3, 0.9, d); }
    if (h > 90 || rnd() < 0.3) halos.add(x, h + (rnd() < 0.4 ? h * 0.12 + 4 : 0) + 1.5, z, 5, '#ff2a1a', 1.2);
    if (h > 70 && rnd() < 0.45) {
      // A neon name near the top, on the face towards the docks.
      const cell = SIGNS.tower[Math.floor(rnd() * TOWER_COUNT)]!, sw = Math.min(w, d) * 0.9, sh = sw * 0.375, k = chunks.kit(x, z);
      const faceX = x < -300, nk = k.get('wood').colour('#ffffff', 2.4), y = h - sh - 4;
      if (faceX) { const fx = x + w / 2 + 0.4; decal(nk, [fx, y, z + sw / 2], [fx, y, z - sw / 2], [fx, y + sh, z - sw / 2], [fx, y + sh, z + sw / 2], cell, NEON_UV); }
      else { const fz = z + d / 2 + 0.4; decal(nk, [x - sw / 2, y, fz], [x + sw / 2, y, fz], [x + sw / 2, y + sh, fz], [x - sw / 2, y + sh, fz], cell, NEON_UV); }
    }
  };
  // West bank, beyond the ship.
  for (let i = 0; i < 70; i++) { const z = -1300 + rnd() * 2400, x = -620 - rnd() * 900, near = 1 - (-x - 620) / 900; tower(x, z, 22 + rnd() * 30, 22 + rnd() * 30, 30 + rnd() * rnd() * 190 * (0.6 + near * 0.6)); }
  // North bank.
  for (let i = 0; i < 60; i++) { const x = -500 + rnd() * 1700, z = -760 - rnd() * 800; tower(x, z, 22 + rnd() * 30, 22 + rnd() * 30, 26 + rnd() * rnd() * 170); }
  // Inland, east and south of the port, so no view ends in the dark.
  for (let i = 0; i < 64; i++) { const z = -640 + own() * 2300, x = 1180 + own() * 900; tower(x, z, 24 + own() * 30, 24 + own() * 30, 18 + own() * own() * 150); }
  for (let i = 0; i < 60; i++) { const x = -20 + own() * 1500, z = 900 + own() * 800; tower(x, z, 24 + own() * 30, 24 + own() * 30, 18 + own() * own() * 140); }
  for (let i = 0; i < 34; i++) tower(1120 + own() * 40, -290 + i * 56, 30, 46, 7 + own() * 12); for (let i = 0; i < 26; i++) tower(-10 + i * 46, 830 + own() * 40, 44, 28, 7 + own() * 12);
  // A nearer row on the west bank gives the skyline a middle.
  for (let i = 0; i < 26; i++) tower(-600 - own() * 70, -1150 + i * 78, 26 + own() * 16, 30 + own() * 18, 22 + own() * own() * 74);
  // Low waterfront sheds in front of the towers.
  for (let i = 0; i < 40; i++) tower(-560 - rnd() * 40, -1200 + i * 60, 30, 50, 8 + rnd() * 10);
  for (let i = 0; i < 30; i++) tower(-450 + i * 55, -700 - rnd() * 40, 48, 30, 8 + rnd() * 10);
  const m = new Mesh(b.build(), skylineMaterial()); m.matrixAutoUpdate = false;
  return m;
}
