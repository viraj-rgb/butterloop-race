// Car studio for screenshots: one car on a plain floor under the game's sky.
// ?car=drift&ai=1&colour=0&angle=35&dist=6&height=1.4&aim=0.6&fov=35&lod=0&steer=0&travel=0,0,0,0&night=0&wet=0&spin=0&brake=0&dirt=0&mud=0&reach=0
// Read once, from the address: map=ring&time=day&weather=clear
import { ACESFilmicToneMapping, CubeCamera, DirectionalLight, HalfFloatType, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, type Vector3, WebGLCubeRenderTarget, WebGLRenderer } from 'three';
import { NATIVE, type TimeId, type WeatherId } from '../src/core/conditions.ts';
import type { MapId } from '../src/core/modes.ts';
import { CAR_IDS, type CarId } from '../src/core/cars.ts';
import type { CarState } from '../src/core/types.ts';
import { AssetLoader } from '../src/render/assets.ts';
import { CarModel, loadCar } from '../src/render/car-model.ts';
import { mood, setMood, SUN_COLOUR, SUN_DIRECTION } from '../src/render/environment.ts';
import { installShaderChunks } from '../src/render/shader-chunks.ts';
import { Sky } from '../src/render/sky.ts';

installShaderChunks();
const query = new URLSearchParams(location.search), place = (query.get('map') ?? 'ring') as MapId;
setMood(place, { time: (query.get('time') ?? NATIVE[place].time) as TimeId, weather: (query.get('weather') ?? NATIVE[place].weather) as WeatherId });
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = mood.exposure; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
const scene = new Scene(), camera = new PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 4000);
const loader = new AssetLoader(import.meta.env.BASE_URL + 'assets/', renderer, {});
const skyFile = typeof mood.sky === 'object' && 'file' in mood.sky ? mood.sky.file : null;
const sky = new Sky(renderer, skyFile ? await loader.texture(skyFile, { srgb: false }) : null);
scene.environment = sky.environment; scene.environmentIntensity = mood.skyLight; scene.add(sky.mesh);
const sun = new DirectionalLight(SUN_COLOUR, mood.sunPower); sun.position.copy(SUN_DIRECTION).multiplyScalar(30); sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 80 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const floor = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x5d5c5a, roughness: 0.92 })); floor.receiveShadow = true; scene.add(floor);

// The surroundings the player's car mirrors, as in the game; everything stands still here, so once is enough.
const probe = new WebGLCubeRenderTarget(128, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }), probeCam = new CubeCamera(0.5, 3000, probe);
probeCam.position.set(0, 0.85, 0); probeCam.update(renderer, scene);

let model: CarModel | null = null, current = '';
const wheel = () => ({ travel: 0, spin: 0, spinSpeed: 0, slide: 0, surface: 'road', x: 0, y: 0, z: 0 });
const state = { airborne: false, steerAngle: 0, brake: 0, gear: 1, handbrake: false, speed: 0, boosting: false, wheels: [wheel(), wheel(), wheel(), wheel()] };

/** Poses the car and camera from query-style options, renders a few frames and reports draw statistics. */
async function show(opts: Record<string, string>): Promise<unknown> {
  const id = (opts.car ?? 'sports') as CarId, num = (k: string, d: number) => (opts[k] !== undefined ? Number(opts[k]) : d);
  if (!CAR_IDS.includes(id)) throw new Error(`unknown car ${id}`);
  const lod = num('lod', 0), ai = lod > 0 || opts.ai === '1', key = `${id}:${ai ? 'ai' : 'player'}`;
  if (key !== current) { if (model) { scene.remove(model.root); model.dispose(); } model = new CarModel(await loadCar(loader, id), !ai); scene.add(model.root); current = key; }
  const m = model!; (window as unknown as { model: CarModel }).model = m;
  m.setColour(num('colour', 0)); m.setNight(num('night', 0)); m.setWet(num('wet', 0)); m.setProbe(ai || opts.probe === '0' ? null : probe.texture, 1); m.uniforms.uGlow.value.setScalar(num('glow', 0)); m.uniforms.uDirt.value.set(num('dirt', 0), num('mud', 0), num('reach', 0.3));
  const travel = (opts.travel ?? '0,0,0,0').split(',').map(Number);
  state.wheels.forEach((w, i) => { w.travel = travel[i] ?? 0; w.spin = num('spin', 0); w.spinSpeed = num('spinSpeed', 0); });
  state.steerAngle = num('steer', 0); state.brake = num('brake', 0); state.airborne = opts.air === '1';
  const a = (num('angle', 35) * Math.PI) / 180, dist = num('dist', 6), h = num('height', 1.4);
  camera.fov = num('fov', 35); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  camera.position.set(Math.sin(a) * dist, h, -Math.cos(a) * dist); camera.lookAt(num('aimX', 0), num('aim', 0.6), num('aimZ', 0));
  // lod=1/2 force a level; ai=1 picks it from the true distance as the game does.
  const lodScale = lod === 2 ? 0.01 : lod === 1 ? Math.hypot(dist, h) / 20 : 1;
  for (let i = 0; i < 40; i++) { m.update(state as unknown as CarState, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }, 1 / 30, camera.position as Vector3, 0, 0, lodScale); renderer.info.reset(); renderer.render(scene, camera); }
  return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
}
renderer.info.autoReset = false;
const info = await show(Object.fromEntries(new URLSearchParams(location.search)));
Object.assign(window, { show, info, renderer, scene, sun, redraw: () => renderer.render(scene, camera), ready: true });
