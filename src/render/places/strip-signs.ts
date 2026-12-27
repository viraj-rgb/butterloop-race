import { MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { mood } from '../environment.ts';
import { finish } from '../signs.ts';
import { type Atlas, type Printed, SPONSORS } from './ring-kit.ts';

/** Everything printed or lit up on the airfield, one row of 2048 x 128 each. */

const W = 2048, H = 128;
/** Cells, 128 wide. */
export const MARK_WORDS = ['60', '330', '660', '1000', '1320'] as const;
const FACE = '"Arial Black", "Segoe UI", sans-serif';

export function stripAtlas(): Printed {
  const drawers: [string, (g: CanvasRenderingContext2D, y: number) => void][] = [], add = (name: string, draw: (g: CanvasRenderingContext2D, y: number) => void) => drawers.push([name, draw]);
  const text = (g: CanvasRenderingContext2D, t: string, x: number, y: number, maxW: number, px: number, fill: string, italic = false): void => {
    g.font = `${italic ? 'italic ' : ''}900 ${px}px ${FACE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill;
    g.save(); g.translate(x, y); g.scale(Math.min(1.2, maxW / g.measureText(t).width), 1); g.fillText(t, 0, 0); g.restore();
  };
  const wear = (g: CanvasRenderingContext2D, y: number, seed: number, n: number): void => { // paint flaked off by weather
    let k = seed; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    g.fillStyle = 'rgba(40,36,32,0.55)'; for (let i = 0; i < n; i++) g.fillRect(rnd() * W, y + rnd() * H, 2 + rnd() * 16, 1 + rnd() * 3);
  };
  for (const s of SPONSORS) {
    const own = s.text === 'SUZAKU RING', t = own ? 'RAVEN FIELD' : s.text, bg = own ? '#14161b' : s.bg, fg = own ? '#f2b632' : s.fg;
    add(s.text, (g, y) => { g.fillStyle = bg; g.fillRect(0, y, W, H); g.fillStyle = fg; g.fillRect(0, y + 8, W, 5); g.fillRect(0, y + H - 13, W, 5); g.beginPath(); g.moveTo(40, y + 28); g.lineTo(150, y + 64); g.lineTo(40, y + 100); g.fill(); g.beginPath(); g.moveTo(W - 40, y + 28); g.lineTo(W - 150, y + 64); g.lineTo(W - 40, y + 100); g.fill(); text(g, t, W / 2, y + 66, 1560, 88, fg, true); });
  }
  const chequer = (g: CanvasRenderingContext2D, x: number, y: number, n: number): void => { for (let j = 0; j < 4; j++) for (let k = 0; k < n; k++) { g.fillStyle = (j + k) % 2 ? '#0d0e11' : '#ece9e2'; g.fillRect(x + k * 32, y + j * 32, 32, 32); } };
  add('name', (g, y) => { g.fillStyle = '#0d0e11'; g.fillRect(0, y, W, H); g.fillStyle = '#f2b632'; g.fillRect(0, y, W, 8); g.fillRect(0, y + H - 8, W, 8); text(g, 'RAVEN FIELD DRAG STRIP', W / 2, y + 66, 1900, 92, '#f4efe2'); });
  add('finish', (g, y) => { g.fillStyle = '#0d0e11'; g.fillRect(0, y, W, H); chequer(g, 0, y, 18); chequer(g, W - 18 * 32, y, 18); text(g, 'FINISH', W / 2, y + 66, 800, 110, '#f4efe2'); });
  add('lanes', (g, y) => { for (const [i, t] of ['LEFT LANE', 'RIGHT LANE'].entries()) { g.fillStyle = '#0d0e11'; g.fillRect(i * W / 2, y, W / 2, H); g.fillStyle = i ? '#e45a14' : '#5a86a8'; g.fillRect(i * W / 2, y + H - 12, W / 2, 12); text(g, t, W * (0.25 + 0.5 * i), y + 58, 900, 92, '#f4efe2'); } });
  // Distances in feet, as painted on every strip, then hangar numbers on doors.
  add('marks', (g, y) => {
    MARK_WORDS.forEach((t, i) => { const x = i * 128; g.fillStyle = '#f2b632'; g.fillRect(x, y, 128, 128); g.fillStyle = '#0d0e11'; g.fillRect(x + 6, y + 6, 116, 116); text(g, t, x + 64, y + 54, 104, 62, '#f4efe2'); text(g, 'FT', x + 64, y + 102, 60, 28, '#f2b632'); });
    for (let i = 0; i < 9; i++) { const x = (i + 5) * 128; g.clearRect(x, y, 128, 128); text(g, String(i + 1), x + 64, y + 70, 110, 132, '#e8e2d2'); }
    // An arrow-head warning cell and a plain chequer cell.
    g.save(); g.beginPath(); g.rect(14 * 128, y, 128, 128); g.clip(); g.fillStyle = '#f2b632'; g.fillRect(14 * 128, y, 128, 128); g.fillStyle = '#0d0e11'; for (let k = -2; k < 4; k++) { g.beginPath(); g.moveTo(14 * 128 + k * 52, y + 128); g.lineTo(14 * 128 + k * 52 + 26, y + 128); g.lineTo(14 * 128 + k * 52 + 154, y); g.lineTo(14 * 128 + k * 52 + 128, y); g.fill(); } g.restore();
    chequer(g, 15 * 128, y, 4);
  });
  add('works', (g, y) => { g.fillStyle = '#7a2417'; g.fillRect(0, y, W, H); text(g, 'RAVEN AERO WORKS', W / 2, y + 66, 1800, 104, '#e8dcc2'); wear(g, y, 77, 420); });
  add('food', (g, y) => { for (const [i, [t, bg, fg]] of ([['NOODLES', '#c2271a', '#ffe9b8'], ['GRILL', '#1d1b1a', '#ffb23c'], ['COLD YUZU', '#f0c22e', '#1b1a17'], ['HOT TEA', '#1f5a46', '#f3ecd6']] as const).entries()) { g.fillStyle = bg; g.fillRect(i * 512, y, 512, H); text(g, t, i * 512 + 256, y + 66, 460, 84, fg); } });
  add('teams', (g, y) => { for (const [i, [t, bg, fg]] of ([['QUIET THUNDER', '#17252b', '#f3efe4'], ['TWO CROWS', '#f2b632', '#14161b'], ['LATE BRAKERS', '#8a1f33', '#fbeedb'], ['HALF MOON GARAGE', '#24486f', '#f4f1e8']] as const).entries()) { g.fillStyle = bg; g.fillRect(i * 512, y, 512, H); text(g, t, i * 512 + 256, y + 66, 460, 70, fg, true); } });

  const c = document.createElement('canvas'); c.width = W / 2; c.height = H * drawers.length; const g = c.getContext('2d')!; g.scale(0.5, 1);
  drawers.forEach(([, draw], i) => draw(g, i * H));
  const total = c.height, at = new Map(drawers.map(([name], i) => [name, i])), tex = finish(c);
  const atlas: Atlas = {
    row: (name) => { const r = at.get(name); if (r === undefined) throw new Error(`No such sign: ${name}`); return [0, 1 - ((r + 1) * H - 2) / total, 1, 1 - (r * H + 2) / total]; },
    cell: (name, i) => { const [, v0, , v1] = atlas.row(name); return [(i * 128 + 3) / W, v0, ((i + 1) * 128 - 3) / W, v1]; },
  };
  // Signs over the road are lit from inside; how brightly depends on the hour.
  const screen = new MeshBasicMaterial({ map: tex }); screen.color.setScalar(1.5 * (mood.glow ?? 1));
  return { sign: new MeshStandardMaterial({ map: tex, roughness: 0.55, alphaTest: 0.5 }), screen, atlas };
}
/** Part of a row, `i` of `n` equal pieces. */
export const slice = (atlas: Atlas, name: string, i: number, n: number): [number, number, number, number] => { const [, v0, , v1] = atlas.row(name); return [(i + 0.004) / n, v0, (i + 0.996) / n, v1]; };
