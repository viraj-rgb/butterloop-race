import type { CarId } from '../core/cars.ts';
import { fitConditions, surfaceClass } from '../core/conditions.ts';
import { decodeGhost } from '../core/ghost-codec.ts';
import { courseHash, type Ghost, type GhostMeta, lapSeconds } from '../core/ghost-format.ts';
import { GhostPlayer, type GhostPose, newGhostPose } from '../core/ghost-player.ts';
import { GhostRecorder, type RecordedLap } from '../core/ghost-recorder.ts';
import { clamp01 } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { RaceConfig, RaceState, SimEvent } from '../core/types.ts';
import { fetchGhost, fetchLaps } from '../net/boards.ts';
import { isOnlineBuild } from '../net/config.ts';
import { ghostKeyFor } from '../net/player.ts';
import type { Times } from '../net/times.ts';
import type { GhostView } from '../render/game-renderer.ts';
import { FIXED_DT, type Simulation } from '../sim/simulation.ts';

/** What the race display says about the ghost. `gap` is seconds behind it, negative when ahead, NaN before there is anything to compare. */
export interface GhostInfo { name: string; time: number; gap: number; /** Where it is now, for the map: NaN while it is not on the road. */ x?: number; z?: number }
interface Racing { readonly player: GhostPlayer; readonly name: string; readonly colour: number }

/** The leader of a board has this long to arrive before the race starts without it. */
const TOP_WAIT = 3000;
/** Laps are packed a little after the line, where a pause of a few milliseconds hurts nobody. */
const BUILD_AFTER = 350, KEEP_AFTER = 900;
const FADE_IN = 0.8, FADE_OUT = 0.6;

const hashes = new WeakMap<Track, number>();
const hashOf = (t: Track): number => { let h = hashes.get(t); if (h === undefined) hashes.set(t, h = courseHash(t)); return h; };

/** Everything about ghosts during a race: records the player, runs the other lap beside them, and hands records over afterwards. */
export class GhostRun {
  readonly times: Times;
  private sim: Simulation | null = null; private meta: GhostMeta | null = null; private key = '';
  private recorder: GhostRecorder | null = null; private racing: Racing | null = null; private next: Racing | null = null;
  /** Fastest lap known, in microseconds, to spare the rest from being packed; and whether a new one had a reset in it. */
  private best = Infinity; private clean = Infinity; private set = false; private resetBest = false;
  private follow = false; private lap = 0; private show = 0; private clock = 0; private pending: Promise<unknown>[] = []; private run = 0;
  private readonly pose = newGhostPose(); private readonly out: { pose: GhostPose; show: number } = { pose: this.pose, show: 0 };
  private readonly info: GhostInfo = { name: '', time: 0, gap: Number.NaN };

  constructor(times: Times) { this.times = times; }

  /** The car to draw for this race, or null for none. Set even before the first own lap, so that its shaders are ready. */
  get car(): { readonly car: CarId; readonly colour: number } | null { return this.meta && (this.racing || this.follow) ? { car: this.meta.car, colour: this.racing?.colour ?? this.meta.colour } : null; }

  /** Finds the ghost for a race that is about to start. The answer is something the player should know, or null. */
  async prepare(config: RaceConfig, sim: Simulation): Promise<string | null> {
    this.stop(); const run = this.run, { times } = this; times.fresh();
    if (config.mode !== 'trial') return null;
    const look = fitConditions(config.map, config.time, config.weather), key = ghostKeyFor({ map: config.map, car: config.car, weather: look.weather }), course = hashOf(sim.track), choice = times.player.ghost;
    const meta: GhostMeta = { place: config.map, car: config.car, ...look, colour: config.playerColour ?? 0, cuts: 0, course };
    const [best, clean] = await Promise.all([times.own('best', key, course), times.own('clean', key, course)]); if (run !== this.run) return null;
    let note: string | null = null, ghost: Ghost | null = null, name = 'Your best', mine = choice === 'mine';
    const fits = (g: Ghost | null | undefined): g is Ghost => !!g && g.meta.place === meta.place && g.meta.car === meta.car && surfaceClass(g.meta.weather) === surfaceClass(meta.weather);
    if (choice === 'rival') {
      const kept = await times.store.get('rival', key), g = kept && decodeGhost(kept.bytes);
      if (kept && fits(g) && g.meta.course === course) { ghost = g; name = kept.name; } else mine = true;
      if (kept && g && g.meta.course !== course) note = 'The road has changed since that lap.';
    } else if (choice === 'top') {
      const top = await this.leader(meta); if (run !== this.run) return null;
      if (typeof top === 'string') { mine = true; note = top; } else if (fits(top.ghost) && top.ghost.meta.course === course) { ghost = top.ghost; name = top.name; } else mine = true;
    }
    if (run !== this.run) return null;
    if (mine && best) ghost = decodeGhost(best.kept.bytes);
    this.sim = sim; this.meta = meta; this.key = key; this.follow = mine; this.best = best?.micros ?? Infinity; this.clean = clean?.micros ?? Infinity;
    if (ghost) this.racing = { player: new GhostPlayer(ghost, sim.track), name, colour: ghost.meta.colour };
    return note && mine ? `${note} ${ghost ? 'Racing your own best instead.' : 'Racing without a ghost.'}` : note;
  }

