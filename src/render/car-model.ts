import {
  Bone, type BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, type Material, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry,
  FrontSide, ShaderMaterial, Skeleton, SkinnedMesh, SRGBColorSpace, type Texture, Uint16BufferAttribute, type Vector3, Vector4,
} from 'three';
import { CARS, type CarId, type CarShape } from '../core/cars.ts';
import { clamp, damp } from '../core/math.ts';
import type { CarState } from '../core/types.ts';
import type { AssetLoader, MeshAsset } from './assets.ts';
import { bodyMaterial, type CarLook, type CarUniforms, carUniforms, discMaterial, glassMaterial, rimMaterial, tyreMaterial, type TyreStyle } from './car-materials.ts';
import { mood, moodPlace } from './environment.ts';
import { underglow } from './car-underglow.ts';

/** One wheel's meshes from near to far, and the sizes measured from them. */
export interface WheelParts {
  rim: [BufferGeometry, BufferGeometry]; tyre: BufferGeometry; tyreFar: BufferGeometry;
  /** rim2 and tyre2 merged: one draw for a far wheel. */
  far: BufferGeometry;
  /** Brake disc with the caliper, or null when the car has drums. */
  disc: BufferGeometry | null;
  radius: number; rimRadius: number; rimOuter: number; discRadius: number; half: number;
}

/** What the build tool measured and chose; see tools/build-cars.mjs. */
interface CarInfo { defines?: string[]; double?: boolean; disc?: boolean; tyre?: TyreStyle; band?: string; /** Half width, half length, bottom and top of the livery's box. */ livery?: [number, number, number, number]; /** Radius where the front and rear rims end. */ bead?: [number, number]; /** Hinge of lamps that come up in the dark, and how far they turn. */ popup?: { y: number; z: number; angle: number } }

const geo = (meshes: Map<string, MeshAsset>, n: string): BufferGeometry | null => meshes.get(n)?.geometry ?? null;
const need = (meshes: Map<string, MeshAsset>, n: string): BufferGeometry => { const g = geo(meshes, n); if (!g) throw new Error(`Car mesh missing: ${n}`); return g; };

/** Joins geometries into one, keeping only the attributes they all have, as floats. */
function merge(parts: { g: BufferGeometry; m?: Matrix4 }[], only?: readonly string[]): BufferGeometry {
  const names = (only ?? Object.keys(parts[0]!.g.attributes)).filter((n) => parts.every((p) => p.g.attributes[n]));
  const out = new BufferGeometry(), idx: number[] = []; let base = 0;
  const data: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  for (const { g, m } of parts) {
    const c = g.clone(); if (m) c.applyMatrix4(m);
    for (const n of names) { const a = c.attributes[n] as BufferAttribute, arr = data[n]!; for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) arr.push(a.getComponent(i, k)); }
    const count = c.attributes.position!.count;
    if (c.index) for (let i = 0; i < c.index.count; i++) idx.push(c.index.getX(i) + base); else for (let i = 0; i < count; i++) idx.push(i + base);
    base += count; c.dispose();
  }
  for (const n of names) out.setAttribute(n, new Float32BufferAttribute(data[n]!, parts[0]!.g.attributes[n]!.itemSize));
  out.setIndex(idx); out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

