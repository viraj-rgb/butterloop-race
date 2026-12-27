import { BufferAttribute, BufferGeometry, DoubleSide, MeshStandardMaterial } from 'three';
import { FAST_NOISE_GLSL, NOISE_UNIFORMS, patchMaterial } from '../shader-chunks.ts';
import { SPINE_GLSL, type WyrmUniforms } from './skin.ts';
import { FIRST_U, NODE_STEP, SIZE } from './spine.ts';

/** Wings: skin stretched between long fingers, folded along the flanks in sleep. The sun shines through them. */

/** Out from the spine, back along it, up; in the dragon's own units. */
type P = readonly [number, number, number];
interface Pose { readonly shoulder: P; readonly elbow: P; readonly wrist: P; readonly tips: readonly P[]; readonly hip: P }
const OPEN: Pose = { shoulder: [1.0, 0, 0.45], elbow: [2.7, -1.0, 0.7], wrist: [4.9, -1.9, 0.7], tips: [[10.6, -0.4, 0.3], [9.8, 2.9, 0.1], [7.7, 5.3, 0], [4.8, 6.4, 0]], hip: [1.0, 6.0, 0.2] };
const SHUT: Pose = { shoulder: [1.05, 0, 0.45], elbow: [1.5, 2.6, 0.95], wrist: [1.62, -0.9, 1.0], tips: [[1.35, 8.6, 0.65], [1.5, 7.8, 0.35], [1.52, 6.9, 0.05], [1.45, 5.9, -0.25]], hip: [1.1, 5.2, -0.25] };
/** Where the shoulders sit, behind the neck. */
const SHOULDER_U = 8.2;

const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A finger bows a little, forwards at its middle. */
const finger = (p: Pose, k: number, t: number, bow: number): P => { const q = mix(p.wrist, p.tips[k]!, t), b = Math.sin(t * Math.PI) * bow; return [q[0] + b * 0.3, q[1] - b, q[2] + b * 0.25]; };
const arm = (p: Pose, t: number): P => t < 0.5 ? mix(p.shoulder, p.elbow, t * 2) : mix(p.elbow, p.wrist, t * 2 - 1);

