// Kamikiri R, the paint: scythes in the second colour over a dark spine, invented sponsors, number 55.
// Edges that cross a shoulder run at a constant z in the side and in the top view (see build-cars-proto-livery.mjs).
import { ACCENT as RED, BLACK as INK, NONE, smooth, WHITE } from './build-cars-livery.mjs';

export const trackcarLivery = {
  box: [1.02, 2.40, 0.05, 1.18],
  design(l) {
    l.sides((v) => {
      v.poly([[1.62, 0], [2.4, 0], [2.4, 0.86], [1.62, 0.86]], INK); v.poly([[1.52, 0.4], [1.595, 0.4], [1.595, 0.86], [1.52, 0.86]], RED); v.poly([[1.955, 0], [1.985, 0], [1.985, 0.86], [1.955, 0.86]], WHITE); v.poly([[1.995, 0], [2.075, 0], [2.075, 0.86], [1.995, 0.86]], NONE); v.text([1.785, 0.612], 0.056, 'YUZU FIZZ', WHITE, { font: 'block', skew: 8, stretch: 0.62 });
      v.text([0.02, 0.512], 0.046, 'TANUKI TYRES', INK, { font: 'block', skew: 8, stretch: 0.9 });
      // Engine cover and fin.
      v.disc([0.535, 0.800], 0.096, INK); v.disc([0.535, 0.800], 0.088, WHITE); v.text([0.535, 0.800], 0.096, '55', INK, { font: 'block', skew: 6, stretch: 0.86 });
      v.poly([[0.8, 0.95], [2.3, 0.62], [2.3, 1.18], [0.8, 1.18]], INK); v.text([1.42, 1.010], 0.086, 'KAMIKIRI', WHITE, { font: 'block', skew: 12, stretch: 0.92 }); v.line([[0.98, 0.945], [1.95, 0.945]], [0.004, 0.014], RED);
      v.poly([[1.8, 0.985], [2.4, 0.985], [2.4, 1.18], [1.8, 1.18]], WHITE); v.poly([[1.8, 0.985], [2.4, 0.985], [2.4, 1.003], [1.8, 1.003]], RED); v.text([2.14, 1.068], 0.088, '55', INK, { font: 'block', skew: 6 }); v.poly([[1.8, 0.8], [2.4, 0.8], [2.4, 0.985], [1.8, 0.985]], INK);
    });
    const t = l.top;
    t.poly(smooth([[-2.4, -0.05], [-1.9, -0.085], [-1.4, -0.12], [-1.0, -0.20], [-1.0, 0.20], [-1.4, 0.12], [-1.9, 0.085], [-2.4, 0.05]], false), INK);
    l.halves((v, sg) => {
      // The scythe: from the nose along the spine, out over the shoulder, back to a point.
      v.poly(smooth([[-2.4, sg * 0.055], [-1.9, sg * 0.092], [-1.4, sg * 0.130], [-1.05, sg * 0.205], [-0.98, sg * 0.30], [-1.1, sg * 0.235], [-1.45, sg * 0.165], [-1.9, sg * 0.118], [-2.4, sg * 0.078]], false), RED);
      v.text([1.18, sg * 0.735], 0.080, 'KAMIKIRI', INK, { font: 'block', dir: sg < 0 ? 0 : 180, stretch: 0.72, skew: 8 });
      for (const [a, b, c] of [[1.52, 1.595, RED], [1.62, 2.4, INK]]) v.poly([[a, sg * 0.0], [b, sg * 0.0], [b, sg * 1.1], [a, sg * 1.1]], c);
      v.text([1.80, sg * 0.67], 0.150, '55', WHITE, { font: 'block', dir: 'back', stretch: 0.8 });
      for (const [a, b, c] of [[1.955, 1.985, WHITE], [1.995, 2.075, NONE]]) v.poly([[a, 0], [b, 0], [b, sg * 1.1], [a, sg * 1.1]], c);
    });
    t.poly([[-0.42, -0.44], [-0.165, -0.44], [-0.165, 0.44], [-0.42, 0.44]], INK); t.text([-0.265, 0], 0.062, 'BUTTERLOOP', WHITE, { font: 'block', dir: -90 });
    t.disc([-1.62, 0], 0.112, INK); t.disc([-1.62, 0], 0.104, WHITE); t.text([-1.62, 0], 0.115, '55', INK, { dir: -90, stretch: 0.82 });
    t.text([2.285, 0], 0.052, 'BENTO FREIGHT', WHITE, { font: 'block', dir: 'back', spacing: 6 });
    l.rear.poly([[-1.1, 0], [1.1, 0], [1.1, 1.3], [-1.1, 1.3]], INK);
  },
};
