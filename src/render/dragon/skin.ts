import { Color, DoubleSide, type IUniform, MeshStandardMaterial, type Texture, Vector3 } from 'three';
import { FAST_NOISE_GLSL, NOISE_UNIFORMS, patchMaterial } from '../shader-chunks.ts';
import { FIRST_U, NODE_STEP, NODES, SIZE } from './spine.ts';

/** Surfaces of the living dragon: scaled hide bent along the spine, the sculpted head and legs, hair and eyes. */

export interface WyrmUniforms extends Record<string, IUniform> {
  tSpine: IUniform<Texture | null>;
  /** Radians, one breath per turn; seconds; 0..1 heat in the throat; 0 day .. 1 night. */
  uBreath: IUniform<number>; uTime: IUniform<number>; uThroat: IUniform<number>; uDark: IUniform<number>;
  /** 0 shut .. 1 open eyelids, and which way the pupils point in the head's own axes. */
  uLids: IUniform<number>; uGaze: IUniform<Vector3>;
  /** 0 wings folded .. 1 stretched out; radians of the wing beat. */
  uSpread: IUniform<number>; uBeat: IUniform<number>;
}
export const wyrmUniforms = (): WyrmUniforms => ({ tSpine: { value: null }, uBreath: { value: 0 }, uTime: { value: 0 }, uThroat: { value: 0 }, uDark: { value: 0 }, uLids: { value: 1 }, uGaze: { value: new Vector3(0, 0, 1) }, uSpread: { value: 0 }, uBeat: { value: 0 } });

/** Reads the spine: `f` is a node number with a fraction. */
export const SPINE_GLSL = /* glsl */ `
uniform highp sampler2D tSpine;
void spineAt(float f, out vec4 c, out vec3 r, out vec3 u) {
  float g = clamp(f, 0.0, ${NODES - 1}.0); int i = int(min(floor(g), ${NODES - 2}.0)); float t = g - float(i);
  c = mix(texelFetch(tSpine, ivec2(i, 0), 0), texelFetch(tSpine, ivec2(i + 1, 0), 0), t);
  r = normalize(mix(texelFetch(tSpine, ivec2(i, 1), 0).xyz, texelFetch(tSpine, ivec2(i + 1, 1), 0).xyz, t));
  u = normalize(mix(texelFetch(tSpine, ivec2(i, 2), 0).xyz, texelFetch(tSpine, ivec2(i + 1, 2), 0).xyz, t));
  // Past the end of the tail: straight on.
  c.xyz -= cross(r, u) * (f - g) * ${(NODE_STEP * SIZE).toFixed(3)};
}`;

/** Where the ring vertex (node, angle) lies, and its normal. Shared by the picture and nothing else, so the shadow can be simpler. */
const BODY_GLSL = /* glsl */ `${SPINE_GLSL}
uniform float uBreath; varying vec3 vHide;
vec3 bodyNormal, bodyPlace;
void bodyAt(vec3 at) {
  vec4 c; vec3 r, u; spineAt(at.x, c, r, u); float a = at.y, along = ${FIRST_U.toFixed(1)} + at.x * ${NODE_STEP.toFixed(3)};
  float chest = exp(-pow((along - 13.0) / 6.0, 2.0)), hip = exp(-pow((along - 32.0) / 4.0, 2.0)), swell = 1.0 + 0.045 * sin(uBreath) * chest;
  float side = sin(a), up = cos(a), flat_ = smoothstep(-0.55, -1.0, up) * 0.10, ridge = smoothstep(0.90, 1.0, up) * 0.09, muscle = (chest + hip) * 0.10 * side * side;
  bodyNormal = normalize(r * side + u * up); bodyPlace = c.xyz + bodyNormal * c.w * (swell - flat_ + ridge + muscle); vHide = vec3(along, a, c.w * ${(1 / SIZE).toFixed(6)});
}`;

