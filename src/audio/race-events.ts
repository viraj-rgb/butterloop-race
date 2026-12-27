/** What each SimEvent sounds like. Race cues go to the cue bus and dip the cars so they are never masked. */
import type { CarState, SimEvent } from '../core/types.ts';
import { CARS } from '../core/cars.ts';
import type { CarId } from '../core/cars.ts';
import { clamp } from '../core/math.ts';
import { dipEngine } from './graph.ts';
import type { Graph } from './graph.ts';
import { LEVEL } from './levels.ts';
import { IMPACT_IDS } from './manifest.ts';
import { finite, impactIntensity, pickVariant, spatialise } from './mix.ts';
import type { Listener } from './mix.ts';
import type { OneShots, ShotOptions } from './one-shots.ts';
import type { PlayerEngine } from './engine-voice.ts';
import { crowdKick } from './map-audio.ts';
import { CAR_TRAITS, landingVoice } from './surface-mix.ts';
import { VOICES } from './voices.ts';
import type { EngineVoiceId } from '../core/cars.ts';
import type { ShiftKind } from './synth-drive.ts';
import type { WorldSounds } from './world-sounds.ts';

export interface EventKit {
  ctx: AudioContext; g: Graph;
  get(key: string): AudioBuffer | undefined;
  shots: OneShots; world: WorldSounds;
  rand(): number;
  engine(): PlayerEngine | null;
  listener(): Listener;
}

const SMASHES = ['smash_crunch', 'smash_glass', 'smash_burst'] as const;
/** The gearbox behind each engine voice, and how loud its change is against the engine. */
const SHIFT_KIND: Readonly<Record<EngineVoiceId, ShiftKind>> = { v10: 'sport', hybridV6: 'formula', turbo4: 'drift', rallyTurbo: 'rally', v8: 'vintage', bigV8: 'monster',
  raceV10: 'sport', six: 'vintage', hatchTurbo: 'drift', flat4: 'vintage', vanV8: 'monster', screamV10: 'formula', screamV8: 'formula', groundV6: 'formula', v12: 'rally',
  quadV12: 'sport', trackV12: 'formula', protoV6: 'formula', motor: 'sport', lagV8: 'vintage', flat12: 'rally', turboSix: 'drift', blownV8: 'vintage' };
const SHIFT_GAIN: Readonly<Record<EngineVoiceId, number>> = { v10: 1, hybridV6: 0.7, turbo4: 1.1, rallyTurbo: 1.15, v8: 1.2, bigV8: 1.35,
  raceV10: 1.2, six: 1, hatchTurbo: 1, flat4: 0.9, vanV8: 1.3, screamV10: 0.9, screamV8: 0.85, groundV6: 0.65, v12: 0.8,
  quadV12: 1, trackV12: 1, protoV6: 0.85, motor: 0, lagV8: 1.1, flat12: 0.9, turboSix: 1.1, blownV8: 1.35 };
const isCar = (c: unknown): c is CarId => typeof c === 'string' && Object.prototype.hasOwnProperty.call(CARS, c);

export class RaceEvents {
  private scrapeLevel = 0;
  private scrapeHold = 0;
  private lastImpact = -1;
  private lastImpactTime = -1;
  private lastSmash = -1;
  private lastMult = 1;
  private finishTimes = new Map<number, number>();

  constructor(private readonly kit: EventKit) {}

  reset(): void { this.finishTimes.clear(); this.lastMult = 1; this.scrapeLevel = 0; }

  private play(key: string, dest: AudioNode, gain: number, o: ShotOptions = {}): void {
    this.kit.shots.play(this.kit.get(key), dest, gain, o);
  }

  /** A race cue: beeps, chimes, ticks. They skip the reverb and the cars duck under them. */
  private cue(key: string, gain: number, now: number, delay = 0, rate = 1): void {
    this.play(key, this.kit.g.cueBus, gain, { delay, rate });
    dipEngine(this.kit.g, now + delay);
  }

  starter(car: CarId): void {
    if (VOICES[CARS[car].voice].motor > 0) return;
    const mass = CAR_TRAITS[car]?.mass ?? 1200;
    this.play('starter', this.kit.g.fxBus, LEVEL.starter, { rate: clamp(Math.pow(1200 / mass, 0.2), 0.7, 1.15) });
  }

  /** The scrape loop level, held by scrape impacts. */
  stepScrape(dt: number): number {
    this.scrapeHold -= dt;
    if (this.scrapeHold <= 0) this.scrapeLevel *= Math.exp(-dt * 10);
    return this.scrapeLevel;
  }

