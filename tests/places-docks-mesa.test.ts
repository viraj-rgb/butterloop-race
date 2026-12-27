import { describe, expect, test } from 'vitest';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { Terrain } from '../src/core/terrain.ts';
import { Track } from '../src/core/track.ts';
import { planMarket } from '../src/render/places/docks-market.ts';
import { CLEAR, clearance, corner, overlap, planContainers, planMarks, planPosts, planSpans, planStraddles, planYard, wallAt } from '../src/render/places/docks-plan.ts';
import { archVertices, corners, lie, margin, planLandmarks, planPlants, RADIUS, type Species, STRIDE } from '../src/render/places/mesa-plan.ts';

/** Placement of the docks and mesa scenery: nothing may stand on the road or between the barriers. */

describe('Neon Docks', () => {
  const track = new Track(TRACK_DEFS.docks), terrain = new Terrain(track);
  const over = planSpans(track, terrain), market = planMarket(track, terrain), marks = planMarks(track, terrain, [...over.legs, ...market.shops]), boxes = planContainers(track, terrain, [...over.legs, ...marks]), yard = planYard(track, terrain, boxes, [...market.shops, ...over.legs, ...marks]);

  test('container stacks stand clear of the barriers, every one of them', () => {
    expect(boxes.length).toBeGreaterThan(400);
    const worst = Math.min(...boxes.map((b) => clearance(terrain, b)));
    expect(worst).toBeGreaterThanOrEqual(CLEAR);
  });

  test('no container stack reaches into another', () => {
    let worst = 0;
    boxes.forEach((a, i) => { for (let j = 0; j < i; j++) worst = Math.max(worst, overlap(a, boxes[j]!)); });
    expect(worst).toBeLessThanOrEqual(0.1);
  });

  test('overlap is measured along whichever axis parts the footprints soonest', () => {
    const a = { x: 0, z: 0, yaw: 0, hx: 1, hz: 3 };
    expect(overlap(a, { ...a, x: 1.5 })).toBeCloseTo(0.5);
    expect(overlap(a, { ...a, x: 2.4 })).toBeLessThanOrEqual(0);
    expect(overlap(a, { ...a, x: 3.8, yaw: Math.PI / 2 })).toBeCloseTo(0.2);
    expect(overlap(a, { ...a, x: 50 })).toBe(0);
  });

  test('sheds, machines, rails and market shops keep off the road', () => {
    expect(yard.sheds.length).toBeGreaterThan(3); expect(yard.props.length).toBeGreaterThan(40); expect(market.shops.length).toBeGreaterThan(20);
    for (const b of [...yard.sheds, ...yard.props, ...yard.rails, ...market.shops]) expect(clearance(terrain, b)).toBeGreaterThanOrEqual(CLEAR);
  });

  test('bridges and sign gantries stand on legs outside the barriers, on free ground', () => {
    expect(over.spans.length).toBeGreaterThanOrEqual(7); expect(over.legs.length).toBe(over.spans.length * 2);
    for (const s of over.spans) { expect(s.left).toBeGreaterThan(wallAt(track, s.s, -1) + 0.7); expect(s.right).toBeGreaterThan(wallAt(track, s.s, 1) + 0.7); }
    for (const leg of over.legs) {
      expect(clearance(terrain, leg)).toBeGreaterThanOrEqual(CLEAR);
      for (const b of [...boxes, ...yard.sheds, ...yard.props, ...market.shops]) expect(overlap(leg, b)).toBeLessThanOrEqual(0.1);
    }
  });

  test('landmarks keep off the road and stand on ground of their own', () => {
    expect(marks.length).toBeGreaterThan(7);
    for (const m of marks) {
      expect(clearance(terrain, m)).toBeGreaterThanOrEqual(CLEAR);
      for (const b of [...boxes, ...yard.sheds, ...yard.props, ...market.shops, ...over.legs]) expect(overlap(m, b)).toBeLessThanOrEqual(0.1);
    }
  });

  test('straddle cranes keep well away from the road', () => {
    const cranes = planStraddles(terrain); expect(cranes.length).toBeGreaterThan(2);
    for (const c of cranes) expect(clearance(terrain, c)).toBeGreaterThanOrEqual(3);
  });

  test('lamp posts stand outside the barrier line', () => {
    const posts = planPosts(track, terrain);
    expect(posts.length).toBeGreaterThan(60);
    for (const p of posts) expect(terrain.ground(p.x, p.z).outside).toBeGreaterThanOrEqual(0.6);
  });
});

