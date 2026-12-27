import { Group, type PerspectiveCamera } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import type { MeshAsset } from '../assets.ts';
import { mood } from '../environment.ts';
import type { QualityProfile } from '../quality.ts';
import { Director, type DragonNow, type RaceView } from './director.ts';
import { Torrent } from './fire.ts';
import { BurningRoad } from './scorch.ts';
import { Wyrm } from './wyrm.ts';

/** The living dragon of Dragon Pass: what it does, how it looks, and its fire. */
export class LivingDragon {
  readonly group = new Group();
  private readonly director: Director; private readonly wyrm: Wyrm; private readonly fire: Torrent; private readonly road: BurningRoad;

  constructor(terrain: Terrain, sculpt: ReadonlyMap<string, MeshAsset>, quality: QualityProfile) {
    this.director = new Director(terrain); this.wyrm = new Wyrm(sculpt, this.now, quality); this.fire = new Torrent(this.now, quality); this.road = new BurningRoad(terrain.track, quality);
    this.group.add(this.wyrm.group, this.road.group, this.fire.group);
  }
  /** What it is doing right now, for the sound. */
  get now(): DragonNow { return this.director.now; }
  update(race: RaceView, camera: PerspectiveCamera, time: number, dt: number): void {
    this.director.update(race, dt); this.wyrm.update(camera.position, time, race.player); this.fire.update(dt, this.now.aim.y, mood.night); this.road.update(race.fire, race.clock, dt);
  }
  setQuality(quality: QualityProfile): void { this.wyrm.build(quality); this.fire.build(quality); this.road.build(quality); }
  dispose(): void { this.wyrm.dispose(); this.fire.dispose(); this.road.dispose(); }
}