  /** Subtle tick on each drift chain multiplier step-up. */
  watchChain(player: CarState): void {
    const ch = player.chain;
    const mult = ch && typeof ch === 'object' ? finite(ch.multiplier, 1) : 1;
    const points = ch && typeof ch === 'object' ? finite(ch.points, 0) : 0;
    if (points <= 0) { this.lastMult = 1; return; }
    if (mult > this.lastMult + 0.01) this.play('mult', this.kit.g.cueBus, LEVEL.mult, { rate: clamp(0.9 + 0.08 * mult, 0.9, 1.6) });
    this.lastMult = mult;
  }

  private where(carId: number | null | undefined, cars: readonly CarState[], playerId: number): { gain: number; pan: number } {
    if (carId === playerId || carId === null || carId === undefined) return { gain: 1, pan: 0 };
    const c = cars.find((x) => x && x.id === carId);
    if (!c) return { gain: 0, pan: 0 };
    const sp = spatialise(this.kit.listener(), c.x, c.y, c.z, c.vx, c.vy, c.vz);
    return { gain: sp.gain, pan: sp.pan };
  }

  private carOf(id: number, cars: readonly CarState[]): CarId {
    const c = cars.find((x) => x && x.id === id);
    return c && isCar(c.car) ? c.car : 'sports';
  }

