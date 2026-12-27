import { AdditiveBlending, type Color, type IUniform, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import type { CarShape } from '../core/car-shapes.ts';

const REACH = 1.0;

/** The pool of light that tubes under the sills throw on the road. Shares the car's `uLine` and `uNight`. */
export function underglow(shape: CarShape, uniforms: { uLine: IUniform<Color>; uNight: IUniform<number> }): Mesh<PlaneGeometry, ShaderMaterial> {
  const plane = new PlaneGeometry((shape.halfWidth + REACH) * 2, (shape.halfLength + REACH) * 2).rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
    uniforms: { uLine: uniforms.uLine, uNight: uniforms.uNight, uHalf: { value: new Vector2(shape.halfWidth - 0.12, shape.halfLength - 0.35) } },
    vertexShader: 'varying vec2 vP; varying float vDeep; void main() { vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDeep = -mv.z; mv.xyz *= 0.978; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uLine; uniform float uNight; uniform vec2 uHalf; varying vec2 vP; varying float vDeep;
      void main() { vec2 q = abs(vP) - uHalf; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), away = max(0.0, 1.0 - max(d, 0.0) / ${(REACH + 0.1).toFixed(2)});
        float pool = away * away * (0.55 * exp(-4.5 * max(d, 0.0)) + 0.16) * smoothstep(-0.9, 0.0, d);
        gl_FragColor = vec4(uLine * pool * uNight * 1.1 * smoothstep(170.0, 50.0, vDeep), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(plane, material); mesh.renderOrder = 2; return mesh;
}
