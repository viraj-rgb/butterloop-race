import { Group, type Matrix4 } from 'three';
import { crowdTime } from '../buildings.ts';
import { type KitMaterials, scanMaterial } from '../kit.ts';
import { mood } from '../environment.ts';
import { crowdCards, type CardRow, peopleMesh } from './arena-crowd.ts';
import { Beams, Halos } from './docks-lights.ts';
import { steamMesh } from './docks-market.ts';
import { definePlace } from './place.ts';
import { Chunks, type V3 } from './ring-kit.ts';
import { carPark, flags } from './ring-paddock.ts';
import { buildStand } from './ring-stands.ts';
import { buildCrossings, buildMarks, TimingBoards } from './strip-boards.ts';
import { buildField } from './strip-field.ts';
import { buildHangars } from './strip-hangars.ts';
import { beaconRays, buildBeacon, buildEdgeLights, buildMasts, buildTown } from './strip-lights.ts';
import { CAR_PARK, MAIN_STAND, STANDS } from './strip-plan.ts';
import { stripAtlas } from './strip-signs.ts';
import { buildDivider, buildNet, buildStartArea } from './strip-start.ts';
import { buildTree, TreeLights } from './strip-tree.ts';


/** Raven Field: a quarter mile painted on an old runway, floodlit, with the hangars open and the stands full. */
export const strip = definePlace({
  surfaces: { grass: 'leafy_grass', rock: 'concrete_floor_worn_001', leaves: 'damaged_concrete_floor', gravel: 'gravel_floor_02' },
  spots: [3214, 40, 380, 800],
  fetch: async (loader) => ({ iron: await loader.surface('corrugated_iron_03') }),
  build: async ({ track, terrain, kit, lamps, step }, files) => {
    const group = new Group(), live = new Group(), printed = stripAtlas(), chunks = new Chunks(480), halos = new Halos(true), beams = new Beams(), people: Matrix4[] = [], rows: CardRow[] = [], smoke: V3[] = [];
    const mats: KitMaterials = { ...kit, tile: scanMaterial(files.iron, { scale: 0.34, mean: 0.179, metal: 0.3, rough: [0.38, 0.85], bump: 1.1 }) }, { atlas } = printed;
    buildMasts(chunks, lamps, halos, beams); buildEdgeLights(chunks, halos); buildBeacon(chunks); await step(0.15, 'Raising the floodlights');
    const main = buildStand(track, terrain, MAIN_STAND, chunks, atlas, { main: true }); rows.push(...main.rows); for (const s of STANDS) rows.push(...buildStand(track, terrain, s, chunks, atlas).rows); await step(0.35, 'Filling the stands');
    buildDivider(chunks, atlas, lamps, halos); buildStartArea(chunks, people, lamps, halos); buildTree(chunks.kit(0, -8), chunks.sign(0, -8), atlas); buildNet(chunks, track); await step(0.5, 'Wetting the burnout box');
    buildCrossings(chunks, atlas, halos); buildMarks(chunks, atlas); buildHangars(chunks, atlas, lamps, halos, people); await step(0.7, 'Opening the hangars');
    buildField(chunks, atlas, lamps, halos, { people, smoke }); buildTown(terrain, halos); await step(0.85, 'Lighting the town');

    const crowd = peopleMesh(people, false), time = { value: 0 }, tree = new TreeLights(), boards = new TimingBoards();
    group.add(...chunks.build(mats, printed, true), crowdCards(rows), crowd, carPark(terrain, { carPark: CAR_PARK }), flags(main.flags));
    live.add(tree.group, boards.mesh, steamMesh(smoke, time)); if (halos.count) live.add(halos.build(), beams.build()); if ((mood.lamps ?? 1) > 0.1) live.add(beaconRays());
    return {
      group, live,
      update: ({ time: t, dt, cut }) => { crowdTime.value = t; time.value = t % 1000; tree.update(t, dt, cut); boards.update(t); },
      dispose: () => { printed.sign.map?.dispose(); },
    };
  },
});
