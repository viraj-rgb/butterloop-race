import { cp, type TrackDef } from '../track-def.ts';

/** Dragon Pass: lake shore, maples, a shrine, the cliff road, a tunnel and bridge, a village and cherry trees. */
export const DRAGON: TrackDef = {
  id: 'dragon',
  layout: [
    cp(0, 330, 2.4, 7.5), cp(0, 200, 2.2, 7.5), cp(0, 60, 2.2, 7.5), cp(-4, -80, 2.6, 7.2),
    cp(0, -200, 3.6, 7), cp(38, -300, 6, 6.8), cp(122, -352, 9, 6.6),
    cp(214, -330, 12.5, 6.4), cp(292, -276, 16, 6.2), cp(378, -276, 20, 6.2),
    cp(446, -340, 24, 6.2), cp(530, -388, 28, 6.4), cp(616, -396, 31.5, 7),
    cp(667, -368, 34, 7.8), cp(664, -320, 35.4, 7.8), cp(610, -290, 37, 7), cp(546, -232, 38.6, 6.4),
    cp(500, -150, 40.5, 6.4), cp(500, -66, 43, 6.4), cp(570, -14, 45, 6.4),
    cp(662, 14, 45.5, 6.4), cp(728, 78, 44.5, 6.4), cp(742, 168, 42, 6.4),
    cp(722, 268, 38, 6.4), cp(682, 360, 34, 6.4), cp(612, 440, 30, 6.4),
    cp(530, 512, 25.5, 6.4), cp(446, 560, 20, 6.4), cp(368, 562, 16, 6.4),
    cp(318, 522, 13, 6.6), cp(276, 474, 10.6, 6.6), cp(214, 470, 8, 6.4), cp(164, 516, 6.2, 6.6), cp(112, 562, 4.8, 6.8),
    cp(48, 556, 3.6, 7.2), cp(8, 480, 2.8, 7.5),
  ],
  zones: [
    { from: 0, to: 5, name: 'lakeside' }, { from: 5, to: 11, name: 'maples' }, { from: 11, to: 17, name: 'shrine' }, { from: 17, to: 21.3, name: 'cliff' },
    { from: 21.3, to: 23.35, name: 'tunnel' }, { from: 23.35, to: 23.75, name: 'cliff' }, { from: 23.75, to: 25.4, name: 'bridge' },
    { from: 25.4, to: 30.6, name: 'village' }, { from: 30.6, to: 35, name: 'sakura' },
  ],
  surface: 'road', beside: 'verge', paved: new Set(['tunnel', 'bridge', 'village']), grip: 1, kerbs: true, bank: [5, 0.075], rough: 0, features: [],
  barrier: (zone, side) => {
    switch (zone) {
      case 'tunnel': return 'tunnel';
      case 'bridge': return 'bridge';
      case 'village': return 'stone';
      case 'cliff': return side < 0 ? 'armco' : 'stone';
      case 'shrine': return 'timber';
      case 'lakeside': return side < 0 ? 'armco' : 'concrete';
      default: return 'armco';
    }
  },
  margin: (zone, _side, noise, bend) => {
    const base = zone === 'tunnel' ? 1.3 : zone === 'bridge' ? 1.1 : zone === 'village' ? 2.4 : zone === 'cliff' ? 2.6 : 4.6 + noise * 2.2;
    return base + (zone === 'tunnel' || zone === 'bridge' || zone === 'village' ? 0 : bend * 5);
  },
};
