import { BufferAttribute, BufferGeometry, Group, type Material, Matrix4, MeshStandardMaterial, Shape, ShapeGeometry, Path, SphereGeometry } from 'three';
import { NOISE_GLSL, patchMaterial } from './shader-chunks.ts';
import type { Terrain } from '../core/terrain.ts';
import type { MeshAsset } from './assets.ts';
import { INK, Kit, type KitMaterials, place, type Stuff } from './kit.ts';
import { MeshBuilder } from './mesh-builder.ts';

/** The tunnel with its dragon, and the vermilion arch bridge. */

const TUBE_TOP = 6.7;
type V3 = [number, number, number];

/** Inside outline of the bore at one lap position: offset from the wall line and height. */
function bore(w: number): [number, number][] {
  const pts: [number, number][] = [[-w, 0]], n = 14;
  for (let i = 0; i <= n; i++) { const a = Math.PI - (i / n) * Math.PI; pts.push([Math.cos(a) * w, 2.4 + Math.sin(a) * (TUBE_TOP - 2.4)]); }
  pts.push([w, 0]);
  return pts;
}

export function buildTunnel(terrain: Terrain, ground: Material, mats: KitMaterials, dragon: MeshAsset): Group {
  const group = new Group(), track = terrain.track, { from, to } = terrain.tunnel, kit = new Kit(), lining = new MeshBuilder(), tube: number[] = [];
  const a = from - 0.6, b = to + 0.6, rows = Math.round((b - a) / 2.5);
  let prev: number[] = [], along = 0;
  for (let i = 0; i <= rows; i++) {
    const s = a + ((b - a) * i) / rows, w = (track.sample(track.wallL, s) + track.sample(track.wallR, s)) / 2 + 0.42, row: number[] = [], shape = bore(w);
    let girth = 0;
    const tile = Math.floor(i / 1) % 2 === 0;
    shape.forEach(([d, y], j) => {
      const p = track.pointAt(s, d), base = track.pointAt(s, Math.sign(d) * Math.min(Math.abs(d), w - 0.6)).y;
      const nx = j === 0 || j === shape.length - 1 ? -Math.sign(d) : -d / w, ny = j === 0 || j === shape.length - 1 ? 0 : -(y - 2.4) / (TUBE_TOP - 2.4), l = Math.hypot(nx, ny) || 1;
      if (j) girth += Math.hypot(d - shape[j - 1]![0], y - shape[j - 1]![1]);
      // Pale tiles up to shoulder height, soot-stained vault above.
      lining.colour(y < 2.6 ? '#cfc8b4' : '#77736b');
      tube.push(along, y, d); row.push(lining.vertex([p.x, base + y - (y === 0 ? 0.3 : 0), p.z], [(-p.tz * nx) / l, ny / l, (p.tx * nx) / l], along, girth, y < 0.5 ? 0.5 : tile ? 1 : 0.94));
    });
    if (prev.length) for (let j = 0; j < shape.length - 1; j++) { lining.tri(prev[j]!, row[j]!, prev[j + 1]!); lining.tri(prev[j + 1]!, row[j]!, row[j + 1]!); }
    prev = row; along += (b - a) / rows;
  }
  const lin = place(lining.build(), liningMaterial(mats.concrete as MeshStandardMaterial, b - a), true, true); lin.geometry.setAttribute('tube', new BufferAttribute(Float32Array.from(tube), 3)); group.add(lin);

  // Lamps, cable tray and ribs.
  for (let s = from + 5; s < to - 3; s += 9) for (const side of [-1, 1]) {
    // On the vault itself, which has already curved inwards at this height.
    const w = (track.sample(track.wallL, s) + track.sample(track.wallR, s)) / 2 + 0.42, up = 4.55, o = side * (w * Math.sqrt(1 - ((up - 2.4) / (TUBE_TOP - 2.4)) ** 2) - 0.2), p = track.pointAt(s, o), q = track.pointAt(s + 2.2, o), y = p.y + up;
    kit.get('metal').colour('#54595e').bar([p.x, y + 0.08, p.z], [q.x, y + 0.08, q.z], 0.15, 6);
    kit.get('glow').colour('#ffc37a', 5.5).bar([p.x, y - 0.05, p.z], [q.x, y - 0.05, q.z], 0.08, 5);
  }
  for (const side of [-1, 1]) for (let s = from + 1; s < to - 5; s += 5) {
    const o = (x: number) => side * (track.sample(side < 0 ? track.wallL : track.wallR, x) + 0.2), p = track.pointAt(s, o(s)), q = track.pointAt(s + 5, o(s + 5));
    kit.get('metal').colour('#5a4630', 0.55).bar([p.x, p.y + 2.75, p.z], [q.x, q.y + 2.75, q.z], 0.05, 5);
    kit.get('paint').colour(INK.vermilion, 0.42).bar([p.x, p.y + 1.05, p.z], [q.x, q.y + 1.05, q.z], 0.045, 4);
  }

  group.add(cap(terrain, ground));
  // Entrance: the dragon, set into a stone front. Exit: a plain dressed-stone arch.
  for (const [s, dir] of [[from - 0.4, 1], [to + 0.4, -1]] as const) {
    const p = track.pointAt(s, 0), yaw = Math.atan2(-p.tx, -p.tz) + (dir > 0 ? 0 : Math.PI), m = new Matrix4().makeRotationY(yaw).setPosition(p.x, p.y, p.z);
    const w = (track.sample(track.wallL, s) + track.sample(track.wallR, s)) / 2 + 0.42;
    group.add(portalWall(m, w, mats.stone, dir > 0 ? 15 : 13));
    kit.at(m, () => {
      const st = kit.get('stone');
      st.colour('#a29d92');
      for (let i = 0; i < 13; i++) { // voussoirs
        const t0 = (i / 13) * Math.PI + 0.015, t1 = ((i + 1) / 13) * Math.PI - 0.015, r = (t: number, o: number, z: number): V3 => [Math.cos(t) * (w + o), 2.4 + Math.sin(t) * (TUBE_TOP - 2.4 + o), z];
        st.quad(r(t0, 0, 0.75), r(t0, 1.15, 0.75), r(t1, 1.15, 0.75), r(t1, 0, 0.75)).quad(r(t0, 1.15, 0), r(t1, 1.15, 0), r(t1, 1.15, 0.75), r(t0, 1.15, 0.75)).quad(r(t1, 0, 0), r(t0, 0, 0), r(t0, 0, 0.75), r(t1, 0, 0.75), 0.5, 0.5);
      }
      for (const x of [-1, 1]) { st.box(x * (w + 0.62), -0.6, 0.35, 1.2, 3.0, 0.9); st.colour('#8b877d').box(x * (w + 6.6), -3, 0.3, 1.6, 14.4, 1.7).box(x * (w + 6.6), 11.4, 0.3, 2.1, 0.5, 2.2).colour('#a29d92'); }
      st.colour('#a29d92').box(0, 11.0, 0.2, w * 2 + 14.5, 0.7, 1.5);
      if (dir < 0) kit.get('glow').colour('#ffb45e', 4).box(0, 8.9, 0.42, 5.4, 0.12, 0.1);
    });
    if (dir > 0) {
      const mat = dragonMaterial(), mesh = place(dragon.geometry, mat);
      mesh.matrix.copy(m); mesh.matrixWorldNeedsUpdate = true; group.add(mesh);
      for (const x of [-1, 1]) { const eye = place(new SphereGeometry(1.0, 28, 20), dragonMaterial(x)); eye.matrix.copy(m).multiply(new Matrix4().makeTranslation(x * 5.0, 11.2, 7.55)); eye.matrixWorldNeedsUpdate = true; group.add(eye); }
    }
  }
  group.add(kit.build(mats));
  return group;
}

