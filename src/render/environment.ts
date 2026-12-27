import { Color, type Texture, Vector3, Vector4 } from 'three';
import { type Conditions, NATIVE } from '../core/conditions.ts';
import type { MapId } from '../core/modes.ts';
import { buildMood } from './moods.ts';

/** The light and air on screen. Everything that is lit or hazed reads the live values below. */
const DEG = Math.PI / 180;
export type Rgb = readonly [number, number, number];
export interface PhotoSky { readonly file: string; readonly sunU: number; readonly sunElevation: number; readonly gain: number; readonly cool: Rgb; readonly warm: Rgb; readonly band: number; /** Colour strength, 1 as photographed. */ readonly vivid?: number; /** Below 1 lifts the dark undersides of clouds. */ readonly lift?: number; /** 0..1: how much the sky around the sun is held back so it does not burn out. */ readonly softer?: number }
/** Night and cloud: colours at the horizon and overhead, cloud in light and shade, how much of the sky it covers. */
export interface DrawnSky { readonly kind: 'drawn'; readonly low: Rgb; readonly high: Rgb; readonly cloud: Rgb; readonly shade: Rgb; readonly cover: number; readonly stars: number; readonly moon: number; /** Haze reaches up to this elevation, radians. */ readonly rise: number; readonly band: number }

export interface Mood {
  /** Compass angle of the main light in degrees: 0 is north (-z), negative is towards the west. */
  readonly azimuth: number; readonly elevation: number;
  readonly sun: Rgb; readonly sunPower: number;
  /** Image based light from the sky. */
  readonly skyLight: number;
  readonly haze: Rgb; readonly hazeSun: Rgb; readonly hazeDensity: number;
  /** Haze thins out with height, scale in metres. */
  readonly hazeHeight: number;
  /** A photographed sky and where the sun sits in it, or a drawn one. */
  readonly sky: PhotoSky | DrawnSky | 'city' | 'dome';
  readonly exposure: number;
  readonly rays: boolean;
  /** 0 day to 1 night: lamps on, headlights matter. */
  readonly night: number;
  /** 0 dry to 1 soaked. */
  readonly wet: number;
  /** Colour of smoke and dust in shade and in light. */
  readonly smokeShade: Rgb; readonly smokeLight: Rgb;
  /** Falling rain, falling and lying snow, and fog, 0..1. Left out means none. */
  readonly rain?: number; readonly snow?: number; readonly fog?: number;
  /** Lamps lit after dark, 0..1. Left out means the place is lit the way it was built. */
  readonly lamps?: number;
  /** Brightness of lit windows, lanterns and signs. Left out means 1. */
  readonly glow?: number;
}

/** Each place as it was designed, in its own time and weather. */
export const MOODS: Readonly<Record<MapId, Mood>> = {
  dragon: {
    azimuth: -58, elevation: 11.5, sun: [1.0, 0.66, 0.36], sunPower: 8.2, skyLight: 1, haze: [0.40, 0.45, 0.60], hazeSun: [1.75, 0.92, 0.42], hazeDensity: 0.00021, hazeHeight: 420,
    sky: { file: 'sky_kloppenheim_06.webp', sunU: 0.6118, sunElevation: 0.0813, gain: 1.15, cool: [1.02, 0.92, 0.98], warm: [1.42, 1.0, 0.66], band: 0.75 },
    exposure: 0.95, rays: true, night: 0, wet: 0, smokeShade: [0.46, 0.50, 0.62], smokeLight: [1.0, 0.66, 0.38],
  },
  docks: {
    azimuth: 38, elevation: 52, sun: [0.62, 0.76, 1.0], sunPower: 0.95, skyLight: 1, haze: [0.045, 0.060, 0.105], hazeSun: [0.10, 0.12, 0.17], hazeDensity: 0.0011, hazeHeight: 90,
    sky: 'city', exposure: 0.86, rays: false, night: 1, wet: 1, smokeShade: [0.16, 0.18, 0.27], smokeLight: [0.30, 0.27, 0.30],
  },
  ring: {
    azimuth: 128, elevation: 47, sun: [1.0, 0.93, 0.82], sunPower: 10.5, skyLight: 0.82, haze: [0.52, 0.68, 0.96], hazeSun: [1.15, 1.10, 1.0], hazeDensity: 0.00016, hazeHeight: 500,
    sky: { file: 'sky_sunflowers.webp', sunU: 0.6003, sunElevation: 0.7518, gain: 1.12, cool: [0.94, 1.0, 1.08], warm: [1.05, 1.02, 0.98], band: 0.5, vivid: 1.5, lift: 0.72 },
    exposure: 0.86, rays: false, night: 0, wet: 0, smokeShade: [0.62, 0.68, 0.80], smokeLight: [0.95, 0.90, 0.82],
  },
  mesa: {
    azimuth: -112, elevation: 21, sun: [1.0, 0.76, 0.50], sunPower: 8.0, skyLight: 1, haze: [0.46, 0.54, 0.68], hazeSun: [1.06, 0.60, 0.31], hazeDensity: 0.00026, hazeHeight: 300,
    sky: { file: 'sky_wasteland_clouds.webp', sunU: 0.5996, sunElevation: 0.1351, gain: 0.84, cool: [0.90, 0.95, 1.06], warm: [1.30, 0.94, 0.72], band: 0.5, vivid: 1.45, lift: 1, softer: 0.9 },
    exposure: 0.88, rays: true, night: 0, wet: 0, smokeShade: [0.62, 0.52, 0.50], smokeLight: [1.0, 0.74, 0.50],
  },
  arena: {
    azimuth: 24, elevation: 58, sun: [1.0, 0.95, 0.88], sunPower: 8.5, skyLight: 1, haze: [0.16, 0.13, 0.16], hazeSun: [0.34, 0.29, 0.28], hazeDensity: 0.0011, hazeHeight: 60,
    sky: 'dome', exposure: 0.76, rays: false, night: 0.8, wet: 0, smokeShade: [0.34, 0.27, 0.26], smokeLight: [0.72, 0.62, 0.54],
  },
  strip: {
    azimuth: 34, elevation: 31, sun: [0.62, 0.76, 1.0], sunPower: 0.9, skyLight: 1, haze: [0.050, 0.052, 0.074], hazeSun: [0.15, 0.17, 0.22], hazeDensity: 0.00085, hazeHeight: 70,
    sky: { kind: 'drawn', low: [0.085, 0.064, 0.078], high: [0.007, 0.012, 0.034], cloud: [0.085, 0.080, 0.108], shade: [0.018, 0.021, 0.040], cover: 0.36, stars: 0.9, moon: 1, rise: 0.34, band: 0.80 },
    exposure: 0.88, rays: false, night: 1, wet: 0, smokeShade: [0.24, 0.26, 0.33], smokeLight: [0.52, 0.51, 0.53],
  },
};

