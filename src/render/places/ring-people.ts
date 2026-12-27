import {
  BufferAttribute, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  NoToneMapping, OrthographicCamera, type PerspectiveCamera, Scene, ShaderMaterial, Sphere, UnsignedByteType, Vector3, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { MeshAsset } from '../assets.ts';
import { crowdCheer, crowdTime } from '../buildings.ts';
import { mood } from '../environment.ts';
import { patchMaterial } from '../shader-chunks.ts';

/**
 * Everybody at the circuit: fans in the seats, crews, marshals, people walking about. Near the camera they are
 * sculpted figures; further off each is a card showing a photograph of the same figure, taken from eight sides while
 * the place loads. Both read the same numbers, so a person keeps their clothes, pose and light across the change.
 */

export const POSES = ['stand', 'crew', 'hips', 'fold', 'cheer', 'wave', 'phone', 'lean', 'walk', 'sit', 'clap', 'sitarms', 'sitphone', 'crouch', 'hold', 'flag', 'umbrella'] as const;
export type Pose = (typeof POSES)[number];
const SEATED: ReadonlySet<Pose> = new Set(['sit', 'clap', 'sitarms', 'sitphone']);

const SHIRTS = ['#a32a1c', '#e4e1d8', '#29456b', '#c78f38', '#38604a', '#2b2e35', '#7b5670', '#b9b5aa', '#5b83a3', '#d6b83f', '#c25a78', '#17181c', '#8f9aa3', '#4a3f38', '#d9d2c0', '#6f7f56', '#b3260f', '#f0eee8'].map((c) => new Color(c));
const LEGS = ['#1c2434', '#2d3950', '#14151a', '#3f3b36', '#8a7f69', '#a99d86', '#4c566a', '#5b2a26', '#d7d3c8', '#22301f'];
/** Hair first, then hats. */
const DARK = ['#0d0b0a', '#17110d', '#2a1a10', '#4d3218', '#6e6a66', '#8c1d12', '#e8e5dd', '#1d3b68', '#d8b431', '#101114'];
const HAIR = 5, SAME = 15;

export interface Person {
  x: number; y: number; z: number; yaw: number; pose: Pose;
  /** Clothing: left out means dressed as they like. */
  shirt?: Color; legs?: number | 'same'; dark?: number;
  /** Height and distance back of the roof's front edge above a seat; leave out in the open. */
  roof?: readonly [number, number];
}

const STRIDE = 14, CELL = 14;
const CARD_W = 1.4, CARD_H = 2.1, SIDES = 8, PX_W = 64, PX_H = 96, ACROSS = 2;
const ROWS = Math.ceil(POSES.length / ACROSS);

/** Shared by the figures and the cards. iPos: place, turn. iShirt: colour, phase. iWho: skin, legs, dark, pose. iRoof: roof. */
const COMMON = /* glsl */ `
attribute vec4 iPos; attribute vec4 iShirt; attribute vec4 iWho; attribute vec2 iRoof;
uniform float uT, uC; uniform vec4 uFrom; uniform vec3 uLegs[${LEGS.length}], uDark[${DARK.length}];
uniform vec3 uSunDir;
varying float vLit, vAmb; varying vec3 vShirt, vSkin, vTrousers, vHat;
#define WALK ${POSES.indexOf('walk').toFixed(1)}
void dress() {
  vShirt = iShirt.rgb; vSkin = mix(vec3(0.13, 0.062, 0.034), vec3(0.62, 0.36, 0.25), iWho.x);
  vTrousers = iWho.y > 14.5 ? iShirt.rgb * 0.92 : uLegs[int(iWho.y + 0.5)]; vHat = iWho.z > 14.5 ? iShirt.rgb : uDark[int(iWho.z + 0.5)];
  // Where the edge of the roof's shadow falls on this seat.
  vec2 front = vec2(sin(iPos.w), cos(iPos.w)); vLit = 1.0; vAmb = 1.0;
  if (iRoof.x > 0.0) { float reach = iRoof.x / max(uSunDir.y, 0.05) * dot(uSunDir.xz, front); vLit = smoothstep(-0.5, 0.5, reach - iRoof.y); vAmb = mix(0.52, 0.9, exp(-iRoof.y * 0.16)); }
}
/** Walkers go up and down a few metres: x how far along, y which way they face. */
vec2 stroll(float who) { float span = 5.0 + 6.0 * who, t = fract(uT * 1.25 / (2.0 * span) + who * 7.0) * 2.0; return t < 1.0 ? vec2((t - 0.5) * span, 1.0) : vec2((1.5 - t) * span, -1.0); }
`;
const FRAGMENT = /* glsl */ `varying float vLit, vAmb; varying vec3 vShirt, vSkin, vTrousers, vHat; uniform float uStand;
#define SUN_MASK vLit
`;

/** The figures seen from eight sides, as masks: red shirt, green skin, blue legs, the rest hair, hat and shoes. */
function photograph(renderer: WebGLRenderer, models: Map<string, MeshAsset>): WebGLRenderTarget {
  const W = PX_W * SIDES * ACROSS, H = PX_H * ROWS;
  const rt = new WebGLRenderTarget(W, H, { type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, samples: 4 });
  const camera = new OrthographicCamera(-CARD_W / 2, CARD_W / 2, CARD_H, 0, 0.1, 30), scene = new Scene();
  const mat = new ShaderMaterial({
    toneMapped: false,
    vertexShader: 'attribute vec4 color; varying vec4 vC; void main() { vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec4 vC; void main() { gl_FragColor = vec4(vC.rgb, 1.0); }',
  });
  const before = { target: renderer.getRenderTarget(), auto: renderer.autoClear, tone: renderer.toneMapping, clear: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), shadow: renderer.shadowMap.enabled };
  renderer.autoClear = false; renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = false; renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt); renderer.clear(); rt.scissorTest = true;
  POSES.forEach((pose, p) => {
    const mesh = new Mesh(models.get(`${pose}_0`)!.geometry, mat); scene.clear(); scene.add(mesh);
    for (let side = 0; side < SIDES; side++) {
      const a = (side / SIDES) * Math.PI * 2, x = ((p % ACROSS) * SIDES + side) * PX_W, y = Math.floor(p / ACROSS) * PX_H;
      // Seen from a little above, as a stand is from the road and a crew from the chase camera.
      camera.position.set(Math.sin(a) * 9, 0.9, Math.cos(a) * 9); camera.lookAt(0, 0, 0); camera.position.y = 0.9; camera.updateMatrixWorld();
      rt.viewport.set(x, y, PX_W, PX_H); rt.scissor.set(x, y, PX_W, PX_H); renderer.setRenderTarget(rt); renderer.render(scene, camera);
    }
  });
  rt.scissorTest = false; rt.viewport.set(0, 0, W, H);
  renderer.setRenderTarget(before.target); renderer.autoClear = before.auto; renderer.toneMapping = before.tone; renderer.setClearColor(before.clear, before.alpha); renderer.shadowMap.enabled = before.shadow;
  mat.dispose(); return rt;
}

