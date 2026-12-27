/** Every generated buffer by key, and which are made at unlock and which a little later. */
import type { Channels } from './synth-sfx.ts';
import * as sfx from './synth-sfx.ts';
import * as ev from './synth-events.ts';
import * as dragon from './synth-dragon.ts';
import * as drive from './synth-drive.ts';
import * as tunnel from './synth-tunnel.ts';

/** Per-gearbox shift sounds, up and down, keyed shift_<kind>_up / shift_<kind>_dn. */
const SHIFT_SYNTH: Record<string, (sr: number) => Channels> = {};
drive.SHIFT_KINDS.forEach((kind, i) => {
  SHIFT_SYNTH[`shift_${kind}_up`] = (sr) => drive.gearShift(sr, kind, true, 51 + i);
  SHIFT_SYNTH[`shift_${kind}_dn`] = (sr) => drive.gearShift(sr, kind, false, 71 + i);
});

export const LAYER_SYNTH: Readonly<Record<string, (sr: number) => Channels>> = {
  beep: (sr) => sfx.beep(sr), go: (sr) => sfx.goTone(sr), chime: (sr) => sfx.lapChime(sr), flourish: (sr) => sfx.flourish(sr),
  tickUp: (sr) => sfx.placeTick(sr, true), tickDown: (sr) => sfx.placeTick(sr, false),
  ...SHIFT_SYNTH, boostIgnite: (sr) => drive.boostIgnite(sr, 61), boostTail: (sr) => drive.boostTail(sr, 62),
  thunk1: (sr) => sfx.shiftThunk(sr, 3), thunk2: (sr) => sfx.shiftThunk(sr, 8),
  pop1: (sr) => sfx.backfirePop(sr, 11), pop2: (sr) => sfx.backfirePop(sr, 23), pop3: (sr) => sfx.backfirePop(sr, 37),
  thud: (sr) => sfx.landThud(sr),
  ui_move: (sr) => sfx.uiSound(sr, 'move'), ui_select: (sr) => sfx.uiSound(sr, 'select'),
  ui_back: (sr) => sfx.uiSound(sr, 'back'), ui_start: (sr) => sfx.uiSound(sr, 'start'),
  noiseA: (sr) => sfx.noiseLoop(sr, 2.5, 5), noiseB: (sr) => sfx.noiseLoop(sr, 2, 9),
  kerb: (sr) => sfx.kerbLoop(sr, 13), ir: (sr) => tunnel.stoneTunnelImpulse(sr, 21),
  ping1: (sr) => ev.stonePing(sr, 5), ping2: (sr) => ev.stonePing(sr, 6), ping3: (sr) => ev.stonePing(sr, 7),
  creak1: (sr) => ev.creak(sr, 41), creak2: (sr) => ev.creak(sr, 42), boom: (sr) => ev.boom(sr), starter: (sr) => ev.starter(sr, 9),
  drift0: (sr) => ev.driftChime(sr, 0), drift1: (sr) => ev.driftChime(sr, 1), drift2: (sr) => ev.driftChime(sr, 2),
  driftLost: (sr) => ev.driftLost(sr), mult: (sr) => ev.multTick(sr),
  dragonRush: (sr) => dragon.dragonRush(sr), dragonEmbers: (sr) => dragon.dragonEmbers(sr), dragonIgnite: (sr) => dragon.dragonIgnite(sr),
};

/** Needed at once: the interface sounds. */
export const STARTUP_SYNTH: readonly string[] = ['ui_move', 'ui_select', 'ui_back', 'ui_start'];

/** Made one per task after unlock, so a slow machine never stalls a frame. */
export const DEFERRED_SYNTH: readonly string[] = ['noiseA', 'noiseB', 'kerb', 'beep', 'go', 'tickUp', 'tickDown', 'thunk1', 'thunk2', ...Object.keys(SHIFT_SYNTH), 'boostIgnite', 'boostTail', 'pop1', 'pop2', 'pop3', 'thud',
  'starter', 'chime', 'drift0', 'drift1', 'drift2', 'driftLost', 'mult', 'ping1', 'ping2', 'ping3', 'creak1', 'creak2', 'boom', 'ir', 'flourish'];
