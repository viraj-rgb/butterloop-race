import { expect, test } from 'vitest';
import { Terrain } from '../src/core/terrain.ts';
import { Track } from '../src/core/track.ts';
import { createLayout } from '../src/render/layout.ts';
import { BARRIER_DEPTH, MOSS_ROCK_RADIUS, plant } from '../src/render/planting.ts';

const STRIDE = 8, SCALE = 4;

test('no mossy rock reaches through a barrier or onto the road', () => {
  const track = new Track(), terrain = new Terrain(track), planting = plant(terrain, createLayout(track, terrain).keepOut, 1);
  let rocks = 0, closest = Infinity;
  for (const list of planting.mossRocks) for (let i = 0; i < list.length; i += STRIDE) {
    const { outside } = terrain.ground(list[i]!, list[i + 2]!);
    closest = Math.min(closest, outside - list[i + SCALE]! * MOSS_ROCK_RADIUS); rocks++;
  }
  expect(rocks).toBeGreaterThan(300);
  expect(closest).toBeGreaterThan(BARRIER_DEPTH - 0.01);
});
