import { CanvasTexture, Group, Matrix4, MeshBasicMaterial, MeshStandardMaterial, type PerspectiveCamera, Vector3 } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import { Kit, type KitMaterials, place } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { finish } from '../signs.ts';

/**
 * Shared tools for the circuit's builders: geometry bucketed per material and per patch of
 * ground, so frustum culling throws away whole patches, plus one texture atlas for every
 * printed sign on the circuit.
 */

export type V3 = [number, number, number];
export const at = (x: number, y: number, z: number, yaw: number, scale = 1): Matrix4 => new Matrix4().makeRotationY(yaw).scale(new Vector3(scale, scale, scale)).setPosition(x, y, z);

/** Printed things: one atlas, a matt version for boards and a glowing one for screens. */
export interface Printed { readonly sign: MeshStandardMaterial; readonly screen: MeshBasicMaterial; readonly atlas: Atlas }

interface Chunk { kit: Kit; sign: MeshBuilder; screen: MeshBuilder; x: number; z: number }

/** Geometry for one kind of scenery, split into square patches `size` metres across. */
export class Chunks {
  private readonly list = new Map<number, Chunk>();
  private readonly size: number;
  constructor(size: number) { this.size = size; }
  private chunk(x: number, z: number): Chunk {
    const i = Math.floor(x / this.size), j = Math.floor(z / this.size), k = i * 4096 + j;
    let c = this.list.get(k); if (!c) { c = { kit: new Kit(), sign: new MeshBuilder(), screen: new MeshBuilder(), x: (i + 0.5) * this.size, z: (j + 0.5) * this.size }; this.list.set(k, c); }
    return c;
  }
  /** The bucket set for things standing at (x, z). */
  kit(x: number, z: number): Kit { return this.chunk(x, z).kit; }
  sign(x: number, z: number): MeshBuilder { return this.chunk(x, z).sign; }
  screen(x: number, z: number): MeshBuilder { return this.chunk(x, z).screen; }

  build(mats: KitMaterials, printed: Printed, shadow: boolean): Group[] {
    const out: Group[] = [];
    for (const c of this.list.values()) {
      const g = c.kit.build(mats, { shadow });
      if (!c.sign.empty) g.add(place(c.sign.build(), printed.sign, false, true));
      if (!c.screen.empty) g.add(place(c.screen.build(), printed.screen, false, false));
      if (g.children.length) { g.userData.centre = new Vector3(c.x, 0, c.z); out.push(g); }
    }
    return out;
  }
}

/** Hides patches of small detail once the camera is far enough that haze and size hide them anyway. */
export class DetailCull {
  private readonly groups: Group[];
  private readonly range: number;
  constructor(groups: Group[], range: number) { this.groups = groups; this.range = range; }
  update(camera: PerspectiveCamera): void {
    const p = camera.position;
    for (const g of this.groups) { const c = g.userData.centre as Vector3; g.visible = Math.hypot(c.x - p.x, c.z - p.z) < this.range; }
  }
}

/**
 * A flat concrete pad for a building: the top sits on the highest ground under the footprint
 * and a skirt runs down below the lowest, so the pad neither floats nor gets buried.
 * Corners are in the local frame of `m`, which is the kit's current matrix. Returns the top height in that frame.
 */
export function pad(terrain: Terrain, b: MeshBuilder, m: Matrix4, x0: number, z0: number, x1: number, z1: number, colour = '#a7a39a'): number {
  let hi = -Infinity, lo = Infinity; const v = new Vector3(), y0 = new Vector3().setFromMatrixPosition(m).y;
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
    v.set(x0 + ((x1 - x0) * i) / 6, 0, z0 + ((z1 - z0) * j) / 6).applyMatrix4(m);
    const h = terrain.height(v.x, v.z) - y0; hi = Math.max(hi, h); lo = Math.min(lo, h);
  }
  b.colour(colour).box((x0 + x1) / 2, lo - 0.8, (z0 + z1) / 2, x1 - x0, hi - lo + 0.88, z1 - z0, 0.75, 1);
  return hi + 0.08;
}

/** Where each printed sign lives in the atlas: rows of 2048 x 128 pixels. */
export interface Atlas { row(name: string): [number, number, number, number]; cell(name: string, i: number): [number, number, number, number] }