function wheelParts(meshes: Map<string, MeshAsset>, pre: '' | 'r', withDisc: boolean): WheelParts {
  const g = (n: string) => geo(meshes, pre + n) ?? need(meshes, n);
  const rim0 = g('rim0'), tyre0 = g('tyre0'), tyre2 = g('tyre2'), rim2 = g('rim2');
  rim0.computeBoundingBox(); tyre0.computeBoundingBox();
  const rb = rim0.boundingBox!, tb = tyre0.boundingBox!;
  const radius = (tb.max.y - tb.min.y) / 2, rimRadius = (rb.max.y - rb.min.y) / 2, discRadius = radius * 0.48;
  let disc: BufferGeometry | null = null;
  if (withDisc) {
    // Same placement as the build tool uses for the caliper.
    const x = rb.min.x + 0.32 * (rb.max.x - rb.min.x), d = new CylinderGeometry(discRadius, discRadius, radius * 0.078, 36, 1).rotateZ(Math.PI / 2).translate(x, 0, 0);
    const n = d.attributes.position!.count;
    d.setAttribute('color', new Float32BufferAttribute(new Array<number>(n * 3).fill(0.28), 3)); d.setAttribute('_mat', new Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : i % 4 === 1 ? 0.34 : i % 4 === 2 ? 0.95 : 0.7)), 4));
    const cal = geo(meshes, 'caliper0');
    disc = cal ? merge([{ g: d }, { g: cal }], ['position', 'normal', 'color', '_mat']) : d;
  }
  return { rim: [rim0, g('rim1')], tyre: tyre0, tyreFar: tyre2, far: merge([{ g: rim2 }, { g: tyre2 }]), disc, radius, rimRadius, rimOuter: rb.max.x, discRadius, half: (tb.max.x - tb.min.x) / 2 };
}

/** Everything that is the same for every copy of one car. */
export class CarAssets {
  readonly id: CarId; readonly shape: CarShape;
  readonly parts: Map<string, BufferGeometry>;
  readonly popup: CarInfo['popup'];
  readonly look: CarLook; readonly tyreStyle: TyreStyle; readonly band: Color; readonly bead: readonly [number, number];
  readonly front: WheelParts; readonly rear: WheelParts;
  /** Shadow outline: the far shell plus four tyres at rest. */
  readonly caster: BufferGeometry;
  /** Monster truck axles as one skinned mesh: bone 0 body, 1 front axle, 2 rear axle. */
  readonly axles: BufferGeometry | null;
  readonly blur: [BufferGeometry, BufferGeometry]; readonly shadow: BufferGeometry;
  readonly blurMat: ShaderMaterial; readonly shadowMat: ShaderMaterial;