/** `open` and `shut` are the two poses; `skin` says where on the web a point is: across, outwards, bone, side. `lean` is the round of a bone, or how the web bellies. */
export function wingGeometry(fine: boolean): BufferGeometry {
  const open: number[] = [], shut: number[] = [], skin: number[] = [], lean: number[] = [], idx: number[] = [], across = fine ? 8 : 5, out = fine ? 12 : 7, sides = fine ? 7 : 5; let v = 0;
  for (const side of [-1, 1]) {
    const web = (at: (p: Pose, a: number, t: number, bow: number) => P, cols: number): void => {
      for (let i = 0; i <= out; i++) for (let j = 0; j <= cols; j++) {
        const a = j / cols, t = (i / out) ** 0.9, e = 0.02, o = at(OPEN, a, t, 0.7), n = at(OPEN, Math.min(1, a + e), t, 0.7), l = Math.hypot(n[0] - o[0], n[1] - o[1]) || 1;
        open.push(...o); shut.push(...at(SHUT, a, t, 0.25)); skin.push(a, t, 0, side); lean.push((n[0] - o[0]) / l, (n[1] - o[1]) / l, 0);
        if (i < out && j < cols) { const q = v + i * (cols + 1) + j, w = q + cols + 1; idx.push(q, q + 1, w, w, q + 1, w + 1); }
      }
      v += (out + 1) * (cols + 1);
    };
    // Webs between the fingers; the edge is drawn in between two tips.
    for (let k = 0; k < 3; k++) web((p, a, t, bow) => { const r = t * (1 - 0.20 * Math.sin(a * Math.PI) * t); return mix(finger(p, k, r, bow), finger(p, k + 1, r, bow), a); }, across);
    // The inner web runs from the arm to the flank.
    web((p, a, t, bow) => { const top = arm(p, 1 - a), low = mix(p.tips[3]!, p.hip, a), r = t * (1 - 0.16 * Math.sin(a * Math.PI) * t), q = mix(top, low, r), b = Math.sin(r * Math.PI) * bow * (1 - a); return [q[0] + b * 0.3, q[1] - b * 0.4, q[2] + b * 0.25]; }, across + 3);
    const bone = (at: (p: Pose, t: number, bow: number) => P, r0: number, r1: number, steps: number): void => {
      for (let i = 0; i <= steps; i++) { const t = i / steps, o = at(OPEN, t, 0.7), s = at(SHUT, t, 0.25), n = at(OPEN, Math.min(1, t + 0.05), 0.7), m = at(OPEN, Math.max(0, t - 0.05), 0.7), dx = n[0] - m[0], dz = n[1] - m[1], l = Math.hypot(dx, dz) || 1, knob = 1 + 0.35 * Math.exp(-(((t * 3) % 1 - 0.5) ** 2) * 60), r = (r0 + (r1 - r0) * t) * (t > 0.02 && t < 0.98 ? knob : 1);
        for (let j = 0; j <= sides; j++) { const a = (j / sides) * Math.PI * 2, c = Math.cos(a), h = Math.sin(a), x = (dz / l) * c, z = (-dx / l) * c; open.push(o[0] + x * r, o[1] + z * r, o[2] + h * r); shut.push(s[0] + h * r, s[1], s[2] + c * r); skin.push(j / sides, t, 1, side); lean.push(x, z, h); if (i < steps && j < sides) { const q = v + i * (sides + 1) + j, w = q + sides + 1; idx.push(q, w, q + 1, w, w + 1, q + 1); } } }
      v += (steps + 1) * (sides + 1);
    };
    bone((p, t) => arm(p, t), 0.36, 0.2, 10); for (let k = 0; k < 4; k++) bone((p, t, bow) => finger(p, k, t, bow), 0.17 - k * 0.012, 0.022, out);
    bone((p, t) => [p.wrist[0] + 0.25 * t, p.wrist[1] - 1.15 * t, p.wrist[2] + 0.5 * Math.sin(t * 2.2)], 0.17, 0.01, 5); // the claw at the wrist
  }
  const g = new BufferGeometry(), put = (n: string, a: number[], size: number): void => { g.setAttribute(n, new BufferAttribute(Float32Array.from(a), size)); };
  put('position', open, 3); put('shut', shut, 3); put('skin', skin, 4); put('lean', lean, 3); g.setIndex(idx); return g;
}