/** Blown glass over a painted iris, lit from inside: fibres, a slit, a dark rim. `uEye` is the side it looks to, 0 for the carving itself. */
const EYE = `
  vec3 glare = vec3(0.0);
  if (uEye != 0.0) {
    vec3 e = normalize(vP), way = normalize(vec3(uEye * 0.22, -0.10, 1.0)), sx = normalize(cross(vec3(0.0, 1.0, 0.0), way)), sy = cross(way, sx); vec2 q = vec2(dot(e, sx), dot(e, sy)); float r = length(q) + step(dot(e, way), 0.0) * 2.0, a = atan(q.y, q.x);
    float fibre = 0.55 + 0.45 * vnoise(vec2(a * 13.0, r * 3.0)) + 0.25 * (vnoise(vec2(a * 31.0, r * 5.0)) - 0.5), iris = 1.0 - smoothstep(0.70, 0.78, r), slit = smoothstep(0.0, 0.05, abs(q.x) - 0.15 * sqrt(max(0.0, 1.0 - q.y * q.y * 2.4)));
    vec3 amber = mix(vec3(1.0, 0.62, 0.10), vec3(0.62, 0.10, 0.012), smoothstep(0.12, 0.66, r)) * fibre; diffuseColor.rgb = mix(vec3(0.10, 0.045, 0.02), amber, iris) * mix(0.02, 1.0, max(slit, 1.0 - iris));
    glare = amber * iris * slit * (0.9 + 1.5 * smoothstep(0.75, 0.1, r)); relief = 0.0;
  }`;

