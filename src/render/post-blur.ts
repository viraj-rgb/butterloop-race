import { Matrix4, type PerspectiveCamera, Uniform, Vector3 } from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

/** Camera motion blur from depth reprojection. The player's car stays sharp because it moves with the camera. */
export class MotionBlurEffect extends Effect {
  private readonly prev = new Matrix4(); private readonly now = new Matrix4(); private first = true;
  constructor() {
    super('MotionBlur', /* glsl */ `
uniform mat4 invViewProj; uniform mat4 prevViewProj; uniform float strength; uniform vec3 carView; uniform mat4 viewM;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (strength < 0.001) { outputColor = inputColor; return; }
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 world = invViewProj * clip; world /= world.w;
  vec4 before = prevViewProj * world; before.xy /= before.w;
  vec2 vel = (clip.xy - before.xy) * 0.5 * strength;
  // Keep what is close to the camera's subject sharp.
  float keep = smoothstep(2.6, 6.5, length(world.xyz - carView));
  vel *= keep;
  float len = length(vel);
  if (len < 0.0006 || before.w <= 0.0) { outputColor = inputColor; return; }
  vel *= min(1.0, 0.045 / len);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec4 sum = inputColor; float w = 1.0;
  for (int i = 0; i < 8; i++) {
    vec2 at = uv + vel * ((float(i) + 0.5 + jitter) / 8.0 - 0.5);
    float dz = readDepth(at);
    vec4 q = invViewProj * vec4(at * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0); q /= q.w;
    float ok = smoothstep(2.2, 4.0, length(q.xyz - carView)); // never smear the car outwards
    sum += texture2D(inputBuffer, at) * ok; w += ok;
  }
  outputColor = sum / w;
}`, {
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([['invViewProj', new Uniform(new Matrix4())], ['prevViewProj', new Uniform(new Matrix4())], ['strength', new Uniform(0)], ['carView', new Uniform(new Vector3())], ['viewM', new Uniform(new Matrix4())]]),
    });
  }
  /** `shutter` is the exposure as a share of the frame, already corrected for frame time. */
  track(camera: PerspectiveCamera, subject: Vector3, shutter: number): void {
    this.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const u = this.uniforms;
    (u.get('invViewProj')!.value as Matrix4).copy(this.now).invert();
    (u.get('prevViewProj')!.value as Matrix4).copy(this.first ? this.now : this.prev);
    (u.get('carView')!.value as Vector3).copy(subject);
    u.get('strength')!.value = this.first ? 0 : shutter;
    this.prev.copy(this.now); this.first = false;
  }
  cut(): void { this.first = true; }
}