  constructor(meshes: Map<string, MeshAsset>, id: CarId = 'sports', info: CarInfo = id === 'sports' ? { defines: ['SPORTS_DETAIL'], tyre: 'letters' } : {}) {
    this.id = id; this.shape = CARS[id].shape; this.popup = info.popup;
    this.parts = new Map([...meshes].map(([k, v]) => [k, v.geometry]));
    const painted = meshes.get('body0')?.material as (Material & { map?: Texture | null; metalnessMap?: Texture | null }) | undefined, atlas = painted?.map ?? null, s = this.shape;
    if (atlas) atlas.anisotropy = 4;
    // The race graphics travel in the slot for roughness, which these shaders take from the vertices.
    const livery = info.livery ? painted?.metalnessMap ?? null : null; if (livery) livery.anisotropy = 8;
    this.look = { key: id, defines: info.defines ?? [], atlas, double: info.double ?? false, livery, liveryBox: new Vector4(...(info.livery ?? [1, 1, 0, 1])), axles: new Vector4(s.frontAxle, s.rearAxle, (s.radiusFront + s.radiusRear) / 2, s.halfLength) };
    this.tyreStyle = info.tyre ?? (id === 'sports' ? 'letters' : 'plain'); this.band = new Color(info.band ?? '#c81408');
    const disc = info.disc ?? true;
    this.front = wheelParts(meshes, '', disc);
    this.rear = meshes.has('rtyre0') ? wheelParts(meshes, 'r', disc) : this.front;
    this.bead = info.bead ?? [this.front.rimRadius, this.rear.rimRadius];
    const at = (x: number, y: number, z: number, flip: boolean) => new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeRotationY(flip ? Math.PI : 0));
    // A few-sided wheel would poke through the round one and shade it in wedges.
    const slim = (g: BufferGeometry) => g.clone().scale(0.93, 0.94, 0.94);
    this.caster = merge([{ g: need(meshes, 'body2') },
      ...[-1, 1].flatMap((side) => [{ g: slim(this.front.tyreFar), m: at(side * s.trackFront, this.front.radius, -s.frontAxle, side < 0) }, { g: slim(this.rear.tyreFar), m: at(side * s.trackRear, this.rear.radius, s.rearAxle, side < 0) }])], ['position']);
    this.axles = meshes.has('axleF0') ? skinAxles(need(meshes, 'axleF0'), need(meshes, 'axleR0')) : null;
    const blurDisc = (w: WheelParts) => new CylinderGeometry(w.rimRadius, w.rimRadius, 0.001, 32, 1, false).rotateZ(Math.PI / 2);
    this.blur = [blurDisc(this.front), blurDisc(this.rear)];
    // A spinning wheel: the average of the spokes, fading in with speed.
    this.blurMat = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: {}, vertexShader: 'varying vec3 vP; varying float vR; void main() { vP = position; vR = length(position.yz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 vP; varying float vR; void main() { float r = length(vP.yz) / ${this.front.rimRadius.toFixed(4)}; float ring = 0.5 + 0.5 * sin(r * 24.0); vec3 c = mix(vec3(0.025), vec3(0.11, 0.105, 0.10), smoothstep(0.25, 1.0, r) * (0.6 + 0.4 * ring)); gl_FragColor = vec4(c, 0.62 * (1.0 - smoothstep(0.94, 1.0, r))); }` });
    // Soft contact shade under the floor, where shadow maps lose detail, and a darker patch at each tyre.
    const open = CARS[id].class === 'Formula', truck = CARS[id].class === 'Monster', soft = 0.42 * Math.max(1, s.radiusFront / 0.38), w = open ? 0.62 : s.halfWidth - 0.16, l = s.halfLength - (open ? 0.5 : 0.22);
    this.shadow = new PlaneGeometry((s.halfWidth + soft) * 2, (s.halfLength + soft) * 2).rotateX(-Math.PI / 2);
    this.shadowMat = new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      uniforms: { uFade: { value: 1 }, uBox: { value: new Vector4(w, l, soft, truck ? 0.58 : 0.91) }, uTyres: { value: new Vector4(s.trackFront, s.trackRear, s.frontAxle, s.rearAxle) }, uFeet: { value: new Vector4(s.tyreFront / 2, s.tyreRear / 2, s.radiusFront * 0.62, s.radiusRear * 0.62) } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xyz *= 0.98; gl_Position = projectionMatrix * mv; }', // a little towards the eye, so bumps in the road do not cut it
      fragmentShader: `uniform float uFade; uniform vec4 uBox, uTyres, uFeet; varying vec2 vP;
        float foot(vec2 at, vec2 size) { vec2 q = max(abs(abs(vP) * vec2(1.0, sign(vP.y * at.y)) - vec2(at.x, abs(at.y))) - size * 0.55, 0.0) / (size * 0.75 + 0.05); return max(0.0, 1.0 - dot(q, q)); }
        void main() { vec2 e = smoothstep(uBox.xy + uBox.z * 0.8, uBox.xy - uBox.z, abs(vP)); float a = e.x * e.y * uBox.w;
          float t = max(foot(vec2(uTyres.x, -uTyres.z), uFeet.xz), foot(vec2(uTyres.y, uTyres.w), uFeet.yw)); gl_FragColor = vec4(0.0, 0.0, 0.0, uFade * (1.0 - (1.0 - a) * (1.0 - 0.72 * t * t))); }`,
    });
  }
}

/** Joins both axles, weighting each vertex between the frame (0) and its axle (1). */
function skinAxles(front: BufferGeometry, rear: BufferGeometry): BufferGeometry {
  const g = merge([{ g: front }, { g: rear }]), n = g.attributes.position!.count, nf = front.attributes.position!.count;
  const w = g.attributes._w as BufferAttribute | undefined, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const k = w ? w.getX(i) : 1; index[i * 4 + 1] = i < nf ? 1 : 2; weight[i * 4] = 1 - k; weight[i * 4 + 1] = k; }
  g.setAttribute('skinIndex', new Uint16BufferAttribute(index, 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4));
  return g;
}

