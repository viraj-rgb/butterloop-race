import { Group } from 'three';
import { crowdTime } from '../buildings.ts';
import { swatch } from '../early-shaders.ts';
import { MIRRORED_LAYER, mood } from '../environment.ts';
import type { Circle } from '../layout.ts';
import { Kit } from '../kit.ts';
import { fetchPlants, Vegetation } from '../vegetation.ts';
import { definePlace } from './place.ts';
import { Fleet } from './ring-cars.ts';
import { Cast } from './ring-cast.ts';
import { type FlagSpot, flags } from './ring-flags.ts';
import { Chunks, DetailCull, ringAtlas } from './ring-kit.ts';
import { BigWheel, buildFair } from './ring-fair.ts';
import { buildHills } from './ring-hills.ts';
import { ringLayout } from './ring-layout.ts';
import { People } from './ring-people.ts';
import { buildPits } from './ring-pits.ts';
import { Screens } from './ring-screens.ts';
import { buildTown, buildTurbines, RingSky } from './ring-sky.ts';
import { buildStand } from './ring-grandstand.ts';
import { buildFootbridge, buildScreen, buildStart } from './ring-start.ts';
import { buildTrackside } from './ring-trackside.ts';
import { buildPaddock, carPark } from './ring-village.ts';

/** Small things vanish beyond this, big buildings never do. */
const DETAIL_RANGE = 520;
const STAND_LOOKS = [
  { seats: ['#2d5f94', '#d9d5cb', '#2d5f94', '#234a75'], trim: '#24486f', fans: ['#24486f', '#ece6da', '#5b83a3'] }, { seats: ['#a83a22', '#a83a22', '#dcd7cb'], trim: '#8d2413', fans: ['#a3240f', '#ece6da', '#d9b53a'] },
  { seats: ['#3b6a4c', '#d9b53a', '#3b6a4c'], trim: '#2f6148', fans: ['#2f6148', '#d9b53a', '#e8e4da'] }, { seats: ['#d0a22d', '#4a4d52', '#d0a22d'], trim: '#33373c', fans: ['#d9b53a', '#1b1c20', '#d65514'] },
] as const;

/** Suzaku Ring: a Grand Prix circuit in summer parkland, on race day. */
export const ring = definePlace({
  surfaces: { grass: 'leafy_grass', rock: 'rock_face_03', leaves: 'leaves_forest_ground', gravel: 'gravel_floor_02' },
  spots: [0, 600, 1300, 2100, 2900, 3600],
  fetch: async (loader) => { const [plants, models] = await Promise.all([fetchPlants(loader), loader.meshes('ring.glb')]); return { plants, models }; },
  build: async ({ renderer, track, terrain, kit, quality, step, ready, readyLive }, files) => {
    const group = new Group(), live = new Group(), layout = ringLayout(track, terrain);
    // The planter reads this list once, but the grass goes through it for every tuft it grows, so the tree-only part is there for planting alone.
    const clearings: Circle[] = [], vegetation = new Vegetation(renderer, terrain, clearings, files.plants);
    const plantAll = (q: typeof quality): void => { clearings.splice(0, clearings.length, ...layout.keepOut, ...layout.treeless); vegetation.build(q); clearings.length = layout.keepOut.length; };
    plantAll(quality); live.add(vegetation.group); readyLive(vegetation.group); await step(0.3, 'Mowing the lawns');

    const printed = ringAtlas(), { atlas } = printed, major = new Chunks(700), detail = new Chunks(400), cast = new Cast(), fleet = new Fleet(), screens = new Screens(), waving: FlagSpot[] = [];
    ready(...[...Object.values(kit), printed.sign, printed.screen].map(swatch));
    const stand = (out: { people: Cast['list']; flags: FlagSpot[] }): void => { for (const p of out.people) cast.list.push(p); waving.push(...out.flags); };
    stand(buildStand(track, terrain, layout.main, major, atlas, { main: true, seats: ['#a83a22', '#d9d5cb', '#a83a22', '#24486f'], trim: '#a3240f', fans: ['#a3240f', '#ece6da', '#24486f', '#d9b53a'], seed: 11 })); await step(0.4, 'Filling the grandstands');
    layout.stands.forEach((sp, i) => stand(buildStand(track, terrain, sp, major, atlas, { ...STAND_LOOKS[i % STAND_LOOKS.length]!, seed: 23 + i * 7 }))); await step(0.48, 'Filling the grandstands');
    buildPits(track, terrain, layout, major, atlas, cast, fleet, screens); const lamps = buildStart(track, terrain, major, atlas); buildFootbridge(track, terrain, layout.footbridge, major, atlas, cast);
    buildScreen(track, terrain, -150, 1, 8, major, screens);
    layout.stands.filter((sp) => sp.roof).forEach((sp) => buildScreen(track, terrain, (sp.from + sp.to) / 2, -sp.side as 1 | -1, 9, major, screens));
    buildPaddock(track, terrain, layout, major, atlas, cast, waving); carPark(terrain, layout, fleet, cast); await step(0.6, 'Opening the paddock');
    const scene = { track, terrain, layout, detail, major, atlas, cast, flags: waving, lod: quality.lod }; buildTrackside(scene); await step(0.68, 'Posting the marshals');
    buildHills(scene); await step(0.75, 'Pitching the tents');

    const { x, z } = layout.wheel, far = new Kit(), wheel = new BigWheel(terrain, x, z, kit, major.kit(x, z)), picture = screens.build(track, (mood.lamps ?? 0) >= 0.4 ? 1.1 : 1.7); buildFair(terrain, x, z, major, cast);
    buildTown(terrain, far); const turbines = buildTurbines(terrain, far); const horizon = far.build(kit, { shadow: false }); group.add(...major.build(kit, printed, true), horizon);
    const small = detail.build(kit, printed, false), cull = new DetailCull(small, DETAIL_RANGE);
    group.add(...small); await step(0.82, 'Letting in the crowd');
    const people = new People(renderer, files.models, cast.list, quality.lod), sky = new RingSky(files.models, printed, kit.paint); fleet.build(files.models, quality.lod);
    live.add(wheel.live, people.group, fleet.group, flags(waving), picture.mesh, lamps.mesh, sky.group, turbines); await step(0.9, 'Turning the big wheel');
    // On the lowest tier the wet road does without the small things: the world puts everything still into its mirror.
    let unmirrored = quality.lod >= 0.7;
    return {
      group, live,
      update: ({ camera, time, cut, race }) => {
        if (!unmirrored) { unmirrored = true; for (const g of [...small, horizon]) g.traverse((o) => o.layers.disable(MIRRORED_LAYER)); }
        crowdTime.value = time; wheel.update(time); sky.update(time); cull.update(camera); people.update(camera, cut); fleet.update(camera, cut); lamps.update(race, time); vegetation.update(camera, cut); },
      replant: (q) => { plantAll(q); people.setDetail(q.lod); fleet.build(files.models, q.lod); },
      dispose: () => { vegetation.dispose(); people.dispose(); picture.dispose(); printed.sign.map?.dispose(); },
    };
  },
});
