import { Color, Group, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { crowdTime } from '../buildings.ts';
import { patchMaterial } from '../shader-chunks.ts';
import { at } from './ring-kit.ts';

/** A flag on a pole: `size` 1 is a 7.4 m pole, 0.3 one held in the hand. `tone` picks colours and pattern; above 1 it is a marshal's plain flag. */
export interface FlagSpot { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly size: number; readonly tone: number }
export const YELLOW_FLAG = 2, GREEN_FLAG = 3, BLUE_FLAG = 4;

const PAIRS = [['#b3260f', '#ece6da'], ['#24486f', '#ece6da'], ['#2f6148', '#e2c23a'], ['#e2c23a', '#1b1c20'], ['#ece9e2', '#b3260f'], ['#5a2a7a', '#ffd84a'], ['#e45a14', '#1c2f52'], ['#1b1c20', '#ece9e2']] as const;

/** Flags that ripple in the wind. Held ones are waved about by whoever holds them. */
export function flags(spots: readonly FlagSpot[]): Group {
  const cloth = new PlaneGeometry(2.4, 1.45, 10, 4).translate(1.22, 6.55, 0), pole = new PlaneGeometry(0.09, 7.4).translate(0, 3.7, 0), g = new Group();
  const wave = `uniform float uT; attribute vec4 aFlag; varying vec4 vFlag; varying vec2 vF; varying float vFold;
    vec3 swept(vec3 p) { if (aFlag.x < 0.5) { float a = sin(uT * (2.6 + aFlag.z * 1.6) + aFlag.z * 40.0) * 0.7, c = cos(a), s = sin(a); p.xy = vec2(p.x * c + p.y * s, p.y * c - p.x * s); } return p; }`;
  const mat = patchMaterial(new MeshStandardMaterial({ side: 2, roughness: 0.9 }), {
    sheltered: true, key: 'ring-flag', uniforms: { uT: crowdTime }, vertexPars: wave,
    vertex: [['begin_vertex', `#self
      vFlag = aFlag; vF = uv; float ph = uT * 5.2 - position.x * 2.6 + aFlag.z * 40.0, slack = position.x;
      vFold = cos(ph) * min(slack, 1.0); transformed.z += slack * (sin(ph) * 0.15 + 0.06 * sin(ph * 2.3 + position.y)); transformed.y -= slack * slack * (0.05 + 0.03 * sin(uT * 0.7 + aFlag.z * 9.0));
      transformed = swept(transformed);`]],
    fragmentPars: 'varying vec4 vFlag; varying vec2 vF; varying float vFold;',
    fragment: [['color_fragment', `#self
      { vec3 one = diffuseColor.rgb, two = vec3(0.80, 0.78, 0.72); if (vFlag.w > 0.0) two = mix(vec3(0.012), two, step(0.5, vFlag.w)); float k = vFlag.y; vec2 q = vF; bool a = true;
        if (k < 0.5) a = abs(q.y - 0.5) > 0.17;
        else if (k < 1.5) a = q.x < 0.36 || q.y < 0.5;
        else if (k < 2.5) a = length((q - 0.5) * vec2(1.65, 1.0)) > 0.27;
        else if (k < 3.5) a = mod(floor(q.x * 6.0) + floor(q.y * 4.0), 2.0) < 0.5;
        else if (k < 4.5) a = abs(q.x * 1.1 - q.y - 0.05) > 0.16;
        else if (k < 5.5) a = abs(q.x - 0.36) > 0.08 && abs(q.y - 0.5) > 0.12;
        diffuseColor.rgb = (a ? one : two) * (0.86 + 0.16 * vFold); }`]],
  });
  const a = new InstancedMesh(cloth, mat, spots.length), staff = patchMaterial(new MeshStandardMaterial({ color: '#c9ccce', roughness: 0.4, metalness: 0.5, side: 2 }), { sheltered: true, key: 'ring-pole', uniforms: { uT: crowdTime }, vertexPars: wave, vertex: [['begin_vertex', '#self\n vFlag = aFlag; vF = uv; vFold = 0.0; transformed = swept(transformed);']] });
  const b = new InstancedMesh(pole, staff, spots.length), info = new Float32Array(spots.length * 4), col = new Color();
  spots.forEach((p, i) => {
    const m = at(p.x, p.y, p.z, p.yaw, p.size), plain = p.tone > 1, t = (p.tone * 97.3) % 1, pair = PAIRS[Math.floor(p.tone * PAIRS.length) % PAIRS.length]!;
    a.setMatrixAt(i, m); b.setMatrixAt(i, m); a.setColorAt(i, plain ? col.set(p.tone === YELLOW_FLAG ? '#f2c714' : p.tone === GREEN_FLAG ? '#1f8a3a' : '#1f55b8') : col.set(pair[0]));
    info.set([p.size > 0.45 ? 1 : 0, plain ? 9 : Math.floor(t * 6), (i * 0.618) % 1, pair[1] === '#1b1c20' ? 0.2 : 1], i * 4);
  });
  for (const x of [a, b]) { x.geometry.setAttribute('aFlag', new InstancedBufferAttribute(info, 4)); x.computeBoundingSphere(); x.matrixAutoUpdate = false; x.frustumCulled = false; g.add(x); }
  return g;
}