/** Lacquered, carved and weathered: scales on the green hide, gilding worn down to red clay, strands in the mane, moss where rain stays. */
function dragonMaterial(eye = 0): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }), {
    key: 'dragon', uniforms: { uEye: { value: eye } }, vertexPars: 'varying vec3 vP, vPn;', vertex: [['begin_vertex', '#self\n vP = position; vPn = normal;']],
    fragmentPars: `${NOISE_GLSL}
varying vec3 vP, vPn; uniform float uEye;
vec2 scales(vec3 p) { vec3 c = floor(p); float a = 9.0, b = 9.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = c + vec3(x, y, z); vec3 h = vec3(hash21(g.xy + g.z * 17.0), hash21(g.yz + g.x * 31.0), hash21(g.zx + g.y * 13.0)); float d = length(g + 0.2 + 0.6 * h - p); if (d < a) { b = a; a = d; } else b = min(b, d); } return vec2(a, b); }`,
    fragment: [['color_fragment', `#self
  float hide = smoothstep(0.0, 0.03, vColor.g - vColor.r), pale = smoothstep(0.62, 0.78, vColor.g / max(vColor.r, 1e-3)) * (1.0 - hide), red = 1.0 - smoothstep(0.14, 0.26, vColor.g / max(vColor.r, 1e-3)), gold = (1.0 - hide) * (1.0 - pale) * (1.0 - red);
  float closeUp = 1.0 - smoothstep(0.05, 0.22, length(fwidth(vP))), outer = length(vec2(vP.x, vP.y - 6.5)), mane = red * smoothstep(10.2, 11.0, outer) * (1.0 - smoothstep(1.2, 2.2, vP.z)), gum = red - mane;
  vec2 sc = hide * closeUp > 0.01 ? scales(vP * vec3(2.6, 2.6, 2.0)) : vec2(0.5); float edge = smoothstep(0.02, 0.20, sc.y - sc.x), relief = (edge * 0.6 - sc.x * 0.5) * hide * closeUp;
  float worn = fbm3(vP.xy * 0.9 + vP.z * 0.7), chip = fbm3(vP.zy * 2.3 + vP.x * 1.9), grain = vnoise(vec2(vP.z * 5.0 + vP.x * 3.0, vP.y * 22.0));
  // Strands of the mane fan out from the head and pale towards their tips.
  float turn = atan(vP.y - 6.5, abs(vP.x) + 0.001), strand = vnoise(vec2(turn * 46.0 + 0.7 * sin(outer * 1.3), outer * 0.45)) * 0.65 + vnoise(vec2(turn * 105.0, outer * 0.8)) * 0.35, tip = smoothstep(12.5, 18.0, outer);
  relief += (strand - 0.5) * 1.3 * mane * closeUp + (grain - 0.5) * 0.16 * (gold + pale) * closeUp;
  diffuseColor.rgb *= mix(1.0, 0.42 + 0.68 * edge, hide * closeUp) * (0.74 + 0.45 * worn);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.55, 1.25, 0.55), hide * smoothstep(0.25, 0.0, sc.x) * 0.55 * closeUp);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.010, 0.006), vec3(0.80, 0.27, 0.035), tip * 0.85 + 0.15 * strand) * (0.40 + 0.95 * strand) * (0.7 + 0.4 * worn), mane * 0.92);
  // Gold leaf rubs off the high places and leaves the red clay below it; the ivory is stained at the root.
  float bare = smoothstep(0.54, 0.66, chip) * 0.8; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.045, 0.02) * (0.7 + 0.6 * grain), gold * bare); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.56, 0.36), pale * smoothstep(0.35, 0.75, worn) * 0.7);
  // Wet folds in the gums.
  float fold = 0.5 + 0.5 * sin(vP.z * 6.5 + 1.4 * sin(vP.y * 2.1 + vP.x)); diffuseColor.rgb *= mix(1.0, 0.45 + 0.65 * fold, gum); relief += fold * 0.5 * gum * closeUp;
  // Lacquer flakes to grey wood, rain leaves streaks, and moss keeps to the ledges that face the sky.
  float flake = smoothstep(0.66, 0.72, chip) * hide; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.115, 0.095) * (0.6 + 0.7 * grain), flake * 0.85); relief -= flake * 0.35 * closeUp;
  float streak = smoothstep(0.52, 0.80, vnoise(vec2((vP.x + vP.z) * 2.4, vP.y * 0.32))) * (1.0 - smoothstep(0.3, 0.8, vPn.y)); diffuseColor.rgb *= 1.0 - 0.38 * streak;
  float moss = smoothstep(0.50, 0.95, vPn.y + (fbm3(vP.xz * 1.1) - 0.5) * 1.1) * smoothstep(0.42, 0.62, fbm3(vP.xz * 0.55 + 3.0)) * (1.0 - gum) * (1.0 - 0.75 * mane); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.062, 0.016), vec3(0.115, 0.125, 0.030), grain) , moss * 0.80); relief *= 1.0 - 0.7 * moss;${EYE}`],
      ['emissivemap_fragment', '#self\n totalEmissiveRadiance += glare;'],
      ['roughnessmap_fragment', 'float roughnessFactor = uEye != 0.0 ? 0.06 : clamp(mix(0.30, 0.8, clamp((1.0 - edge) * 0.4 * hide + 0.5 * streak + 0.25 * worn, 0.0, 1.0)) + 0.45 * (flake + gold * bare) + 0.25 * mane - 0.12 * gum + 0.5 * moss, 0.12, 1.0);'],
      ['metalnessmap_fragment', 'float metalnessFactor = uEye != 0.0 ? 0.0 : 0.05 + 0.72 * gold * (1.0 - bare) * (1.0 - moss);'],
      ['normal_fragment_maps', `#self
  { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1); float hh = relief * 0.10; vec3 gr = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2); vec3 bent = abs(det) * normal - gr; if (dot(bent, bent) > 1e-24) normal = normalize(bent); }`]],
  });
}