const cache = new WeakMap<AssetLoader, Map<CarId, Promise<CarAssets>>>();
/** Fetches public/assets/cars/<id>.glb once per loader and builds its shared parts. */
export function loadCar(loader: AssetLoader, id: CarId): Promise<CarAssets> {
  let byId = cache.get(loader); if (!byId) { byId = new Map(); cache.set(loader, byId); }
  let job = byId.get(id);
  if (!job) {
    job = loader.model(`cars/${id}.glb`).then(({ meshes, info }) => new CarAssets(meshes, id, info as CarInfo));
    byId.set(id, job); job.catch(() => byId.delete(id));
  }
  return job;
}

interface Wheel { steer: Group; hub: Group; rims: Mesh[]; tyre: Mesh; tyreFar: Mesh; far: Mesh; disc: Mesh | null; blur: Mesh; side: number; front: boolean; x: number; z: number; y: number }

type Tone = readonly [number, number, number];
const SOIL: Tone = [0.205, 0.160, 0.110], RED_DUST: Tone = [0.42, 0.215, 0.115], CLAY: Tone = [0.30, 0.185, 0.115], SLUSH: Tone = [0.42, 0.42, 0.43];
/** How dusty a car gets that never leaves the tarmac. */
const ROAD_FILM = 0.10;
const LOD_NEAR = 13, LOD_MID = 46, LOD_SPARE = 0.6, LOD_OWN = 8, SPORTS_LENGTH = 2.18;

/** One car: body that rolls and pitches on its springs, wheels that follow the road. */
export class CarModel {
  readonly root = new Group();
  readonly body = new Group();
  readonly uniforms: CarUniforms = carUniforms();
  readonly isPlayer: boolean; readonly id: CarId;
  private readonly assets: CarAssets;
  private readonly shape: CarShape;
  private readonly bodies: Mesh[] = []; private readonly glass: Mesh[] = []; private readonly wheels: Wheel[] = [];
  private readonly contact: Mesh; private readonly caster: Mesh; private readonly axles: SkinnedMesh | null = null;
  private readonly popup: Mesh | null = null;
  private readonly underglow: ReturnType<typeof underglow> | null = null;
  private readonly axleBones: [Bone, Bone] | null = null;
  private heat = 0; private brakeGlow = 0; private indoor = 0; private lod = -1;
  private sink = 0; private pitch = 0; private roll = 0;
  private readonly size: number; private readonly limits: { sink: [number, number]; pitch: number; roll: number };

