import { CanvasTexture, SRGBColorSpace } from 'three';

/** Trackside boards. Every name here is invented for this game. */
export interface Board { readonly text: string; readonly bg: string; readonly fg: string }
const BOARDS: readonly Board[] = [
  { text: 'BUTTERLOOP', bg: '#f2b632', fg: '#1b1a17' }, { text: 'DRAGON PASS', bg: '#a8200d', fg: '#fbeedb' }, { text: 'TANUKI TYRES', bg: '#17252b', fg: '#f3efe4' },
  { text: 'YUZU FIZZ', bg: '#f7f1df', fg: '#c65a11' }, { text: 'PLUM & PINE', bg: '#2d4a37', fg: '#f4e6c8' }, { text: 'NIGHT HERON OIL', bg: '#1c2f52', fg: '#ffd27a' },
  { text: 'KOI CLUTCHES', bg: '#e9e4d8', fg: '#a8200d' }, { text: 'BLUE KITE RADIO', bg: '#1f6fa8', fg: '#f4f1e8' }, { text: 'ONIGIRI EXPRESS', bg: '#1b1b1e', fg: '#f2b632' }, { text: 'STAG BEETLE TOOLS', bg: '#3f5a2a', fg: '#f3ecd6' }, { text: 'MOCHI TELECOM', bg: '#d8557a', fg: '#fff6ee' }, { text: 'THUNDER DRUM', bg: '#5a2a7a', fg: '#ffd84a' },
];
export const BOARD_COUNT = BOARDS.length;

/** A vertical strip of boards, one per row. */
export function boardTexture(boards: readonly Board[] = BOARDS): CanvasTexture {
  const w = 1024, h = 128, c = document.createElement('canvas'); c.width = w; c.height = h * boards.length;
  const g = c.getContext('2d')!;
  boards.forEach((b, i) => {
    g.fillStyle = b.bg; g.fillRect(0, i * h, w, h);
    g.fillStyle = b.fg; g.globalAlpha = 0.9; g.fillRect(0, i * h + h - 12, w, 6); g.globalAlpha = 1;
    // Slanted bars either side of the name.
    for (let k = 0; k < 4; k++) for (const s of [0, 1]) { const x = s ? w - 34 - k * 22 : 20 + k * 22; g.beginPath(); g.moveTo(x + 10, i * h + 26); g.lineTo(x + 22, i * h + 26); g.lineTo(x + 6, i * h + 98); g.lineTo(x - 6, i * h + 98); g.fill(); }
    g.font = 'italic 900 78px "Arial Black", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(w / 2, i * h + h / 2 - 2); g.scale(Math.min(1.25, 760 / g.measureText(b.text).width), 1); g.fillText(b.text, 0, 0); g.restore();
  });
  return finish(c);
}

export function finish(c: HTMLCanvasElement): CanvasTexture { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; return t; }

/** Woven wire for the catch fence. */
export function fenceTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128); g.strokeStyle = 'rgba(190,196,202,1)'; g.lineWidth = 3.4;
  for (let i = -4; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 128); g.stroke(); g.beginPath(); g.moveTo(i * 32 + 128, 0); g.lineTo(i * 32, 128); g.stroke(); }
  const t = finish(c); t.wrapS = t.wrapT = 1000; return t;
}

export function gantryTexture(text = 'DRAGON PASS'): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 192; const g = c.getContext('2d')!;
  g.fillStyle = '#16171a'; g.fillRect(0, 0, 2048, 192); g.fillStyle = '#b3260f'; g.fillRect(0, 170, 2048, 22);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 6; k++) if ((j + k) % 2 === 0) { g.fillStyle = '#ece9e2'; g.fillRect((i ? 2048 - 6 * 42 : 0) + k * 42, j * 42, 42, 42); }
  g.fillStyle = '#ece9e2'; g.font = 'italic 900 128px "Arial Black", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 1024, 88);
  return finish(c);
}
