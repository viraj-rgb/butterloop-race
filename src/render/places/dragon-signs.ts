import { type CanvasTexture } from 'three';
import { finish } from '../signs.ts';

/** One sheet with every small board of Dragon Pass. All names are invented for this game. */
type Cell = readonly [number, number, number, number];
const WIDE = [['MOSSY KETTLE TEA', '#3a2618', '#f0dcae'], ['NAGIRO NOODLES', '#8f1c12', '#f6ead2'], ['OLD HERON BATHS', '#1f3f5c', '#f2ead8'], ['TOMBO LANTERNS', '#e9dfc8', '#7c1a0c'], ['KESTREL & SON TOOLS', '#26402f', '#f0e4c4'], ['PERSIMMON BAKERY', '#c9732a', '#fff4e0'], ['HARUMO RICE', '#ece4d2', '#2a2320'], ['SLOW BOAT BOOKS', '#41305a', '#f1e6cf']] as const;
const TALL = [['KASUMO', '#7c1a0c', '#f4e6c8'], ['ORIBE', '#f0e6cf', '#241712'], ['TANZU', '#24486f', '#f6efdf'], ['MIZORA', '#2f5a45', '#f4ecd6'], ['HOTARI', '#241712', '#e8b45a'], ['YUBARO', '#d79a34', '#241712'], ['SENRI', '#ece9e2', '#8f1c12'], ['KUROBE', '#3b3f45', '#f0e4c4']] as const;
const BOARD = [['TODAY  SWEET YAM  300', '#23312a', '#e9efe4'], ['RACE DAY  HOT TEA', '#2a2622', '#f0dcae'], ['WISHES', '#c49a63', '#4a2612'], ['PADDOCK', '#17252b', '#f3efe4']] as const;
const S = 1024, W = S / 2, H = 112, tallTop = H * 4 + 8, tallH = 420;

export const SIGN_CELLS: { readonly wide: readonly Cell[]; readonly tall: readonly Cell[]; readonly board: readonly Cell[] } = {
  wide: WIDE.map((_, i): Cell => { const x = (i % 2) * W, y = Math.floor(i / 2) * H; return [(x + 3) / S, 1 - (y + H - 3) / S, (x + W - 3) / S, 1 - (y + 3) / S]; }),
  tall: TALL.map((_, i): Cell => { const x = i * (S / 8), y = tallTop; return [(x + 3) / S, 1 - (y + tallH - 3) / S, (x + S / 8 - 3) / S, 1 - (y + 3) / S]; }),
  board: BOARD.map((_, i): Cell => { const x = i * (S / 4), y = tallTop + tallH + 8; return [(x + 3) / S, 1 - (S - 5) / S, (x + S / 4 - 3) / S, 1 - (y + 3) / S]; }),
};

export function signSheet(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; g.fillStyle = '#6b5a45'; g.fillRect(0, 0, S, S); g.textAlign = 'center'; g.textBaseline = 'middle';
  const plate = (x: number, y: number, w: number, h: number, bg: string, fg: string) => {
    g.fillStyle = bg; g.fillRect(x, y, w, h); g.globalAlpha = 0.10; g.fillStyle = '#000';
    // Grain and weather: thin long strokes, darker towards the bottom edge.
    for (let i = 0; i < 40; i++) { const v = (Math.sin(i * 91.7 + x + y) * 0.5 + 0.5) * h; g.fillRect(x, y + v, w, 1 + (i % 3)); } g.fillRect(x, y + h * 0.86, w, h * 0.14); g.globalAlpha = 0.85; g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(x + 9, y + 9, w - 18, h - 18); g.globalAlpha = 1; g.fillStyle = fg;
  };
  const fit = (text: string, x: number, y: number, wide: number, size: number) => { g.save(); g.font = `700 ${size}px Georgia, "Times New Roman", serif`; g.translate(x, y); g.scale(Math.min(1.1, wide / g.measureText(text).width), 1); g.fillText(text, 0, 0); g.restore(); };
  WIDE.forEach(([t, bg, fg], i) => { const x = (i % 2) * W, y = Math.floor(i / 2) * H; plate(x, y, W, H, bg, fg); fit(t, x + W / 2, y + H / 2 + 3, W - 60, 54); });
  TALL.forEach(([t, bg, fg], i) => { const w = S / 8, x = i * w; plate(x, tallTop, w, tallH, bg, fg); const step = (tallH - 50) / t.length; [...t].forEach((ch, k) => fit(ch, x + w / 2, tallTop + 25 + step * (k + 0.5) + 2, w * 0.7, Math.min(66, step * 1.05))); });
  BOARD.forEach(([t, bg, fg], i) => { const w = S / 4, x = i * w, y = tallTop + tallH + 8, h = S - y; plate(x, y, w, h, bg, fg); const parts = t.split('  '); parts.forEach((q, k) => fit(q, x + w / 2, y + (h * (k + 0.5)) / parts.length + 2, w - 50, 38)); });
  return finish(c);
}