  constructor(assets: CarAssets, isPlayer: boolean) {
    this.isPlayer = isPlayer; this.id = assets.id; this.shape = assets.shape; this.assets = assets;
    const s = this.shape, u = this.uniforms, look = assets.look, part = (n: string) => { const g = assets.parts.get(n); if (!g) throw new Error(`Car mesh missing: ${n}`); return g; };
    const paint = bodyMaterial(u, isPlayer, look), glass = glassMaterial(u, look, isPlayer), rim = rimMaterial(u, look);
    const tyreF = tyreMaterial(u, look, assets.tyreStyle, { ...assets.front, bead: assets.bead[0] }, assets.band), tyreR = assets.rear === assets.front ? tyreF : tyreMaterial(u, look, assets.tyreStyle, { ...assets.rear, bead: assets.bead[1] }, assets.band);
    const discs = [discMaterial(u, assets.front.discRadius), discMaterial(u, assets.rear.discRadius)];
    const mesh = (g: BufferGeometry, m: Mesh['material'], cast = false) => { const o = new Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };
    for (const n of ['body0', 'body1', 'body2']) { const o = mesh(part(n), paint); this.bodies.push(o); this.body.add(o); }
    // Shadows only need the outline, so one light mesh casts for the shell and tyres.
    this.caster = mesh(assets.caster, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: look.double ? DoubleSide : FrontSide }), true); this.caster.receiveShadow = false; this.body.add(this.caster);
    this.caster.userData.casts = this.bodies[2]!.userData.casts = true; // by turns, with distance: see SunShadows.warm
    for (const n of ['glass0', 'glass1']) { const g = assets.parts.get(n); if (!g) continue; const o = mesh(g, glass); o.renderOrder = 3; this.glass.push(o); this.body.add(o); }
    const lids = assets.parts.get('popup0'), hinge = assets.popup;
    if (lids && hinge) { const o = mesh(lids, paint); o.position.set(0, hinge.y, hinge.z); this.popup = o; this.body.add(o); }
    this.root.add(this.body);
    for (let i = 0; i < 4; i++) {
      const front = i < 2, side = i % 2 === 0 ? -1 : 1, w = front ? assets.front : assets.rear, steer = new Group(), hub = new Group();
      const rims = w.rim.map((g) => mesh(g, rim)), tyre = mesh(w.tyre, front ? tyreF : tyreR), tyreFar = mesh(w.tyreFar, front ? tyreF : tyreR), far = mesh(w.far, rim);
      const disc = w.disc ? mesh(w.disc, discs[front ? 0 : 1]!) : null, blur = new Mesh(assets.blur[front ? 0 : 1], assets.blurMat);
      blur.position.x = w.rimOuter + 0.004; blur.renderOrder = 2;
      hub.add(...rims, tyre, tyreFar, far); steer.add(hub, blur); if (disc) steer.add(disc);
      if (side < 0) { steer.rotation.y = Math.PI; if (disc) disc.scale.z = -1; }
      const x = side * (front ? s.trackFront : s.trackRear), z = front ? -s.frontAxle : s.rearAxle;
      steer.position.set(x, w.radius, z);
      this.root.add(steer); this.wheels.push({ steer, hub, rims, tyre, tyreFar, far, disc, blur, side, front, x, z, y: w.radius });
    }
    if (assets.axles) {
      // Bones: the frame rides on the body, each axle on its pair of wheels.
      const frame = new Bone(), fa = new Bone(), ra = new Bone();
      this.body.add(frame); fa.position.set(0, assets.front.radius, -s.frontAxle); ra.position.set(0, assets.rear.radius, s.rearAxle); this.root.add(fa, ra);
      const ax = new SkinnedMesh(assets.axles, rim); ax.castShadow = true; ax.receiveShadow = true;
      this.root.add(ax); this.root.updateMatrixWorld(true);
      ax.bind(new Skeleton([frame, fa, ra]), ax.matrixWorld);
      ax.computeBoundingSphere(); ax.boundingSphere!.radius += s.travel * 2;
      this.axles = ax; this.axleBones = [fa, ra];
    }
    this.contact = new Mesh(assets.shadow, assets.shadowMat); this.contact.position.y = 0.015; this.contact.renderOrder = 1; this.root.add(this.contact);
    if (assets.look.defines.includes('UNDERGLOW')) { this.underglow = underglow(s, this.uniforms); this.contact.add(this.underglow); }
    this.size = Math.max(1, s.halfLength / SPORTS_LENGTH);
    const wheelbase = s.frontAxle + s.rearAxle, track = (s.trackFront + s.trackRear) / 2;
    this.limits = { sink: [-0.67 * s.travel, s.travel], pitch: (1.9 * s.travel) / wheelbase, roll: (0.76 * s.travel) / track };
    this.setLod(0);
  }

  setColour(index: number): void {
    const list = CARS[this.id].colours, c = list[((index % list.length) + list.length) % list.length]!;
    this.uniforms.uPaint.value.set(c.body); this.uniforms.uAccent.value.set(c.accent); this.uniforms.uFlake.value = c.metallic; this.lineColour(c.accent); this.clean();
  }
  /** Light lines take the hue of the accent where it has one, otherwise the car's own. */
  private lineColour(accent: string): void {
    const line = this.uniforms.uLine.value.set(accent), hsl = line.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
    if (hsl.s > 0.4 && hsl.l > 0.3) line.setHSL(hsl.h, 1, 0.53, SRGBColorSpace); else line.set(this.id === 'tuner' ? '#8a3cff' : '#1fc0ff');
  }
  /** A washed car, and the colour of what this place will throw at it. */
  private clean(): void {
    const c = mood.snow ? SLUSH : moodPlace === 'mesa' ? RED_DUST : moodPlace === 'arena' ? CLAY : SOIL;
    this.uniforms.uDirt.value.set(0, 0, 0); this.uniforms.uDirtColour.value.setRGB(...c);
  }
  /** Loose ground sticks to the car, more the faster it goes; a wet road slowly washes it off again. */
  private soil(state: CarState, dt: number): void {
    const d = this.uniforms.uDirt.value, wet = this.uniforms.uWet.value, pace = Math.min(1, Math.abs(state.speed) / 32); if (pace < 0.05) return;
    let loose = 0; for (const w of state.wheels) loose += w.surface === 'dirt' || w.surface === 'verge' ? 0.25 : w.surface === 'gravel' ? 0.18 : 0;
    const gain = dt * pace * loose * 0.045; d.x = clamp(d.x + gain * (1 - wet) + dt * pace * (d.x < ROAD_FILM ? 0.002 : 0) - dt * pace * wet * 0.012, 0, 0.9); d.y = clamp(d.y + gain * wet * 1.2 - dt * pace * wet * (1 - loose) * 0.006, 0, 0.9);
    d.z = clamp(d.z + gain * 0.8 - dt * 0.002 * wet, 0, 1);
  }
  /** Frees what this car made for itself; the shared CarAssets stay cached. */
  dispose(): void {
    const mats = new Set<Material>();
    this.root.traverse((o) => { const m = (o as Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) mats.add(x); });
    for (const m of mats) if (m !== this.assets.blurMat && m !== this.assets.shadowMat) m.dispose();
    this.axles?.skeleton.dispose(); this.underglow?.geometry.dispose(); this.underglow?.material.dispose();
    this.root.removeFromParent();
  }
  setProbe(t: Texture | null, amount: number): void { this.uniforms.tProbe.value = t; this.uniforms.uProbe.value = t ? amount : 0; }
  /** 0 day .. 1 night. */
  setNight(v: number): void {
    this.uniforms.uNight.value = clamp(v, 0, 1); this.raiseLamps();
  }
  /** Pop-up lamps: down by day, up from dusk on. */
  private raiseLamps(): void { if (this.popup) this.popup.rotation.x = this.assets.popup!.angle * clamp((this.uniforms.uNight.value - 0.3) * 4, 0, 1); }
  /** 0 dry .. 1 soaked. */
  setWet(v: number): void { this.uniforms.uWet.value = clamp(v, 0, 1); }

  private setLod(l: number): void {
    if (l === this.lod) return; this.lod = l;
    this.bodies.forEach((m, i) => { m.visible = i === l; });
    this.bodies[2]!.castShadow = l === 2; this.caster.visible = l < 2;
    this.glass.forEach((m, i) => { m.visible = i === Math.min(this.glass.length - 1, l); });
    for (const w of this.wheels) {
      w.rims[0]!.visible = l === 0; w.rims[1]!.visible = l === 1; w.tyre.visible = l === 0 || (l === 1 && this.isPlayer); w.tyreFar.visible = l === 1 && !this.isPlayer; w.far.visible = l === 2;
      if (w.disc) w.disc.visible = l < 2;
    }
    if (this.axles) this.axles.castShadow = l < 2;
  }

  /** `pose` is the interpolated position; `state` supplies everything else. */
  update(state: CarState, pose: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }, dt: number, eye: Vector3, indoor: number, lampPhase: number, lodScale: number): void {
    const { root, body, shape: s, limits } = this;
    root.position.set(pose.x, pose.y, pose.z); root.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ');
    const dist = eye.distanceTo(root.position) / (lodScale * this.size);
    // The player's own car stays sharp, but the lowest setting saves the finest level for close-ups.
    const own = this.isPlayer, spare = lodScale < LOD_SPARE;
    this.setLod(own ? (spare && dist > LOD_OWN ? 1 : 0) : dist < LOD_NEAR ? 0 : dist < LOD_MID ? 1 : 2);
    // Springs: on the ground the shell sinks and leans over the wheels; in the air it rests and the wheels hang.
    const t = state.wheels.map((w) => clamp(w.travel, -1.1 * s.travel, s.travel)), air = state.airborne, wheelbase = s.frontAxle + s.rearAxle;
    const heave = (t[0]! + t[1]! + t[2]! + t[3]!) / 4;
    const sink = air ? 0 : clamp(-heave, limits.sink[0], limits.sink[1]);
    const pitch = air ? 0 : clamp((t[2]! + t[3]! - t[0]! - t[1]!) / (2 * wheelbase), -limits.pitch, limits.pitch);
    const roll = air ? 0 : clamp((t[0]! + t[2]! - t[1]! - t[3]!) / (2 * (s.trackFront + s.trackRear)), -limits.roll, limits.roll);
    const k = Math.min(1, dt * 30); this.sink += (sink - this.sink) * k; this.pitch += (pitch - this.pitch) * k; this.roll += (roll - this.roll) * k;
    body.position.y = this.sink; body.rotation.x = this.pitch; body.rotation.z = this.roll;
    this.wheels.forEach((w, i) => {
      const ws = state.wheels[i]!;
      // Where the body holds this hub, plus the wheel's own travel.
      w.steer.position.y = w.y + this.sink - w.z * this.pitch + w.x * this.roll + t[i]!;
      w.steer.rotation.y = (w.side < 0 ? Math.PI : 0) - (w.front ? state.steerAngle : 0);
      w.hub.rotation.x = (w.side < 0 ? 1 : -1) * (ws.spin % (Math.PI * 2));
      w.blur.visible = Math.abs(ws.spinSpeed) > 34 && this.lod < 2;
    });
    if (this.axleBones) {
      const [fa, ra] = this.axleBones, [fl, fr, rl, rr] = this.wheels as [Wheel, Wheel, Wheel, Wheel];
      fa.position.y = (fl.steer.position.y + fr.steer.position.y) / 2; fa.rotation.z = Math.atan2(fr.steer.position.y - fl.steer.position.y, 2 * s.trackFront);
      ra.position.y = (rl.steer.position.y + rr.steer.position.y) / 2; ra.rotation.z = Math.atan2(rr.steer.position.y - rl.steer.position.y, 2 * s.trackRear);
    }
    const braking = state.brake > 0.05 && state.gear >= 0;
    this.brakeGlow = damp(this.brakeGlow, braking || state.handbrake ? 1 : 0, 22, dt);
    this.heat = clamp(this.heat + dt * (state.brake * Math.abs(state.speed) * 0.022 - this.heat * (0.34 + Math.abs(state.speed) * 0.004)), 0, 1);
    this.indoor = damp(this.indoor, indoor, 9, dt);
    this.soil(state, dt);
    const u = this.uniforms; u.uLights.value.set(1, this.brakeGlow, u.uWet.value > 0.3 ? 1 : 0, state.boosting ? 1 : 0); u.uHeat.value = this.heat; u.uSoot.value = state.soot; u.uIndoor.value.set(this.indoor, lampPhase);
    this.raiseLamps();
    this.contact.visible = !state.airborne; if (this.underglow) this.underglow.visible = u.uNight.value > 0.02;
    if (!this.contact.visible) return;
    // The shade lies on the road where the tyres touch it, however far the springs have moved the car.
    const [fl, fr, rl, rr] = this.wheels.map((w) => w.steer.position.y - w.y) as [number, number, number, number], flat = this.contact;
    flat.position.y = (fl + fr + rl + rr) / 4 + 0.015; flat.rotation.x = (fl + fr - rl - rr) / (2 * wheelbase); flat.rotation.z = (fr + rr - fl - rl) / (2 * (s.trackFront + s.trackRear));
  }
}

