import { Group } from 'three';
import { crowdTime } from '../buildings.ts';
import { Chunks } from './docks-chunks.ts';
import { buildArch } from './mesa-arch.ts';
import { buildCanyon } from './mesa-canyon.ts';
import { planLandmarks } from './mesa-plan.ts';
import { Desert } from './mesa-plants.ts';
import { buildCourse } from './mesa-props.ts';
import { buildStage, planRally } from './mesa-rally.ts';
import { buildRelics } from './mesa-relics.ts';
import { buildMountains } from './mesa-rock.ts';
import { DesertSky } from './mesa-sky.ts';
import { signMaterial } from './mesa-signs.ts';
import { buildTown, planTown } from './mesa-town.ts';
import { definePlace } from './place.ts';
import { Fleet } from './ring-cars.ts';
import { flags } from './ring-flags.ts';
import { People } from './ring-people.ts';

/** Red Mesa: open desert, a slot canyon, a stone arch and a dry river, late in the afternoon. */
export const mesa = definePlace({
  surfaces: { grass: 'red_sand', rock: 'cliff_side', leaves: 'dry_ground_rocks', gravel: 'gravel_floor_02' },
  spots: [0, 600, 1200, 1770, 2600],
  fetch: async (loader) => { const [parts, models] = await Promise.all([loader.meshes('desert.glb'), loader.meshes('ring.glb')]); return { parts, models }; },
  build: async ({ renderer, track, terrain, ground, kit, quality, step }, files) => {
    const group = new Group(), live = new Group(), marks = planLandmarks(terrain);
    const detail = quality.lod < 0.6 ? 0.6 : quality.lod < 0.9 ? 0.8 : quality.lod > 1.2 ? 1.25 : 1;
    group.add(buildMountains(terrain, ground, detail)); await step(0.1, 'Raising the mesas');
    group.add(buildCanyon(terrain, ground, detail), buildArch(track, ground)); await step(0.2, 'Carving the canyon');
    // Daylight needs no glowing parts, so that slot carries the painted signs.
    const chunks = new Chunks(400), mats = { ...kit, glow: signMaterial() };
    const town = planTown(terrain, marks.all), rally = planRally(terrain, [...marks.all, ...town.keep]), fleet = new Fleet();
    buildCourse(chunks, terrain); buildTown(chunks, terrain, town); const stage = buildStage(chunks, terrain, rally, marks.service, fleet), relics = buildRelics(chunks, terrain, marks), sky = new DesertSky(terrain, files.models, kit.paint);
    group.add(chunks.build(mats, true)); live.add(relics.group, sky.group); await step(0.4, 'Raising the flags');
    const people = new People(renderer, files.models, stage.cast.list, quality.lod); fleet.build(files.models, quality.lod); live.add(people.group, fleet.group, flags(stage.flags)); await step(0.55, 'Letting in the crowd');
    const desert = new Desert(terrain, files.parts, [...marks.all, ...town.keep, ...rally.keep]); desert.build(quality); live.add(desert.group); await step(1, 'Planting the desert');
    return {
      group, live,
      update: ({ camera, cut, time }) => { crowdTime.value = time; desert.update(camera, cut); people.update(camera, cut); fleet.update(camera, cut); relics.update(time); sky.update(time); },
      replant: (q) => { desert.build(q); people.setDetail(q.lod); fleet.build(files.models, q.lod); },
      dispose: () => { desert.dispose(); people.dispose(); mats.glow.dispose(); },
    };
  },
});