/** The lining is lit by its lamps, not by the sky. */
function liningMaterial(base: MeshStandardMaterial, length: number): MeshStandardMaterial {
  const mat = base.clone(), compile = base.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    compile.call(base, s, r); s.uniforms.uLen = { value: length };
    s.vertexShader = 'attribute vec3 tube; varying vec3 vTube;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTube = tube;');
    s.fragmentShader = `varying vec3 vTube; uniform float uLen;\n${NOISE_GLSL}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { // Cast in bays: a tarred joint every nine metres, a day joint at the shoulder. Water finds the joints and leaves lime and rust below them; soot gathers in the crown.
    float bay = (fract(vTube.x / 9.0 + 0.12) - 0.5) * 9.0, wide = max(fwidth(vTube.x), 0.02), joint = smoothstep(0.05 + wide, 0.05, abs(abs(bay) - 4.5)), girthY = smoothstep(0.03 + fwidth(vTube.y), 0.03, abs(vTube.y - 2.45));
    float who = floor(vTube.x / 9.0 + 0.12 + 0.5), run = vnoise(vec2(vTube.x * 2.6 + sign(vTube.z) * 40.0, vTube.y * 0.22)), weep = smoothstep(0.62, 0.86, run) * smoothstep(5.8, 1.0, vTube.y), near = smoothstep(1.5, 0.0, abs(abs(bay) - 4.5) + (run - 0.5) * 1.2) * step(0.45, hash21(vec2(who, sign(vTube.z) + 3.0)));
    float soot = smoothstep(3.4, 6.4, vTube.y) * (0.55 + 0.45 * fbm3(vec2(vTube.x * 0.4, vTube.z * 0.8))), splash = smoothstep(1.1, 0.0, vTube.y) * (0.5 + 0.5 * vnoise(vTube.xy * vec2(1.7, 3.0)));
    // The lower wall was painted pale once; it has flaked.
    float paintOn = smoothstep(2.46, 2.40, vTube.y) * smoothstep(0.30, 0.42, fbm3(vec2(vTube.x * 0.8, vTube.y * 1.3) + 5.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.49, 0.43), paintOn * 0.55);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.60, 0.54), near * 0.35 * smoothstep(0.66, 0.50, run)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.085, 0.040), near * smoothstep(0.50, 0.95, run) * smoothstep(5.6, 3.6, vTube.y) * 0.7); diffuseColor.rgb *= (1.0 - 0.35 * weep) * (1.0 - 0.62 * soot) * (1.0 - 0.55 * splash) * (1.0 - 0.72 * max(joint, girthY * 0.7)); }`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { float inside = smoothstep(0.0, 18.0, vTube.x) * (1.0 - smoothstep(uLen - 18.0, uLen, vTube.x)); reflectedLight.indirectDiffuse *= 1.0 - 0.88 * inside; reflectedLight.indirectSpecular *= 1.0 - 0.9 * inside;
    float near = (fract((vTube.x - 6.9) / 9.0 + 0.5) - 0.5) * 9.0, up = vTube.y - 4.45; float d2 = near * near * 0.55 + up * up + 0.35;
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.60, 0.28) * (0.14 + 2.6 / (d2 + 0.6)) * (0.25 + 0.75 * inside) * 0.75; }`);
  };
  mat.customProgramCacheKey = () => 'tunnel-lining'; return mat;
}

function portalWall(m: Matrix4, w: number, mat: Material, height: number): ReturnType<typeof place> {
  const half = w + 7.2, s = new Shape(); s.moveTo(-half, -4); s.lineTo(half, -4); s.lineTo(half, height - 4); s.lineTo(-half, height - 4); s.closePath();
  const h = new Path(), pts = bore(w); h.moveTo(-w, -3.9); for (const [x, y] of pts) h.lineTo(x, y); h.lineTo(w, -3.9); h.closePath(); s.holes.push(h);
  const g = new ShapeGeometry(s, 1); g.applyMatrix4(m);
  g.setAttribute('color', new BufferAttribute(new Float32Array(g.attributes.position!.count * 3).fill(0.27), 3));
  return place(g, mat);
}

/** Hillside over the bore. The terrain leaves a trench there; this closes it. */
function cap(terrain: Terrain, material: Material): ReturnType<typeof place> {
  const track = terrain.track, { from, to } = terrain.tunnel, pos: number[] = [], nor: number[] = [], spl: number[] = [], idx: number[] = [], cols = 18, rows = Math.round((to - from) / 3), H: number[][] = [], XZ: [number, number][][] = [];
  for (let i = 0; i <= rows; i++) {
    const s = from + ((to - from) * i) / rows, line: number[] = [], xz: [number, number][] = [];
    for (let j = 0; j <= cols; j++) { const d = -16 + (32 * j) / cols, p = track.pointAt(s, d), roof = track.pointAt(s, 0).y + TUBE_TOP + 0.7, inner = Math.abs(d) < 12; const n = terrain.natural(p.x, p.z); line.push(inner ? Math.max(n, roof) : n - 0.15); xz.push([p.x, p.z]); }
    H.push(line); XZ.push(xz);
  }
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const [x, z] = XZ[i]![j]!, y = H[i]![j]!; pos.push(x, y, z);
    const A = XZ[Math.min(rows, i + 1)]![j]!, B = XZ[Math.max(0, i - 1)]![j]!, C = XZ[i]![Math.min(cols, j + 1)]!, D = XZ[i]![Math.max(0, j - 1)]!;
    const u = [A[0] - B[0], H[Math.min(rows, i + 1)]![j]! - H[Math.max(0, i - 1)]![j]!, A[1] - B[1]] as const, v = [C[0] - D[0], H[i]![Math.min(cols, j + 1)]! - H[i]![Math.max(0, j - 1)]!, C[1] - D[1]] as const;
    let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1); nx /= l; ny /= l; nz /= l;
    nor.push(nx, ny, nz); spl.push(0.15, 0, 0.7, 0);
    if (i < rows && j < cols) { const a = i * (cols + 1) + j; idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3)); g.setAttribute('splat', new BufferAttribute(Float32Array.from(spl), 4)); g.setIndex(idx); g.computeBoundingSphere();
  return place(g, material);
}

export function buildBridge(terrain: Terrain, mats: KitMaterials): Group {
  const track = terrain.track, { from, to } = terrain.bridge, kit = new Kit(), mid = (from + to) / 2, span = 58, rise = 21;
  const at = (s: number, d: number, dy: number): V3 => { const p = track.pointAt(s, d); return [p.x, p.y + dy, p.z]; };
  const half = (s: number) => track.sample(track.wallL, s) + 0.35;
  const paint = kit.get('paint'), conc = kit.get('concrete');
  // Deck soffit and edge girders.
  for (let s = from - 3; s < to + 3; s += 3) {
    const e = Math.min(to + 3, s + 3), a = half(s), b = half(e);
    conc.colour('#8d8a82').quad(at(e, -b, -0.85), at(e, b, -0.85), at(s, a, -0.85), at(s, -a, -0.85), 0.55, 0.55);
    for (const x of [-1, 1]) {
      const o = (q: number, dy: number, k = 0): V3 => at(q, x * (half(q) + k), dy);
      paint.colour(INK.vermilion);
      if (x > 0) paint.quad(o(s, -1.05), o(e, -1.05), o(e, 0.02), o(s, 0.02), 0.65, 1); else paint.quad(o(e, -1.05), o(s, -1.05), o(s, 0.02), o(e, 0.02), 0.65, 1);
      paint.colour(INK.vermilionDark).bar(o(s, -1.05, 0.05), o(e, -1.05, 0.05), 0.13, 6);
    }
  }
  // Twin arch ribs with hangers standing on them.
  const ribY = (u: number) => -1.6 - rise * u * u; // u in -1..1
  for (const x of [-1, 1]) {
    const d = x * (half(mid) - 0.7);
    for (let i = 0; i < 24; i++) {
      const u0 = i / 12 - 1, u1 = (i + 1) / 12 - 1, r = (u: number) => 0.62 + 0.4 * u * u, A = at(mid + u0 * span, d, ribY(u0)), B = at(mid + u1 * span, d, ribY(u1));
      paint.colour(INK.vermilion).bar(A, B, (r(u0) + r(u1)) / 2, 8);
      if (i % 2 === 0 && Math.abs(u0) > 0.2) paint.colour(INK.vermilion).bar(A, at(mid + u0 * span, d, -0.9), 0.26, 8);
    }
  }
  for (let i = 1; i < 12; i++) { const u = i / 6 - 1, y = ribY(u), w = half(mid) - 0.7; if (Math.abs(u) < 0.15) continue; paint.colour(INK.vermilionDark).bar(at(mid + u * span, -w, y), at(mid + u * span, w, y), 0.3, 6); if (Math.abs(u) > 0.4) paint.bar(at(mid + u * span, -w, y), at(mid + (u - Math.sign(u) / 6) * span, w, ribY(u - Math.sign(u) / 6)), 0.18, 6); }
  // Stone abutments and piers.
  for (const x of [-1, 1]) {
    const s = mid + x * (span + 1), p = track.pointAt(s, 0), yaw = Math.atan2(-p.tx, -p.tz), m = new Matrix4().makeRotationY(yaw).setPosition(p.x, p.y, p.z);
    kit.at(m, () => { kit.get('stone').colour('#928d82').box(0, -46, 0, 18, 22.5, 6, 0.6, 1).box(0, -23.5, 0, 16, 22.6, 3, 0.8, 1).colour('#a5a094').box(0, -1.5, 0, 17, 0.6, 3.8); });
  }
  // Gate posts with lanterns at each end.
  for (const s of [from + 1, to - 1]) for (const x of [-1, 1]) {
    const p = track.pointAt(s, x * (half(s) + 0.55)), m = new Matrix4().makeRotationY(Math.atan2(-p.tx, -p.tz)).setPosition(p.x, p.y, p.z);
    kit.at(m, () => {
      kit.get('stone').colour('#a5a094').box(0, -1.6, 0, 1.3, 1.9, 1.3); paint.colour(INK.vermilion).box(0, 0.3, 0, 0.72, 3.5, 0.72); paint.colour(INK.dark).box(0, 3.8, 0, 1.0, 0.16, 1.0);
      kit.get('glow').colour('#ffbe6e', 3.2).box(0, 3.96, 0, 0.56, 0.66, 0.56); kit.get('tile').colour(INK.slate).roof(0, 4.66, 0, 1.5, 1.5, 0.62, 0.1, 0.14, 0.07, 4); paint.colour(INK.gold).sphere(0, 5.38, 0, 0.13, 6);
    });
  }
  const unused: Stuff = 'wood'; void unused;
  return kit.build(mats);
}
