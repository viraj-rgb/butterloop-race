import { cp, type TrackDef } from '../track-def.ts';

/** Red Mesa: a dirt stage through open desert, a slot canyon, a stone arch and a dry river. */
export const MESA: TrackDef = {
  id: 'mesa',
  layout: [
    cp(0, 300, 10, 8), cp(0, 160, 10, 8), cp(8, 20, 12, 7.6), cp(56, -108, 16, 7.4), cp(150, -196, 22, 7.2), cp(262, -232, 28, 7), cp(376, -226, 30, 6.8), cp(482, -282, 33, 6.8), cp(592, -346, 38, 7), cp(708, -338, 42, 7.4),
    cp(788, -260, 40, 7.6), cp(786, -150, 34, 7.4), cp(716, -72, 28, 7.4), cp(622, -36, 24, 7.2), cp(566, 34, 20, 7.4), cp(584, 132, 17, 7.6), cp(668, 194, 20, 7.6), cp(756, 262, 25, 7.6), cp(776, 368, 22, 7.8), cp(700, 446, 17, 7.8),
    cp(584, 458, 13, 7.6), cp(474, 424, 9, 7.6), cp(370, 440, 7, 7.8), cp(268, 500, 7.4, 7.8), cp(150, 520, 8.6, 8), cp(48, 452, 9.6, 8.2),
  ],
  zones: [
    { from: 0, to: 4.4, name: 'flats' }, { from: 4.4, to: 9.4, name: 'canyon' }, { from: 9.4, to: 13.6, name: 'dunes' }, { from: 13.6, to: 16.2, name: 'arch' }, { from: 16.2, to: 20.2, name: 'dunes' }, { from: 20.2, to: 23.6, name: 'wash' }, { from: 23.6, to: 26, name: 'flats' },
  ],
  surface: 'dirt', beside: 'dirt', paved: new Set(), grip: 1, kerbs: false, bank: [6, 0.09], rough: 0.035,
  features: [
    { at: 2.5, up: 15, flat: 3, down: 24, height: 1.7, kind: 'ramp' },
    { at: 11.5, up: 17, flat: 4, down: 28, height: 2.1, kind: 'ramp' },
    { at: 16.9, up: 9, flat: 0, down: 11, height: 0.8, kind: 'whoop' }, { at: 17.12, up: 9, flat: 0, down: 11, height: 0.8, kind: 'whoop' }, { at: 17.34, up: 9, flat: 0, down: 11, height: 0.8, kind: 'whoop' },
    { at: 21.4, up: 13, flat: 3, down: 22, height: 1.6, kind: 'ramp' },
  ],
  barrier: (zone) => (zone === 'canyon' || zone === 'arch' ? 'rock' : 'berm'),
  margin: (zone, _side, noise, bend) => (zone === 'canyon' ? 3 + noise * 2 + bend * 2 : zone === 'arch' ? 5 : 12 + noise * 5 + bend * 5),
};
