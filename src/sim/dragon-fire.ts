import { clamp, mod, mulberry32, smoothstep } from '../core/math.ts';
import type { MapId, ModeId } from '../core/modes.ts';
import { MODES } from '../core/modes.ts';
import type { Track } from '../core/track.ts';
import { speedProfile } from './racing-line.ts';
import { SPECS } from './specs.ts';

/**
 * Where and when the dragon breathes fire on the last lap. The whole plan is worked out once, from a
 * cue that every device in a race can share, and then only read: by the rules, the rivals, the
 * picture, the sound and the display. No three.js, no clocks, no chance outside the seed.
 */

/** Everything the plan depends on besides the course. Send it to the other players and they see the same fire. */
export interface FireCue {
  /** Race clock when the first car started its last lap, seconds. */
  readonly lastLapStartClock: number;
  readonly seed: number;
  /** Expected duration of the leader's last lap, seconds. */
  readonly lapTime: number;
}

/** One breath: a stretch of road that burns for a moment. */
export interface FireZone {
  /** Index into FirePlan.visits, and the number of the breath there. */
  readonly visit: number; readonly burst: number;
  /** Lap distances, s0 < s1, and lateral range, d0 < d1, metres right of the centreline. */
  readonly s0: number; readonly s1: number; readonly d0: number; readonly d1: number;
  /** Race clock: marks on the road from `warnFrom`, flames from `burnFrom` to `burnTo`. */
  readonly warnFrom: number; readonly burnFrom: number; readonly burnTo: number;
}

/** One stop of the dragon beside the road. */
export interface FireVisit {
  readonly index: number;
  /** Index into FIRE_PLACES. */
  readonly place: number;
  /** Which part of the road burns: -1 the left, 1 the right. The other part always stays open. */
  readonly side: -1 | 1;
  readonly s0: number; readonly s1: number; readonly d0: number; readonly d1: number;
  /** The open lane, on the asphalt. */
  readonly open0: number; readonly open1: number;
  /** Race clock: the dragon is in place from `arrive` and leaves at `leave`. */
  readonly arrive: number; readonly leave: number;
  readonly zones: readonly FireZone[];
}

export interface FirePlan { readonly cue: FireCue; readonly visits: readonly FireVisit[]; readonly zones: readonly FireZone[] }

/** Stretches seen from far enough away, clear of the tunnel, the bridge, the grid and the exits of tight bends. */
export const FIRE_PLACES: readonly { readonly name: string; readonly s0: number; readonly s1: number }[] = [
  { name: 'lakeside', s0: 452, s1: 488 },
  { name: 'shrine', s0: 1556, s1: 1590 },
  { name: 'cliff', s0: 1862, s1: 1896 },
  { name: 'village', s0: 2512, s1: 2546 },
  { name: 'home straight', s0: 3218, s1: 3252 },
];
/** Places far enough apart for the dragon to be there before the cars. */
const ROUTES: readonly (readonly number[])[] = [[0, 2, 4], [0, 1, 3], [0, 1, 4], [0, 2, 4]];
/** For a single fast lap, where the first places come too soon after the start. */
const LATE_ROUTE: readonly number[] = [2, 4];

/** Asphalt left free, metres. */
export const OPEN_LANE = 4.9;
/** Seconds of warning before the first breath of a visit and before the ones after it. */
export const FIRST_WARNING = 3, NEXT_WARNING = 1.9;
export const BURN_SECONDS = 2.5;
const PAUSE_SECONDS = 2.1, CYCLE = BURN_SECONDS + PAUSE_SECONDS;
/** Seconds the dragon keeps still after its last breath, and what it needs at least to reach the next place. */
const LINGER = 0.9;
export const TRAVEL_SECONDS = 6;
/** Seconds after the leader that breaths go on: long enough for a spread-out field. */
const TAIL_SECONDS = 13, LAST_TAIL_SECONDS = 24;
/** The dragon sleeps through the start of every race. */
export const SLEEP_SECONDS = 30;

const shares = new WeakMap<Track, { grip: number; share: Float32Array }>();
/** Share of a lap's time that has gone by at each track sample: bends take longer than straights. */
export function lapShare(track: Track): Float32Array {
  const known = shares.get(track); if (known?.grip === track.grip) return known.share;
  const n = track.count, v = speedProfile(track, new Float32Array(n), SPECS.sports, { grip: 0.9, braking: 0.9, topSpeed: SPECS.sports.capability.topSpeed }), share = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) share[i + 1] = share[i]! + track.step / Math.max(1, v[i]!);
  const total = share[n]!; for (let i = 0; i <= n; i++) share[i]! /= total;
  shares.set(track, { grip: track.grip, share });
  return share;
}