interface Pool { readonly mesh: Mesh<InstancedBufferGeometry>; readonly buffers: InstancedBufferAttribute[]; readonly cap: number; count: number }
interface Patch { readonly mesh: Mesh; readonly centre: Vector3 }

const PARTS = [['iPos', 4], ['iShirt', 4], ['iWho', 4], ['iRoof', 2]] as const;

/** Poses that can hold an umbrella instead. */
const OPEN_AIR: ReadonlySet<Pose> = new Set(['stand', 'hips', 'fold', 'cheer', 'wave', 'phone', 'lean']);

export class People {
  readonly group = new Group();
  private readonly data: Float32Array; private readonly poseOf: Uint8Array;
  private readonly cells = new Map<number, number[]>();
  private readonly pools: { near: Pool; far: Pool }[] = [];
  private readonly patches: Patch[] = [];
  private readonly photo: WebGLRenderTarget;
  private readonly from = new Vector3(1e9, 0, 0); private readonly heading = new Vector3();
  private readonly shared = { uT: crowdTime, uC: crowdCheer, uFrom: { value: [1e9, 0, 0, 0] as [number, number, number, number] }, uLegs: { value: LEGS.map((c) => new Color(c)) }, uDark: { value: DARK.map((c) => new Color(c)) }, uStand: { value: 0 } };
  private close: number; private reach: number;

