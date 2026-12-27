import { CanvasTexture, Color, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { mulberry32 } from '../../core/math.ts';
import { mood } from '../environment.ts';
import { patchMaterial } from '../shader-chunks.ts';

/** Painted lettering and neon signs of the docks. Every name and word here is invented or generic. */
export type Cell = readonly [number, number, number, number];

export const LINES = [
  { name: 'KAIRO LINES', colour: '#b9562a', ink: '#f2efe8' }, { name: 'TSUBAME', colour: '#27496f', ink: '#f2efe8' }, { name: 'OKAMI MARINE', colour: '#76302a', ink: '#f2efe8' },
  { name: 'HOKUSEI', colour: '#3a6a50', ink: '#f2efe8' }, { name: 'SEA BREAM', colour: '#b9972f', ink: '#1a1a1a' }, { name: 'NORTH PEARL', colour: '#8d9396', ink: '#1f2d4a' },
  { name: 'MINATO', colour: '#3a7fa8', ink: '#f2efe8' }, { name: 'AOI KAITO', colour: '#54406a', ink: '#f2efe8' }, { name: 'RED HERON', colour: '#9c3a2a', ink: '#f2efe8' }, { name: 'KUJIRA', colour: '#2a2d33', ink: '#e8c13a' },
] as const;

const LABEL_ROWS = 16;
/** Cell i of the lettering atlas: two columns of sixteen strips. */
export const labelCell = (i: number): Cell => { const col = i % 2, row = Math.floor(i / 2); return [col * 0.5, 1 - (row + 1) / LABEL_ROWS, col * 0.5 + 0.5, 1 - row / LABEL_ROWS]; };
export const LABEL = { line: 0, number: 10, words: 22, hazard: 28, gate: 29 } as const;
const WORDS = ['WAREHOUSE 07', 'BERTH 3', 'YARD B', 'SHED 12', 'REEFER', 'MAX GROSS 30480 KG'];

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!]; }
function texture(c: HTMLCanvasElement): CanvasTexture { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; }
const fit = (g: CanvasRenderingContext2D, text: string, max: number): number => Math.min(1, max / Math.max(1, g.measureText(text).width));

