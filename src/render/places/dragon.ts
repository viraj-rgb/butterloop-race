import { CubeCamera, Group, HalfFloatType, WebGLCubeRenderTarget } from 'three';
import { buildLandmarks, crowdTime } from '../buildings.ts';
import { LivingDragon } from '../dragon/living-dragon.ts';
import { EarlyShaders } from '../early-shaders.ts';
import { FAR_PLANE } from '../environment.ts';
import { createLayout } from '../layout.ts';
import { buildBridge, buildTunnel } from '../passages.ts';
import { SkyLife } from '../sky-life.ts';
import { fetchPlants, Vegetation } from '../vegetation.ts';
import { Water } from '../water.ts';
import { buildCliff } from './dragon-cliff.ts';
import { forgetExtras } from './dragon-cloth.ts';
import { buildFestival } from './dragon-festival.ts';
import { buildGorge } from './dragon-gorge.ts';
import { buildPits, buildStand } from './dragon-paddock.ts';
import { Reach } from './dragon-reach.ts';
import { Ridges } from './dragon-ridges.ts';
import { buildShore } from './dragon-shore.ts';
import { buildShrine } from './dragon-shrine.ts';
import { buildTunnelFittings } from './dragon-tunnel.ts';
import { buildVillage } from './dragon-village.ts';
import { definePlace } from './place.ts';

/** Dragon Pass: lake, maples, shrine, tunnel, bridge and village at golden hour. */
export const dragon = definePlace({
  surfaces: { grass: 'leafy_grass', rock: 'rock_face_03', leaves: 'leaves_forest_ground', gravel: 'gravel_floor_02' },
  spots: [0, 700, 1250, 2030, 2380, 2600, 3000],
  fetch: async (loader) => { const [plants, dragonMesh, serpent] = await Promise.all([fetchPlants(loader), loader.meshes('dragon.glb'), loader.meshes('serpent.glb')]); return { plants, dragonMesh, serpent }; },
  build: async ({ renderer, scene, camera, shadows, track, terrain, land, kit, ground, quality, step, ready, readyLive }, files) => {
    const group = new Group(), live = new Group(), layout = createLayout(track, terrain);
    const vegetation = new Vegetation(renderer, terrain, layout.keepOut, files.plants); vegetation.build(quality); readyLive(vegetation.group); await step(0.3, 'Planting maples');
    group.add(buildTunnel(terrain, ground, kit, files.dragonMesh.get('dragon0')!), buildBridge(terrain, kit), buildGorge(terrain, kit), buildTunnelFittings(terrain, kit)); group.add(buildCliff(terrain, ground, kit, files.plants.leaves, quality)); ready(group); await step(0.5, 'Waking the dragon');
    group.add(buildLandmarks(terrain, layout, kit)); group.add(buildVillage(terrain, layout, kit, quality), buildPits(terrain, layout, kit, quality), buildStand(terrain, layout, kit, quality)); ready(group); await step(0.65, 'Opening the village');
    group.add(buildShrine(terrain, layout, kit, quality), buildShore(terrain, layout, kit, quality), buildFestival(terrain, layout, kit, quality)); ready(group); await step(0.8, 'Lighting lanterns');
    const life = new SkyLife(track), beast = new LivingDragon(terrain, files.serpent, quality); readyLive(life.group, beast.group); live.add(vegetation.group);

    // The lake mirrors a panorama taken from its own shore.
    const root = new Group(); root.add(group, vegetation.group); scene.add(root); scene.updateMatrixWorld(true);
    const probe = new WebGLCubeRenderTarget(512, { type: HalfFloatType, generateMipmaps: false }), eye = new CubeCamera(1, FAR_PLANE, probe);
    eye.position.set(-190, 1.2, 60); camera.position.copy(eye.position); camera.lookAt(200, 20, 60); camera.updateMatrixWorld();
    vegetation.update(camera, true); shadows.invalidate(); shadows.update(camera, eye.position);
    await new EarlyShaders(renderer, scene, camera, probe).send(scene);
    eye.updateMatrixWorld(); eye.update(renderer, scene); scene.remove(root);
    const reach = new Reach(group, kit), ridges = new Ridges(group, land, terrain); let lod = quality.lod;
    const water = new Water(terrain, probe); live.add(vegetation.group, water.group, life.group, beast.group); await step(1, 'Filling the lake');
    return {
      group, live, dragon: beast.now,
      update: ({ camera: cam, time, dt, cut, race, warming }) => { if (race) beast.update(race, cam, time, dt); crowdTime.value = time; water.update(time); life.update(time); vegetation.update(cam, cut); ridges.update(cam.position, cut, warming); reach.update(cam.position, lod, ridges); },
      replant: (q) => { lod = q.lod; vegetation.build(q); beast.setQuality(q); },
      dispose: () => { forgetExtras(); beast.dispose(); vegetation.dispose(); probe.dispose(); },
    };
  },
});
