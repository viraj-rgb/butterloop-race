import { clamp } from '../core/math.ts';
import type { RaceConfig } from '../core/types.ts';
import type { FireCueWire, RoomView } from '../net/room-wire.ts';
import type { LiveRoom } from '../net/live-room.ts';
import type { CarShot } from '../net/car-wire.ts';
import type { OnlineField } from '../sim/remote-cars.ts';
import type { Simulation } from '../sim/simulation.ts';

/** Seconds between two reports of this device's car. */
const REPORT_EVERY = 0.1;
/** Seconds behind the shared clock that are skipped instead of driven, after the page was asleep. */
const ASLEEP = 1;
const COUNTDOWN = 5;

/** One race of a live room on this device: keeps it in step with the shared clock and passes news both ways. */
export class OnlineRace {
  readonly race: number; readonly config: RaceConfig; readonly field: OnlineField;
  /** Nobody is racing any more, or this player is out of it. */
  over = false;
  private readonly live: LiveRoom; private readonly sim: Simulation; private readonly here: Set<number>; private readonly home = new Set<number>();
  private startAt: number | null = null; private ready = false; private wait: ((go: boolean) => void) | null = null;
  private sinceShot = 0; private toldFinish = false; private toldFire = false; private cue: FireCueWire | null = null;

  constructor(live: LiveRoom, room: RoomView, sim: Simulation) {
    const me = room.players.find((p) => p.id === live.you)!, s = room.settings, others = room.players.filter((p) => p.slot >= 0 && p.id !== me.id);
    this.live = live; this.sim = sim; this.race = room.race; this.here = new Set(others.map((p) => p.id));
    this.config = { mode: s.mode, map: s.map, time: s.time, weather: s.weather, laps: s.laps, car: me.car, rivals: others.length, difficulty: 'medium', playerColour: me.colour, countdown: COUNTDOWN, dragonFire: s.dragonFire };
    this.field = { slot: me.slot, seed: room.seed, others: others.map(({ id, name, car, colour, slot }) => ({ id, name, car, colour, slot })) };
  }

  /** Everything is on screen. Resolves when the room names the start, false when that will not happen. */
  loaded(): Promise<boolean> {
    this.ready = true; this.live.send({ t: 'loaded', race: this.race });
    if (this.over) return Promise.resolve(false); if (this.startAt !== null) return Promise.resolve(true);
    return new Promise((done) => { this.wait = done; });
  }
  stop(): void { this.over = true; this.wait?.(false); this.wait = null; }

  /** The room has news about this race or has moved past it. */
  update(room: RoomView): void {
    const me = this.live.me;
    if (room.phase === 'loading' && this.ready && me && !me.loaded) this.live.send({ t: 'loaded', race: this.race }); // lost with the connection
    if (room.startAt !== null) this.startAt = room.startAt;
    for (const id of this.here) {
      const p = room.players.find((x) => x.id === id);
      if (p?.finish && !this.home.has(id)) { this.home.add(id); this.sim.finishRemote(id, p.finish); }
      if (!p || (p.out && !p.finish)) { this.here.delete(id); this.sim.removeRemote(id); }
    }
    if (room.phase === 'lobby' || !me || me.out) { this.sim.endOnline(); this.stop(); } else if (room.phase === 'racing' && this.startAt !== null) { this.wait?.(true); this.wait = null; }
  }
  shot(s: CarShot): void { if (this.here.has(s.from)) this.sim.takeShot(s); }
  fire(cue: FireCueWire): void { if (this.cue) return; this.cue = cue; this.sim.setFireCue(cue); }

  /** Seconds to simulate this frame so that every device shows the same moment. */
  pace(dt: number): number {
    if (this.startAt === null) return dt;
    const behind = (this.live.now() - this.startAt) / 1000 - this.sim.raceTime - dt;
    if (behind > ASLEEP) { this.sim.skip(behind); return dt; }
    if (behind < -ASLEEP) return 0;
    return dt + (behind > 0.15 ? Math.min(behind, 0.1) : clamp(behind * 0.1, -0.06 * dt, 0.06 * dt));
  }

  /** Tells the others about this frame. */
  report(dt: number): void {
    const { sim, live } = this, { state } = sim, me = state.player; if (this.over || state.phase === 'countdown') return;
    this.sinceShot += dt;
    if (this.sinceShot >= REPORT_EVERY) { this.sinceShot %= REPORT_EVERY; live.shoot(sim.ownShot()); }
    if (sim.ownFireCue && !this.toldFire) { this.toldFire = true; live.send({ t: 'fire', race: this.race, cue: sim.ownFireCue }); }
    if (me.finished && !this.toldFinish) { this.toldFinish = true; live.finish(this.race, { time: me.finishTime, best: me.lapTimes.length ? Math.min(...me.lapTimes) : null, score: me.score }); }
  }
}