/** Drawn in a 2048 wide frame, stored at half width: lettering stays crisp, memory halves. */
const W = 2048, H = 128, ROWS = 32;
type Mark = 'gate' | 'gull' | 'tyre' | 'fruit' | 'drop' | 'petal' | 'fish' | 'kite' | 'rice' | 'beetle' | 'wave' | 'bolt' | 'peak' | 'wolf';
/** Every company here is invented. */
export const SPONSORS: readonly { readonly text: string; readonly bg: string; readonly fg: string; readonly mark: Mark }[] = [
  { text: 'SUZAKU RING', bg: '#a3240f', fg: '#fff4e4', mark: 'gate' }, { text: 'KAMOME AIR', bg: '#e9edf0', fg: '#1d4f8f', mark: 'gull' }, { text: 'TANUKI TYRES', bg: '#17252b', fg: '#f3efe4', mark: 'tyre' },
  { text: 'YUZU FIZZ', bg: '#e8b52a', fg: '#1b1a17', mark: 'fruit' }, { text: 'HAYATE MOTOR OIL', bg: '#1c2f52', fg: '#ffd27a', mark: 'drop' }, { text: 'SAKURA BANK', bg: '#ecd3d8', fg: '#8a1f33', mark: 'petal' },
  { text: 'KOI CLUTCHES', bg: '#e4dfd3', fg: '#a8200d', mark: 'fish' }, { text: 'BLUE KITE RADIO', bg: '#1f6699', fg: '#f4f1e8', mark: 'kite' }, { text: 'ONIGIRI EXPRESS', bg: '#1b1b1e', fg: '#f2b632', mark: 'rice' },
  { text: 'STAG BEETLE TOOLS', bg: '#3a5228', fg: '#f3ecd6', mark: 'beetle' }, { text: 'MOCHI TELECOM', bg: '#c44d70', fg: '#fff6ee', mark: 'wave' }, { text: 'RAIJIN BATTERIES', bg: '#4d2569', fg: '#ffd84a', mark: 'bolt' },
  { text: 'FUJIYAMA WATCHES', bg: '#101114', fg: '#e7e2d6', mark: 'peak' }, { text: 'OKAMI ENERGY', bg: '#d65514', fg: '#fff6ea', mark: 'wolf' },
];