  constructor(renderer: WebGLRenderer, models: Map<string, MeshAsset>, all: readonly Person[], lod: number) {
    // In the rain everybody out in the open who has a hand free puts an umbrella up.
    const list = (mood.rain ?? 0) > 0.2 ? all.map((p, i): Person => (!p.roof && p.legs !== 'same' && OPEN_AIR.has(p.pose) && (i * 0.618) % 1 < 0.72 ? { ...p, pose: 'umbrella' } : p)) : all;
    this.close = 17 * lod; this.reach = 58 * lod; this.shared.uStand.value = 0.42 * (mood.lamps ?? 0);
    this.photo = photograph(renderer, models);
    const lamplit: Record<string, number> = (mood.lamps ?? 0) >= 0.4 ? { LAMPLIT: 1 } : {};
    this.data = new Float32Array(list.length * STRIDE); this.poseOf = new Uint8Array(list.length);
    const patches = new Map<number, number[]>(), per = new Uint32Array(POSES.length);
    list.forEach((p, i) => {
      const h = (k: number): number => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
      const o = i * STRIDE, d = this.data, shirt = p.shirt ?? SHIRTS[Math.floor(h(1) * SHIRTS.length)]!, pose = POSES.indexOf(p.pose), cap = p.pose === 'hips' || p.pose === 'clap' || p.pose === 'flag' || p.pose === 'lean' || p.pose === 'cheer';
      d.set([p.x, p.y, p.z, p.yaw, shirt.r, shirt.g, shirt.b, h(2)], o);
      d.set([h(3) ** 0.6, p.legs === 'same' ? SAME : p.legs ?? Math.floor(h(4) * LEGS.length), p.dark ?? (cap ? HAIR + Math.floor(h(5) * (DARK.length - HAIR)) : Math.floor(h(5) * HAIR)), pose, p.roof?.[0] ?? 0, p.roof?.[1] ?? 0], o + 8);
      this.poseOf[i] = pose; per[pose]!++;
      const c = this.key(p.x, p.z), cell = this.cells.get(c); if (cell) cell.push(i); else this.cells.set(c, [i]);
      const k = Math.floor(p.x / 130) * 4096 + Math.floor(p.z / 130), patch = patches.get(k); if (patch) patch.push(i); else patches.set(k, [i]);
    });
    const figure = this.figureMaterial(lamplit);
    POSES.forEach((pose, p) => {
      const pool = (level: 0 | 1, most: number): Pool => {
        const cap = Math.max(1, Math.min(per[p]!, most)), src = models.get(`${pose}_${level}`)!.geometry, g = new InstancedBufferGeometry(); g.index = src.index; for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n.toLowerCase() === '_rig' ? 'aRig' : n, a as BufferAttribute);
        const buffers = PARTS.map(([name, size]) => { const a = new InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; });
        g.instanceCount = 0; const mesh = new Mesh(g, figure); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; this.group.add(mesh);
        return { mesh, buffers, cap, count: 0 };
      };
      const crowd = SEATED.has(pose); this.pools.push({ near: pool(0, crowd ? 420 : 160), far: pool(1, crowd ? 3200 : 700) });
    });
    const card = this.cardMaterial(lamplit), quad = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]].flatMap(([x, y]) => [x!, y!, 0]);
    for (const ids of patches.values()) {
      const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(quad), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = ids.length;
      let o = 0; for (const [name, size] of PARTS) { const a = new Float32Array(ids.length * size); ids.forEach((i, k) => a.set(this.data.subarray(i * STRIDE + o, i * STRIDE + o + size), k * size)); g.setAttribute(name, new InstancedBufferAttribute(a, size)); o += size; }
      const c = new Vector3(), v = new Vector3(); for (const i of ids) c.add(v.fromArray(this.data, i * STRIDE)); c.divideScalar(ids.length);
      let r = 0; for (const i of ids) r = Math.max(r, c.distanceTo(v.fromArray(this.data, i * STRIDE))); g.boundingSphere = new Sphere(c, r + 8);
      const mesh = new Mesh(g, card); mesh.matrixAutoUpdate = false; mesh.receiveShadow = false; this.group.add(mesh); this.patches.push({ mesh, centre: c });
    }
  }

  private key(x: number, z: number): number { return Math.floor(x / CELL) * 8192 + Math.floor(z / CELL); }

  private figureMaterial(defines: Record<string, number>): MeshStandardMaterial {
    return patchMaterial(new MeshStandardMaterial({ roughness: 0.82 }), {
      sheltered: true, key: `ring-figure${defines.LAMPLIT ?? ''}`, uniforms: this.shared, defines,
      vertexPars: `${COMMON} attribute vec4 color; attribute vec4 aRig; varying vec4 vPart; varying float vSleeve;
        vec3 turnBy(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }`,
      vertex: [
        ['beginnormal_vertex', `dress(); vPart = color; vSleeve = aRig.w;
          float who = iShirt.w, facing = iPos.w; vec2 walked = vec2(0.0);
          if (iWho.w == WALK) { walked = stroll(who); facing += walked.y < 0.0 ? 3.14159265 : 0.0; }
          vec3 objectNormal = turnBy(normal, facing);
          #ifdef USE_TANGENT
          vec3 objectTangent = vec3(1.0, 0.0, 0.0);
          #endif`],
        ['begin_vertex', `vec3 p = position; float beat = uT * (3.4 + who * 2.6) + who * 40.0, arms = aRig.x + aRig.y, lively = step(fract(who * 13.7), uC);
          if (iWho.w == WALK) { float swing = sin(uT * 6.4 + who * 40.0), leg = (aRig.z - 0.5) * 2.0; p.z += leg * swing * 0.62 * max(0.0, 0.94 - p.y); p.y += abs(swing) * 0.02; p.z += (aRig.x - aRig.y) * swing * 0.55 * max(0.0, 1.40 - p.y); }
          else {
            p.x += sin(uT * (0.6 + who * 0.5) + who * 30.0) * 0.012 * p.y; // shifting their weight
            p.x += arms * step(1.05, p.y - (iWho.w >= ${POSES.indexOf('sit').toFixed(1)} && iWho.w <= ${POSES.indexOf('sitphone').toFixed(1)} ? -0.35 : 0.0)) * sin(beat * 1.7) * 0.07 * lively;
            p.y += max(0.0, sin(beat)) * 0.06 * lively * step(1.0, arms) * step(${POSES.indexOf('cheer').toFixed(1)}, iWho.w);
          }
          vec3 transformed = turnBy(p * (0.95 + 0.1 * fract(who * 5.7)), facing) + iPos.xyz + vec3(sin(iPos.w), 0.0, cos(iPos.w)) * walked.x;`],
      ],
      fragmentPars: `${FRAGMENT} varying vec4 vPart; varying float vSleeve;`,
      fragment: [['color_fragment', `{ vec4 k = vPart; float bare = step(0.5, vSleeve) * step(0.35, fract(vSkin.x * 91.7)); // some wear long sleeves
          diffuseColor.rgb = (vShirt * (k.r + k.g * (1.0 - bare) * step(0.5, vSleeve)) + vSkin * k.g * (1.0 - (1.0 - bare) * step(0.5, vSleeve)) + vTrousers * k.b + vHat * k.a) * vAmb; }`],
        ['emissivemap_fragment', '#self\n totalEmissiveRadiance += diffuseColor.rgb * uStand * (1.0 - vLit * 0.6);']],
    });
  }

  private cardMaterial(defines: Record<string, number>): MeshStandardMaterial {
    const pose = (p: Pose): string => POSES.indexOf(p).toFixed(1);
    return patchMaterial(new MeshStandardMaterial({ roughness: 0.85, alphaTest: 0.5 }), {
      sheltered: true, key: `ring-card${defines.LAMPLIT ?? ''}`, uniforms: { ...this.shared, tPhoto: { value: this.photo.texture } }, defines,
      vertexPars: `${COMMON} varying vec3 vCard; varying float vFlash;`,
      vertex: [
        ['beginnormal_vertex', `dress(); float who = iShirt.w, facing = iPos.w, pose = iWho.w; vec3 foot = iPos.xyz;
          if (pose == WALK) { vec2 w = stroll(who); foot += vec3(sin(facing), 0.0, cos(facing)) * w.x; facing += w.y < 0.0 ? 3.14159265 : 0.0; }
          vec3 see = cameraPosition - foot; float far = length(see); vec2 to = normalize(see.xz + 1e-4), side = vec2(to.y, -to.x);
          vec3 objectNormal = normalize(vec3(side.x * position.x * 1.5 + to.x * 0.75, 0.38, side.y * position.x * 1.5 + to.y * 0.75));
          #ifdef USE_TANGENT
          vec3 objectTangent = vec3(1.0, 0.0, 0.0);
          #endif`],
        ['begin_vertex', `
          // People jump up as the cars come by, and a wave runs along the stands now and then.
          bool seated = pose >= ${pose('sit')} && pose <= ${pose('sitphone')};
          float excited = uC * (0.25 + 0.75 * smoothstep(170.0, 30.0, far)), beat = uT * (2.2 + who * 2.0) + who * 40.0;
          float wave = fract((foot.x + foot.z) * 0.0021 - uT * 0.045), hop = 0.0;
          if (seated && wave < 0.03) pose = ${pose('sitarms')};
          else if (fract(who * 13.7) < excited && sin(beat * 0.31) > -0.2) { hop = max(0.0, sin(beat * 1.6)) * 0.09; if (seated) pose = sin(beat * 0.8) > 0.0 ? ${pose('sitarms')} : ${pose('clap')}; else if (pose < ${pose('phone')}) pose = ${pose('cheer')}; }
          float tall = seated ? 0.74 : 1.0, turn = atan(to.x, to.y) - facing, view = floor(mod(turn / 6.2831853 * 8.0 + 0.5, 8.0));
          bool hidden = distance(foot, uFrom.xyz) < uFrom.w; // a figure stands here instead
          vCard = vec3((view + 0.5 + position.x * 0.98 + mod(pose, 2.0) * 8.0) / 16.0, (floor(pose / 2.0) + position.y * tall * 0.98 + 0.01) / ${ROWS.toFixed(1)}, far);
          vFlash = (iWho.w == ${pose('sitphone')} ? 0.53 : iWho.w == ${pose('phone')} ? 0.74 : 0.0) * step(0.985, fract(sin(floor(uT * 9.0) * 12.9 + who * 311.7) * 4375.85));
          float size = 0.95 + 0.1 * fract(who * 5.7);
          vec3 transformed = hidden ? vec3(0.0, -1e4, 0.0) : foot + vec3(side.x, 0.0, side.y) * (position.x * ${CARD_W.toFixed(2)} * size) + vec3(0.0, position.y * ${CARD_H.toFixed(2)} * tall * size + hop, 0.0);`],
      ],
      fragmentPars: `${FRAGMENT} uniform sampler2D tPhoto; varying vec3 vCard; varying float vFlash;`,
      fragment: [['map_fragment', `{ vec4 k = texture2D(tPhoto, vCard.xy, -0.6); float cover = max(k.a, 0.001), part = k.r + k.g + k.b;
          diffuseColor.a = k.a * mix(1.25, 2.2, smoothstep(90.0, 420.0, vCard.z)); // keeps far people from melting away
          vec3 cloth = vShirt * k.r + vSkin * k.g + vTrousers * k.b + vHat * max(0.0, cover - part) * smoothstep(0.9, 0.2, part / cover);
          diffuseColor.rgb = cloth / cover * vAmb; }`],
        ['emissivemap_fragment', `#self
          totalEmissiveRadiance += diffuseColor.rgb * uStand * (1.0 - vLit * 0.6);
          if (vFlash > 0.0) totalEmissiveRadiance += vec3(9.0, 9.5, 11.0) * smoothstep(0.09, 0.0, length(vec2(fract(vCard.x * 16.0) - 0.5, (fract(vCard.y * ${ROWS.toFixed(1)}) - vFlash) * 1.5)));`]],
    });
  }

  /** Swaps cards for figures round the camera. Allocates nothing. */
  update(camera: PerspectiveCamera, cut: boolean): void {
    const e = camera.matrixWorld.elements, fx = -e[8]!, fz = -e[10]!, p = camera.position, moved = this.from.distanceToSquared(p);
    if (!cut && moved < 9 && this.heading.x * fx + this.heading.z * fz > 0.985) return;
    this.from.copy(p); this.heading.set(fx, 0, fz).normalize();
    const { data, pools, reach, close } = this, hx = this.heading.x, hz = this.heading.z, r = Math.ceil(reach / CELL), ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL);
    for (const q of pools) q.near.count = q.far.count = 0;
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      const ids = this.cells.get(i * 8192 + j); if (!ids) continue;
      for (let n = 0; n < ids.length; n++) {
        const id = ids[n]!, o = id * STRIDE, dx = data[o]! - p.x, dy = data[o + 1]! - p.y, dz = data[o + 2]! - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d >= reach || dx * hx + dz * hz < -4 - d * 0.1) continue;
        const pose = pools[this.poseOf[id]!]!, pool = d < close && pose.near.count < pose.near.cap ? pose.near : pose.far; if (pool.count >= pool.cap) continue;
        let k = o; for (let b = 0; b < pool.buffers.length; b++) { const a = pool.buffers[b]!, size = a.itemSize, to = pool.count * size, arr = a.array; for (let q = 0; q < size; q++) arr[to + q] = data[k++]!; }
        pool.count++;
      }
    }
    for (const q of pools) for (const pool of [q.near, q.far]) {
      const g = pool.mesh.geometry; g.instanceCount = pool.count; pool.mesh.visible = pool.count > 0;
      if (pool.count > 0) for (const a of pool.buffers) { a.clearUpdateRanges(); a.addUpdateRange(0, pool.count * a.itemSize); a.needsUpdate = true; }
    }
    const f = this.shared.uFrom.value; f[0] = p.x; f[1] = p.y; f[2] = p.z; f[3] = reach;
  }

  setDetail(lod: number): void { this.close = 17 * lod; this.reach = 58 * lod; this.from.set(1e9, 0, 0); }
  dispose(): void { this.photo.dispose(); }
}