/** White stencil lettering on a clear background; vertex colour tints it. */
export function labelMaterial(): MeshStandardMaterial {
  const [c, g] = canvas(2048, 2048), rnd = mulberry32(77), H = 1024 / LABEL_ROWS; g.scale(2, 2);
  const put = (i: number, draw: (x: number, y: number) => void) => { const col = i % 2, row = Math.floor(i / 2); g.save(); g.translate(col * 512, row * H); draw(0, 0); g.restore(); };
  g.fillStyle = '#ffffff'; g.textBaseline = 'middle';
  LINES.forEach((l, i) => put(LABEL.line + i, () => {
    g.font = '900 44px "Arial Black", "Segoe UI", sans-serif'; const k = fit(g, l.name, 400);
    g.beginPath(); g.arc(34, H / 2, 22, 0, Math.PI * 2); g.lineWidth = 7; g.strokeStyle = '#fff'; g.stroke();
    g.beginPath(); g.moveTo(20, H / 2 + 8); g.lineTo(34, H / 2 - 12); g.lineTo(48, H / 2 + 8); g.fill();
    g.save(); g.translate(70, H / 2 + 2); g.scale(k, 1); g.fillText(l.name, 0, 0); g.restore();
  }));
  for (let i = 0; i < 12; i++) put(LABEL.number + i, () => {
    const owner = ['KRLU', 'TSBU', 'OKMU', 'HKSU', 'SBRU', 'NPLU', 'MNTU', 'AOKU', 'RDHU', 'KJRU', 'TSBU', 'KRLU'][i]!, n = String(Math.floor(rnd() * 900000) + 100000), text = `${owner} ${n} ${Math.floor(rnd() * 10)}`;
    g.font = '700 40px "Consolas", "Courier New", monospace'; g.save(); g.translate(14, H / 2 + 2); g.scale(fit(g, text, 380), 1); g.fillText(text, 0, 0); g.restore();
    g.font = '700 26px "Consolas", monospace'; g.fillText(['45G1', '22G1', '42R1', '45R1'][i % 4]!, 420, H / 2 + 2);
  });
  WORDS.forEach((w, i) => put(LABEL.words + i, () => { g.font = '900 46px "Arial Black", sans-serif'; g.save(); g.translate(16, H / 2 + 2); g.scale(fit(g, w, 470), 1); g.fillText(w, 0, 0); g.restore(); }));
  put(LABEL.hazard, () => { for (let x = -64; x < 512; x += 48) { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x, H); g.lineTo(x + 24, H); g.lineTo(x + 24 + H, 0); g.lineTo(x + H, 0); g.fill(); } });
  put(LABEL.gate, () => { g.fillRect(0, 0, 512, H); g.fillStyle = '#000'; g.font = '900 40px "Arial Black", sans-serif'; g.fillText('DEAD SLOW  ·  10 KM/H', 20, H / 2 + 2); });
  // Paint flakes off along the folds of the steel and wherever something scraped past.
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  for (let i = 0; i < 5200; i++) { const x = rnd() * 1024, y = rnd() * 1024, s = rnd() ** 3 * 5 + 0.4; g.globalAlpha = 0.5 + rnd() * 0.5; g.fillRect(x, y, s * (0.5 + rnd()), s * (0.6 + rnd() * 1.6)); }
  for (let i = 0; i < 260; i++) { g.globalAlpha = 0.35 + rnd() * 0.5; g.fillRect(rnd() * 1024, rnd() * 1024, 0.6 + rnd() * 1.3, 12 + rnd() * 40); }
  for (let i = 0; i < 70; i++) { g.globalAlpha = 0.8; g.fillRect(rnd() * 1024, rnd() * 1024, 20 + rnd() * 70, 0.5 + rnd()); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const mat = new MeshStandardMaterial({ map: texture(c), vertexColors: true, alphaTest: 0.42, roughness: 0.55, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return mat;
}

// Neon ---------------------------------------------------------------------

const SIGN = 2048;
interface Rect { x: number; y: number; w: number; h: number }
const cellOf = (r: Rect): Cell => [r.x / SIGN, 1 - (r.y + r.h) / SIGN, (r.x + r.w) / SIGN, 1 - r.y / SIGN];

/** Upright shop signs: generic words (noodles, grilled skewers, tavern, karaoke, coffee, night market, port, sweets). */
const UPRIGHT = [['ラーメン', '#ff3d6e'], ['やきとり', '#ffb03a'], ['居酒屋', '#38e0ff'], ['カラオケ', '#c86bff'], ['珈琲', '#5dff9c'], ['夜市', '#ff5a3a'], ['港町', '#4aa8ff'], ['甘味', '#ff7ad9']] as const;
const SHOPS = [['MOON NOODLE', '#ffcf4a'], ['TAKO TAKO', '#ff5a7a'], ['KITSUNE BAR', '#ff8a3a'], ['DOCK 9', '#3ae0ff'], ['NEKO CAFE', '#ff7ad9'], ['HARBOUR GRILL', '#ffb03a'], ['SUSHI 24H', '#5dff9c'], ['PACHI-PACHI', '#c86bff'], ['NIGHT MARKET', '#ff3d6e'], ['UMI HOTEL', '#4aa8ff'], ['LUCKY GYOZA', '#ffd23a'], ['OPEN', '#ff4a4a']] as const;
const TOWERS = [['KAIRO', '#ff3d3d'], ['TSUBAME BANK', '#4aa8ff'], ['HOKUSEI', '#5dff9c'], ['MINATO TV', '#ff7ad9'], ['AOI', '#ffcf4a'], ['RED HERON', '#ff5a3a'], ['UMI', '#38e0ff'], ['OKAMI', '#c86bff']] as const;

export const SIGNS = {
  gantry: cellOf({ x: 0, y: 0, w: SIGN, h: 256 }),
  upright: UPRIGHT.map((_, i) => cellOf({ x: i * 160, y: 256, w: 160, h: 640 })),
  shop: SHOPS.map((_, i) => cellOf({ x: (i % 4) * 512, y: 896 + Math.floor(i / 4) * 160, w: 512, h: 160 })),
  /** Arrow right, arrow left, chevrons right, chevrons left, then plain glowing panels in four colours. */
  arrow: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellOf({ x: i * 256, y: 1376, w: 256, h: 256 })),
  tower: TOWERS.map((_, i) => cellOf({ x: (i % 4) * 512, y: 1632 + Math.floor(i / 4) * 192, w: 512, h: 192 })),
  colours: [...UPRIGHT.map((u) => u[1]), ...SHOPS.map((s) => s[1])],
};
export const UPRIGHT_COUNT = UPRIGHT.length, SHOP_COUNT = SHOPS.length, TOWER_COUNT = TOWERS.length;

function glowText(g: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string, size: number, max: number, font = '"Arial Black", "Segoe UI", sans-serif', vertical = false): void {
  g.font = `900 ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const draw = (blur: number, style: string, width: number) => {
    g.shadowBlur = blur; g.shadowColor = colour; g.strokeStyle = style; g.fillStyle = style; g.lineWidth = width;
    if (vertical) { const chars = [...text], step = Math.min(size * 1.12, max / chars.length); chars.forEach((ch, i) => { g.strokeText(ch, x, y + (i - (chars.length - 1) / 2) * step); g.fillText(ch, x, y + (i - (chars.length - 1) / 2) * step); }); }
    else { g.save(); g.translate(x, y); g.scale(fit(g, text, max), 1); g.strokeText(text, 0, 0); g.fillText(text, 0, 0); g.restore(); }
  };
  draw(28, colour, size * 0.12); draw(10, colour, size * 0.05); g.shadowBlur = 0; g.globalAlpha = 0.85; draw(0, '#fff6f0', size * 0.015); g.globalAlpha = 1;
}

function backing(g: CanvasRenderingContext2D, r: Rect, colour: string): void {
  g.fillStyle = '#07070b'; g.fillRect(r.x, r.y, r.w, r.h);
  g.shadowBlur = 14; g.shadowColor = colour; g.strokeStyle = colour; g.lineWidth = 6; g.strokeRect(r.x + 12, r.y + 12, r.w - 24, r.h - 24); g.shadowBlur = 0;
}

/** Unlit atlas: dark backing boards with glowing tubes. Vertex colour above one makes them bloom. */
export function neonMaterial(): MeshBasicMaterial {
  const [c, g] = canvas(SIGN, SIGN);
  g.fillStyle = '#07070b'; g.fillRect(0, 0, SIGN, SIGN);
  // Start gantry.
  g.fillStyle = '#0b0c12'; g.fillRect(0, 0, SIGN, 256); for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 7; k++) if ((j + k) % 2 === 0) { g.fillStyle = '#e8e6e0'; g.fillRect((i ? SIGN - 7 * 36 : 0) + k * 36, 40 + j * 36, 36, 36); }
  glowText(g, 'NEON DOCKS', SIGN / 2, 128, '#ff2f8e', 170, 1350);
  UPRIGHT.forEach(([t, col], i) => { const r = { x: i * 160, y: 256, w: 160, h: 640 }; backing(g, r, col); glowText(g, t, r.x + 80, r.y + 320, col, 112, 560, '"Yu Gothic", "Meiryo", "MS Gothic", sans-serif', true); });
  SHOPS.forEach(([t, col], i) => { const r = { x: (i % 4) * 512, y: 896 + Math.floor(i / 4) * 160, w: 512, h: 160 }; backing(g, r, col); glowText(g, t, r.x + 256, r.y + 82, col, 84, 430); });
  const arrows = (r: Rect, dir: number, chev: boolean, col: string) => {
    g.fillStyle = '#07070b'; g.fillRect(r.x, r.y, r.w, r.h); g.save(); g.translate(r.x + r.w / 2, r.y + r.h / 2); g.scale(dir, 1); g.shadowBlur = 24; g.shadowColor = col; g.strokeStyle = col; g.lineWidth = 22; g.lineJoin = 'round'; g.lineCap = 'round';
    if (chev) for (const o of [-60, 0, 60]) { g.beginPath(); g.moveTo(o - 26, -70); g.lineTo(o + 26, 0); g.lineTo(o - 26, 70); g.stroke(); }
    else { g.beginPath(); g.moveTo(-80, 0); g.lineTo(70, 0); g.moveTo(20, -55); g.lineTo(78, 0); g.lineTo(20, 55); g.stroke(); }
    g.restore(); g.shadowBlur = 0;
  };
  arrows({ x: 0, y: 1376, w: 256, h: 256 }, 1, false, '#ffd23a'); arrows({ x: 256, y: 1376, w: 256, h: 256 }, -1, false, '#ffd23a');
  arrows({ x: 512, y: 1376, w: 256, h: 256 }, 1, true, '#ff3d6e'); arrows({ x: 768, y: 1376, w: 256, h: 256 }, -1, true, '#ff3d6e');
  ['#ff3d6e', '#38e0ff', '#ffb03a', '#c86bff'].forEach((col, i) => { const x = 1024 + i * 256; const grd = g.createLinearGradient(0, 1376, 0, 1632); grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.5, col); grd.addColorStop(1, '#ffffff'); g.fillStyle = grd; g.fillRect(x, 1376, 256, 256); });
  TOWERS.forEach(([t, col], i) => { const r = { x: (i % 4) * 512, y: 1632 + Math.floor(i / 4) * 192, w: 512, h: 192 }; g.fillStyle = '#050508'; g.fillRect(r.x, r.y, r.w, r.h); glowText(g, t, r.x + 256, r.y + 98, col, 110, 470); });
  // Plain glowing parts share this material: only UVs beyond NEON_UV read the atlas.
  return patchMaterial(new MeshBasicMaterial({ map: texture(c), vertexColors: true, color: new Color().setScalar(mood.glow ?? 1) }), { key: 'docks-neon', fragment: [['map_fragment', 'diffuseColor *= vMapUv.x > 800.0 ? texture2D(map, vMapUv - 1000.0) : vec4(1.0);']] });
}
