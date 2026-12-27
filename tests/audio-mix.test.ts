import { describe, expect, test } from 'vitest';
import {
  EngineController, START_TIME, assignSlots, bandRate, bandWeights, busGains, crowdAmount, equalPower, finite, impactIntensity, landIntensity,
  musicDuck, nearestRivals, pickVariant, sliderGain, spatialise, voiceToSteal, windMix,
} from '../src/audio/mix.ts';
import type { Listener } from '../src/audio/mix.ts';
import { CAR_TRAITS, airRush, landingVoice, massOf, surfaceMix } from '../src/audio/surface-mix.ts';
import { MAP_AUDIO, crowdKick, mapAudio } from '../src/audio/map-audio.ts';
import { RACE_TRACKS, SFX_ASSETS, VOICE_LIST, voiceBands, voiceCar } from '../src/audio/manifest.ts';
import { safetyCurve } from '../src/audio/graph.ts';
import type { CarState, WheelState } from '../src/core/types.ts';
import { CARS, CAR_IDS } from '../src/core/cars.ts';
import { MAP_IDS } from '../src/core/modes.ts';

const CAR = CARS.sports;

const L: Listener = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0, vx: 0, vy: 0, vz: 0 };

function wheel(slide: number, surface: WheelState['surface'] = 'road'): WheelState {
  return { travel: 0, spin: 0, spinSpeed: 0, slide, surface, x: 0, y: 0, z: 0 };
}

function car(id: number, x: number, z: number, extra: Partial<CarState> = {}): CarState {
  return {
    id, name: `c${id}`, isPlayer: id === 0, colour: 0, x, y: 0, z, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, yawRate: 0,
    speed: 30, lateralSpeed: 0, steerAngle: 0, throttle: 1, brake: 0, handbrake: false, rpm: 5000, gear: 3, shifting: false,
    boost: 0, boosting: false, drifting: false, draft: 0, airborne: false,
    wheels: [wheel(0), wheel(0), wheel(0), wheel(0)], s: 0, d: 0, lap: 0, progress: 0, place: 1, finished: false,
    finishTime: 0, lapTimes: [], lapTime: 0, wrongWay: false, car: 'sports', score: 0, chain: { points: 0, multiplier: 1, hold: 0, angle: 0 }, smashed: 0, soot: 0, ...extra,
  };
}

describe('guards and settings', () => {
  test('finite rejects NaN, Infinity and non-numbers', () => {
    expect(finite(NaN, 3)).toBe(3);
    expect(finite(Infinity, 3)).toBe(3);
    expect(finite('1', 3)).toBe(3);
    expect(finite(2, 3)).toBe(2);
  });

  test('slider curve is squared and clamped', () => {
    expect(sliderGain(0.5)).toBeCloseTo(0.25);
    expect(sliderGain(2)).toBe(1);
    expect(sliderGain(-1)).toBe(0);
    expect(sliderGain(NaN)).toBe(1);
  });

  test('mute silences master only; music sits under effects at equal sliders', () => {
    const s = { masterVolume: 1, musicVolume: 1, effectsVolume: 1, muted: false };
    const g = busGains(s);
    expect(g.music).toBeLessThan(g.effects);
    expect(busGains({ ...s, muted: true }).master).toBe(0);
    expect(busGains(null).master).toBeGreaterThan(0);
  });
});

