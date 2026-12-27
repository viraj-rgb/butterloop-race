import { Group, MeshBasicMaterial } from 'three';
import { crowdCheer, crowdTime } from '../buildings.ts';
import { Kit, place } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { buildBowl } from './arena-bowl.ts';
import { crowdCards } from './arena-crowd.ts';
import { arenaProps } from './arena-layout.ts';
import { buildProps, Crushables } from './arena-props.ts';
import { floodlights, liveShow, oniMask } from './arena-show.ts';
import { definePlace } from './place.ts';
import { ringAtlas } from './ring-kit.ts';

/** Oni Dome: a roofed clay stadium for monster trucks, under floodlights. */
export const arena = definePlace({
  surfaces: { grass: 'red_dirt_mud_01', rock: 'red_dirt_mud_01', leaves: 'red_dirt_mud_01', gravel: 'gravel_floor_02' },
  spots: [0, 300, 600, 900],
  fetch: async () => ({}),
  build: async ({ track, terrain, kit: mats, lamps, step }) => {
    const group = new Group(), live = new Group(), printed = ringAtlas(), still = new Kit(), roof = new Kit(), props = new Kit(), sign = new MeshBuilder();
    const bowl = buildBowl(still, roof, sign, printed.atlas); await step(0.35, 'Raising the stands');
    const beams = floodlights(still, bowl.points, lamps); oniMask(still, bowl.points);
    const layout = arenaProps(track, terrain), crew = buildProps(props, layout);
    const show = liveShow(bowl.points, layout.filter((p) => p.kind === 'flame'), props, still); await step(0.6, 'Hanging the floodlights');
    // The bowl and roof cast no sun shadows: the "sun" here stands for the floodlights all round.
    // The roof's underside sees no sun and little lamp light, so it is drawn unlit in its own greys.
    const unlit = new MeshBasicMaterial({ vertexColors: true }), roofMats = { ...mats, paint: unlit, metal: unlit };
    group.add(still.build(mats, { shadow: false }), roof.build(roofMats, { shadow: false }), props.build(mats, { shadow: true }), place(sign.build(), printed.sign, false, true), crowdCards(bowl.rows), crew);
    const cars = new Crushables(track);
    live.add(beams, show.group, cars.group); await step(0.9, 'Parking the scrap cars');
    return {
      group, live,
      update: ({ time }) => {
        crowdTime.value = time; crowdCheer.value = Math.min(1, crowdCheer.value + 0.2 * Math.max(0, Math.sin(time * 0.21)));
        show.update(time); cars.update();
      },
      dispose: () => { printed.sign.map?.dispose(); crowdCheer.value = 0.25; },
    };
  },
});