describe('Red Mesa', () => {
  const track = new Track(TRACK_DEFS.mesa), terrain = new Terrain(track), marks = planLandmarks(terrain);

  test('plants and rocks grow beyond the berms and canyon rock', () => {
    const { lists } = planPlants(terrain, marks.all, 1);
    let n = 0;
    for (const sp of Object.keys(lists) as Species[]) {
      const l = lists[sp];
      for (let i = 0; i < l.length; i += STRIDE) {
        const g = terrain.ground(l[i]!, l[i + 2]!);
        expect(g.outside).toBeGreaterThanOrEqual(RADIUS[sp] * l[i + 4]! + margin(track, g.s));
        n++;
      }
    }
    expect(n).toBeGreaterThan(10000);
  });

  test('landmarks stand clear of the road', () => {
    expect(marks.all.length).toBe(7);
    for (const m of marks.all) expect(clearance(terrain, m)).toBeGreaterThanOrEqual(margin(track, terrain.ground(m.x, m.z).s));
  });

  test('nothing at the landmarks hangs in the air', () => {
    // How deep each one's footings reach, and the points of its frame that stand on the ground.
    const drop = (b: Parameters<typeof corner>[0] & { y: number }, x: number, z: number) => { const [wx, wz] = corner(b, x, z); return b.y - terrain.height(wx, wz); };
    const feet = [
      { at: marks.headframe!, deep: 1.8, points: [[-2.2, -2], [2.2, -2], [-2.2, 7], [2.2, 7], [-3, 9], [3, 9], [3, 15], [-3, 15], [4, 2], [7, 2], [7, 6], [4, 6]] },
      { at: marks.station!, deep: 0.5, points: [[-12.5, -3.5], [-3.5, -3.5], [-3.5, 3.5], [-12.5, 3.5], [4, -4], [4, 4]] },
      { at: marks.windmill!, deep: 0.6, points: [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6], [6.2, 0]] },
      { at: marks.tower!, deep: 0.9, points: [[-2.4, -2.4], [2.4, -2.4], [2.4, 2.4], [-2.4, 2.4]] },
    ];
    for (const { at, deep, points } of feet) for (const [x, z] of points) expect(drop(at, x!, z!)).toBeLessThanOrEqual(deep);
    // The bus lies along the slope, so its wheels touch at both ends.
    const bus = marks.bus!, l = lie(terrain, bus);
    for (const x of [-1.25, 1.25]) for (const z of [-5.5, 5.5]) { const [wx, wz] = corner(bus, x, z); expect(l.y - Math.sin(l.pitch) * z - terrain.height(wx, wz)).toBeLessThan(0.3); }
  });

  test('bends are signposted all round the lap', () => {
    const list = corners(track);
    expect(list.length).toBeGreaterThanOrEqual(6);
    for (const c of list) expect(Math.sign(track.curvature[track.index(c.s)]!)).toBe(-c.side);
  });

  test('the arch leaves at least 9 m over the road and stands outside the barriers', () => {
    const { pos } = archVertices(track);
    let over = 0;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!, p = track.project(x, z), wall = wallAt(track, p.s, p.d);
      if (Math.abs(p.d) < wall + CLEAR) { over++; expect(y - track.surfaceHeight(p.s, p.d)).toBeGreaterThanOrEqual(9); }
    }
    expect(over).toBeGreaterThan(100);
  });
});