/** A sponsor's badge inside a circle of radius r. */
function drawMark(g: CanvasRenderingContext2D, mark: Mark, x: number, y: number, r: number, fg: string, bg: string): void {
  g.save(); g.translate(x, y); g.scale(r, r); g.fillStyle = fg; g.strokeStyle = fg; g.lineWidth = 0.16; g.lineCap = g.lineJoin = 'round';
  const path = (...p: number[]): void => { g.beginPath(); for (let i = 0; i < p.length; i += 2) if (i) g.lineTo(p[i]!, p[i + 1]!); else g.moveTo(p[0]!, p[1]!); g.closePath(); }, disc = (cx: number, cy: number, q: number): void => { g.beginPath(); g.arc(cx, cy, q, 0, 7); };
  switch (mark) {
    case 'gate': g.fillRect(-1, -0.8, 2, 0.26); g.fillRect(-0.8, -0.32, 1.6, 0.2); g.fillRect(-0.64, -0.6, 0.24, 1.5); g.fillRect(0.4, -0.6, 0.24, 1.5); break;
    case 'gull': g.beginPath(); g.moveTo(-1, -0.2); g.quadraticCurveTo(-0.4, -0.75, 0, 0.1); g.quadraticCurveTo(0.4, -0.75, 1, -0.2); g.quadraticCurveTo(0.45, -0.35, 0, 0.6); g.quadraticCurveTo(-0.45, -0.35, -1, -0.2); g.fill(); break;
    case 'tyre': disc(0, 0, 0.9); g.fill(); g.fillStyle = bg; disc(0, 0, 0.52); g.fill(); g.fillStyle = fg; disc(0, 0, 0.24); g.fill(); break;
    case 'fruit': disc(0, 0.1, 0.8); g.fill(); path(0, -0.7, 0.7, -1, 0.35, -0.5); g.fill(); g.strokeStyle = bg; g.lineWidth = 0.09; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, 0.1); g.lineTo(Math.cos(i * 1.047) * 0.6, 0.1 + Math.sin(i * 1.047) * 0.6); g.stroke(); } break;
    case 'drop': g.beginPath(); g.moveTo(0, -1); g.bezierCurveTo(0.3, -0.4, 0.75, 0, 0.7, 0.4); g.arc(0, 0.35, 0.7, 0, Math.PI); g.bezierCurveTo(-0.75, 0, -0.3, -0.4, 0, -1); g.fill(); break;
    case 'petal': for (let i = 0; i < 5; i++) { g.save(); g.rotate(i * 1.2566); g.beginPath(); g.ellipse(0, -0.55, 0.32, 0.45, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = bg; disc(0, 0, 0.16); g.fill(); break;
    case 'fish': g.beginPath(); g.ellipse(-0.15, 0, 0.72, 0.42, 0, 0, 7); g.fill(); path(0.45, 0, 1, -0.5, 0.86, 0, 1, 0.5); g.fill(); g.fillStyle = bg; disc(-0.5, -0.08, 0.09); g.fill(); break;
    case 'kite': path(0, -1, 0.65, -0.2, 0, 0.6, -0.65, -0.2); g.fill(); g.beginPath(); g.moveTo(0, 0.6); g.quadraticCurveTo(0.4, 0.8, 0.1, 1); g.stroke(); break;
    case 'rice': g.beginPath(); g.moveTo(0, -0.9); g.quadraticCurveTo(0.3, -0.9, 0.9, 0.4); g.quadraticCurveTo(1, 0.8, 0.6, 0.8); g.lineTo(-0.6, 0.8); g.quadraticCurveTo(-1, 0.8, -0.9, 0.4); g.quadraticCurveTo(-0.3, -0.9, 0, -0.9); g.fill(); g.fillStyle = bg; g.fillRect(-0.36, 0.1, 0.72, 0.7); break;
    case 'beetle': g.beginPath(); g.ellipse(0, 0.3, 0.45, 0.62, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(-0.15, -0.3); g.quadraticCurveTo(-0.8, -0.6, -0.25, -1); g.moveTo(0.15, -0.3); g.quadraticCurveTo(0.8, -0.6, 0.25, -1); g.stroke(); break;
    case 'wave': for (const q of [0.35, 0.65, 0.95]) { g.beginPath(); g.arc(-0.5, 0.5, q, -1.4, -0.1); g.stroke(); } disc(-0.45, 0.45, 0.16); g.fill(); break;
    case 'bolt': path(0.2, -1, -0.65, 0.15, -0.08, 0.15, -0.25, 1, 0.65, -0.25, 0.08, -0.25); g.fill(); break;
    case 'peak': path(-1, 0.7, -0.3, -0.6, 0.3, -0.6, 1, 0.7); g.fill(); g.fillStyle = bg; path(-0.4, -0.35, -0.2, -0.15, 0, -0.35, 0.2, -0.15, 0.4, -0.35, 0.3, -0.45, -0.3, -0.45); g.fill(); break;
    case 'wolf': path(-0.8, -0.9, -0.3, -0.45, 0.3, -0.45, 0.8, -0.9, 0.75, 0.05, 0, 0.95, -0.75, 0.05); g.fill(); g.fillStyle = bg; path(-0.45, -0.1, -0.12, 0.08, -0.4, 0.12); g.fill(); path(0.45, -0.1, 0.12, 0.08, 0.4, 0.12); g.fill(); break;
  }
  g.restore();
}

/** Draws every printed thing once. */
export function ringAtlas(): Printed {
  const c = document.createElement('canvas'); c.width = W / 2; c.height = H * ROWS; const g = c.getContext('2d')!; g.scale(0.5, 1); const rows = new Map<string, number>();
  let n = 0; const take = (name: string) => { rows.set(name, n); return n++ * H; };
  const bold = (px: number) => `italic 900 ${px}px "Arial Black", "Segoe UI", sans-serif`;
  const centred = (text: string, x: number, y: number, maxW: number, px: number, fill: string) => {
    g.font = bold(px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill;
    g.save(); g.translate(x, y); g.scale(Math.min(1.2, maxW / g.measureText(text).width), 1); g.fillText(text, 0, 0); g.restore();
  };
  for (const s of SPONSORS) {
    const y = take(s.text); g.fillStyle = s.bg; g.fillRect(0, y, W, H); g.fillStyle = s.fg; g.globalAlpha = 0.9; g.fillRect(0, y + H - 10, W, 4); g.globalAlpha = 1;
    // Boards are 9 to 10 times as long as high; the drawing allows for it.
    g.font = bold(84); const wide = Math.min(1500, g.measureText(s.text).width * 1.2), x = W / 2 + 70; centred(s.text, x, y + H / 2 - 1, 1500, 84, s.fg);
    for (const e of [-1, 1]) { g.save(); g.translate(x + e * (wide / 2 + 110) - (e > 0 ? 0 : 20), y + 60); g.scale(1.25, 1); drawMark(g, s.mark, 0, 0, 44, s.fg, s.bg); g.restore(); }
  }
  // Start gantry banner, chequered either end.
  let y = take('gantry'); g.fillStyle = '#121316'; g.fillRect(0, y, W, H); g.fillStyle = '#b3260f'; g.fillRect(0, y + H - 16, W, 16);
  for (let j = 0; j < 3; j++) for (let k = 0; k < 7; k++) if ((j + k) % 2 === 0) { g.fillStyle = '#ece9e2'; g.fillRect(k * 37, y + j * 37, 37, 37); g.fillRect(W - 7 * 37 + k * 37, y + j * 37, 37, 37); }
  centred('SUZAKU RING', W / 2, y + 56, 1300, 96, '#ece9e2');
  // Lettering for roof edges and buildings, on the club's red and on white.
  y = take('fascia'); g.fillStyle = '#a3240f'; g.fillRect(0, y, W, H); drawMark(g, 'gate', 90, y + 62, 46, '#fff4e4', '#a3240f'); centred('SUZAKU RING   GRAND PRIX CIRCUIT', W / 2 + 60, y + 64, 1720, 84, '#fff4e4');
  y = take('building'); g.fillStyle = '#e9e5dc'; g.fillRect(0, y, W, H); drawMark(g, 'gate', 90, y + 62, 46, '#a3240f', '#e9e5dc'); centred('SUZAKU RING', W / 2 + 60, y + 66, 1500, 104, '#23262b');
  // Brake boards: 150, 100, 50 side by side, white with a red frame.
  y = take('brake');
  ['150', '100', '50'].forEach((t, i) => { const x = i * 128; g.fillStyle = '#b3260f'; g.fillRect(x, y, 128, 128); g.fillStyle = '#f4f1ea'; g.fillRect(x + 9, y + 9, 110, 110); centred(t, x + 64, y + 66, 100, 64, '#111214'); });
  // Garage and post numbers, then small signs: first aid, way out, food, parking, no entry, speed limit.
  y = take('post'); for (let i = 0; i < 16; i++) { const x = i * 128; g.fillStyle = '#f4f1ea'; g.fillRect(x, y, 128, 128); g.fillStyle = '#1b5d2f'; g.fillRect(x + 6, y + 6, 116, 116); centred(String(i + 1), x + 64, y + 66, 96, 74, '#f4f1ea'); }
  y = take('bay'); for (let i = 0; i < 16; i++) { const x = i * 128; g.fillStyle = '#f2efe8'; g.fillRect(x, y, 128, 128); centred(String(i + 1), x + 64, y + 68, 100, 92, '#17191c'); }
  y = take('signs');
  { const s = (i: number, bg: string): number => { g.fillStyle = bg; g.fillRect(i * 128, y, 128, 128); return i * 128 + 64; };
    let x = s(0, '#1d7a3c'); g.fillStyle = '#ffffff'; g.fillRect(x - 14, y + 24, 28, 80); g.fillRect(x - 40, y + 50, 80, 28); x = s(1, '#1d7a3c'); centred('EXIT', x, y + 66, 100, 40, '#ffffff'); x = s(2, '#c7541a'); centred('FOOD', x, y + 66, 108, 40, '#fff6ea');
    x = s(3, '#1f55a8'); centred('P', x, y + 68, 80, 96, '#ffffff'); x = s(4, '#f4f1ea'); g.fillStyle = '#b3160c'; g.beginPath(); g.arc(x, y + 64, 56, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.fillRect(x - 38, y + 52, 76, 24);
    x = s(5, '#f4f1ea'); g.fillStyle = '#b3160c'; g.beginPath(); g.arc(x, y + 64, 60, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y + 64, 45, 0, 7); g.fill(); centred('80', x, y + 67, 70, 56, '#111214');
    x = s(6, '#f0b429'); centred('MEDIA', x, y + 66, 110, 36, '#17191c'); x = s(7, '#17191c'); centred('SHOP', x, y + 66, 108, 42, '#ffffff');
    for (let i = 8; i < 16; i++) { x = s(i, '#101216'); centred(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'IN', 'BOX'][i - 8]!, x, y + 46, 104, 60, i > 13 ? '#ff7a2a' : '#f2d64a'); centred(['+0.0', '-1.7', '-3.4', '-5.2', '-6.9', '-8.6', 'NOW', 'NOW'][i - 8]!, x, y + 102, 104, 32, '#e8eef6'); } }
  // Painted words for the grass banks: white outline lettering on transparent.
  y = take('bankA'); g.clearRect(0, y, W, H); centred('SUZAKU', W / 2, y + 66, 1900, 120, 'rgba(236,236,224,0.95)');
  y = take('bankB'); g.clearRect(0, y, W, H); centred('YUZU FIZZ', W / 2, y + 66, 1900, 120, 'rgba(236,190,52,0.95)');
  y = take('bankC'); g.clearRect(0, y, W, H); centred('TANUKI TYRES', W / 2, y + 66, 1900, 120, 'rgba(236,236,224,0.95)');
  // Timing tower list, drawn sideways so a tall panel reads upright.
  y = take('tower'); g.fillStyle = '#0b0c10'; g.fillRect(0, y, W, H);
  const codes = ['AOK', 'BRA', 'CHI', 'DUV', 'END', 'FER', 'GRA', 'HON', 'IDE', 'JAN', 'KUR', 'LEO'], teams = ['#b3260f', '#e9edf0', '#d9b53a', '#2f6148', '#c44d70', '#d65514', '#1d4f8f', '#8f6ad0'];
  for (let i = 0; i < 12; i++) { // a line is 128 wide and 166 tall in the picture; the scale undoes the frame's own squeeze
    g.save(); g.translate(W - (i + 0.5) * 166, y + 64); g.rotate(Math.PI / 2); g.fillStyle = i % 2 ? '#141821' : '#0b0c10'; g.fillRect(-64, -83, 128, 166); g.fillStyle = teams[i % 8]!; g.fillRect(-20, -52, 5, 104); g.scale(1, 1.5); g.font = bold(34); g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = i < 3 ? '#f6c431' : '#e8eef6'; g.fillText(String(i + 1), -41, 2); g.textAlign = 'left'; g.font = bold(31); g.fillText(codes[i]!, -10, 2, 70); g.restore(); }
  const tex: CanvasTexture = finish(c);
  const total = H * ROWS, atlas: Atlas = {
    row: (name) => { const r = rows.get(name) ?? 0; return [0, 1 - ((r + 1) * H - 2) / total, 1, 1 - (r * H + 2) / total]; },
    cell: (name, i) => { const [, v0, , v1] = atlas.row(name); return [(i * 128 + 3) / W, v0, ((i + 1) * 128 - 3) / W, v1]; },
  };
  return { sign: new MeshStandardMaterial({ map: tex, roughness: 0.55, transparent: false, alphaTest: 0.5 }), screen: new MeshBasicMaterial({ map: tex, color: '#ffffff' }), atlas };
}

/** A printed rectangle facing +z in the builder's local frame, centred at (x, y, z). */
export function printed(b: MeshBuilder, uv: readonly [number, number, number, number], x: number, y: number, z: number, w: number, h: number, back = false): void {
  b.colour('#ffffff');
  const [u0, v0, u1, v1] = uv, s = back ? -1 : 1, n: V3 = [0, 0, s];
  const a = b.vertex([x - (w / 2) * s, y - h / 2, z], n, u0, v0), c = b.vertex([x + (w / 2) * s, y - h / 2, z], n, u1, v0), d = b.vertex([x + (w / 2) * s, y + h / 2, z], n, u1, v1), e = b.vertex([x - (w / 2) * s, y + h / 2, z], n, u0, v1);
  b.tri(a, c, d); b.tri(a, d, e);
}
