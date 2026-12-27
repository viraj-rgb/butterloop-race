import { CubeCamera, Group, HalfFloatType, type Mesh, type ShaderMaterial, WebGLCubeRenderTarget } from 'three';
import { swatch } from '../early-shaders.ts';
import { FAR_PLANE, mood } from '../environment.ts';
import type { KitMaterials } from '../kit.ts';
import type { QualityProfile } from '../quality.ts';
import { rippleTexture } from '../water.ts';
import { Chunks } from './docks-chunks.ts';
import { buildContainers } from './docks-containers.ts';
import { labelMaterial, neonMaterial } from './docks-labels.ts';
import { Beams, buildPosts, Halos } from './docks-lights.ts';
import { buildExpressway, buildRetaining } from './docks-flyover.ts';
import { buildMarket, buildSignals, planMarket, steamMesh } from './docks-market.ts';
import { People } from './docks-people.ts';
import { buildLandmarks } from './docks-landmarks.ts';
import { planContainers, planMarks, planPosts, planSpans, planStraddles, planYard, QUAY_APRON } from './docks-plan.ts';
import { portMaterial, weatheredPaint } from './docks-port.ts';
import { buildSheds } from './docks-sheds.ts';
import { buildFence, buildYard } from './docks-yard.ts';
import { buildCranes } from './docks-cranes.ts';
import { buildFar } from './docks-far.ts';
import { buildQuayEdge, harbourWater } from './docks-quay.ts';
import { buildBoats, buildShip } from './docks-ship.ts';
import { buildSkyline } from './docks-skyline.ts';
import { buildSpans, buildVerge } from './docks-verge.ts';
import { definePlace } from './place.ts';

/** Layer seen only by the harbour's reflection probe. */
const PROBE_LAYER = 7;

/** Small parts are merged in squares this big, and left out beyond this reach (times the scenery setting). */
const FINE = 110, FINE_REACH = 95;
/** Sun strength from which the big shapes cast shadows. */
const SUNNY = 2;

/** Neon Docks: a container port at midnight, just after rain. */
export const docks = definePlace({
  surfaces: { grass: 'concrete_floor_worn_001', rock: 'concrete_wall_006', leaves: 'damaged_concrete_floor', gravel: 'gravel_floor_02' },
  spots: [0, 500, 1100, 1700, 2300],
  fetch: (loader) => loader.surface('docks_atlas'),
  build: async ({ renderer, scene, track, terrain, kit, lamps, quality, step, ready }, files) => {
    const group = new Group(), live = new Group();
    const neon = neonMaterial(), port = portMaterial(files), paint = weatheredPaint();
    // Bare metal and glass are few at night: they share the paint, which keeps the draw count down.
    const mats: KitMaterials = { ...kit, tile: port, plaster: port, stone: labelMaterial(), wood: neon, glow: neon, paint, metal: paint, glass: paint };
    ready(...[port, neon, paint, mats.concrete, mats.stone].map(swatch));
    const chunks = new Chunks(400), details = new Chunks(FINE), yard = { big: chunks, fine: details }, halos = new Halos(), flash = new Halos(), beams = new Beams(), people = new People(), time = { value: 0 };
    const over = planSpans(track, terrain), market = planMarket(track, terrain), marks = planMarks(track, terrain, [...over.legs, ...market.shops]), boxes = planContainers(track, terrain, [...over.legs, ...marks]), plan = planYard(track, terrain, boxes, [...market.shops, ...over.legs, ...marks]), straddles = planStraddles(terrain);
    buildContainers(yard, boxes, lamps, halos); await step(0.2, 'Stacking containers');
    buildSheds(yard, plan.sheds, lamps, halos, beams); buildYard(yard, terrain, plan.props, plan.rails, straddles, lamps, halos, beams); await step(0.35, 'Opening the sheds');
    buildLandmarks(yard, marks, lamps, halos, beams); buildPosts(chunks, planPosts(track, terrain), lamps, halos, beams);
    buildQuayEdge(yard); buildShip(yard, halos, lamps, beams); buildBoats(yard, halos, lamps); const cranes = buildCranes(yard, terrain, mats, lamps, halos, flash, beams); await step(0.5, 'Docking the ship');
    buildRetaining(chunks, track, lamps, halos); buildExpressway(chunks, terrain, lamps, halos, beams);
    buildMarket(yard, track, terrain, market, people, lamps, halos); buildSignals(chunks, track, terrain, lamps, halos);
    buildSpans(yard, track, over.spans, people, market.steam, lamps, halos); buildVerge(yard, track, terrain, plan.props, [...boxes, ...plan.sheds, ...over.legs, ...marks], people, market.steam, lamps); await step(0.6, 'Lighting the market');
    const skyline = buildSkyline(chunks, halos), far = buildFar(chunks, halos, mats, time), fence = buildFence(yard, terrain, QUAY_APRON), fine = details.build(mats);
    // The moon behind rain clouds throws no shadow worth drawing; the sun does.
    group.add(chunks.build(mats, mood.sunPower > SUNNY), fine, skyline, fence); people.build(group, time);
    const small = fine.children.map((o) => ({ o, at: (o as Mesh).geometry.boundingSphere! })), reach = (q: QualityProfile) => FINE_REACH * (0.55 + 0.45 * q.lod); let near = reach(quality);
    // Halos and beams are drawn once, not baked and not mirrored: the lamp heads themselves reflect.
    const glows = halos.build(), strobes = flash.build(); live.add(glows, strobes, beams.build(), cranes.live, far.live, steamMesh(far.smoke, time, 14));
    live.add(steamMesh(market.steam, time)); await step(0.75, 'Lighting the city');

    // The harbour mirrors a panorama of the lit city and the lamps, taken from the quay edge. Only those
    // two meshes go into it: they are cheap to compile, so loading stays quick.
    const probe = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: false }), eye = new CubeCamera(1, FAR_PLANE, probe), root = new Group();
    root.add(skyline.clone(), glows.clone()); root.traverse((o) => o.layers.set(PROBE_LAYER)); for (const c of eye.children) c.layers.set(PROBE_LAYER);
    scene.add(root); eye.position.set(-60, 4, -20); scene.updateMatrixWorld(true); eye.updateMatrixWorld(); eye.update(renderer, scene); scene.remove(root);
    const water = harbourWater(rippleTexture(), probe); live.add(water); lamps.bake(cranes.live); await step(1, 'Filling the harbour');
    return {
      group, live,
      update: ({ time: t, camera }) => { (water.material as ShaderMaterial).uniforms.uTime!.value = t % 1000; time.value = t % 1000; strobes.visible = t % 1.9 < 0.42; cranes.update(t); far.update(t); for (const f of small) f.o.visible = camera.position.distanceToSquared(f.at.center) < (near + f.at.radius) ** 2; },
      replant: (q) => { near = reach(q); },
      dispose: () => probe.dispose(),
    };
  },
});
