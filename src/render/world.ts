import { Group, Material, Mesh, MeshStandardMaterial, type Object3D, type PerspectiveCamera, type Scene, ShaderMaterial, Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { MapId } from '../core/modes.ts';
import type { Terrain } from '../core/terrain.ts';
import type { Track } from '../core/track.ts';
import type { AssetLoader } from './assets.ts';
import { buildBarriers } from './barriers.ts';
import { EarlyShaders, swatch } from './early-shaders.ts';
import type { DragonNow } from './dragon/director.ts';
import { CoverMap } from './cover-map.ts';
import { MIRRORED_LAYER, mood, REFLECTED_LAYER } from './environment.ts';
import { windUniforms } from './foliage-material.ts';
import { type GroundKind, isDirt, roadMaterial, terrainMaterial } from './ground-material.ts';
import { GroundTextures, prepareGround, setGroundQuality } from './ground-textures.ts';
import { groundWeather } from './ground-weather.ts';
import { kitMaterials } from './kit.ts';
import { LampMap } from './lamp-map.ts';
import { LightField, withGlow } from './light-field.ts';
import { arena } from './places/arena.ts';
import { docks } from './places/docks.ts';
import { fitNightLamps, hasNightLamps } from './places/night-lamps.ts';
import { dragon } from './places/dragon.ts';
import { mesa } from './places/mesa.ts';
import type { AnyPlace, Place, PlaceFrame, Step } from './places/place.ts';
import { ring } from './places/ring.ts';
import { strip } from './places/strip.ts';
import type { QualityProfile } from './quality.ts';
import { buildRoad } from './road.ts';
import { Sky } from './sky.ts';
import type { SunShadows } from './sun-shadows.ts';
import { buildTerrainMeshes } from './terrain-mesh.ts';

const PLACES: Readonly<Record<MapId, AnyPlace>> = { dragon, docks, ring, mesa, arena, strip };
const GROUND: Readonly<Record<MapId, GroundKind>> = { dragon: 'valley', docks: 'port', ring: 'park', mesa: 'desert', arena: 'clay', strip: 'field' };
/** What the graphics driver can start on while the files of a place are on their way. */
export const prepareWorld = (renderer: WebGLRenderer, map: MapId): Promise<void> => prepareGround(renderer, isDirt(GROUND[map]));
/** Places that have lamps at any hour. The others get them after dark. */
const ALWAYS_LIT: ReadonlySet<MapId> = new Set<MapId>(['docks', 'arena', 'strip']);
export const placeSpots = (map: MapId): readonly number[] => PLACES[map].spots;

/** Every asset file a place needs, fetched in parallel. */
export async function fetchWorld(loader: AssetLoader, map: MapId) {
  const s = (id: string) => loader.surface(id), place = PLACES[map], ids = place.surfaces, sky = mood.sky;
  const [skyMap, grass, rock, leaves, gravel, asphalt, wood, plaster, tile, stone, concrete, own] = await Promise.all([
    typeof sky === 'string' || 'kind' in sky ? null : loader.texture(sky.file, { srgb: false, mip: true }), s(ids.grass), s(ids.rock), s(ids.leaves), s(ids.gravel), s('asphalt_04'),
    s('dark_wooden_planks'), s('white_plaster_02'), s('grey_roof_tiles'), s('rock_wall_08'), s('concrete_wall_006'), place.fetch(loader) as Promise<unknown>,
  ]);
  return { map, skyMap, grass, rock, leaves, gravel, asphalt, wood, plaster, tile, stone, concrete, own };
}
export type WorldFiles = Awaited<ReturnType<typeof fetchWorld>>;

/** One place: sky, land, road, barriers, and whatever its own module adds. */
export class World {
  readonly group = new Group();
  readonly lamps = new LightField();
  readonly map: MapId;
  /** Its wet ground reflects the scenery. */
  readonly mirrors: boolean;
  private cover: CoverMap | null = null; private lampMap: LampMap | null = null; private surfaces: GroundTextures | null = null;
  private readonly sky: Sky; private place: Place = { group: new Group() };

  private constructor(map: MapId, sky: Sky) { this.map = map; this.sky = sky; this.mirrors = groundWeather(GROUND[map]).mirror; }

  /** `others` is what else will be on screen: cars and effects, so that their shaders are built meanwhile too. */
  static async build(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, target: WebGLRenderTarget, shadows: SunShadows, track: Track, terrain: Terrain, files: WorldFiles, line: Float32Array, quality: QualityProfile, others: readonly Object3D[], step: Step): Promise<World> {
    const sky = new Sky(renderer, files.skyMap), kind = GROUND[files.map], w = new World(files.map, sky), still = new Group();
    scene.environment = sky.environment; scene.environmentIntensity = mood.skyLight;
    const surfaces = w.surfaces = new GroundTextures(renderer, files, isDirt(kind), quality), ground = terrainMaterial(kind, surfaces), road = roadMaterial(kind, surfaces, track.length, terrain.tunnel), kit = kitMaterials(files);
    scene.add(w.group); w.group.add(sky.mesh, still);
    // Lamplight is part of the shaders it falls on, so whether there will be any has to be known before the first one is sent off.
    const glowing = new Set<Material>(), light = (m: Material): void => { if (m instanceof MeshStandardMaterial && !glowing.has(m)) { glowing.add(m); withGlow(m); } }, lit = hasNightLamps(files.map) || ALWAYS_LIT.has(files.map);
    const early = new EarlyShaders(renderer, scene, camera, target, lit ? light : undefined), moving = new EarlyShaders(renderer, scene, camera, target);
    const ready = (...parts: readonly Object3D[]): void => { void early.send(...parts); }, readyLive = (...parts: readonly Object3D[]): void => { void moving.send(...parts); };
    // The road is by far the longest to build: it goes first, before there is any land.
    ready(swatch(road), swatch(ground)); readyLive(sky.mesh, ...others);
    const land = new Group(); w.group.add(land);
    land.add(await buildTerrainMeshes(terrain, ground, (f) => step(f * 0.35, 'Shaping the land')));
    land.add(buildRoad(track, terrain, road, line)); await step(0.4, track.surface === 'dirt' ? 'Grading the dirt' : 'Laying asphalt');
    still.add(buildBarriers(track, terrain, kit, files.concrete, ground)); ready(still); await step(0.45, 'Fixing the barriers');
    w.place = await PLACES[files.map].build({ renderer, scene, camera, shadows, track, terrain, land, quality, kit, ground, surfaces: files, lamps: w.lamps, ready, readyLive, step: (f, label) => step(0.45 + f * 0.45, label) }, files.own);
    still.add(w.place.group); if (w.place.live) { w.group.add(w.place.live); readyLive(w.place.live); }
    const night = fitNightLamps(files.map, terrain, kit, still, w.lamps); if (night) { still.add(night.still); w.group.add(night.live); w.lampMap = new LampMap(w.lamps, terrain); }
    if (w.lamps.lamps.length) {
      for (const root of [land, still]) root.traverse((o) => { if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && !glowing.has(o.material)) { light(o.material); o.material.needsUpdate = true; } }); // a place may have drawn it already, for a probe
      w.lamps.bake(land); await step(0.93, 'Switching on the lights'); w.lamps.bake(still, hasNightLamps(files.map) ? 0.9 : undefined); await step(0.97, 'Switching on the lights');
    }
    ready(still); // Everything still is settled once.
    w.group.updateMatrixWorld(true); if (mood.rain || mood.snow) w.cover = new CoverMap(renderer, terrain, [land, still]); for (const root of [sky.mesh, land, still]) root.matrixWorldAutoUpdate = false;
    // The ground is the dearest thing to shade: drawn last, whatever stands in front of it has already hidden much of it.
    for (const root of [land, still]) root.traverse((o) => { if (o instanceof Mesh && (o.material === ground || o.material === road)) o.renderOrder = 1; });
    for (const root of [sky.mesh, land, still]) root.traverse((o) => o.layers.enable(REFLECTED_LAYER));
    for (const root of [sky.mesh, still]) root.traverse((o) => o.layers.enable(MIRRORED_LAYER));
    return w;
  }

  replant(quality: QualityProfile): void { setGroundQuality(quality); this.place.replant?.(quality); }
  get dragon(): DragonNow | null { return this.place.dragon ?? null; }
  update(frame: PlaceFrame): void { windUniforms.uTime!.value = frame.time; this.place.update?.(frame); }

  /** Frees everything on the GPU. Shared files stay in memory and upload again if another place needs them. */
  dispose(): void {
    // The tree first: a place detaches its planting while it cleans up.
    disposeTree(this.group); this.place.dispose?.(); this.cover?.dispose(); this.surfaces?.dispose(); this.lampMap?.dispose(); this.sky.dispose(); this.group.removeFromParent();
  }
}

type Uniforms = Record<string, { value: unknown }>;
/** Plain maps plus the ones handed to custom shaders. Pictures drawn by the game itself belong to their render target. */
function texturesOf(m: Material): Texture[] {
  const custom = { ...(m instanceof ShaderMaterial ? m.uniforms : {}), ...(m.userData.patchUniforms as Uniforms | undefined) };
  return [...Object.values(m), ...Object.values(custom).map((u) => u.value)].filter((v): v is Texture => v instanceof Texture && !v.isRenderTargetTexture);
}

export function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) { for (const t of texturesOf(m)) t.dispose(); m.dispose(); }
    (o as Mesh & { dispose?(): void }).dispose?.();
  });
}
