import { Color, InstancedMesh, type Matrix4, MeshStandardMaterial } from 'three';
import { crowdCheer, crowdTime } from '../buildings.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { patchMaterial } from '../shader-chunks.ts';

/** Onlookers who can stand close to the road: rounded, with arms, hair and a face-side, some with hats, bags or a child's height. */
export type Pose = 'stand' | 'sit';

const COATS = ['#8f2418', '#e6e0d2', '#24486f', '#c98f2e', '#2f6148', '#33363c', '#7a4c66', '#b9b2a2', '#4d7898', '#c46a7e', '#1d1e22', '#6d7f4a'], LEGS = ['#1f2733', '#2c2a28', '#4a4238', '#26364f', '#6b6356'];

/** Part marks travel in vertex colour: r = 0 coat, .2 skin, .4 hair, .6 legs, .8 shoes, 1 bag; g = shade; b = how far it lifts when cheering. */
function figure(pose: Pose): MeshBuilder {
  const b = new MeshBuilder(), part = (k: number) => { (b as unknown as { r: number; g: number; b: number }).r = k; (b as unknown as { g: number }).g = 1; (b as unknown as { b: number }).b = 0; }, up = (v: number) => { (b as unknown as { b: number }).b = v; };
  const hip = pose === 'sit' ? 0.46 : 0.84;
  part(0.6);
  if (pose === 'sit') for (const x of [-0.09, 0.09]) b.bar([x, hip - 0.02, 0], [x * 1.1, hip - 0.04, 0.42], 0.075, 6).bar([x * 1.1, hip - 0.04, 0.42], [x * 1.1, 0.06, 0.40], 0.06, 6);
  else for (const x of [-0.09, 0.09]) b.bar([x, hip, 0], [x * 1.15, 0.45, 0.02], 0.08, 6).bar([x * 1.15, 0.47, 0.02], [x * 1.2, 0.05, -0.01], 0.062, 6);
  part(0.8); for (const x of [-0.105, 0.105]) b.box(x, 0, pose === 'sit' ? 0.46 : 0.04, 0.09, 0.08, 0.25);
  part(0); b.cylinder(0, hip - 0.06, 0, 0.165, 0.19, 0.3, 8, false).cylinder(0, hip + 0.24, 0, 0.19, 0.17, 0.24, 8, false).cylinder(0, hip + 0.48, 0, 0.17, 0.065, 0.09, 8, false);
  // Arms: elbows bent, hands together in front or held up.
  for (const s of [-1, 1]) { part(0); b.bar([s * 0.18, hip + 0.49, 0], [s * 0.245, hip + 0.22, 0.02], 0.052, 6); up(1); b.bar([s * 0.245, hip + 0.23, 0.02], [s * 0.13, hip + 0.16, 0.22], 0.042, 6); part(0.2); up(1); b.sphere(s * 0.12, hip + 0.16, 0.24, 0.045, 5); }
  part(0.2); b.cylinder(0, hip + 0.54, 0, 0.05, 0.05, 0.09, 6, false).sphere(0, hip + 0.73, 0.01, 0.105, 9, 1.2);
  part(0.4); b.sphere(0, hip + 0.765, -0.018, 0.115, 9, 1.08);
  if (pose === 'stand') { part(1); b.box(-0.03, hip + 0.1, -0.2, 0.24, 0.32, 0.12, 0.8, 1); }
  return b;
}

export function onlookers(at: readonly Matrix4[], pose: Pose = 'stand'): InstancedMesh {
  const hip = pose === 'sit' ? 0.46 : 0.84, pick = (list: readonly string[], v: string) => list.map((c, i) => { const k = new Color(c); return `if (${v} < ${((i + 1) / list.length).toFixed(3)}) return vec3(${k.r.toFixed(3)}, ${k.g.toFixed(3)}, ${k.b.toFixed(3)});`; }).join(' ');
  const mat = patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), {
    sheltered: true, key: 'dragon-people', uniforms: { uT: crowdTime, uC: crowdCheer, uHip: { value: hip } },
    vertexPars: `uniform float uT, uC, uHip;
      vec3 coatOf(float h) { ${pick(COATS, 'h')} return vec3(0.4); } vec3 legsOf(float h) { ${pick(LEGS, 'h')} return vec3(0.1); }
      float whoIs() { return fract(sin(dot(instanceMatrix[3].xz, vec2(27.17, 61.73))) * 91753.21); }`,
    vertex: [['begin_vertex', `#self
        { float who = whoIs(), wave = step(who, uC * 0.9), beat = 0.5 + 0.5 * sin(uT * (4.0 + who * 3.0) + who * 40.0), tall = max(0.0, position.y - uHip);
          transformed.x += (sin(uT * 0.7 + who * 30.0) * 0.035 + sin(uT * 1.9 + who * 11.0) * 0.012) * (tall + 0.2); transformed.z += sin(uT * 0.5 + who * 50.0) * 0.02 * tall;
          if (color.r > 0.9 && fract(who * 11.3) > 0.4) transformed.z = 0.0, transformed.x *= 0.5;
          // Forearms swing up past the shoulder when this one cheers.
          float lift = color.b * wave; transformed.y += lift * (0.42 + 0.22 * beat) * smoothstep(0.0, 0.22, position.z + 0.02); transformed.z -= lift * position.z * 0.55; transformed.y += wave * beat * 0.05; }`],
      ['color_vertex', `#self
        { float who = whoIs(), p = color.r, k = fract(who * 7.31), hat = step(0.72, fract(who * 19.7));
          vec3 skin = mix(vec3(0.36, 0.20, 0.12), vec3(0.80, 0.56, 0.42), k), hair = mix(vec3(0.018, 0.014, 0.012), vec3(0.10, 0.055, 0.03), fract(who * 5.7));
          vColor.rgb = p < 0.1 ? coatOf(fract(who * 3.7)) : p < 0.3 ? skin : p < 0.5 ? mix(hair, coatOf(fract(who * 23.0)) * 0.9, hat) : p < 0.7 ? legsOf(k) : p < 0.9 ? vec3(0.05, 0.045, 0.045) : coatOf(fract(who * 41.0)) * 0.6;
          vColor.rgb *= 0.72 + 0.28 * smoothstep(0.0, 0.9, position.y); }`]],
  });
  const mesh = new InstancedMesh(figure(pose).build(), mat, at.length); at.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = false;
  return mesh;
}
