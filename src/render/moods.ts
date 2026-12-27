import { type Conditions, isIndoor, type TimeId, type WeatherId } from '../core/conditions.ts';
import type { MapId } from '../core/modes.ts';
import type { DrawnSky, Mood, PhotoSky, Rgb } from './environment.ts';

/**
 * Light and air for every time of day and weather that a place was not designed around.
 * A clear mood per time of day comes from the tables; weather is then laid over it.
 */

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scale = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];

const KLOPPENHEIM = { file: 'sky_kloppenheim_06.webp', sunU: 0.6118, sunElevation: 0.0813 }, SUNFLOWERS = { file: 'sky_sunflowers.webp', sunU: 0.6003, sunElevation: 0.7518, vivid: 1.5, lift: 0.72 }, WASTELAND = { file: 'sky_wasteland_clouds.webp', sunU: 0.5996, sunElevation: 0.1351 };

/** Where the main light stands: over the lake, the harbour or the main straight, so each hour has its view. */
type Hours = Readonly<Record<TimeId, readonly [azimuth: number, elevation: number]>>;
const ANYWHERE: Hours = { dawn: [70, 10], day: [130, 46], sunset: [-70, 11], night: [-40, 38] };
const SUN: Partial<Record<MapId, Hours>> = {
  dragon: { dawn: [72, 9.5], day: [-138, 46], sunset: [-58, 11.5], night: [-38, 33] },
  docks: { dawn: [62, 10], day: [142, 46], sunset: [-74, 9.5], night: [38, 52] },
  ring: { dawn: [78, 9.5], day: [128, 47], sunset: [-78, 10.5], night: [118, 41] },
  mesa: { dawn: [58, 11], day: [-150, 54], sunset: [-112, 21], night: [-70, 36] },
};

type Base = Omit<Mood, 'azimuth' | 'elevation'>;

const NIGHT_SKY: DrawnSky = { kind: 'drawn', low: [0.052, 0.078, 0.145], high: [0.0055, 0.010, 0.029], cloud: [0.070, 0.088, 0.135], shade: [0.014, 0.020, 0.040], cover: 0.30, stars: 1, moon: 1, rise: 0.30, band: 0.85 };

const CLEAR: Readonly<Record<TimeId, Base>> = {
  dawn: {
    sun: [1.0, 0.60, 0.44], sunPower: 6.6, skyLight: 1, haze: [0.47, 0.43, 0.60], hazeSun: [1.62, 0.84, 0.60], hazeDensity: 0.00052, hazeHeight: 95,
    sky: { ...KLOPPENHEIM, gain: 0.92, cool: [0.96, 0.80, 1.06], warm: [1.52, 0.90, 0.80], band: 0.8 },
    exposure: 1.02, rays: true, night: 0.25, wet: 0, smokeShade: [0.46, 0.44, 0.60], smokeLight: [1.0, 0.64, 0.50], lamps: 0.35, glow: 1,
  },
  day: {
    sun: [1.0, 0.94, 0.84], sunPower: 10.5, skyLight: 0.82, haze: [0.50, 0.67, 0.96], hazeSun: [1.15, 1.10, 1.0], hazeDensity: 0.00017, hazeHeight: 460,
    sky: { ...SUNFLOWERS, gain: 1.12, cool: [0.92, 1.0, 1.10], warm: [1.05, 1.02, 0.98], band: 0.5 },
    exposure: 0.86, rays: false, night: 0, wet: 0, smokeShade: [0.62, 0.68, 0.80], smokeLight: [0.95, 0.90, 0.82], lamps: 0, glow: 0.35,
  },
  sunset: {
    sun: [1.0, 0.66, 0.36], sunPower: 8.0, skyLight: 1, haze: [0.41, 0.45, 0.60], hazeSun: [1.75, 0.92, 0.42], hazeDensity: 0.00022, hazeHeight: 420,
    sky: { ...KLOPPENHEIM, gain: 1.12, cool: [1.02, 0.92, 0.98], warm: [1.42, 1.0, 0.66], band: 0.75 },
    exposure: 0.95, rays: true, night: 0.15, wet: 0, smokeShade: [0.46, 0.50, 0.62], smokeLight: [1.0, 0.66, 0.38], lamps: 0.35, glow: 1,
  },
  night: {
    sun: [0.60, 0.75, 1.0], sunPower: 1.7, skyLight: 1, haze: [0.034, 0.050, 0.096], hazeSun: [0.12, 0.16, 0.24], hazeDensity: 0.00042, hazeHeight: 240,
    sky: NIGHT_SKY, exposure: 1.12, rays: false, night: 1, wet: 0, smokeShade: [0.11, 0.13, 0.20], smokeLight: [0.24, 0.26, 0.33], lamps: 1, glow: 0.85,
  },
};

