import { type Conditions, gripFactor, isIndoor, NATIVE, type SurfaceClass, surfaceClass, TIME_IDS, type TimeId, WEATHER_IDS, type WeatherId } from '../core/conditions.ts';
import { MAPS, type MapId } from '../core/modes.ts';

/** What the interface says about time of day and weather. */

export const TIME_LABEL: Readonly<Record<TimeId, string>> = { dawn: 'Dawn', day: 'Day', sunset: 'Sunset', night: 'Night' };
export const WEATHER_LABEL: Readonly<Record<WeatherId, string>> = { clear: 'Clear', rain: 'Rain', fog: 'Fog', snow: 'Snow' };

const native = (map: MapId, c: Conditions): boolean => c.time === NATIVE[map].time && c.weather === NATIVE[map].weather;
const loose = (map: MapId): boolean => MAPS[map].surface === 'Dirt' || MAPS[map].surface === 'Clay';

export const offersConditions = (map: MapId): boolean => !isIndoor(map);
export const timeOptions = (): { value: TimeId; label: string }[] => TIME_IDS.map((value) => ({ value, label: TIME_LABEL[value] }));
/** The docks are built round a night just after rain: the road is wet and nothing falls. The label says so. */
export const weatherOptions = (map: MapId, time: TimeId): { value: WeatherId; label: string }[] =>
  WEATHER_IDS.map((value) => ({ value, label: map === 'docks' && native(map, { time, weather: value }) ? 'After rain' : WEATHER_LABEL[value] }));

const ADJECTIVE: Readonly<Record<WeatherId, string>> = { clear: 'Clear', rain: 'Rainy', fog: 'Foggy', snow: 'Snowy' };
/** The place's own words for the hour it was made for, plain ones for any other. */
export const hourLabel = (map: MapId, c: Conditions): string => (native(map, c) || isIndoor(map) ? MAPS[map].time : `${ADJECTIVE[c.weather]} ${TIME_LABEL[c.time].toLowerCase()}`);

export function groundLabel(map: MapId, weather: WeatherId): string {
  const now = surfaceClass(weather), own = MAPS[map].surface, bare = loose(map) ? own : 'Asphalt';
  if (isIndoor(map) || now === surfaceClass(NATIVE[map].weather)) return own;
  if (now === 'snow') return `Snow on ${bare.toLowerCase()}`;
  return now === 'wet' ? (loose(map) ? 'Mud' : 'Wet asphalt') : bare;
}

/** Share of dry grip that this weather takes away, in percent. */
export const gripLoss = (map: MapId, weather: WeatherId): number => {
  const kind = loose(map) ? 'dirt' : 'road';
  return Math.round((1 - gripFactor(map, kind, weather) / gripFactor(map, kind, 'clear')) * 100);
};

/** One plain line on what the weather does to the driving. */
export function gripLine(map: MapId, weather: WeatherId): string {
  const loss = gripLoss(map, weather), ground = groundLabel(map, weather);
  if (weather === 'fog') return `${ground}, full grip. Watch for brake lights.`;
  if (weather === 'snow') return `${ground}: ${loss}% less grip. Follow the wheel tracks.`;
  if (weather === 'rain') return `${ground}: ${loss}% less grip. Brake earlier.`;
  return `${ground}, dry: full grip.`;
}

/** Tells apart records that are not for the place's own surface. */
const NOTE: Readonly<Record<SurfaceClass, string>> = { dry: 'dry', wet: 'in the wet', snow: 'on snow' };
export const recordNote = (surface: SurfaceClass): string => NOTE[surface];