const SCALE_GLSL = /* glsl */ `
/** Overlapping scales in rows; p.y runs towards the tail. Gives (tip side distance 0..1, height, random). */
vec3 scaleAt(vec2 p) {
  float row = floor(p.y); vec3 best = vec3(0.0);
  for (int k = 1; k >= 0; k--) {
    float y0 = row - float(k), shift = 0.5 * mod(y0, 2.0), cx = floor(p.x - shift) + 0.5 + shift; vec2 q = vec2((p.x - cx) * 2.0, p.y - y0 - 1.0);
    float r = q.y > 0.0 ? length(q) : abs(q.x); if (r < 1.0 || k == 0) { best = vec3(min(r, 1.0), (p.y - y0) * 0.5, hash21(vec2(cx * 1.7, y0))); break; }
  }
  return best;
}
vec3 bentNormal(vec3 n, float h, vec3 eye) { vec3 px = dFdx(-eye), py = dFdy(-eye); px -= n * dot(px, n); py -= n * dot(py, n); /* the smooth surface, not the flat triangle */ vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2), b = abs(det) * n - g; return dot(b, b) > 1e-24 ? normalize(b) : n; }`;

/** Jade back, gold rims, cream belly plates; a little colour of the sky slides over the wet scales. */
const HIDE_COLOUR = /* glsl */ `
vec3 hideColour(float back, float belly, vec3 s, float close, float worn) {
  vec3 deep = vec3(0.004, 0.034, 0.040), jade = vec3(0.012, 0.150, 0.092), gold = vec3(0.62, 0.34, 0.075);
  vec3 c = mix(jade, deep, back); c = mix(c, vec3(0.10, 0.30, 0.09), smoothstep(-0.05, 0.42, belly) * 0.55); c *= mix(1.0, 0.66 + 0.62 * s.z, close); c *= mix(0.86, mix(0.30, 1.15, smoothstep(0.12, 0.85, s.y)), close);
  float rim = smoothstep(0.80, 0.90, s.x) * (1.0 - smoothstep(0.965, 1.0, s.x)) * smoothstep(0.45, 0.75, s.y);
  c = mix(c, gold, max(rim * 0.85 * close, 0.10 * (1.0 - close))); return c * (0.80 + 0.35 * worn);
}`;