/** Works out every breath of the last lap. The same cue on the same course always gives the same plan. */
export function firePlan(track: Track, cue: FireCue): FirePlan {
  const rnd = mulberry32(cue.seed ^ 0x5f1e), share = lapShare(track), t0 = cue.lastLapStartClock;
  const eta = (place: number): number => t0 + cue.lapTime * share[track.index(FIRE_PLACES[place]!.s0)]!;
  /** The further round the lap, the less the leader's arrival can be foretold. */
  const slack = (place: number): number => 1.2 + 0.05 * (eta(place) - t0);
  const open = (r: readonly number[]): number[] => r.filter((p) => eta(p) - slack(p) - FIRST_WARNING - 1.5 > SLEEP_SECONDS);
  const drawn = open(ROUTES[Math.floor(rnd() * ROUTES.length)]!), route = drawn.length > 1 ? drawn : open(LATE_ROUTE), sides = route.map((): -1 | 1 => (rnd() < 0.5 ? -1 : 1));
  // Never the same lane three times running.
  if (sides.length > 2 && sides[0] === sides[1] && sides[1] === sides[2]) sides[1] = -sides[1]! as -1 | 1;
  const stops = route.map((place, i) => {
    const { s0, s1 } = FIRE_PLACES[place]!;
    return { place, side: sides[i]!, s0, s1, eta: eta(place), slack: slack(place) };
  });
  const visits: FireVisit[] = [], all: FireZone[] = [];
  let free = -Infinity;
  stops.forEach((p, index) => {
    const next = stops[index + 1], half = Math.min(track.sample(track.half, p.s0), track.sample(track.half, p.s1)), wall = Math.max(track.sample(p.side < 0 ? track.wallL : track.wallR, p.s0), track.sample(p.side < 0 ? track.wallL : track.wallR, p.s1));
    const first = Math.max(p.eta - p.slack - 0.6, free + TRAVEL_SECONDS + FIRST_WARNING, t0 + TRAVEL_SECONDS + FIRST_WARNING - 1.5);
    const until = next ? Math.min(p.eta + p.slack + TAIL_SECONDS, next.eta - next.slack - 0.6 - FIRST_WARNING - TRAVEL_SECONDS - LINGER) : p.eta + p.slack + LAST_TAIL_SECONDS;
    const bursts = Math.max(2, Math.floor((until - first - BURN_SECONDS) / CYCLE) + 1);
    const inner = half - OPEN_LANE, d0 = p.side < 0 ? -wall : -inner, d1 = p.side < 0 ? inner : wall, zones: FireZone[] = [];
    for (let burst = 0; burst < bursts; burst++) {
      const burnFrom = first + burst * CYCLE;
      zones.push({ visit: index, burst, s0: p.s0, s1: p.s1, d0, d1, warnFrom: burnFrom - (burst ? NEXT_WARNING : FIRST_WARNING), burnFrom, burnTo: burnFrom + BURN_SECONDS });
    }
    const leave = zones[zones.length - 1]!.burnTo + LINGER; free = leave;
    visits.push({ index, place: p.place, side: p.side, s0: p.s0, s1: p.s1, d0, d1, open0: p.side < 0 ? inner : -half, open1: p.side < 0 ? half : -inner, arrive: first - FIRST_WARNING, leave, zones });
    all.push(...zones);
  });
  return { cue, visits, zones: all };
}

/** Whether this kind of race has fire at all. Time trials and drift attack stay pure tests of driving. */
export const hasFire = (mode: ModeId, map: MapId): boolean => map === 'dragon' && (MODES[mode].rank === 'position' || mode === 'driftrace');

/** The stop the dragon is at, or on its way to, at this moment. */
export function visitAt(plan: FirePlan, clock: number): FireVisit | null {
  for (const v of plan.visits) if (clock < v.leave) return v;
  return null;
}

/** The breath that burns, or will burn next, at a stop. Null once the last has died down. */
export function zoneAt(visit: FireVisit, clock: number): FireZone | null {
  for (const z of visit.zones) if (clock < z.burnTo) return z;
  return null;
}

/** 0 far from a stop, 1 beside it: how much a driver keeps to the open lane. */
const LOOK_AHEAD = 165, SETTLED = 18, LET_GO = 34;
export function laneWeight(visit: FireVisit, s: number, clock: number, length: number): number {
  if (clock < visit.arrive || clock > visit.leave) return 0;
  const at = mod(s - visit.s0 + length / 2, length) - length / 2, end = visit.s1 - visit.s0;
  if (at < -LOOK_AHEAD || at > end + LET_GO) return 0;
  return smoothstep(-LOOK_AHEAD, -SETTLED, at) * (1 - smoothstep(end + 3, end + LET_GO, at)) * smoothstep(visit.arrive, visit.arrive + 1.8, clock);
}

/** What to tell a driver: the side to keep to, while fire lies ahead and matters. */
const TELL_FROM = 230;
export function fireWarning(plan: FirePlan, s: number, speed: number, clock: number, length: number): 'left' | 'right' | null {
  const v = visitAt(plan, clock); if (!v || clock < v.arrive) return null;
  const gap = mod(v.s0 - s + length / 2, length) - length / 2;
  if (gap < 12 || gap > TELL_FROM) return null; // at the edge the road itself says it, and the dragon should be seen
  if (clock + Math.max(0, gap) / Math.max(speed, 12) > v.leave) return null;
  return v.side < 0 ? 'right' : 'left';
}

/** A lap time to plan with when nobody has driven one yet. */
export const clampLapTime = (t: number, dflt: number): number => (Number.isFinite(t) ? clamp(t, 45, 240) : dflt);