  private async leader(meta: GhostMeta): Promise<{ ghost: Ghost; name: string } | string> {
    if (!isOnlineBuild()) return 'Leaderboard ghosts are not available here.';
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), TOP_WAIT), options = { signal: stop.signal, timeout: TOP_WAIT }, lost = 'The leaderboard did not answer in time.';
    try {
      const board = await fetchLaps({ place: meta.place, car: meta.car, surface: surfaceClass(meta.weather) }, null, options); if (!board.ok) return lost;
      const first = board.data.rows[0]; if (!first) return 'Nobody has set a time here yet. Yours can be the first.';
      const g = await fetchGhost(first.id, options); return g.ok ? g.data : lost;
    } finally { clearTimeout(timer); }
  }

  /** The race begins: from here every step of the simulation is recorded. */
  start(): void {
    const { sim } = this; if (!sim || !this.meta) return;
    const { state } = sim; this.recorder = new GhostRecorder((l) => this.lapDone(l)); this.lap = 0; this.show = 0; this.clock = 0;
    sim.onStep = () => { if (state.phase === 'racing' || state.phase === 'finished') this.recorder?.step(state.player, state.clock, FIXED_DT); };
  }

  private lapDone(lap: RecordedLap): void {
    const best = lap.micros < this.best, clean = lap.cuts === 0 && lap.micros < this.clean, { meta, sim, run } = this; if (!meta || !sim || (!best && !clean)) return;
    if (best) { this.best = lap.micros; this.resetBest = lap.cuts > 0; } if (clean) this.clean = lap.micros; this.set = true;
    if (best && this.follow) setTimeout(() => { if (run === this.run) this.next = { player: new GhostPlayer({ meta, micros: lap.micros, trace: lap.trace }, sim.track), name: 'Your best', colour: meta.colour }; }, BUILD_AFTER);
    this.pending.push(new Promise<void>((done) => setTimeout(done, KEEP_AFTER)).then(() => this.times.keepLap(meta, lap)));
  }

  observe(events: readonly SimEvent[]): void {
    for (const e of events) if (e.type === 'finish' && e.car === this.sim?.state.player.id) this.finish(true);
  }

  /** The race is over, or was left: hands over what was set. Safe to call twice. */
  private finish(over: boolean): void {
    const { pending, key, set, resetBest } = this; if (!this.meta || (!over && !set)) return;
    this.set = false; this.pending = []; void Promise.all(pending).then(() => this.times.finishLap(key, resetBest, over));
  }

  stop(): void {
    this.finish(false); this.run++; if (this.sim) this.sim.onStep = null;
    this.sim = null; this.meta = null; this.recorder = null; this.racing = null; this.next = null; this.follow = false; this.best = this.clean = Infinity; this.resetBest = false; this.pending = [];
  }

  /** Once per frame. `alpha` is how far the picture is between the last two steps. */
  view(state: RaceState, alpha: number, dt: number): GhostView | null {
    const p = state.player; if (!this.meta || (state.phase !== 'racing' && state.phase !== 'finished')) return null;
    if (p.finished) this.clock += dt; else this.clock = p.lapTime - (1 - alpha) * FIXED_DT;
    // A new lap: the ghost starts again beside the player, and a new best takes over.
    if (p.lapTimes.length !== this.lap && !p.finished) { this.lap = p.lapTimes.length; this.show = 0; }
    if (this.next && this.clock < 2.5) { if (!this.racing) this.show = 0; this.racing = this.next; this.next = null; }
    const { racing } = this; if (!racing || p.lapTime <= 0) return null;
    const over = this.clock - racing.player.duration; racing.player.pose(this.clock, this.pose);
    // Past the line it rolls on for a moment while it fades.
    if (over > 0) { this.pose.x += Math.sin(-this.pose.yaw) * this.pose.speed * over; this.pose.z -= Math.cos(this.pose.yaw) * this.pose.speed * over; this.pose.rolled += this.pose.speed * over; }
    this.show = Math.min(1, this.show + dt / FADE_IN); this.out.show = this.show * clamp01(1 - over / FADE_OUT);
    return this.out.show > 0 ? this.out : null;
  }

  /** For the race display; the same object every time. Null when no ghost is running. */
  status(state: RaceState): GhostInfo | null {
    const { racing, sim, info } = this, p = state.player; if (!racing || !sim || state.config.mode !== 'trial') return null;
    info.name = racing.name; info.time = lapSeconds(racing.player.ghost);
    const into = p.progress - p.lap * sim.track.length;
    info.gap = state.phase === 'racing' && !p.finished && p.lapTime > 0.5 ? p.lapTime - racing.player.timeAt(into) : Number.NaN;
    const seen = p.lapTime > 0 && this.out.show > 0; info.x = seen ? this.pose.x : Number.NaN; info.z = seen ? this.pose.z : Number.NaN;
    return info;
  }
}