export function hideMaterial(u: WyrmUniforms, simple: boolean): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ roughness: 0.34, metalness: 0.12 }), {
    key: `wyrm-hide-${simple}`, sheltered: true, uniforms: { ...u, ...NOISE_UNIFORMS }, vertexPars: BODY_GLSL,
    vertex: [['beginnormal_vertex', 'bodyAt(position); vec3 objectNormal = bodyNormal;'], ['begin_vertex', 'vec3 transformed = bodyPlace;']],
    fragmentPars: `${FAST_NOISE_GLSL}\nvarying vec3 vHide; uniform float uTime, uThroat, uDark;\n${SCALE_GLSL}\n${HIDE_COLOUR}`,
    fragment: [
      ['color_fragment', `#self
  float girth = max(vHide.z, 0.12), up = cos(vHide.y), rows = 32.0;
  vec2 grid = vec2(vHide.y * rows * 0.1591549, 0.0);
  // Rings of the tail would slide if their number followed the girth, so the rows keep one spacing per part of the body.
  grid.y = vHide.x < 30.0 ? vHide.x * 3.0 : 90.0 + (vHide.x - 30.0) * 3.0 + (vHide.x - 30.0) * (vHide.x - 30.0) * 0.055;
  float wide = max(fwidth(grid.x) > 3.0 ? 0.1 : fwidth(grid.x), fwidth(grid.y)), close = 1.0 - smoothstep(0.22, 0.75, wide), belly = smoothstep(-0.62, -0.70, up);
  vec3 s = close * (1.0 - belly) > 0.01 ? scaleAt(grid) : vec3(0.5, 0.6, 0.5); float worn = fbm3(vec2(vHide.x * 0.35, vHide.y * 1.4));
  // Belly: broad plates, each overlapping the next.
  float plate = fract(vHide.x * 1.05), seam = smoothstep(0.0, 0.10, plate) * (1.0 - smoothstep(0.93, 1.0, plate)), closePlate = 1.0 - smoothstep(0.25, 0.8, fwidth(vHide.x) * 1.05);
  vec3 cream = mix(vec3(0.50, 0.32, 0.13), vec3(0.78, 0.60, 0.34), plate) * mix(0.75, 0.35 + 0.65 * seam, closePlate) * (0.75 + 0.35 * worn);
  diffuseColor.rgb = mix(hideColour(smoothstep(0.1, 0.95, up), -up, s, close, worn), cream, belly);
  float relief = mix((s.y * 0.75 - smoothstep(0.86, 1.0, s.x) * 0.55) * close * 0.085, (plate * 0.5 * seam) * closePlate * 0.16, belly) * min(1.0, girth);
  // The first metre lies inside the head, and shows as the back of the throat: dark folds, and the furnace behind them.
  float gullet = smoothstep(-0.10, -0.30, vHide.x), deep = smoothstep(-0.4, -1.4, vHide.x); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.035, 0.022) * (1.0 - 0.95 * smoothstep(0.1, 0.6, deep)), gullet); relief *= 1.0 - gullet; belly *= 1.0 - gullet;`],
      ['roughnessmap_fragment', 'float roughnessFactor = mix(mix(0.42, 0.24 + 0.16 * s.z + 0.2 * smoothstep(0.8, 1.0, s.x), close), 0.5, belly);'],
      ['metalnessmap_fragment', 'float metalnessFactor = mix(0.22, 0.05, belly);'],
      ...(simple ? [] : [['normal_fragment_maps', '#self\n normal = bentNormal(normal, relief, vViewPosition);'] as const]),
      ['emissivemap_fragment', `#self
  { vec3 eye = normalize(vViewPosition); float graze = 1.0 - max(dot(normal, eye), 0.0); totalEmissiveRadiance += vec3(0.02, 0.07, 0.10) * pow(graze, 3.0) * (1.0 - belly) * (1.0 - 0.7 * uDark);
    totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(6.0, 1.5, 0.16) * uThroat * (0.25 + smoothstep(0.15, 0.75, deep) * (1.2 + 0.4 * sin(uTime * 23.0 + vHide.y * 3.0))), gullet);
    // After dark the edges of the scales hold a little of the dragon's own fire.
    float edge = smoothstep(0.80, 0.90, s.x) * smoothstep(0.4, 0.8, s.y) * close + 0.12 * (1.0 - close), beat = 0.75 + 0.25 * sin(vHide.x * 0.45 - uTime * 1.6);
    totalEmissiveRadiance += vec3(0.95, 0.42, 0.07) * uDark * (1.0 - belly) * (1.0 - gullet) * edge * beat * 0.30;
    totalEmissiveRadiance += vec3(3.2, 0.75, 0.10) * uThroat * (1.0 - gullet) * (0.35 + belly) * exp(-pow((vHide.x - 1.0 - (1.0 - uThroat) * 9.0) / 4.0, 2.0)); }`],
    ],
  });
}

