/** How time of day and weather change what a place sounds like. Pure data and rules. */
import { type Conditions, isIndoor, NATIVE } from '../core/conditions.ts';
import type { MapId } from '../core/modes.ts';
import { type AudioAsset, WORLD_ASSETS } from './manifest.ts';
import { type AmbLayer, mapAudio, type MapAudio } from './map-audio.ts';

export interface WeatherAudio extends MapAudio {
  /** Rain is falling: lightning may be followed by thunder. */
  readonly storm: boolean;
}

type Layers = Partial<Record<AmbLayer, number>>;
const scaled = (l: Layers, by: Layers): Layers => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v * (by[k as AmbLayer] ?? 1)]).filter(([, v]) => (v as number) > 0));

/** Unchanged in the conditions a place was made for, and under a roof. */
export function weatherAudio(map: MapId, look: Conditions = NATIVE[map]): WeatherAudio {
  const base = mapAudio(map), own = NATIVE[map] ?? NATIVE.dragon;
  if (!own || isIndoor(map) || (look.time === own.time && look.weather === own.weather)) return { ...base, storm: false };
  let layers: Layers = { ...base.layers }; delete layers.rain;
  // Birds sleep at night and crickets take over; at dawn they are at their loudest.
  if (look.time === 'night') layers = { ...scaled(layers, { birds: 0, insects: 1.5 }), ...(map === 'dragon' || map === 'ring' ? { insects: 0.05 } : {}) };
  if (look.time === 'dawn') layers = scaled(layers, { birds: 1.35 });
  if (look.time === 'day' && layers.insects) layers = scaled(layers, { insects: 1.2 });
  const calm = { ...base, layers, storm: false };
  if (look.weather === 'rain') return { ...calm, layers: { ...scaled(layers, { birds: 0.2, insects: 0, pa: 0.8, desertWind: 0.7 }), rain: 0.24, rainCar: 0.15 }, storm: true };
  // Snow swallows sound: fewer echoes, a duller crowd, hardly a bird, and a low wind.
  if (look.weather === 'snow') return { ...calm, layers: { ...scaled(layers, { birds: 0.1, insects: 0, pa: 0.7, water: 0.6, harbour: 0.7 }), hush: 0.13 }, echo: { ...base.echo, level: base.echo.level * 0.45 }, crowdCut: base.crowdCut * 0.6 };
  if (look.weather === 'fog') return { ...calm, layers: { ...scaled(layers, { birds: 0.45, insects: 0.4, breeze: 0.4, desertWind: 0.35 }), hush: 0.05 }, crowdCut: base.crowdCut * 0.75, hornEvery: base.horn === 'ship' ? [14, 34] : base.hornEvery };
  return calm;
}

/** The file behind a layer: the hush of snow and fog is the breeze behind a low-pass. */
export const layerFile = (key: AmbLayer): string => (key === 'hush' ? 'amb_breeze' : `amb_${key}`);

/** World files that a place needs in these conditions. */
export function worldFiles(map: MapId, look?: Conditions): AudioAsset[] {
  const w = weatherAudio(map, look), files = new Set((Object.keys(w.layers) as AmbLayer[]).map(layerFile));
  return WORLD_ASSETS.filter((a) => (a.id.startsWith('amb_') ? files.has(a.id) : a.id.startsWith('thunder') ? w.storm : a.maps?.includes(map)));
}
