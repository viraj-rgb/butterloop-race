// Tengu 9, the paint: a long nose stripe in the second colour, a black tail that ends in feathers, invented sponsors.
// The picture is projected from the side below the shoulders and from above on them, so every edge that crosses a shoulder runs at a
// constant z in both views, and lettering stays clear of the change.
import { ACCENT as RED, BLACK as INK, smooth, WHITE } from './build-cars-livery.mjs';

/** Where the black tail begins on the shoulders and above. */
const TAIL = 0.96, BANDS = [[-0.115, -0.045, RED], [-0.030, -0.008, WHITE]];
/** A feather that points forwards: tip z, height, how far back it goes, half width. */
const feather = (z, y, len, w, dip) => smooth([[z, y], [z + len * 0.10, y + w * 0.75 - dip * 0.05], [z + len * 0.4, y + w - dip * 0.25], [z + len, y + w * 0.8 - dip], [z + len, y - w * 0.8 - dip], [z + len * 0.4, y - w - dip * 0.25], [z + len * 0.10, y - w * 0.75 - dip * 0.05]], true);
const disc = (v, p, r, size, opts) => { v.disc(p, r, INK); v.disc(p, r * 0.925, WHITE); v.text(p, size, '9', INK, opts); };

export const protoLivery = {
  box: [1.0, 2.54, 0.05, 1.10],
  design(l) {
    l.sides((v) => {
      v.poly([[TAIL, 0], [2.54, 0], [2.54, 1.10], [TAIL, 1.10]], INK); for (const [a, b, c] of BANDS) v.poly([[TAIL + a, 0.40], [TAIL + b, 0.40], [TAIL + b, 1.10], [TAIL + a, 1.10]], c);
      // Feathers reach forwards from the black below the shoulder, over each other like roof tiles.
      for (const [z, y, c] of [[0.66, 0.540, RED], [0.58, 0.480, WHITE], [0.66, 0.425, INK], [0.44, 0.355, RED], [0.18, 0.300, WHITE], [-0.02, 0.245, INK], [0.30, 0.205, RED]].reverse()) v.poly(feather(z, y, 1.25 - z, 0.040, -0.01), c);
      for (const [z, y] of [[0.70, 0.540], [0.62, 0.480], [0.50, 0.355], [0.26, 0.300]]) v.line([[z, y], [1.2, y + 0.006]], [0.003, 0.007], INK);
      disc(v, [0.300, 0.455], 0.128, 0.165, { font: 'block', skew: 6 });
      v.text([2.11, 0.520], 0.040, 'KOI', RED, { font: 'block', skew: 8 }); v.text([2.11, 0.483], 0.020, 'CLUTCHES', WHITE, { font: 'plain' }); v.text([2.11, 0.432], 0.034, 'YUZU', WHITE, { font: 'block', skew: 8 }); v.text([2.11, 0.392], 0.034, 'FIZZ', WHITE, { font: 'block', skew: 8 });
      v.poly([[-2.4, 0], [-1.95, 0], [-1.95, 0.262], [-2.4, 0.262]], INK); v.text([-2.09, 0.222], 0.030, 'HOSHI', WHITE, { font: 'block' });
      for (const [a, b, c] of [[1.86, 1.93, RED], [1.945, 1.965, WHITE]]) v.poly([[a, 0.58], [b, 0.58], [b, 0.86], [a, 0.86]], c);
      // Fin and end plates.
      v.text([1.52, 0.955], 0.108, 'TENGU', WHITE, { font: 'block', skew: 12 }); v.line([[1.18, 0.885], [1.9, 0.885]], 0.010, RED);
      v.poly([[2.0, 0.90], [2.54, 0.90], [2.54, 1.10], [2.0, 1.10]], WHITE); v.poly([[2.0, 0.90], [2.54, 0.90], [2.54, 0.918], [2.0, 0.918]], RED); v.text([2.30, 0.995], 0.115, '9', INK, { font: 'block', skew: 6 });
    });
    const t = l.top, W = [[-2.54, 0.080], [-2.0, 0.098], [-1.5, 0.130], [-1.05, 0.170], [-0.3, 0.190], [TAIL, 0.150]], edge = (k, d) => smooth(W, false).map(([z, x]) => [z, k * (x + d)]);
    t.poly([...edge(1, 0), ...edge(-1, 0).reverse()], RED); for (const k of [1, -1]) { t.poly([...edge(k, 0.018), ...edge(k, 0.036).reverse()], WHITE); t.poly([...edge(k, 0.048), ...edge(k, 0.056).reverse()], INK); }
    t.poly([[TAIL, -1.05], [2.54, -1.05], [2.54, 1.05], [TAIL, 1.05]], INK); for (const [a, b, c] of BANDS) t.poly([[TAIL + a, -1.05], [TAIL + b, -1.05], [TAIL + b, 1.05], [TAIL + a, 1.05]], c);
    for (const [a, b, c] of [[1.86, 1.93, RED], [1.945, 1.965, WHITE]]) for (const k of [1, -1]) t.poly([[a, k * 0.36], [b, k * 0.36], [b, k * 1.05], [a, k * 1.05]], c);
    t.poly([[1.0, -0.018], [2.3, -0.05], [2.3, 0.05], [1.0, 0.018]], RED);
    disc(t, [-1.52, 0], 0.128, 0.165, { dir: -90 }); t.text([-1.99, 0], 0.080, 'TENGU', INK, { font: 'block', dir: -90, stretch: 0.50 });
    l.halves((v, sg) => { v.text([-1.165, sg * 0.735], 0.050, 'TANUKI TYRES', WHITE, { font: 'block', dir: sg < 0 ? 0 : 180, stretch: 0.80 }); v.text([2.075, sg * 0.68], 0.155, '9', WHITE, { font: 'block', dir: 'back' }); });
    t.poly([[-0.34, -0.6], [-0.105, -0.6], [-0.105, 0.6], [-0.34, 0.6]], INK); t.text([-0.205, 0], 0.062, 'BUTTERLOOP 24', WHITE, { font: 'block', dir: -90 });
    t.text([2.455, 0], 0.050, 'BENTO FREIGHT', WHITE, { font: 'block', dir: 'back', spacing: 6 });
    l.rear.poly([[-1.1, 0], [1.1, 0], [1.1, 1.2], [-1.1, 1.2]], INK); l.rear.text([0, 0.535], 0.026, 'BENTO FREIGHT', WHITE, { font: 'block', spacing: 4 });
  },
};