/** Head, jaw and legs: the vertex colours say what is what, their alpha how it feels (1 hide, 0.5 wet flesh, 0 horn and hair). */
export function sculptMaterial(u: WyrmUniforms, simple: boolean): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }), {
    key: `wyrm-sculpt-${simple}`, sheltered: true, uniforms: { ...u, ...NOISE_UNIFORMS }, defines: simple ? { SIMPLE: 1 } : {},
    vertexPars: 'varying vec3 vP; varying vec3 vPn;', vertex: [['begin_vertex', '#self\n vP = position; vPn = normal;']],
    fragmentPars: `${FAST_NOISE_GLSL}\nvarying vec3 vP, vPn; uniform float uTime, uThroat, uDark;\n${SCALE_GLSL}
#ifdef SIMPLE
#define NEAR 0
#define CELL floor(p - 0.5)
#else
#define NEAR -1
#define CELL floor(p)
#endif
vec2 cells(vec3 p) { vec3 c = CELL; float a = 9.0, b = 9.0; for (int x = NEAR; x <= 1; x++) for (int y = NEAR; y <= 1; y++) for (int z = NEAR; z <= 1; z++) { vec3 g = c + vec3(x, y, z); vec3 h = vec3(hash21(g.xy + g.z * 17.0), hash21(g.yz + g.x * 31.0), hash21(g.zx + g.y * 13.0)); float d = length(g + 0.2 + 0.6 * h - p); if (d < a) { b = a; a = d; } else b = min(b, d); } return vec2(a, b); }`,
    fragment: [
      ['color_fragment', `diffuseColor.rgb *= vColor.rgb;
  float hide = smoothstep(0.75, 0.95, vColor.a), horn = 1.0 - smoothstep(0.1, 0.3, vColor.a), flesh = 1.0 - hide - horn, close = 1.0 - smoothstep(0.05, 0.20, length(fwidth(vP))); vec2 cell = vec2(0.3, 0.7); float edge = 1.0, relief = 0.0;
  if (hide * close > 0.01) { cell = cells(vP * vec3(4.6, 4.6, 3.6)); edge = smoothstep(0.02, 0.22, cell.y - cell.x); relief = (edge * 0.55 - cell.x * 0.45) * hide * close * 0.075; }
  float worn = fbm3(vP.xy * 1.3 + vP.z * 0.9), grain = vnoise(vec2(vP.z * 7.0 + vP.x * 4.0, vP.y * 26.0)), fold = 0.5 + 0.5 * sin(vP.z * 11.0 + 1.6 * sin(vP.x * 5.0)), lip = smoothstep(0.55, 0.70, vColor.a) * (1.0 - smoothstep(0.80, 0.99, vColor.a)); relief += (fold * 0.05 + grain * 0.02) * flesh * close;
  relief += (grain - 0.5) * horn * close * 0.012;
  diffuseColor.rgb *= mix(1.0, 0.38 + 0.78 * edge, hide * close) * mix(1.0, 0.72 + 0.45 * grain, horn) * (0.74 + 0.45 * worn);
  diffuseColor.rgb *= mix(1.0, 0.45 + 0.55 * fold, flesh) * (1.0 - 0.92 * lip); // a dark lip where hide turns into flesh
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.34, 0.075), hide * close * smoothstep(0.16, 0.05, cell.y - cell.x) * edge * 0.4);`],
      ['roughnessmap_fragment', 'float roughnessFactor = clamp(0.30 * hide + 0.16 * flesh + 0.46 * horn + (1.0 - edge) * 0.25 + worn * 0.10, 0.1, 1.0);'],
      ['normal_fragment_maps', '#self\n #ifndef SIMPLE\n normal = bentNormal(normal, relief, vViewPosition);\n #endif'],
      ['emissivemap_fragment', `#self
  { float graze = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0); totalEmissiveRadiance += vec3(0.02, 0.07, 0.10) * pow(graze, 3.0) * hide * (1.0 - 0.7 * uDark);
    totalEmissiveRadiance += vColor.rgb * vec3(1.0, 0.55, 0.2) * uDark * 0.10 * horn;
    totalEmissiveRadiance += mix(vec3(3.6, 0.55, 0.045), vec3(6.5, 1.9, 0.22), exp(-max(vP.z, 0.0) * 0.9)) * uThroat * flesh * (1.0 - lip) * (0.10 + 0.9 * exp(-max(vP.z - 0.3, 0.0) * 0.62)) * (0.55 + 0.45 * fold) * (0.8 + 0.2 * sin(uTime * 31.0 + vP.z * 3.0)); }`],
    ],
  });
}

