import type { Group, Material, Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { AssetLoader } from '../assets.ts';
import type { KitMaterials, ScanSet } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import type { QualityProfile } from '../quality.ts';
import type { SunShadows } from '../sun-shadows.ts';
import type { DragonNow, RaceView } from '../dragon/director.ts';

export type Step = (fraction: number, label: string) => Promise<void>;

/** What a place's builder may use. */
export interface PlaceContext {
  readonly renderer: WebGLRenderer; readonly scene: Scene; readonly camera: PerspectiveCamera; readonly shadows: SunShadows;
  readonly track: Track; readonly terrain: Terrain; /** The land as drawn. */ readonly land: Group; readonly quality: QualityProfile;
  /** Building materials, and the material of the land itself (needs a `splat` attribute). */
  readonly kit: KitMaterials; readonly ground: Material;
  /** Surfaces every place has, for extra scanMaterial() variants. */
  readonly surfaces: { readonly concrete: ScanSet; readonly stone: ScanSet };
  /** Night places add their lamps here; the light is baked into all scenery once the builder returns. */
  readonly lamps: LightField;
  readonly step: Step;
  /** These parts of the still scenery are finished: the graphics driver starts on their shaders while the next ones are built. */
  readonly ready: (...parts: readonly Object3D[]) => void;
  /** The same for things that move or that lamplight is not baked into. */
  readonly readyLive: (...parts: readonly Object3D[]) => void;
}

export interface PlaceFrame { readonly camera: PerspectiveCamera; readonly time: number; readonly dt: number; /** The view jumped: refresh everything at once. */ readonly cut: boolean; /** Behind the loading screen, where everything has to be drawn once. */ readonly warming: boolean; /** The race as it stands, for scenery that takes part in it. */ readonly race: RaceView | null }

/** Scenery of one place, on top of the land, road, barriers and sky that every place gets. */
export interface Place {
  /** Still scenery. Lit by lamps, reflected in paint and wet ground. */
  readonly group: Group;
  /** Things that move or must not be baked or reflected. */
  readonly live?: Group;
  update?(frame: PlaceFrame): void;
  replant?(quality: QualityProfile): void;
  /** The living dragon, for the sound and the display. */
  readonly dragon?: DragonNow;
  dispose?(): void;
}

export interface PlaceModule<F> {
  /** Ground textures, by surface id. */
  readonly surfaces: { readonly grass: string; readonly rock: string; readonly leaves: string; readonly gravel: string };
  /** Lap distances of views that between them show every material, for warming up shaders. */
  readonly spots: readonly number[];
  fetch(loader: AssetLoader): Promise<F>;
  build(context: PlaceContext, files: F): Promise<Place>;
}
/** Keeps the file type private to each module. */
export type AnyPlace = Omit<PlaceModule<never>, 'build'> & { build(context: PlaceContext, files: unknown): Promise<Place> };
export const definePlace = <F>(p: PlaceModule<F>): AnyPlace => p as unknown as AnyPlace;
