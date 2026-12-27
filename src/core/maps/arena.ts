import { cp, type TrackDef } from '../track-def.ts';

/** Oni Dome: a clay course inside a roofed stadium, with ramps and rows of cars to flatten. */
const row = (at: number, lo: number, hi: number) => ({ at, up: 1.5, flat: 2.6, down: 1.5, height: 0.85, lo, hi, kind: 'cars' as const });
export const ARENA: TrackDef = {
  id: 'arena',
  layout: [
    cp(0, 70, 0, 9), cp(0, 10, 0, 9), cp(0, -48, 0, 9), cp(26, -96, 0, 9.4), cp(78, -104, 0, 9.4), cp(114, -64, 0, 9), cp(120, -6, 0, 9), cp(148, 34, 0, 9.2), cp(192, 24, 0, 9.2),
    cp(206, -28, 0, 9), cp(232, -84, 0, 9.4), cp(286, -96, 0, 9.4), cp(322, -52, 0, 9.4), cp(324, 16, 0, 9), cp(306, 82, 0, 9.4), cp(250, 112, 0, 9.4), cp(180, 108, 0, 9), cp(112, 106, 0, 9), cp(46, 122, 0, 9.4), cp(8, 112, 0, 9.4),
  ],
  zones: [{ from: 0, to: 20, name: 'bowl' }],
  surface: 'dirt', beside: 'dirt', paved: new Set(), grip: 1, kerbs: false, bank: [6, 0.16], rough: 0.05,
  features: [
    { at: 0.75, up: 12, flat: 6, down: 16, height: 1.7, kind: 'ramp' },
    row(5.45, -4.8, 4.8), row(5.7, -4.8, 4.8),
    { at: 8.9, up: 8, flat: 0, down: 8, height: 0.8, kind: 'whoop' }, { at: 9.25, up: 8, flat: 0, down: 8, height: 0.8, kind: 'whoop' },
    row(12.55, -4.8, 4.8), row(12.8, -4.8, 4.8), row(13.05, -4.8, 4.8),
    { at: 15.8, up: 14, flat: 8, down: 18, height: 2.6, kind: 'ramp' },
    row(17.2, -4.8, 4.8),
  ],
  barrier: () => 'concrete',
  margin: (_zone, _side, noise, bend) => 3 + noise * 0.5 + bend * 3,
};
