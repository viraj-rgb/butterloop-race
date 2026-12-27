import type { MapId } from '../modes.ts';
import type { TrackDef } from '../track-def.ts';
import { ARENA } from './arena.ts';
import { DOCKS } from './docks.ts';
import { DRAGON } from './dragon.ts';
import { MESA } from './mesa.ts';
import { RING } from './ring.ts';
import { STRIP } from './strip.ts';

export const TRACK_DEFS: Readonly<Record<MapId, TrackDef>> = { dragon: DRAGON, docks: DOCKS, ring: RING, mesa: MESA, arena: ARENA, strip: STRIP };