/** Mane, crest, beard, tail and whiskers: ribbons that lie along the spine and stream behind it. */
export function hairMaterial(u: WyrmUniforms): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: DoubleSide }), {
    key: 'wyrm-hair', sheltered: true, uniforms: { ...u, ...NOISE_UNIFORMS },
    vertexPars: /* glsl */ `${SPINE_GLSL}
attribute vec4 root; attribute vec4 lock; attribute vec4 shape; uniform float uTime; varying vec4 vLock;
vec3 hairPlace, hairNormal;
/** Middle of the lock at t along it. root: node, angle, distance from the spine, length. lock: t, side, random, kind. shape: width, lift, sway, curl. */
vec3 lockAt(float t, out vec3 n, out vec3 across, out vec3 back) {
  vec4 c; vec3 r, u; float along = t * root.w; spineAt(root.x + along / ${NODE_STEP.toFixed(3)}, c, r, u);
  bool whisker = lock.w > 1.5; float beat = uTime * (1.7 + lock.z * 0.8) - t * 4.2 + lock.z * 6.3 + root.x * 0.35, a = root.y + shape.w * t * t + shape.z * t * sin(beat) * 0.22; n = r * sin(a) + u * cos(a); across = r * cos(a) - u * sin(a); back = -cross(r, u);
  float hug = max(root.z * (1.0 - t) * ${SIZE.toFixed(2)}, c.w * 0.97), rise = root.w * ${SIZE.toFixed(2)} * (shape.y * t * (1.0 - 0.45 * t) + shape.z * 0.10 * t * cos(beat * 0.9));
  // Whiskers leave the lip sideways and a little forward, then the wind takes them: long slow waves, wider towards the tip.
  if (whisker) { float out_ = 1.0 - exp(-t * 7.5), wave = sin(uTime * 2.3 - t * 7.0 + root.y * 2.0), wave2 = cos(uTime * 1.7 - t * 5.2 + root.y); return c.xyz + n * ${SIZE.toFixed(2)} * (root.z + root.w * 0.17 * out_ * (1.0 - 0.35 * t) + shape.z * 0.75 * t * wave) + across * ${SIZE.toFixed(2)} * shape.z * 0.85 * t * wave2 + cross(r, u) * ${SIZE.toFixed(2)} * root.w * 0.13 * sin(min(t * 9.0, 3.1416)); }
  return c.xyz + n * (mix(root.z * ${SIZE.toFixed(2)}, hug, smoothstep(0.0, 0.35, t)) + rise);
}
void hairAt() {
  vec3 n, across, back, n2, a2, b2; float t = lock.x; vec3 p = lockAt(t, n, across, back), q = lockAt(t + 0.06, n2, a2, b2), way = normalize(q - p + back * 1e-3);
  // A flame's outline: narrow root, full belly, drawn-out tip.
  float w = shape.x * ${SIZE.toFixed(2)} * (lock.w > 1.5 ? 1.0 - t * 0.85 : sin(3.1416 * pow(t * 0.94 + 0.06, 0.62)) + 0.04 * (1.0 - t));
  vec3 flat_ = lock.w > 1.5 ? normalize(cross(way, cameraPosition - p) + vec3(1e-4)) : lock.w > 0.5 ? normalize(mix(n, across, 0.18)) : normalize(across * 0.92 + n * (lock.z - 0.5) * 0.9);
  hairPlace = p + flat_ * lock.y * w; hairNormal = normalize(cross(flat_, way) + n * 0.5); if (dot(hairNormal, n) < 0.0 && lock.w < 0.5) hairNormal = -hairNormal;
  if (lock.w > 1.5) hairNormal = normalize(normalize(cameraPosition - p) * 0.75 + flat_ * lock.y); // round, not a strip
  vLock = vec4(t, lock.y, lock.z, lock.w);
}`,
    vertex: [['beginnormal_vertex', 'hairAt(); vec3 objectNormal = hairNormal;'], ['begin_vertex', 'vec3 transformed = hairPlace;']],
    fragmentPars: `${FAST_NOISE_GLSL}\nvarying vec4 vLock; uniform float uTime, uThroat, uDark;`,
    fragment: [
      ['color_fragment', `#self
  float strands = vnoise(vec2(vLock.y * 5.0 + vLock.z * 40.0, vLock.x * 2.6)) * 0.6 + vnoise(vec2(vLock.y * 13.0 - vLock.z * 17.0, vLock.x * 5.0)) * 0.4, t = vLock.x;
  vec3 root_ = vec3(0.20, 0.010, 0.006), mid = vec3(0.62, 0.055, 0.012), tip = vec3(0.95, 0.36, 0.055); vec3 hair = mix(mix(root_, mid, smoothstep(0.0, 0.45, t)), tip, smoothstep(0.45, 1.0, t + (vLock.z - 0.5) * 0.35));
  if (vLock.w > 1.5) hair = mix(vec3(0.22, 0.085, 0.02), vec3(0.95, 0.72, 0.34), smoothstep(0.0, 0.6, t)); else hair *= (0.45 + 0.95 * strands) * mix(0.45, 1.0, smoothstep(0.0, 0.3, t));
  diffuseColor.rgb = hair;`],
      ['emissivemap_fragment', '#self\n totalEmissiveRadiance += diffuseColor.rgb * (0.08 + (0.45 * uDark + 0.9 * uThroat) * smoothstep(0.35, 1.0, vLock.x) * (0.8 + 0.2 * sin(uTime * 5.0 + vLock.z * 9.0)));'],
    ],
  });
}

