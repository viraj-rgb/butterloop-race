import { cp, type TrackDef } from '../track-def.ts';

/** Neon Docks: a wet container port. Flat, wide and mostly corners. */
export const DOCKS: TrackDef = {
  id: 'docks',
  layout: [
    cp(0, 190, 3, 8), cp(0, 70, 3, 8), cp(0, -60, 3, 8), cp(8, -158, 3, 8.4), cp(46, -214, 3, 8.8), cp(96, -212, 3, 8.8), cp(128, -166, 3, 8.6), cp(128, -90, 3, 8), cp(134, -10, 3, 8.4), cp(166, 32, 3, 8.8), cp(212, 22, 3, 8.8), cp(234, -30, 3, 8.4),
    cp(236, -110, 3.4, 8), cp(262, -186, 4.4, 8.2), cp(324, -222, 5.4, 8.2), cp(410, -212, 6, 8), cp(494, -224, 6, 8), cp(572, -218, 6, 8.4), cp(616, -172, 6, 8.8), cp(604, -112, 5.4, 8.8), cp(546, -78, 4.6, 8.2), cp(466, -62, 3.8, 8), cp(404, -24, 3.2, 8.4), cp(390, 40, 3, 8.8), cp(426, 92, 3, 8.6),
    cp(492, 112, 3, 8.2), cp(552, 146, 3, 8.6), cp(566, 206, 3, 8.8), cp(522, 250, 3, 8.8), cp(444, 256, 3, 8), cp(352, 244, 3, 8), cp(262, 262, 3, 8), cp(180, 304, 3, 8.2), cp(94, 318, 3, 8.6), cp(24, 274, 3, 8.6),
  ],
  zones: [
    { from: 0, to: 4.6, name: 'quay' }, { from: 4.6, to: 12, name: 'stacks' }, { from: 12, to: 20.4, name: 'flyover' }, { from: 20.4, to: 28.6, name: 'yard' }, { from: 28.6, to: 32.4, name: 'market' }, { from: 32.4, to: 35, name: 'quay' },
  ],
  surface: 'road', beside: 'road', paved: new Set(['quay', 'stacks', 'yard', 'market', 'flyover']), grip: 0.9, kerbs: false, bank: [1.6, 0.03], rough: 0, features: [],
  barrier: (zone, side) => (zone === 'stacks' ? 'containers' : zone === 'yard' && side > 0 ? 'containers' : zone === 'market' ? 'tyres' : 'concrete'),
  margin: (zone, _side, noise, bend) => (zone === 'flyover' ? 1.6 : 2.6 + noise * 0.8 + bend * 5.5),
};
