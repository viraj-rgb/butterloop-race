// One car on nothing but its shadow, for the menu pictures. Used by tools/thumbs.mts: window.shoot(car, colour).
import { ACESFilmicToneMapping, Box3, DirectionalLight, Mesh, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Vector3, WebGLRenderer } from 'three';
import type { CarId } from '../src/core/cars.ts';
import type { CarState } from '../src/core/types.ts';
import { AssetLoader } from '../src/render/assets.ts';
import { CarModel, loadCar } from '../src/render/car-model.ts';
import { mood, SUN_COLOUR, SUN_DIRECTION } from '../src/render/environment.ts';
import { installShaderChunks } from '../src/render/shader-chunks.ts';
import { Sky } from '../src/render/sky.ts';

installShaderChunks();
const renderer = new WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0, 0); renderer.setPixelRatio(2); renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = mood.exposure * 1.12; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFSoftShadowMap;
const scene = new Scene(), camera = new PerspectiveCamera(24, innerWidth / innerHeight, 0.1, 200), loader = new AssetLoader(`${import.meta.env.BASE_URL}assets/`, renderer, {});
const sky = new Sky(renderer, typeof mood.sky === 'string' ? null : await loader.texture(mood.sky.file, { srgb: false }));
scene.environment = sky.environment; scene.environmentIntensity = mood.skyLight * 0.7;
const sun = new DirectionalLight(SUN_COLOUR, mood.sunPower); sun.position.copy(SUN_DIRECTION).setY(1.7).normalize().multiplyScalar(30); sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 80 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5;
const floor = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.38 })); floor.receiveShadow = true; scene.add(sun, floor);
const wheel = () => ({ travel: 0, spin: 0.35, spinSpeed: 0, slide: 0, surface: 'road', x: 0, y: 0, z: 0 });
let model: CarModel | null = null;

/** Frames the whole car from the front quarter, whatever its size. */
async function shoot(car: CarId, colour = 0, angle = 38, height = 0.17): Promise<void> {
  if (model) { scene.remove(model.root); model.dispose(); }
  model = new CarModel(await loadCar(loader, car), true); scene.add(model.root); model.setColour(colour);
  const state = { airborne: false, steerAngle: -0.22, brake: 0, gear: 1, handbrake: false, speed: 0, boosting: false, wheels: [wheel(), wheel(), wheel(), wheel()] } as unknown as CarState;
  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }, a = (angle * Math.PI) / 180, dir = new Vector3(Math.sin(a), height, -Math.cos(a)).normalize();
  model.update(state, pose, 1 / 30, new Vector3(0, 1, -5), 0, 0, 1); scene.updateMatrixWorld(true);
  const box = new Box3(); model.root.traverse((o) => { if ((o as Mesh).isMesh && o.visible) box.expandByObject(o); }); const mid = box.getCenter(new Vector3()), corner = new Vector3();
  let near = 4, far = 60;
  for (let i = 0; i < 24; i++) { // closest distance that still fits every corner of its box
    const d = (near + far) / 2; camera.position.copy(mid).addScaledVector(dir, d); camera.lookAt(mid); camera.updateMatrixWorld(); let fits = true;
    for (let k = 0; k < 8; k++) { corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera); if (Math.abs(corner.x) > 1.05 || Math.abs(corner.y) > 1.05) fits = false; }
    if (fits) far = d; else near = d;
  }
  camera.position.copy(mid).addScaledVector(dir, far); camera.lookAt(mid);
  for (let i = 0; i < 20; i++) { model.update(state, pose, 1 / 30, camera.position, 0, 0, 1); renderer.render(scene, camera); }
}
Object.assign(window, { shoot, ready: true });
