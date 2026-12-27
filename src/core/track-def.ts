import type { MapId } from './modes.ts';

/** What a place's course is made of. The Track class turns this into sampled arrays. */

export type Barrier = 'armco' | 'concrete' | 'stone' | 'bridge' | 'tunnel' | 'timber' | 'tyres' | 'containers' | 'rock' | 'berm';
export type ZoneName =
  | 'lakeside' | 'maples' | 'shrine' | 'cliff' | 'tunnel' | 'bridge' | 'village' | 'sakura'
  | 'quay' | 'stacks' | 'yard' | 'market' | 'flyover'
  | 'grandstand' | 'esses' | 'park' | 'stadium' | 'backstraight'
  | 'flats' | 'canyon' | 'dunes' | 'arch' | 'wash'
  | 'bowl'
  | 'quarter' | 'shutdown' | 'service' | 'burnout';
export interface ControlPoint { readonly x: number; readonly z: number; readonly y: number; readonly half: number }
export const cp = (x: number, z: number, y: number, half = 6): ControlPoint => ({ x, z, y, half });

/** Something built on the driving surface: a ramp up, a flat top and a ramp down. Positions count control points from the start. */
export interface FeatureDef {
  readonly at: number;
  readonly up: number; readonly flat: number; readonly down: number; readonly height: number;
  /** Lateral range it covers, metres right of the centreline. Omit for the full width. */
  readonly lo?: number; readonly hi?: number;
  readonly kind: 'ramp' | 'cars' | 'whoop';
}
/** A course feature placed in lap metres. */
export interface Feature { readonly s: number; readonly up: number; readonly flat: number; readonly down: number; readonly height: number; readonly lo: number; readonly hi: number; readonly kind: FeatureDef['kind']; /** Index of a row's first car in Track.crushables. */ readonly firstCar?: number }
/** A parked car to flatten. */
export interface Crushable { readonly id: number; readonly s: number; readonly d: number }

export interface TrackDef {
  readonly id: MapId;
  readonly layout: readonly ControlPoint[];
  /** Ranges by control point index, end exclusive. The first zone also catches anything left over. */
  readonly zones: readonly { readonly from: number; readonly to: number; readonly name: ZoneName }[];
  readonly surface: 'road' | 'dirt';
  /** What lies between the road and the barrier. */
  readonly beside: 'verge' | 'dirt' | 'road';
  /** Zones paved or decked right up to the barrier. */
  readonly paved: ReadonlySet<ZoneName>;
  /** Zones with gravel traps outside the bends. */
  readonly traps?: ReadonlySet<ZoneName>;
  /** Scales all grip, for rain or loose ground. */
  readonly grip: number;
  readonly kerbs: boolean;
  /** Bank per unit of curvature, and its limit. */
  readonly bank: readonly [number, number];
  readonly barrier: (zone: ZoneName, side: -1 | 1) => Barrier;
  /** Metres from road edge to barrier. `bend` is 0..1 outside tight corners. */
  readonly margin: (zone: ZoneName, side: -1 | 1, noise: number, bend: number) => number;
  /** Height of ruts and washboard, metres. */
  readonly rough: number;
  readonly features: readonly FeatureDef[];
  /** Where a car stands to be looked at in the menus, if the grid is no good for it. */
  readonly show?: { readonly s: number; readonly d: number };
  /** A wall down the middle between two lap distances. */
  readonly divider?: { readonly from: number; readonly to: number; readonly half: number };
}
