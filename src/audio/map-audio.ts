/**
 * What each place sounds like: music order, reverb, echo, crowd and the
 * ambience layers. Pure data, read by GameAudio and the world sounds.
 */
import type { MapId } from '../core/modes.ts';

export type AmbLayer = 'birds' | 'water' | 'rain' | 'harbour' | 'pa' | 'breeze' | 'desertWind' | 'insects' | 'rainCar' | 'hush';

export interface EchoSpec {
  /** Left and right delay (s): slap between walls, or a far canyon face. */
  readonly left: number; readonly right: number;
  readonly feedback: number; readonly cutoff: number;
  /** Send level at env.echo = 1. */
  readonly level: number;
}

export interface MapAudio {
  /** Race tracks in the order they play, one more each race. */
  readonly music: readonly string[];
  readonly ir: 'tunnel' | 'hall';
  /** Reverb send that is always there (the arena roof). */
  readonly indoor: number;
  readonly echo: EchoSpec;
  /** Crowd floor without env.crowd, how loud a full crowd is, and its distance low-pass. */
  readonly crowdBase: number; readonly crowdLevel: number; readonly crowdCut: number;
  /** Reacts to smashes, jumps and close finishes. */
  readonly crowdReacts: boolean;
  /** Ambience layers and their levels (linear gain at full effects volume). */
  readonly layers: Readonly<Partial<Record<AmbLayer, number>>>;
  /** Occasional horn: a ship across the harbour or the stadium air horn. */
  readonly horn: 'ship' | 'stadium' | null;
  /** Seconds between random horns (min, max). */
  readonly hornEvery: readonly [number, number];
}

export const MAP_AUDIO: Readonly<Record<MapId, MapAudio>> = {
  dragon: {
    music: ['music_race_1', 'music_race_3', 'music_race_2'], ir: 'tunnel', indoor: 0,
    echo: { left: 0.085, right: 0.11, feedback: 0.22, cutoff: 2600, level: 0.3 },
    crowdBase: 0, crowdLevel: 0.3, crowdCut: 6000, crowdReacts: false,
    layers: { birds: 0.16, water: 0.24 }, horn: null, hornEvery: [0, 0],
  },
  docks: {
    music: ['music_race_3', 'music_race_2', 'music_race_1'], ir: 'tunnel', indoor: 0,
    echo: { left: 0.045, right: 0.062, feedback: 0.3, cutoff: 3600, level: 0.45 },
    crowdBase: 0.12, crowdLevel: 0.22, crowdCut: 1800, crowdReacts: false,
    layers: { rain: 0.2, harbour: 0.1, water: 0.16 }, horn: 'ship', hornEvery: [28, 60],
  },
  ring: {
    music: ['music_race_1', 'music_race_2', 'music_race_3'], ir: 'tunnel', indoor: 0,
    echo: { left: 0.13, right: 0.165, feedback: 0.15, cutoff: 2400, level: 0.28 },
    crowdBase: 0.08, crowdLevel: 0.42, crowdCut: 7000, crowdReacts: true,
    layers: { breeze: 0.09, pa: 0.07 }, horn: null, hornEvery: [0, 0],
  },
  mesa: {
    music: ['music_race_2', 'music_race_1', 'music_race_3'], ir: 'tunnel', indoor: 0,
    echo: { left: 0.33, right: 0.42, feedback: 0.32, cutoff: 1800, level: 0.42 },
    crowdBase: 0, crowdLevel: 0.25, crowdCut: 3000, crowdReacts: true,
    layers: { desertWind: 0.2, insects: 0.06 }, horn: null, hornEvery: [0, 0],
  },
  arena: {
    music: ['music_race_2', 'music_race_3', 'music_race_1'], ir: 'hall', indoor: 0.5,
    echo: { left: 0.075, right: 0.098, feedback: 0.28, cutoff: 2800, level: 0.22 },
    crowdBase: 0.7, crowdLevel: 0.36, crowdCut: 9000, crowdReacts: true,
    layers: { pa: 0.06 }, horn: 'stadium', hornEvery: [35, 70],
  },
  strip: {
    music: ['music_race_3', 'music_race_1', 'music_race_2'], ir: 'tunnel', indoor: 0,
    echo: { left: 0.09, right: 0.12, feedback: 0.2, cutoff: 2600, level: 0.3 },
    crowdBase: 0.2, crowdLevel: 0.42, crowdCut: 6500, crowdReacts: true,
    layers: { breeze: 0.06, pa: 0.09, insects: 0.03 }, horn: null, hornEvery: [0, 0],
  },
};

/** Map ids we know; anything else is treated as the mountain. */
export function mapAudio(map: unknown): MapAudio {
  return typeof map === 'string' && map in MAP_AUDIO ? MAP_AUDIO[map as MapId] : MAP_AUDIO.dragon;
}

/** Crowd swell added by an event, 0..1. Close finishes, smashes and big jumps. */
export function crowdKick(kind: 'smash' | 'jump' | 'finish', size: number): number {
  const s = Number.isFinite(size) ? Math.max(0, size) : 0;
  if (kind === 'smash') return 0.6;
  if (kind === 'jump') return Math.min(0.9, s / 30);
  return Math.min(1, s);
}