describe('crossfades', () => {
  test('equal power keeps constant power', () => {
    for (const t of [0, 0.2, 0.5, 0.9, 1]) {
      const [a, b] = equalPower(t);
      expect(a * a + b * b).toBeCloseTo(1, 6);
    }
    expect(equalPower(NaN)).toEqual([1, 0]);
  });

  test('band weights: two neighbours, unit power, clamped at the ends', () => {
    const bands = [1500, 3000, 4500, 6000];
    const w = bandWeights(3750, bands);
    expect(w.filter((x) => x > 0)).toHaveLength(2);
    expect(w[1]! ** 2 + w[2]! ** 2).toBeCloseTo(1, 6);
    expect(bandWeights(500, bands)).toEqual([1, 0, 0, 0]);
    expect(bandWeights(9000, bands)).toEqual([0, 0, 0, 1]);
    expect(bandWeights(NaN, bands)).toEqual([1, 0, 0, 0]);
  });

  test('band rate follows rpm and stays in range', () => {
    expect(bandRate(6000, 3000)).toBe(2);
    expect(bandRate(1e9, 3000)).toBe(4);
    expect(bandRate(NaN, 3000)).toBe(1);
  });
});

describe('spatial', () => {
  test('a car to the right pans right and gets quieter with distance', () => {
    const near = spatialise(L, 10, 0, 0, 0, 0, 0);
    const far = spatialise(L, 80, 0, 0, 0, 0, 0);
    expect(near.pan).toBeGreaterThan(0.5);
    expect(far.gain).toBeLessThan(near.gain);
    expect(spatialise(L, 500, 0, 0, 0, 0, 0).gain).toBe(0);
    expect(spatialise(L, -10, 0, 0, 0, 0, 0).pan).toBeLessThan(-0.5);
  });

  test('doppler is light: approaching raises pitch, receding lowers it', () => {
    const approach = spatialise(L, 0, 0, -50, 0, 0, 60);
    const recede = spatialise(L, 0, 0, -50, 0, 0, -60);
    expect(approach.doppler).toBeGreaterThan(1);
    expect(recede.doppler).toBeLessThan(1);
    expect(approach.doppler).toBeLessThanOrEqual(1.2);
  });

  test('NaN positions produce finite output', () => {
    const s = spatialise({ ...L, rightX: NaN, rightZ: NaN }, NaN, NaN, NaN, NaN, NaN, NaN);
    for (const v of Object.values(s)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('rival voices', () => {
  test('at most three nearest, excluding the player and far cars', () => {
    const cars = [car(0, 0, 0), car(1, 50, 0), car(2, 5, 0), car(3, 20, 0), car(4, 30, 0), car(5, 900, 0)];
    expect(nearestRivals(cars, 0, L, 3)).toEqual([2, 3, 4]);
  });

  test('slot assignment is stable and fills free slots', () => {
    expect(assignSlots([null, null, null], [4, 5])).toEqual([4, 5, null]);
    expect(assignSlots([4, 5, null], [5, 7, 4])).toEqual([4, 5, 7]);
    expect(assignSlots([4, 5, 7], [7, 9])).toEqual([9, null, 7]);
  });

  test('one-shot cap steals the oldest voice', () => {
    expect(voiceToSteal([1, 2], 3)).toBe(-1);
    expect(voiceToSteal([5, 1, 3], 3)).toBe(1);
  });
});

describe('engine controller', () => {
  test('load follows throttle, shift cuts it, limiter near redline', () => {
    const c = new EngineController('sports');
    let d = c.update(car(0, 0, 0, { throttle: 1, rpm: 6000 }), 0.5);
    expect(d.load).toBeGreaterThan(0.9);
    d = c.update(car(0, 0, 0, { throttle: 1, rpm: 6000, shifting: true }), 0.2);
    expect(d.load).toBeLessThan(0.2);
    d = c.update(car(0, 0, 0, { throttle: 1, rpm: CAR.redlineRpm }), 0.05);
    expect(d.limiter).toBe(1);
  });

  test('each car uses its own redline, and the hybrid shifts without a torque gap', () => {
    const f = new EngineController('formula');
    expect(f.update(car(0, 0, 0, { throttle: 1, rpm: 9000 }), 0.05).limiter).toBe(0);
    expect(f.update(car(0, 0, 0, { throttle: 1, rpm: CARS.formula.redlineRpm }), 0.05).limiter).toBe(1);
    f.update(car(0, 0, 0, { throttle: 1, rpm: 11000 }), 0.5);
    expect(f.update(car(0, 0, 0, { throttle: 1, rpm: 11000, shifting: true }), 0.2).load).toBeGreaterThan(0.6);
    const v = new EngineController('vintage');
    expect(v.update(car(0, 0, 0, { throttle: 1, rpm: 6380 }), 0.05).limiter).toBe(1);
  });

  test('start-up cranks below idle, flares above it, then settles; throttle cuts it short', () => {
    const c = new EngineController('monster');
    c.start();
    const idle = CARS.monster.idleRpm, s = car(0, 0, 0, { throttle: 0, rpm: idle, speed: 0 });
    const crank = c.update(s, 0.2);
    expect(crank.rpm).toBeLessThan(idle * 0.5);
    let flare = 0;
    for (let t = 0.2; t < 0.9; t += 0.05) flare = Math.max(flare, c.update(s, 0.05).rpm);
    expect(flare).toBeGreaterThan(idle * 1.5);
    for (let t = 0; t < START_TIME; t += 0.05) c.update(s, 0.05);
    expect(c.update(s, 0.05).rpm).toBeCloseTo(idle, 0);
    c.start();
    expect(c.update(car(0, 0, 0, { throttle: 1, rpm: 4000 }), 0.016).rpm).toBe(4000);
  });

  test('lifting off at high rpm charges crackle that then decays', () => {
    const c = new EngineController();
    c.update(car(0, 0, 0, { throttle: 1, rpm: 8000 }), 0.1);
    const lift = c.update(car(0, 0, 0, { throttle: 0, rpm: 8000 }), 0.016);
    expect(lift.crackle).toBeGreaterThan(0.5);
    let later = lift;
    for (let i = 0; i < 200; i++) later = c.update(car(0, 0, 0, { throttle: 0, rpm: 7000 }), 0.016);
    expect(later.crackle).toBeLessThan(0.05);
  });

  test('garbage input yields finite controls', () => {
    const c = new EngineController('nope' as never);
    const d = c.update(car(0, 0, 0, { throttle: NaN, rpm: NaN, speed: NaN }), NaN);
    for (const v of Object.values(d)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('surfaces', () => {
  const on = (surface: WheelState['surface'], slide = 0, extra: Partial<CarState> = {}): CarState => car(0, 0, 0, { wheels: [wheel(slide, surface), wheel(slide, surface), wheel(slide, surface), wheel(slide, surface)], ...extra });

  test('road roar rises with speed and opens up', () => {
    const slow = surfaceMix(on('road', 0, { speed: 10 }), 'sports', 'dragon'), fast = surfaceMix(on('road', 0, { speed: 70 }), 'sports', 'dragon');
    expect(fast.roar).toBeGreaterThan(slow.roar);
    expect(fast.roarCut).toBeGreaterThan(slow.roarCut);
    expect(slow.hiss).toBe(0);
  });

  test('wet docks hiss and spray, and squeal less', () => {
    const dry = surfaceMix(on('road', 0.9), 'drift', 'dragon'), wet = surfaceMix(on('road', 0.9), 'drift', 'docks');
    expect(wet.hiss).toBeGreaterThan(0.3);
    expect(wet.spray).toBeGreaterThan(0.1);
    expect(wet.squeal).toBeLessThan(dry.squeal);
  });

  test('dirt rolls gravel, throws stones and scrubs when sliding; clay is darker and quieter; gravel traps throw more', () => {
    const dirt = surfaceMix(on('dirt', 0.7), 'rally', 'mesa'), clay = surfaceMix(on('dirt', 0.7), 'monster', 'arena'), trap = surfaceMix(on('gravel', 0), 'formula', 'ring');
    expect(dirt.gravel).toBeGreaterThan(0.5);
    expect(dirt.pings).toBeGreaterThan(3);
    expect(dirt.dirtSlide).toBeGreaterThan(0.3);
    expect(clay.gravelCut).toBeLessThan(dirt.gravelCut);
    expect(clay.pings).toBeLessThan(dirt.pings);
    expect(trap.pings).toBeGreaterThan(dirt.pings);
    expect(dirt.squeal).toBe(0);
  });

  test('verge and kerb are counted per wheel', () => {
    expect(surfaceMix(car(0, 0, 0, { wheels: [wheel(0, 'verge'), wheel(0, 'verge'), wheel(0), wheel(0)] }), 'sports', 'dragon').verge).toBeGreaterThan(0.2);
    expect(surfaceMix(car(0, 0, 0, { wheels: [wheel(0, 'kerb'), wheel(0), wheel(0), wheel(0)] }), 'sports', 'ring').kerb).toBeGreaterThan(0.2);
  });

  test('squeal is layered by slip and speed, and pitched per car', () => {
    const mild = surfaceMix(on('road', 0.45), 'sports', 'dragon'), hard = surfaceMix(on('road', 0.95), 'sports', 'dragon');
    expect(mild.tone).toBe(0);
    expect(mild.squeal).toBeGreaterThan(0.2);
    expect(hard.tone).toBeGreaterThan(0.8);
    expect(surfaceMix(on('road', 0.95, { speed: 3 }), 'sports', 'dragon').tone).toBe(0);
    const pitches = new Set(CAR_IDS.map((c) => Math.round(surfaceMix(on('road', 0.95), c, 'dragon').toneHz)));
    expect(pitches.size).toBe(CAR_IDS.length);
  });

  test('only the monster truck hums and thumps; nothing touches the ground in the air', () => {
    expect(surfaceMix(on('road', 0, { speed: 8 }), 'monster', 'arena').hum).toBeGreaterThan(0.5);
    expect(surfaceMix(on('road', 0, { speed: 8 }), 'monster', 'arena').thump).toBeGreaterThan(0.2);
    expect(surfaceMix(on('road', 0, { speed: 8 }), 'sports', 'arena').hum).toBe(0);
    const air = surfaceMix(on('dirt', 1, { airborne: true }), 'rally', 'mesa');
    for (const k of ['roar', 'squeal', 'gravel', 'pings', 'hum', 'tone'] as const) expect(air[k]).toBe(0);
  });

  test('garbage wheels give finite numbers', () => {
    const m = surfaceMix(car(0, 0, 0, { speed: NaN, wheels: [null, wheel(NaN, 'dirt'), wheel(0, 'kerb'), wheel(0)] as never }), 'nope' as never, 'nowhere' as never);
    for (const v of Object.values(m)) expect(Number.isFinite(v)).toBe(true);
  });

  test('landings scale with mass: the monster truck lands huge', () => {
    expect(massOf('monster')).toBe(4500);
    const small = landingVoice(8, CAR_TRAITS.formula.mass), big = landingVoice(8, CAR_TRAITS.monster.mass);
    expect(big.level).toBeGreaterThan(small.level * 1.3);
    expect(big.rate).toBeLessThan(small.rate * 0.75);
    expect(big.boom).toBeGreaterThan(0.6);
    expect(small.boom).toBeLessThan(0.05);
    expect(Number.isFinite(landingVoice(NaN, NaN).level)).toBe(true);
  });

  test('air rush builds while airborne', () => {
    expect(airRush(false, 1, 40).gain).toBe(0);
    expect(airRush(true, 1, 40).gain).toBeGreaterThan(airRush(true, 0.15, 40).gain);
  });
});

describe('places', () => {
  test('every map has a music order of real tracks and a sane echo', () => {
    const ids = new Set(RACE_TRACKS.map((t) => t.id));
    for (const m of MAP_IDS) {
      const a = MAP_AUDIO[m];
      expect(a.music.length).toBeGreaterThan(0);
      for (const id of a.music) expect(ids.has(id)).toBe(true);
      expect(a.echo.left).toBeGreaterThan(0.02); expect(a.echo.right).toBeLessThan(1);
      expect(a.echo.feedback).toBeLessThan(0.6);
    }
    expect(MAP_AUDIO.arena.ir).toBe('hall');
    expect(MAP_AUDIO.arena.crowdReacts && MAP_AUDIO.ring.crowdReacts).toBe(true);
    expect(MAP_AUDIO.docks.layers.rain).toBeGreaterThan(0);
    expect(mapAudio('bogus')).toBe(MAP_AUDIO.dragon);
  });

  test('crowd kicks are bounded', () => {
    expect(crowdKick('smash', 1)).toBeGreaterThan(0);
    expect(crowdKick('jump', 100)).toBeLessThanOrEqual(1);
    expect(crowdKick('jump', NaN)).toBe(0);
    expect(crowdKick('finish', 1)).toBe(1);
  });

  test('voice loops sit between idle and redline on whole hundreds, and are in the manifest', () => {
    for (const v of VOICE_LIST) {
      const car = CARS[voiceCar(v)];
      expect(car.voice).toBe(v);
      for (const b of voiceBands(v)) {
        expect(b.rpm % 100).toBe(0);
        expect(b.rpm).toBeGreaterThan(car.idleRpm);
        expect(b.rpm).toBeLessThan(car.redlineRpm);
        expect(SFX_ASSETS.some((a) => a.id === b.id && a.group === 'voice')).toBe(true);
      }
    }
  });

  test('the safety clip is linear in the normal range and never exceeds 1', () => {
    const c = safetyCurve(2049);
    expect(c[1024]).toBe(0);
    expect(c[1024 + 256]).toBeCloseTo(0.5, 2);
    expect(Math.max(...c)).toBeLessThanOrEqual(1);
    expect(Math.min(...c)).toBeGreaterThanOrEqual(-1);
  });
});

describe('wind, music, events', () => {
  test('wind rises with speed', () => {
    expect(windMix(80).gain).toBeGreaterThan(windMix(20).gain);
    expect(windMix(NaN).gain).toBeGreaterThan(0);
  });

  test('wind drops and dulls in a tow, and buffets in dirty air', () => {
    const open = windMix(70), tow = windMix(70, 1);
    expect(tow.gain).toBeLessThan(open.gain * 0.6); expect(tow.cutoff).toBeLessThan(open.cutoff);
    expect(windMix(70, 0, 1, 1).gain).toBeGreaterThan(open.gain); expect(windMix(70, 0, 1, -1).gain).toBeLessThan(open.gain);
    expect(windMix(70, 0, 0, 1)).toEqual(open); expect(Number.isFinite(windMix(70, NaN, NaN, NaN).gain)).toBe(true);
  });

  test('music ducks subtly under a loud engine, only while racing', () => {
    expect(musicDuck(1, 1, true)).toBeCloseTo(0.6);
    expect(musicDuck(1, 1, false)).toBe(1);
    expect(musicDuck(0, 1, true)).toBe(1);
    expect(musicDuck(1, 0.2, true)).toBe(1);
  });
  test('impact intensity is monotonic and bounded', () => {
    expect(impactIntensity(0)).toBe(0);
    expect(impactIntensity(5)).toBeLessThan(impactIntensity(20));
    expect(impactIntensity(1e6)).toBe(1);
    expect(impactIntensity(NaN)).toBe(0);
    expect(landIntensity(10)).toBe(1);
    expect(landIntensity(2)).toBeGreaterThan(0.3);
  });

  test('variants avoid immediate repeats', () => {
    for (let i = 0; i < 20; i++) expect(pickVariant(3, 1, i / 20)).not.toBe(1);
    expect(pickVariant(1, 0, 0.5)).toBe(0);
  });

  test('crowd near the start line only', () => {
    expect(crowdAmount(100)).toBe(1);
    expect(crowdAmount(3300)).toBe(1);
    expect(crowdAmount(1600)).toBe(0);
    expect(crowdAmount(NaN)).toBe(0);
  });
});