/** What a place changes about a clear hour. */
const LOCAL: Partial<Record<MapId, Partial<Record<TimeId, Partial<Base>>>>> = {
  mesa: {
    dawn: { haze: [0.44, 0.45, 0.60], hazeSun: [1.66, 0.90, 0.62], hazeDensity: 0.00034, hazeHeight: 160, sky: { ...WASTELAND, gain: 0.86, cool: [1.02, 0.84, 1.02], warm: [1.42, 0.86, 0.74], band: 0.7 } },
    day: { sun: [1.0, 0.95, 0.86], sunPower: 10.5, haze: [0.48, 0.62, 0.84], hazeSun: [1.25, 1.12, 0.94], hazeDensity: 0.00024, exposure: 0.76, sky: { ...SUNFLOWERS, gain: 1.22, cool: [0.84, 0.98, 1.20], warm: [1.05, 1.02, 0.98], band: 0.9 }, smokeShade: [0.66, 0.60, 0.58], smokeLight: [1.0, 0.86, 0.70] },
    night: { haze: [0.040, 0.050, 0.092], sky: { ...NIGHT_SKY, cover: 0.10, stars: 1.35 } },
  },
  docks: {
    dawn: { hazeDensity: 0.0009, hazeHeight: 110 }, day: { hazeDensity: 0.00034, hazeHeight: 300, haze: [0.52, 0.62, 0.78] }, sunset: { hazeDensity: 0.0005, hazeHeight: 260 },
  },
};

interface Cloudy { low: Rgb; high: Rgb; cloud: Rgb; shade: Rgb; haze: Rgb; hazeSun: Rgb; sun: Rgb; power: number; exposure: number; smoke: Rgb; lamps: number }
/** The same hour under an unbroken cloud. */
const OVERCAST: Readonly<Record<TimeId, Cloudy>> = {
  dawn: { low: [0.50, 0.46, 0.52], high: [0.26, 0.27, 0.35], cloud: [0.60, 0.55, 0.62], shade: [0.20, 0.21, 0.28], haze: [0.38, 0.37, 0.44], hazeSun: [0.66, 0.54, 0.52], sun: [1.0, 0.82, 0.76], power: 0.9, exposure: 1.22, smoke: [0.46, 0.46, 0.53], lamps: 0.85 },
  day: { low: [0.70, 0.76, 0.84], high: [0.42, 0.48, 0.57], cloud: [0.92, 0.97, 1.04], shade: [0.30, 0.345, 0.42], haze: [0.54, 0.60, 0.67], hazeSun: [0.80, 0.82, 0.84], sun: [1.0, 0.97, 0.93], power: 1.25, exposure: 1.08, smoke: [0.66, 0.70, 0.76], lamps: 0.45 },
  sunset: { low: [0.60, 0.46, 0.38], high: [0.25, 0.27, 0.35], cloud: [0.70, 0.55, 0.47], shade: [0.20, 0.205, 0.26], haze: [0.42, 0.37, 0.38], hazeSun: [0.98, 0.62, 0.38], sun: [1.0, 0.72, 0.48], power: 1.3, exposure: 1.18, smoke: [0.50, 0.46, 0.46], lamps: 0.8 },
  night: { low: [0.060, 0.072, 0.105], high: [0.020, 0.026, 0.042], cloud: [0.085, 0.100, 0.140], shade: [0.018, 0.022, 0.036], haze: [0.040, 0.050, 0.078], hazeSun: [0.085, 0.10, 0.145], sun: [0.62, 0.76, 1.0], power: 0.72, exposure: 1.38, smoke: [0.15, 0.17, 0.23], lamps: 1 },
};

