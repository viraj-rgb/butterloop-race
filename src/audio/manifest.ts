/**
 * Every shipped audio file, with what the runtime needs to know about it.
 * Files live in public/assets/audio/ and are produced by tools/audio-build.mts.
 *
 * Gapless loops: mp3 decoders add a different amount of priming silence in
 * each browser, so loop files are baked as a periodic signal with LOOP_PAD
 * seconds of wrapped material before and after one period. The runtime loops
 * from LOOP_PAD to LOOP_PAD + loop, which is seamless whatever the decoder delay.
 */
export const LOOP_PAD = 0.1;

import type { CarId, EngineVoiceId } from '../core/cars.ts';
import { CAR_IDS, CARS } from '../core/cars.ts';
import type { MapId } from '../core/modes.ts';

export type AssetGroup = 'race' | 'voice' | 'fallback' | 'music' | 'world';

export interface AudioAsset {
  readonly id: string;
  readonly file: string;
  readonly group: AssetGroup;
  readonly channels: 1 | 2;
  /** Loop period in seconds; absent for one-shots. */
  readonly loop?: number;
  /** World files: fetched only for these places. Weather sounds have none, they go where the weather does. */
  readonly maps?: readonly MapId[];
}

export interface EngineBand {
  readonly id: string;
  readonly rpm: number;
  /** 1 = full load (on throttle), 0 = overrun. */
  readonly load: 0 | 1;
}

/** Engine loops are 2.4 s: a whole number of cycles at any multiple of 50 rpm, and long enough that the repeat is not heard. */
export const ENGINE_LOOP = 2.4;

export const PLAYER_BANDS: readonly EngineBand[] = [
  { id: 'eng_on_1500', rpm: 1500, load: 1 },
  { id: 'eng_on_3000', rpm: 3000, load: 1 },
  { id: 'eng_on_4500', rpm: 4500, load: 1 },
  { id: 'eng_on_6000', rpm: 6000, load: 1 },
  { id: 'eng_on_7500', rpm: 7500, load: 1 },
  { id: 'eng_off_1500', rpm: 1500, load: 0 },
  { id: 'eng_off_4000', rpm: 4000, load: 0 },
  { id: 'eng_off_7000', rpm: 7000, load: 0 },
];

/** Where each voice's small loop set sits between its car's idle and redline (rounded to 100 rpm). */
const VOICE_POINTS: ReadonlyArray<{ at: number; load: 0 | 1 }> = [{ at: 0.12, load: 1 }, { at: 0.48, load: 1 }, { at: 0.86, load: 1 }, { at: 0.55, load: 0 }];

const VOICE_CAR = Object.fromEntries(CAR_IDS.map((id) => [CARS[id].voice, id])) as Readonly<Record<EngineVoiceId, CarId>>;

/**
 * Per-voice loops for rivals (and for the player when AudioWorklet is
 * missing), rendered by tools/audio-build.mts with the same EngineCore.
 * Only the voices of the cars in a race are fetched.
 */
export function voiceBands(voice: EngineVoiceId): EngineBand[] {
  const car = CARS[VOICE_CAR[voice]];
  const span = car.redlineRpm - car.idleRpm;
  return VOICE_POINTS.map((p, i) => ({ id: `eng_${voice}_${i}`, rpm: Math.round((car.idleRpm + p.at * span) / 100) * 100, load: p.load }));
}

export const VOICE_LIST: readonly EngineVoiceId[] = CAR_IDS.map((id) => CARS[id].voice);

/** The car whose idle and redline a voice's loops were baked with. */
export const voiceCar = (voice: EngineVoiceId): keyof typeof CARS => VOICE_CAR[voice];

export interface MusicTrack {
  readonly id: string;
  readonly file: string;
  readonly loop: number;
  readonly title: string;
}

export const MENU_TRACK: MusicTrack = { id: 'music_menu', file: 'music_menu.mp3', loop: 59.077, title: 'A Chill Fever (Loopable)' };

export const RACE_TRACKS: readonly MusicTrack[] = [
  { id: 'music_race_1', file: 'music_race_1.mp3', loop: 96, title: 'Pure Raceway' },
  { id: 'music_race_2', file: 'music_race_2.mp3', loop: 128, title: 'Darkness Road (remake)' },
  { id: 'music_race_3', file: 'music_race_3.mp3', loop: 99.31034, title: 'Neon Sign Circuit' },
];

/**
 * Made by tools/audio-build.mts --world from src/audio/synth-world.ts and
 * synth-events.ts (synthesised, no recordings). Too slow to make at load time
 * on a slow laptop, and decoding a file happens off the main thread.
 */
