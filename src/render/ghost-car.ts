import { type BufferGeometry, Color, DoubleSide, FrontSide, Group, Mesh, ShaderMaterial, type Vector3 } from 'three';
import { CARS, type CarShape } from '../core/cars.ts';
import type { GhostPose } from '../core/ghost-player.ts';
import { clamp01, smoothstep } from '../core/math.ts';
import type { CarAssets } from './car-model.ts';
import { mood, MOOD_UNIFORMS } from './environment.ts';
import { HAZE_GLSL } from './shader-chunks.ts';

/** Metres from the camera's eye, and between the two cars, over which the ghost gives way. */
const EYE_CLEAR = 3.2, EYE_FULL = 8, CAR_CLEAR = 1.2, CAR_FULL = 5.5;
/** How much of it stays when it drives inside the player's car. */
const OVERLAP = 0.12;
const FAR = 42;

const VERTEX = /* glsl */ `
attribute vec4 _mat; attribute vec3 color;
varying vec3 vN, vRel, vObj; varying float vKind, vShade;
void main() {
  vObj = position; vec4 world = modelMatrix * vec4(position, 1.0);
  vN = mat3(modelMatrix) * normal; vRel = world.xyz - cameraPosition; vKind = floor(_mat.x * 8.0 + 0.5); vShade = dot(color, vec3(0.333));
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/** A clear shell with bright edges. Lamps stay lit so that it reads as a car, and brakes, from behind. */
const FRAGMENT = /* glsl */ `
uniform vec3 uTint; uniform vec2 uLamps; uniform float uLevel, uShow, uHazeDensity;
varying vec3 vN, vRel, vObj; varying float vKind, vShade;
${HAZE_GLSL}
void main() {
  float dist = max(length(vRel), 0.01), size = max(length(vN), 1e-4); vec3 eye = -vRel / dist;
  float facing = clamp(abs(dot(vN / size, eye)), 0.0, 1.0), rim = pow(1.0 - facing, 2.2);
  float top = 0.5 + 0.5 * clamp(vN.y / size, -1.0, 1.0);
  // Far away there are no edges left to see, so the shell itself fills in.
  float far = smoothstep(12.0, 55.0, dist);
  vec3 colour = mix(uTint * (0.45 + 0.65 * top), mix(vec3(1.35), uTint, 0.2), max(rim, 0.45 * far)) * uLevel * mix(0.65, 1.0, clamp(vShade, 0.0, 1.0));
  float alpha = mix(mix(0.42, 0.56, top) + 0.30 * far, 0.96, rim);
  if (vKind > 2.5 && vKind < 3.5) { colour = vec3(1.0, 0.92, 0.78) * uLamps.x; alpha = 0.9; }
  else if (vKind > 3.5 && vKind < 4.5) { colour = vec3(1.0, 0.045, 0.02) * uLamps.y; alpha = 0.92; }
  #ifdef PAINTED_LAMPS
  // This car's rear lamp is painted on: a thin bar with a hook at each end, as in car-materials.ts.
  if (vObj.z > 1.5 && vObj.y < 0.86 && abs(vKind - 1.0) < 0.5) {
    float ax = abs(vObj.x), high = 0.775 + 0.035 * ax * ax, low = 0.60 + 0.10 * smoothstep(0.52, 0.86, ax), px = max(fwidth(vObj.y), 1e-4);
    float line = min(abs(vObj.y - high + 0.030) - 0.0085, max(abs(ax - 0.875 + (vObj.y - high) * 0.3) - 0.009, max(vObj.y - high + 0.022, low + 0.012 - vObj.y)));
    float lit = smoothstep(px, -px, line) * step(ax, 0.895); colour = mix(colour, vec3(1.0, 0.045, 0.02) * uLamps.y * 3.0, lit); alpha = mix(alpha, 0.92, lit);
  }
  #endif
  alpha *= uShow * (1.0 - hazeAmount(vRel, cameraPosition.y, uHazeDensity));
  gl_FragColor = vec4(colour, clamp(alpha, 0.0, 1.0));
}`;

interface Wheel { steer: Group; near: Mesh[]; far: Mesh[]; hub: Group; front: boolean; left: boolean; radius: number }

/**
 * Another lap's car: see-through, without shadow or weight. Every part is drawn twice, first into
 * the depth buffer alone, so that only its nearest surface shows and the inside does not shine through.
 */
export class GhostCar {
  readonly root = new Group();
  readonly assets: CarAssets;
  private readonly shape: CarShape; private readonly wheels: Wheel[] = []; private readonly bodies: [Mesh[], Mesh[]];
  private readonly shade: ShaderMaterial; private readonly solid: ShaderMaterial; private readonly ground: ShaderMaterial; private readonly contact: Mesh;
  private readonly uniforms = { uTint: { value: new Color() }, uLamps: { value: { x: 0, y: 0 } }, uLevel: { value: 1 }, uShow: { value: 0 } };

  constructor(assets: CarAssets, colour: number, layer: number) {
    this.assets = assets; const s = this.shape = assets.shape, side = assets.look.double ? DoubleSide : FrontSide;
    const uniforms = { ...this.uniforms, uSunDir: MOOD_UNIFORMS.uSunDir, uHazeColour: MOOD_UNIFORMS.uHazeColour, uHazeSun: MOOD_UNIFORMS.uHazeSun, uHazeHeight: MOOD_UNIFORMS.uHazeHeight, uHazeDensity: MOOD_UNIFORMS.uHazeDensity };
    this.shade = new ShaderMaterial({ name: 'ghost', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, transparent: true, depthWrite: false, side, defines: assets.look.defines.includes('SPORTS_DETAIL') ? { PAINTED_LAMPS: 1 } : {} });
    this.solid = new ShaderMaterial({ name: 'ghost depth', vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(position, 1.0)); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', transparent: true, colorWrite: false, side });
    // The same soft patch as under a real car, much fainter: without it the ghost seems to float.
    this.ground = assets.shadowMat.clone(); this.ground.uniforms.uFade!.value = 0;
    const parts = (g: BufferGeometry | null | undefined, into: Group, list: Mesh[]): void => {
      if (!g) return;
      for (const [m, order] of [[this.solid, 5], [this.shade, 6]] as const) { const o = new Mesh(g, m); o.renderOrder = order; o.layers.enable(layer); into.add(o); list.push(o); }
    };
    this.bodies = [[], []];
    for (const [i, l] of this.bodies.entries()) { parts(assets.parts.get(`body${i}`), this.root, l); parts(assets.parts.get(`glass${i}`) ?? assets.parts.get('glass0'), this.root, l); }
    if (assets.axles) parts(assets.axles, this.root, []);
    for (let i = 0; i < 4; i++) {
      const front = i < 2, left = i % 2 === 0, w = front ? assets.front : assets.rear, wheel: Wheel = { steer: new Group(), hub: new Group(), near: [], far: [], front, left, radius: w.radius };
      parts(w.rim[1], wheel.hub, wheel.near); parts(w.tyreFar, wheel.hub, wheel.near); parts(w.far, wheel.hub, wheel.far);
      wheel.steer.add(wheel.hub); wheel.steer.position.set((left ? -1 : 1) * (front ? s.trackFront : s.trackRear), w.radius, front ? -s.frontAxle : s.rearAxle); this.root.add(wheel.steer); this.wheels.push(wheel);
    }
    this.contact = new Mesh(assets.shadow, this.ground); this.contact.position.y = 0.015; this.contact.renderOrder = 1; this.root.add(this.contact);
    this.setColour(colour); this.root.visible = false;
  }

  setColour(index: number): void { const list = CARS[this.assets.id].colours; this.uniforms.uTint.value.set((list[index % list.length] ?? list[0]!).body).lerp(new Color(0.75, 0.8, 0.86), 0.3); }

  /** `show` 0..1 comes from the race; standing in the way of the camera or inside the player's car takes from it. */
  update(pose: Readonly<GhostPose>, show: number, eye: Vector3, own: { readonly x: number; readonly y: number; readonly z: number } | undefined): void {
    const { root, uniforms: u } = this, dist = Math.hypot(eye.x - pose.x, eye.y - pose.y - 0.6, eye.z - pose.z), size = Math.max(1, this.shape.halfLength / 2.2);
    const apart = own ? Math.hypot(own.x - pose.x, own.y - pose.y, own.z - pose.z) : CAR_FULL * size;
    const seen = clamp01(show) * smoothstep(EYE_CLEAR * size, EYE_FULL * size, dist) * (OVERLAP + (1 - OVERLAP) * smoothstep(CAR_CLEAR * size, CAR_FULL * size, apart));
    root.visible = seen > 0.01; if (!root.visible) return;
    root.position.set(pose.x, pose.y, pose.z); root.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ');
    const near = dist < FAR * size; for (const [i, l] of this.bodies.entries()) for (const m of l) m.visible = near === (i === 0);
    for (const w of this.wheels) {
      w.steer.rotation.y = (w.left ? Math.PI : 0) - (w.front ? pose.steer : 0); w.hub.rotation.x = (w.left ? 1 : -1) * ((pose.rolled / w.radius) % (Math.PI * 2));
      for (const m of w.near) m.visible = near; for (const m of w.far) m.visible = !near;
    }
    u.uShow.value = seen; u.uLevel.value = 1.35 - 0.6 * mood.night; this.ground.uniforms.uFade!.value = 0.3 * seen;
    u.uLamps.value.x = 1.6 + 1.4 * mood.night; u.uLamps.value.y = pose.brake > 0.05 ? 4.5 : 0.7 + 0.5 * mood.night;
  }

  dispose(): void { this.root.removeFromParent(); this.shade.dispose(); this.solid.dispose(); this.ground.dispose(); }
}