/** Live values. Objects keep their identity so uniforms can point at them. */
export const SUN_DIRECTION = new Vector3(0, 1, 0);
export const SUN_COLOUR = new Color();
export let mood: Mood = MOODS.dragon;
/** The place the mood belongs to. */
export let moodPlace: MapId = 'dragon';
export const MOOD_UNIFORMS = {
  uSunDir: { value: SUN_DIRECTION }, uHazeColour: { value: new Color() }, uHazeSun: { value: new Color() }, uHazeHeight: { value: 420 }, /** How much sooner blue light is lost than red: 1 in clear air, 0 in fog. */ uHazeSplit: { value: 1 },
  uHazeDensity: { value: 0.0002 }, uSmokeShade: { value: new Color() }, uSmokeLight: { value: new Color() },
  /** Seconds, for falling rain and drifting cloud. */
  uClock: { value: 0 },
  /** Lightning: where in the sky, and how bright now. */
  uFlash: { value: new Vector4(0, 1, 0, 0) },
  /** Heights seen from straight above, and where that picture lies: whatever is under something stays dry. */
  uCover: { value: null as Texture | null }, uCoverAt: { value: new Vector4(0, 0, 0, 0) },
  /** Lamplight from above, for plants. */
  uLampMap: { value: null as Texture | null }, uLampAt: { value: new Vector4(0, 0, 0, 0) },
};
/** The conditions on screen, and lines put in front of every lit shader because of them. */
export let conditions: Conditions = NATIVE.dragon;
export let weatherDefines = '';
/** The part of them that belongs to the place, for materials that take no snow or rain. */
export let placeDefines = '';

export const isNative = (map: MapId, c: Conditions): boolean => c.time === NATIVE[map].time && c.weather === NATIVE[map].weather;
export const moodFor = (map: MapId, c: Conditions): Mood => (isNative(map, c) ? MOODS[map] : buildMood(map, c, MOODS[map]));

export function setMood(map: MapId, look: Conditions = NATIVE[map]): Mood {
  moodPlace = map; mood = moodFor(map, look); conditions = { time: look.time, weather: look.weather };
  placeDefines = map === 'dragon' ? '#define DRAGON\n' : '';
  weatherDefines = placeDefines + (isNative(map, look) ? '' : mood.snow ? '#define SNOWY\n' : mood.rain ? '#define SOAKED\n' : '');
  const a = mood.azimuth * DEG, e = mood.elevation * DEG, u = MOOD_UNIFORMS;
  SUN_DIRECTION.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
  SUN_COLOUR.setRGB(...mood.sun); u.uHazeColour.value.setRGB(...mood.haze); u.uHazeSun.value.setRGB(...mood.hazeSun); u.uHazeHeight.value = mood.hazeHeight; u.uHazeDensity.value = mood.hazeDensity; u.uHazeSplit.value = mood.fog || mood.snow || mood.rain || mood.night > 0.7 ? 0 : 1;
  u.uSmokeShade.value.setRGB(...mood.smokeShade); u.uSmokeLight.value.setRGB(...mood.smokeLight);
  return mood;
}
setMood('dragon');

export const FAR_PLANE = 16000;
export const NEAR_PLANE = 0.35;

/** Layer drawn into reflections: the live one on the player's paint and the wet road. Lights must be on it too. */
export const REFLECTED_LAYER = 1;
/** Layer drawn into the wet road's mirror: scenery and cars, never the ground itself. */
export const MIRRORED_LAYER = 2;