  handle(e: SimEvent, cars: readonly CarState[], playerId: number, now: number, racing: boolean): void {
    const g = this.kit.g, r = (): number => this.kit.rand();
    switch (e.type) {
      case 'countdown': this.cue('beep', LEVEL.beep, now); break;
      case 'go': this.cue('go', LEVEL.go, now); break;
      // The light tree of the drag strip, and what the driver made of it.
      case 'tree': if (e.light === 'green') { this.cue('go', LEVEL.go, now); this.kit.world.kick(0.8); } else this.cue('beep', LEVEL.beep * (e.light === 'staged' ? 0.45 : 1), now); break;
      case 'redlight': if (e.car === playerId) this.cue('driftLost', LEVEL.driftLost, now); break;
      case 'launch':
        if (e.car !== playerId) break;
        if (e.grade === 'perfect') this.cue('drift1', LEVEL.drift, now);
        if (e.grade !== 'bog') this.play('boom', g.fxBus, LEVEL.boom * 0.45, { rate: 1.15 });
        break;
      case 'shiftgrade': if (e.car === playerId && e.grade === 'perfect') this.cue('drift0', LEVEL.drift * 0.7, now); break;
      case 'dragrun': this.kit.world.kick(1); break;
      case 'impact': {
        const involved = e.car === playerId || e.other === playerId;
        const pos = involved ? { gain: 1, pan: 0 } : this.where(e.car, cars, playerId);
        const k = impactIntensity(e.force);
        // A scrape plays the scrape loop; only its first contact also gets a (softer) hit.
        const scrapeWasOn = this.scrapeLevel > 0.05;
        if (involved && e.scrape) { this.scrapeLevel = Math.max(this.scrapeLevel, 0.35 + 0.65 * k); this.scrapeHold = 0.22; }
        if (pos.gain * k < 0.02) break;
        if (e.scrape && (scrapeWasOn || now - this.lastImpactTime < 0.3)) break;
        this.lastImpactTime = now;
        const v = pickVariant(IMPACT_IDS.length, this.lastImpact, r());
        this.lastImpact = v;
        const rate = clamp(1.12 - 0.3 * k + (r() - 0.5) * 0.12, 0.7, 1.3);
        this.play(IMPACT_IDS[v]!, g.fxBus, LEVEL.impact * (0.25 + 0.75 * k) * pos.gain * (e.scrape ? 0.5 : 1), { rate, pan: pos.pan });
        break;
      }
      case 'land': {
        const pos = this.where(e.car, cars, playerId);
        const lv = landingVoice(e.force, CAR_TRAITS[this.carOf(e.car, cars)].mass);
        if (pos.gain * lv.level < 0.02) break;
        this.play('thud', g.fxBus, LEVEL.land * lv.level * pos.gain, { rate: lv.rate * (1 + (r() - 0.5) * 0.08), pan: pos.pan });
        if (lv.boom > 0.05) this.play('boom', g.fxBus, LEVEL.boom * lv.boom * pos.gain, { rate: 0.9 + r() * 0.15, pan: pos.pan });
        if (lv.creak > 0.15) this.play(r() < 0.5 ? 'creak1' : 'creak2', g.fxBus, LEVEL.creak * lv.creak * pos.gain, { rate: lv.rate * (0.9 + r() * 0.2), pan: pos.pan, delay: 0.04 });
        break;
      }
      case 'jump': {
        // Wheels are back down; the land event plays the thump. Big air gets a boom and the crowd.
        const secs = Math.max(0, finite(e.seconds, 0)), metres = Math.max(0, finite(e.metres, 0));
        if (e.car === playerId && secs > 0.7) this.play('boom', g.fxBus, LEVEL.boom * clamp((secs - 0.5) / 1.5, 0.2, 1), { rate: 0.85 });
        if (secs > 0.5 || metres > 10) this.kit.world.kick(crowdKick('jump', metres) * (e.car === playerId ? 1 : 0.6));
        break;
      }
      case 'burn': { // a gulp of flame round the car
        const pos = this.where(e.car, cars, playerId); if (pos.gain < 0.05) break;
        this.play('dragonIgnite', g.fxBus, LEVEL.dragonIgnite * 0.6 * pos.gain, { rate: 1.35 + r() * 0.15, pan: pos.pan });
        break;
      }
      case 'smash': {
        const sp = spatialise(this.kit.listener(), finite(e.x, 0), finite(e.y, 0), finite(e.z, 0), 0, 0, 0);
        const near = e.car === playerId ? Math.max(sp.gain, 0.7) : sp.gain;
        if (near > 0.02) {
          const v = pickVariant(SMASHES.length, this.lastSmash, r());
          this.lastSmash = v;
          // Outside the arena the smash files are not loaded: a heavy impact stands in.
          const key = this.kit.get(SMASHES[v]!) ? SMASHES[v]! : IMPACT_IDS[v % IMPACT_IDS.length]!;
          this.play(key, g.fxBus, LEVEL.smash * near, { rate: 0.92 + r() * 0.16, pan: sp.pan });
        }
        this.kit.world.kick(crowdKick('smash', 1));
        this.kit.world.horn(now, 0.35);
        break;
      }
      case 'drift':
        if (e.car !== playerId) break;
        if (e.lost) this.cue('driftLost', LEVEL.driftLost, now);
        else {
          const pts = Math.max(0, finite(e.points, 0));
          const tier = pts < 1500 ? 0 : pts < 5000 ? 1 : 2;
          this.cue(`drift${tier}`, LEVEL.drift * (0.8 + 0.15 * tier), now);
        }
        break;
      case 'shift':
        if (e.car === playerId) {
          // Each gearbox has its own sound; the generic thunk stands in until it is made.
          const voice = CARS[this.carOf(e.car, cars)].voice;
          if (SHIFT_GAIN[voice] === 0) break;
          const key = `shift_${SHIFT_KIND[voice]}_${e.up ? 'up' : 'dn'}`;
          if (this.kit.get(key)) this.play(key, g.fxBus, LEVEL.shift * SHIFT_GAIN[voice], { rate: 1 + (r() - 0.5) * 0.05 });
          else this.play(r() < 0.5 ? 'thunk1' : 'thunk2', g.fxBus, LEVEL.shift * (e.up ? 1 : 0.8) * (1 - 0.8 * VOICES[voice].shiftCut), { rate: 1 + (r() - 0.5) * 0.08 });
        }
        break;
      case 'backfire': {
        const pos = this.where(e.car, cars, playerId);
        if (e.car === playerId) this.kit.engine()?.pop(1.6);
        const key = (['pop1', 'pop2', 'pop3'] as const)[Math.floor(r() * 3)]!;
        if (pos.gain > 0.03) this.play(key, g.fxBus, LEVEL.backfire * pos.gain, { rate: 0.9 + r() * 0.2, pan: pos.pan });
        break;
      }
      case 'boost':
        if (e.car !== playerId || !racing) break;
        if (e.on) {
          // Ignition: thump, wide whoosh and a crack; the sustained roar is the boost layer.
          if (this.kit.get('boostIgnite')) this.play('boostIgnite', g.fxBus, LEVEL.boost * 1.4);
          else this.play('pop2', g.fxBus, LEVEL.backfire * 0.5, { rate: 0.7 });
        } else if (this.kit.get('boostTail')) this.play('boostTail', g.fxBus, LEVEL.boost * 0.9);
        break;
      case 'lap':
        if (e.car === playerId) {
          this.cue('chime', LEVEL.chime, now);
          if (e.best) this.cue('flourish', LEVEL.flourish, now, 0.18);
        }
        break;
      case 'place':
        if (e.car === playerId && e.from !== e.to) this.cue(e.to < e.from ? 'tickUp' : 'tickDown', LEVEL.tick, now);
        break;
      case 'finish': {
        if (e.car === playerId) this.cue('flourish', LEVEL.flourish * 1.1, now, 0.1);
        const t = finite(e.time, NaN);
        if (Number.isFinite(t)) {
          let close = false;
          for (const [id, other] of this.finishTimes) if (id !== e.car && Math.abs(other - t) < 0.6) close = true;
          this.finishTimes.set(e.car, t);
          if (close) { this.kit.world.kick(crowdKick('finish', 1)); this.kit.world.horn(now, 1); }
        }
        break;
      }
      default:
        break;
    }
  }
}
