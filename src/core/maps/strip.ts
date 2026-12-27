import { DIVIDER_HALF } from '../drag.ts';
import { cp, type TrackDef } from '../track-def.ts';

/**
 * The strip: a quarter mile down the runway of an old airfield. Lap distance 0 is the start beams.
 * The straight runs on far past the finish; the rest of the loop is a service road nobody races on.
 */
const W = 8.4, R = 5.5;
export const STRIP: TrackDef = {
  id: 'strip',
  layout: [
    cp(0, 0, 4, W), cp(0, -150, 4, W), cp(0, -300, 4, W), cp(0, -450, 4, W), cp(0, -600, 4, W), cp(0, -750, 4, W), cp(0, -900, 4, W), cp(0, -1040, 4, W),
    cp(24, -1150, 4, R), cp(92, -1196, 4, R), cp(160, -1150, 4, R), cp(184, -1040, 4, R), cp(184, -860, 4, R), cp(184, -680, 4, R), cp(184, -500, 4, R), cp(184, -320, 4, R), cp(184, -140, 4, R), cp(184, 40, 4, R), cp(184, 190, 4, R),
    cp(160, 292, 4, R), cp(92, 334, 4, R), cp(24, 292, 4, R), cp(0, 180, 4, W), cp(0, 90, 4, W),
  ],
  zones: [{ from: 0, to: 3, name: 'quarter' }, { from: 3, to: 7.4, name: 'shutdown' }, { from: 7.4, to: 21.6, name: 'service' }, { from: 21.6, to: 24, name: 'burnout' }],
  surface: 'road', beside: 'road', paved: new Set(['quarter', 'burnout', 'shutdown']), grip: 1.05, kerbs: false, bank: [0, 0], rough: 0, features: [],
  barrier: () => 'concrete',
  show: { s: -14.5, d: -3.4 },
  divider: { from: 2, to: 640, half: DIVIDER_HALF },
  margin: (zone, _side, noise) => (zone === 'service' ? 4 + noise * 2 : 0.9),
};