export function wingMaterial(u: WyrmUniforms): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ roughness: 0.5, metalness: 0, side: DoubleSide }), {
    key: 'wyrm-wing', sheltered: true, uniforms: { ...u, ...NOISE_UNIFORMS },
    vertexPars: /* glsl */ `${SPINE_GLSL}
attribute vec3 shut, lean; attribute vec4 skin; uniform float uTime, uSpread, uBeat; varying vec4 vSkin; varying vec3 vFlat; vec3 wingPlace, wingNormal;
void wingAt() {
  float k = uSpread, side = skin.w, bone = skin.z; vec3 p = mix(shut, position, k); vSkin = skin; vFlat = position;
  // Near the body the skin follows the bends of the spine; farther out the wing is one stiff thing.
  float loose = 1.0 - smoothstep(1.2, 3.4, p.x) * k, back = p.y / ${NODE_STEP.toFixed(3)}; vec4 c; vec3 r, up; spineAt(${((SHOULDER_U - FIRST_U) / NODE_STEP).toFixed(3)} + back * loose, c, r, up); vec3 tail = -cross(r, up); c.xyz += tail * p.y * (1.0 - loose) * ${SIZE.toFixed(2)};
  float flank = c.w * ${(1 / SIZE).toFixed(5)} - 0.12, far = max(p.x - 1.0, 0.0), lift = k * (0.20 + (0.34 + 0.05 * far) * sin(uBeat - far * 0.20)), s = sin(lift), co = cos(lift), belly = (1.0 - bone) * sin(3.1416 * skin.x) * sin(1.5708 * skin.y) * k;
  float h = p.z + far * s - belly * 0.55 * cos(uBeat - far * 0.20 - 0.5) + (1.0 - bone) * skin.y * skin.y * 0.05 * sin(uTime * 9.0 + skin.x * 9.0 + p.x) * k, x = flank + far * co + min(p.x - 1.0, 0.0);
  wingPlace = c.xyz + (r * side * x + up * h) * ${SIZE.toFixed(2)};
  vec3 open_ = up * co - r * side * s, web = normalize(open_ + (r * side * lean.x + tail * lean.y) * cos(3.1416 * skin.x) * 0.35 * k * cos(uBeat - far * 0.2 - 0.5)), folded = normalize(r * side + up * 0.25);
  vec3 round_ = mix(r * side * lean.z + up * lean.y + tail * 0.001, r * side * lean.x + tail * lean.y + up * lean.z, step(0.5, k)); wingNormal = normalize(mix(mix(folded, web, k), round_, bone) + vec3(1e-5));
}`,
    vertex: [['beginnormal_vertex', 'wingAt(); vec3 objectNormal = wingNormal;'], ['begin_vertex', 'vec3 transformed = wingPlace;']],
    fragmentPars: `${FAST_NOISE_GLSL}\nvarying vec4 vSkin; varying vec3 vFlat; uniform float uDark, uThroat; float wingThin;`,
    fragment: [
      ['color_fragment', `#self
  float bone = step(0.5, vSkin.z), t = vSkin.y, mid = min(vSkin.x, 1.0 - vSkin.x) * 2.0, cloud = fbm3(vFlat.xy * 0.9), fine_ = 1.0 - smoothstep(0.03, 0.16, length(fwidth(vFlat.xy)));
  // Veins leave the fingers and fork towards the edge; the skin between them is thin.
  vec2 q = vec2(vSkin.x * 7.0 + (cloud - 0.5) * 1.6, t * 5.0); float vein = 1.0 - smoothstep(0.0, 0.055, abs(vnoise(q) - 0.5)), small = 1.0 - smoothstep(0.0, 0.10, abs(vnoise(q * 2.7 + 9.0) - 0.5)), ridge = abs(fract(t * 16.0 + mid * 0.8) - 0.5);
  vec3 web = mix(vec3(0.24, 0.020, 0.014), vec3(0.58, 0.115, 0.022), smoothstep(0.1, 0.95, t * (0.6 + 0.4 * mid))) * (0.65 + 0.6 * cloud); web = mix(web, vec3(0.80, 0.42, 0.09), smoothstep(0.945, 0.985, t)); web *= 1.0 - (0.45 * vein + 0.22 * small + 0.18 * smoothstep(0.32, 0.5, ridge)) * fine_;
  vec3 horn = mix(vec3(0.012, 0.115, 0.078), vec3(0.50, 0.33, 0.12), smoothstep(0.35, 1.0, t)) * (0.7 + 0.5 * cloud) * (0.92 + 0.10 * sin(t * 70.0 + cloud * 5.0) * fine_);
  diffuseColor.rgb = mix(web, horn, bone); wingThin = (1.0 - bone) * smoothstep(0.0, 0.16, mid + t * 0.25) * (0.55 + 0.45 * mid) * (1.0 - 0.75 * vein * fine_) * (1.0 - 0.35 * small * fine_) * smoothstep(0.02, 0.35, t);`],
      ['roughnessmap_fragment', 'float roughnessFactor = mix(0.42 + 0.2 * cloud, 0.38, bone);'],
      ['lights_fragment_end', `#self
  { // Light from behind comes through as warm red, strongest when looking towards the sun.
    float behind = max(-dot(normal, sunDirView), 0.0), toward = pow(max(dot(-normalize(vViewPosition), sunDirView), 0.0), 3.0); reflectedLight.directDiffuse += sunColour * sunShadow * wingThin * vec3(0.95, 0.24, 0.045) * (0.30 * behind + 0.40 * behind * toward) * (0.6 + 0.6 * cloud); }`],
      ['emissivemap_fragment', '#self\n totalEmissiveRadiance += vec3(0.95, 0.30, 0.05) * (vein * 0.35 + 0.04) * (uDark * 0.5 + uThroat * 0.9) * (1.0 - bone) * fine_;'],
    ],
  });
}
