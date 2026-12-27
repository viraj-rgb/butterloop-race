import { describe, expect, it } from 'vitest';
import { fitConditions, gripFactor, NATIVE, WEATHER_IDS } from '../src/core/conditions.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MAP_IDS } from '../src/core/modes.ts';
import { bestKey, defaultSave, recordLap, sanitizeSave } from '../src/core/save.ts';
import { Track } from '../src/core/track.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';

describe('conditions', () => {
  it('leaves every place exactly as tuned in its own weather', () => {
    for (const map of MAP_IDS) expect(gripFactor(map, TRACK_DEFS[map].surface, NATIVE[map].weather)).toBe(1);
  });
  it('makes rain slippery and snow worse, but fog only hides the road', () => {
    const g = (w: (typeof WEATHER_IDS)[number]) => gripFactor('dragon', 'road', w);
    expect(g('rain')).toBeLessThan(1); expect(g('snow')).toBeLessThan(g('rain')); expect(g('fog')).toBe(1);
    expect(gripFactor('docks', 'road', 'clear')).toBeGreaterThan(1);
  });
  it('never changes the sky indoors and repairs unknown values', () => {
    expect(fitConditions('arena', 'day', 'snow')).toEqual(NATIVE.arena); expect(fitConditions('ring', 'noon', 7)).toEqual(NATIVE.ring);
  });
  it('sets the grip of a course for each race and puts it back', () => {
    const track = new Track(TRACK_DEFS.dragon), sim = new Simulation(track, 1), dry = track.grip;
    sim.setup({ ...DEFAULT_CONFIG, map: 'dragon', weather: 'snow' }); expect(track.grip).toBeLessThan(dry * 0.8); expect(sim.state.config.weather).toBe('snow');
    const slow = Math.max(...sim.racingLine().speed);
    sim.setup({ ...DEFAULT_CONFIG, map: 'dragon' }); expect(track.grip).toBe(dry); expect(Math.max(...sim.racingLine().speed)).toBeGreaterThanOrEqual(slow);
  });
  it('keeps records apart per surface and reads them back', () => {
    expect(bestKey('trial', 'ring', 'sports', 'fog')).toBe(bestKey('trial', 'ring', 'sports'));
    const s = recordLap(defaultSave(), 'trial', 'ring', 'sports', 120, 'snow');
    expect(s.best[bestKey('trial', 'ring', 'sports')]).toBeUndefined(); expect(sanitizeSave(s).best[bestKey('trial', 'ring', 'sports', 'snow')]!.lap).toBe(120);
  });
});