/** A lidded, glowing eye with a slit pupil. The lid is painted on, so opening it costs nothing. */
export function eyeMaterial(u: WyrmUniforms): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ color: new Color(1, 1, 1), roughness: 0.08, metalness: 0 }), {
    key: 'wyrm-eye', sheltered: true, uniforms: { ...u }, vertexPars: 'varying vec3 vE; varying float vSide;', vertex: [['begin_vertex', '#self\n vE = normal; vSide = sign(position.x);']],
    fragmentPars: 'varying vec3 vE; varying float vSide; uniform float uLids, uDark, uThroat; uniform vec3 uGaze;',
    fragment: [
      ['color_fragment', `#self
  vec3 e = normalize(vE), rest = normalize(vec3(vSide * 0.80, 0.10, 0.60)), gaze = normalize(rest + clamp(uGaze - rest, -0.55, 0.55)), sx = normalize(cross(vec3(0.0, 1.0, 0.0), gaze)), sy = cross(gaze, sx); vec2 q = vec2(dot(e, sx), dot(e, sy)); float r = length(q) + (dot(e, gaze) < 0.0 ? 2.0 : 0.0);
  float iris = 1.0 - smoothstep(0.60, 0.66, r), slit = smoothstep(0.02, 0.07, abs(q.x) - 0.11 * sqrt(max(0.0, 1.0 - q.y * q.y * 3.0))), ray = 0.86 + 0.09 * sin(atan(q.y, q.x) * 37.0) + 0.05 * sin(atan(q.y, q.x) * 61.0 + 1.0);
  // Upper and lower lids meet a little below the middle.
  float top = mix(-0.12, 0.62, uLids) + 0.10 * dot(e, sx) * vSide, low = mix(-0.12, -0.52, uLids), open_ = smoothstep(low, low + 0.05, e.y) * (1.0 - smoothstep(top, top + 0.05, e.y)), crease = smoothstep(0.0, 0.16, abs(e.y - top)) * smoothstep(0.0, 0.16, abs(e.y - low));
  vec3 ball = mix(vec3(0.05, 0.02, 0.01), vec3(0.95, 0.42, 0.03) * ray, iris) * mix(0.03, 1.0, max(slit, 1.0 - iris)); diffuseColor.rgb = mix(vec3(0.02, 0.10, 0.07) * (0.4 + 0.6 * crease), ball, open_); float shine = open_ * iris * slit * ray * smoothstep(0.7, 0.05, r);`],
      ['roughnessmap_fragment', 'float roughnessFactor = mix(0.55, 0.08, open_);'],
      ['emissivemap_fragment', '#self\n totalEmissiveRadiance += vec3(3.4, 1.25, 0.10) * shine * (0.75 + 1.1 * uDark + 0.8 * uThroat);'],
    ],
  });
}