export const WORLD_ASSETS: readonly AudioAsset[] = [
  { id: 'amb_rain', file: 'amb_rain.mp3', group: 'world', channels: 2, loop: 8, maps: ['docks'] },
  { id: 'amb_harbour', file: 'amb_harbour.mp3', group: 'world', channels: 1, loop: 6, maps: ['docks'] },
  { id: 'shipHorn', file: 'ship_horn.mp3', group: 'world', channels: 1, maps: ['docks'] },
  { id: 'amb_pa', file: 'amb_pa.mp3', group: 'world', channels: 1, loop: 10, maps: ['ring', 'arena', 'strip'] },
  { id: 'amb_breeze', file: 'amb_breeze.mp3', group: 'world', channels: 2, loop: 8, maps: ['ring'] },
  { id: 'amb_desertWind', file: 'amb_desert_wind.mp3', group: 'world', channels: 2, loop: 10, maps: ['mesa'] },
  { id: 'amb_insects', file: 'amb_insects.mp3', group: 'world', channels: 2, loop: 6, maps: ['mesa'] },
  { id: 'amb_rainCar', file: 'amb_rain_car.mp3', group: 'world', channels: 2, loop: 6 },
  { id: 'thunder_1', file: 'thunder_1.mp3', group: 'world', channels: 2 },
  { id: 'thunder_2', file: 'thunder_2.mp3', group: 'world', channels: 2 },
  { id: 'stadiumHorn', file: 'stadium_horn.mp3', group: 'world', channels: 1, maps: ['arena'] },
  { id: 'hall', file: 'ir_hall.mp3', group: 'world', channels: 2, maps: ['arena'] },
  { id: 'smash_crunch', file: 'smash_1.mp3', group: 'world', channels: 1, maps: ['arena'] },
  { id: 'smash_glass', file: 'smash_2.mp3', group: 'world', channels: 1, maps: ['arena'] },
  { id: 'smash_burst', file: 'smash_3.mp3', group: 'world', channels: 1, maps: ['arena'] },
  // The living dragon, from tools/dragon-voice.mts.
  { id: 'dragon_roar1', file: 'dragon_roar_1.mp3', group: 'world', channels: 2, maps: ['dragon'] },
  { id: 'dragon_roar2', file: 'dragon_roar_2.mp3', group: 'world', channels: 2, maps: ['dragon'] },
  { id: 'dragon_roar3', file: 'dragon_roar_3.mp3', group: 'world', channels: 2, maps: ['dragon'] },
  { id: 'dragon_growl1', file: 'dragon_growl_1.mp3', group: 'world', channels: 2, maps: ['dragon'] },
  { id: 'dragon_growl2', file: 'dragon_growl_2.mp3', group: 'world', channels: 2, maps: ['dragon'] },
  { id: 'dragon_wing1', file: 'dragon_wing_1.mp3', group: 'world', channels: 2, maps: ['dragon'] },
  { id: 'dragon_wing2', file: 'dragon_wing_2.mp3', group: 'world', channels: 2, maps: ['dragon'] },
  { id: 'dragon_breath', file: 'dragon_breath.mp3', group: 'world', channels: 1, loop: 5, maps: ['dragon'] },
  { id: 'dragon_fire', file: 'dragon_fire.mp3', group: 'world', channels: 2, loop: 4, maps: ['dragon'] },
  { id: 'dragon_ignite', file: 'dragon_ignite.mp3', group: 'world', channels: 2, maps: ['dragon'] },
];

const engineAssets = (bands: readonly EngineBand[], group: AssetGroup): AudioAsset[] =>
  bands.map((b) => ({ id: b.id, file: `${b.id}.mp3`, group, channels: 1 as const, loop: ENGINE_LOOP }));

export const SFX_ASSETS: readonly AudioAsset[] = [
  { id: 'tyre_squeal', file: 'tyre_squeal.mp3', group: 'race', channels: 1, loop: 2 },
  { id: 'tyre_scrub', file: 'tyre_scrub.mp3', group: 'race', channels: 1, loop: 3 },
  { id: 'gravel', file: 'gravel.mp3', group: 'race', channels: 1, loop: 3 },
  { id: 'scrape', file: 'scrape.mp3', group: 'race', channels: 1, loop: 3 },
  { id: 'impact_1', file: 'impact_1.mp3', group: 'race', channels: 1 },
  { id: 'impact_2', file: 'impact_2.mp3', group: 'race', channels: 1 },
  { id: 'impact_3', file: 'impact_3.mp3', group: 'race', channels: 1 },
  { id: 'amb_crowd', file: 'amb_crowd.mp3', group: 'race', channels: 2, loop: 12 },
  { id: 'amb_birds', file: 'amb_birds.mp3', group: 'race', channels: 2, loop: 12 },
  { id: 'amb_water', file: 'amb_water.mp3', group: 'race', channels: 2, loop: 10 },
  ...engineAssets(PLAYER_BANDS, 'fallback'),
  ...VOICE_LIST.flatMap((v) => engineAssets(voiceBands(v), 'voice')),
  ...WORLD_ASSETS,
];

export const IMPACT_IDS = ['impact_1', 'impact_2', 'impact_3'] as const;

/** Every file the build produces, for the checker. */
export function allFiles(): Array<{ file: string; loop?: number; channels: 1 | 2; music: boolean }> {
  return [
    ...SFX_ASSETS.map((a) => ({ file: a.file, ...(a.loop !== undefined ? { loop: a.loop } : {}), channels: a.channels, music: false })),
    ...[MENU_TRACK, ...RACE_TRACKS].map((t) => ({ file: t.file, loop: t.loop, channels: 2 as const, music: true })),
  ];
}
