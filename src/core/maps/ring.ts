import { cp, type TrackDef } from '../track-def.ts';

/** Suzaku Ring: a permanent Grand Prix circuit in parkland. Wide, fast, with run-off everywhere. */
export const RING: TrackDef = {
  id: 'ring',
  layout: [
    cp(0, 420, 6, 7.8), cp(0, 280, 6, 7.8), cp(0, 120, 6, 7.8), cp(0, -40, 6.4, 7.8), cp(0, -200, 7.2, 7.8), cp(2, -350, 8, 7.6), cp(38, -462, 9, 7.4), cp(130, -510, 10, 7.2),
    cp(236, -480, 11, 7), cp(330, -430, 12.5, 7), cp(424, -452, 14, 7), cp(508, -532, 16, 7), cp(608, -572, 18, 7), cp(700, -534, 19, 7), cp(738, -440, 18.4, 7),
    cp(726, -340, 17, 7), cp(766, -256, 16, 7), cp(862, -216, 15, 7.2), cp(954, -182, 14, 7.6), cp(994, -112, 13.4, 8), cp(944, -58, 13, 8), cp(858, -70, 12.4, 7.4), cp(764, -84, 11.8, 7), cp(668, -58, 11, 7),
    cp(600, 16, 10.4, 7), cp(596, 120, 10, 7), cp(642, 232, 10, 7.2), cp(700, 344, 10.4, 7.4), cp(724, 462, 10.4, 7.6), cp(684, 558, 10, 7.8), cp(588, 592, 9.4, 7.4),
    cp(478, 562, 8.8, 7), cp(396, 578, 8.2, 7), cp(300, 630, 7.6, 7), cp(188, 652, 7, 7.2), cp(76, 622, 6.4, 7.6), cp(12, 540, 6, 7.8),
  ],
  zones: [
    { from: 0, to: 5.6, name: 'grandstand' }, { from: 5.6, to: 8, name: 'stadium' }, { from: 8, to: 14, name: 'esses' }, { from: 14, to: 18, name: 'park' }, { from: 18, to: 21.5, name: 'stadium' },
    { from: 21.5, to: 25.2, name: 'park' }, { from: 25.2, to: 28.2, name: 'backstraight' }, { from: 28.2, to: 31, name: 'stadium' }, { from: 31, to: 34, name: 'park' }, { from: 34, to: 36.2, name: 'stadium' }, { from: 36.2, to: 37, name: 'grandstand' },
  ],
  surface: 'road', beside: 'verge', paved: new Set(), traps: new Set(['stadium', 'esses', 'park']), grip: 1.02, kerbs: true, bank: [3.2, 0.05], rough: 0, features: [],
  barrier: (zone, side) => (zone === 'grandstand' ? 'concrete' : zone === 'stadium' ? 'tyres' : side < 0 ? 'armco' : 'armco'),
  margin: (zone, side, noise, bend) => (zone === 'grandstand' ? (side > 0 ? 4 : 5) : zone === 'backstraight' ? 7 : 8 + noise * 2 + bend * 11),
};
