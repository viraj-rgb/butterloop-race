import type { MapId } from './modes.ts';

/** Time of day and weather. What they look like lives in src/render, how they grip lives here. */

export type TimeId = 'dawn' | 'day' | 'sunset' | 'night';
export type WeatherId = 'clear' | 'rain' | 'fog' | 'snow';
/** What the tyres notice. Fog hides the road but does not make it slippery. */
export type SurfaceClass = 'dry' | 'wet' | 'snow';

export interface Conditions { readonly time: TimeId; readonly weather: WeatherId }

export const TIME_IDS: readonly TimeId[] = ['dawn', 'day', 'sunset', 'night'];
export const WEATHER_IDS: readonly WeatherId[] = ['clear', 'rain', 'fog', 'snow'];

/** How each place was designed and tuned: its default, and the reference for its grip. */
export const NATIVE: Readonly<Record<MapId, Conditions>> = {
  dragon: { time: 'sunset', weather: 'clear' }, docks: { time: 'night', weather: 'rain' }, ring: { time: 'day', weather: 'clear' },
  mesa: { time: 'sunset', weather: 'clear' }, arena: { time: 'night', weather: 'clear' }, strip: { time: 'night', weather: 'clear' },
};
/** Places under a roof: the sky never changes. */
const INDOOR: ReadonlySet<MapId> = new Set<MapId>(['arena']);
export const isIndoor = (map: MapId): boolean => INDOOR.has(map);

const CLASS: Readonly<Record<WeatherId, SurfaceClass>> = { clear: 'dry', fog: 'dry', rain: 'wet', snow: 'snow' };
export const surfaceClass = (weather: WeatherId): SurfaceClass => CLASS[weather];

/** Share of dry grip that is left. Loose ground changes less than asphalt. */
const PAVED: Readonly<Record<SurfaceClass, number>> = { dry: 1, wet: 0.88, snow: 0.7 };
const LOOSE: Readonly<Record<SurfaceClass, number>> = { dry: 1, wet: 0.92, snow: 0.82 };

/** Multiplies a course's own grip. 1 in the conditions the course was tuned for. */
export function gripFactor(map: MapId, surface: 'road' | 'dirt', weather: WeatherId): number {
  const table = surface === 'dirt' ? LOOSE : PAVED;
  return table[surfaceClass(weather)] / table[surfaceClass(NATIVE[map].weather)];
}

/** The nearest conditions a place allows; anything unknown becomes the place's own. */
export function fitConditions(map: MapId, time?: unknown, weather?: unknown): { time: TimeId; weather: WeatherId } {
  const native = NATIVE[map];
  if (isIndoor(map)) return { ...native };
  return {
    time: TIME_IDS.includes(time as TimeId) ? time as TimeId : native.time,
    weather: WEATHER_IDS.includes(weather as WeatherId) ? weather as WeatherId : native.weather,
  };
}