const cloudSky = (o: Cloudy, patch: Partial<DrawnSky> = {}): DrawnSky => ({ kind: 'drawn', low: o.low, high: o.high, cloud: o.cloud, shade: o.shade, cover: 1, stars: 0, moon: 0, rise: 0.22, band: 0.9, ...patch });

function withWeather(m: Base, time: TimeId, weather: WeatherId): Base {
  if (weather === 'clear') return m;
  const o = OVERCAST[time], night = Math.max(m.night, time === 'night' ? 1 : 0.35), common = { sun: o.sun, sunPower: o.power, rays: false, exposure: o.exposure, night, lamps: o.lamps, skyLight: time === 'night' ? 1.35 : 1, glow: Math.max(m.glow ?? 1, 0.8), smokeShade: scale(o.smoke, 0.8), smokeLight: scale(o.smoke, 0.75) };
  if (weather === 'rain') return { ...m, ...common, haze: o.haze, hazeSun: o.hazeSun, hazeDensity: 0.00145, hazeHeight: 260, sky: cloudSky(o), wet: 1, rain: 1 };
  if (weather === 'snow') {
    const white = time === 'night' ? 1.3 : 1.08;
    return { ...m, ...common, haze: scale(o.haze, white), hazeSun: scale(o.hazeSun, white), hazeDensity: 0.0021, hazeHeight: 300, exposure: o.exposure * (time === 'night' ? 0.92 : 0.80), sky: cloudSky(o, { low: scale(o.low, white), shade: mix(o.shade, o.cloud, 0.35), rise: 0.30 }), snow: 1, lamps: Math.max(0.42, o.lamps * 0.6) }; // white ground gives every lamp back twice
  }
  // Fog: one even veil, brighter towards the light, thinner up in the hills.
  const veil = scale(o.haze, time === 'night' ? 1.15 : 1.12);
  return { ...m, ...common, haze: veil, hazeSun: scale(o.hazeSun, 1.15), hazeDensity: 0.0145, hazeHeight: 120, sky: cloudSky(o, { low: veil, high: mix(veil, o.cloud, 0.35), cloud: mix(veil, o.cloud, 0.5), shade: veil, rise: 0.75, band: 1 }), fog: 1, smokeShade: scale(o.smoke, 0.66), smokeLight: scale(o.smoke, 0.46), lamps: Math.max(o.lamps, 0.7), night: Math.max(night, 0.5) };
}

/** Builds the mood for conditions a place does not come with. Indoor places never ask. */
export function buildMood(map: MapId, { time, weather }: Conditions, native: Mood): Mood {
  if (isIndoor(map)) return native;
  const clear: Base = { ...CLEAR[time], ...LOCAL[map]?.[time] }, [azimuth, elevation] = (SUN[map] ?? ANYWHERE)[time];
  const m = withWeather(clear, time, weather);
  // Red rock gives almost nothing back under a blue night: without this the canyon is a black hole.
  return { ...m, ...(map === 'mesa' && time === 'night' ? { skyLight: weather === 'clear' ? 1.9 : 2.6 } : {}), azimuth, elevation };
}

/** Photographed skies that some conditions need, so a test can check they exist. */
export const photoOf = (m: Mood): PhotoSky | null => (typeof m.sky === 'object' && 'file' in m.sky ? m.sky : null);
