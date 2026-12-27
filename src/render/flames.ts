import { AdditiveBlending, CylinderGeometry, Group, Mesh, ShaderMaterial } from 'three';
import type { CarShape } from '../core/cars.ts';

/** Boost flames of one car, one glow and one core per tailpipe. */
export interface Flame { group: Group; mats: ShaderMaterial[]; level: number; shape: CarShape }

export function makeFlame(shape: CarShape): Flame {
  const group = new Group(), mats: ShaderMaterial[] = [], geo = new CylinderGeometry(0.02, 1, 1, 14, 8, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  // Outer glow and inner core per tailpipe. Local +z trails behind the car.
  for (const [x, y, z] of shape.exhausts) for (const core of [0, 1]) {
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2, uniforms: { uT: { value: 0 }, uK: { value: 0 } }, defines: { CORE: core },
      vertexShader: `uniform float uT, uK; varying float vZ, vA; varying vec3 vN, vV, vAxis;
        void main() {
          float z = position.z, side = ${x > 0 ? '1.7' : '0.0'}; vec2 dir = normalize(position.xy + 1e-5); vA = atan(dir.y, dir.x);
          // Narrow at the pipe, widest a third of the way along, drawn out to a point.
          float w = (CORE == 1 ? 0.034 : 0.068) * (0.72 + 1.5 * z) * pow(1.0 - z * 0.97, 1.25);
          float len = (CORE == 1 ? 0.42 : 0.85) * uK * (0.8 + 0.14 * sin(uT * 71.0 + side) + 0.10 * sin(uT * 113.0 + side * 2.0));
          vec2 sway = 0.022 * z * vec2(sin(uT * 47.0 + z * 9.0 + side), cos(uT * 39.0 + z * 11.0));
          vec4 mv = modelViewMatrix * vec4(dir * w * (1.0 + 0.2 * sin(uT * 60.0 + z * 14.0 + vA * 2.0)) + sway, z * len, 1.0);
          vZ = z; vN = normalMatrix * vec3(dir, 0.15); vAxis = normalMatrix * vec3(0.0, 0.0, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform float uK, uT; varying float vZ, vA; varying vec3 vN, vV, vAxis;
        void main() {
          vec3 eye = normalize(vV); float f = abs(dot(normalize(vN), eye)), end = abs(dot(normalize(vAxis), eye)), ends = smoothstep(0.0, 0.08, vZ) * (1.0 - vZ);
          float licks = 0.62 + 0.38 * sin(vZ * 21.0 - uT * 90.0 + 2.0 * sin(vA * 2.0 + uT * 31.0));
          // Soft at the edges from the side. From behind, the eye looks through the length of it.
          float a = mix(f * f * f, 0.75, end * end * end) * ends * mix(ends, 1.0, 0.6 * end) * uK * mix(1.0, licks, smoothstep(0.1, 0.6, vZ));
          vec3 c = CORE == 1 ? mix(vec3(1.0, 2.2, 6.0), vec3(5.0, 2.6, 1.0), smoothstep(0.15, 0.65, vZ)) : mix(vec3(0.7, 0.8, 2.2), vec3(3.4, 0.95, 0.16), smoothstep(0.05, 0.4, vZ));
          gl_FragColor = vec4(c * a, 1.0);
        }` });
    const mesh = new Mesh(geo, m); mesh.position.set(x, y, z); mesh.renderOrder = 9; mesh.frustumCulled = false; group.add(mesh); mats.push(m);
  }
  return { group, mats, level: 0, shape };
}
