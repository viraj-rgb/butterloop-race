import { type CanvasTexture, Matrix4, Mesh, MeshBasicMaterial } from 'three';
import type { Track } from '../../core/track.ts';
import { crowdTime } from '../buildings.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { patchMaterial } from '../shader-chunks.ts';
import { finish } from '../signs.ts';

/** The big screens: four pages of race television, changing every few seconds, on panels of coloured lamps. */

const W = 640, H = 360;
const NAMES = ['AOKI', 'BRANDT', 'CHIBA', 'DUVAL', 'ENDO', 'FERRO', 'GRAY', 'HONDO'], TONES = ['#b3260f', '#e9edf0', '#d9b53a', '#2f6148', '#c44d70', '#d65514', '#1d4f8f', '#8f6ad0'];

function drawPages(track: Track): CanvasTexture {
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const g = c.getContext('2d')!;
  const text = (t: string, x: number, y: number, px: number, fill: string, align: CanvasTextAlign = 'left'): void => { g.font = `italic 900 ${px}px "Arial Black", "Segoe UI", sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(t, x, y); };
  const page = (i: number, fn: () => void): void => { g.save(); g.translate((i % 2) * W, Math.floor(i / 2) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); fn(); g.restore(); };
  const back = (a: string, b: string): void => { const d = g.createLinearGradient(0, 0, 0, H); d.addColorStop(0, a); d.addColorStop(1, b); g.fillStyle = d; g.fillRect(0, 0, W, H); };
  page(0, () => { // running order
    back('#10233f', '#060b14'); g.fillStyle = '#b3260f'; g.fillRect(0, 0, W, 54); text('LAP 12 / 18', 24, 28, 32, '#ffffff'); text('SUZAKU GP', W - 24, 28, 26, '#ffd9cf', 'right');
    NAMES.forEach((n, i) => { const y = 80 + i * 35; g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.11)'; g.fillRect(18, y - 15, W - 36, 31); g.fillStyle = TONES[i]!; g.fillRect(64, y - 11, 8, 23); text(String(i + 1), 40, y + 1, 21, i ? '#e8eef6' : '#ffd23f', 'center'); text(n, 88, y + 1, 22, '#ffffff'); text(i ? `+${(i * 1.734 + 0.3).toFixed(3)}` : 'LEADER', W - 36, y + 1, 20, i ? '#8fc0f4' : '#ffd23f', 'right'); });
  });
  page(1, () => { // the lap, with the cars on it
    back('#0b2a22', '#04100d'); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < track.count; i++) { x0 = Math.min(x0, track.px[i]!); x1 = Math.max(x1, track.px[i]!); z0 = Math.min(z0, track.pz[i]!); z1 = Math.max(z1, track.pz[i]!); }
    const k = Math.min((W - 220) / (z1 - z0), (H - 80) / (x1 - x0)), at = (i: number): [number, number] => [210 + (track.pz[i]! - z0) * k, H / 2 + 14 - (track.px[i]! - (x0 + x1) / 2) * k];
    for (const [w, col] of [[15, '#0a1a16'], [9, '#e9efe9']] as const) { g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < track.count; i += 4) { const [x, y] = at(i); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); g.stroke(); }
    TONES.forEach((t, i) => { const [x, y] = at(Math.floor(track.count * (0.62 - i * 0.017))); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.fillStyle = t; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); });
    text('SECTOR 3', 26, 40, 30, '#ffffff'); text('AOKI', 26, 100, 26, '#ffd23f'); text('28.914', 26, 132, 24, '#c68bff'); text('BRANDT', 26, 186, 26, '#ffffff'); text('29.076', 26, 218, 24, '#7fe08f');
  });
  page(2, () => { // a car in the esses, from the television crane
    back('#7fa9d6', '#c4d8e8'); g.fillStyle = '#58755a'; g.beginPath(); g.moveTo(0, 130); for (let x = 0; x <= W; x += 16) g.lineTo(x, 118 + Math.sin(x * 0.021) * 14 + Math.sin(x * 0.09) * 6); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    g.fillStyle = '#6f9440'; g.fillRect(0, 158, W, H); g.fillStyle = '#c9b48a'; g.beginPath(); g.moveTo(0, 196); g.lineTo(W, 170); g.lineTo(W, 196); g.lineTo(0, 236); g.fill();
    g.fillStyle = '#54575b'; g.beginPath(); g.moveTo(0, 230); g.quadraticCurveTo(W * 0.5, 190, W, 200); g.lineTo(W, 330); g.quadraticCurveTo(W * 0.4, 300, 0, H); g.fill();
    for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#b3260f' : '#efece4'; g.beginPath(); g.moveTo(i * 27, 336 - i * 1.6); g.lineTo(i * 27 + 27, 334 - i * 1.6); g.lineTo(i * 27 + 27, 350 - i * 1.6); g.lineTo(i * 27, 352 - i * 1.6); g.fill(); }
    const car = (x: number, y: number, s: number, col: string): void => { g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 26, 116, 14, 0, 0, 7); g.fill(); g.fillStyle = '#17181b'; g.beginPath(); g.arc(-70, 8, 24, 0, 7); g.arc(66, 10, 22, 0, 7); g.fill(); g.fillStyle = '#8b9095'; g.beginPath(); g.arc(-70, 8, 11, 0, 7); g.arc(66, 10, 10, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.moveTo(-104, 0); g.lineTo(-60, -18); g.lineTo(-14, -30); g.lineTo(20, -16); g.lineTo(116, 14); g.lineTo(110, 22); g.lineTo(-98, 20); g.fill(); g.fillRect(-116, -34, 34, 8); g.fillRect(-108, -30, 6, 30); g.fillRect(92, 20, 40, 6); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(4, -26, 10, 0, 7); g.fill(); g.restore(); };
    car(420, 236, 0.62, '#1d4f8f'); car(220, 262, 1, '#b3260f'); g.fillStyle = 'rgba(8,12,20,0.85)'; g.fillRect(24, 24, 210, 40); text('1  AOKI', 38, 45, 24, '#ffd23f'); g.fillStyle = '#c8281a'; g.fillRect(W - 110, 24, 86, 32); text('LIVE', W - 67, 41, 22, '#ffffff', 'center');
  });
  page(3, () => { // title card
    back('#a3240f', '#4a0d05'); g.strokeStyle = 'rgba(255,240,220,0.20)'; g.lineWidth = 16; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(-60 + i * 90, H); g.lineTo(80 + i * 90, 0); g.stroke(); }
    g.fillStyle = '#fff4e4'; g.fillRect(W / 2 - 60, 46, 120, 14); g.fillRect(W / 2 - 48, 74, 96, 11); g.fillRect(W / 2 - 38, 58, 14, 76); g.fillRect(W / 2 + 24, 58, 14, 76); text('SUZAKU RING', W / 2, 186, 62, '#fff4e4', 'center'); text('GRAND PRIX CIRCUIT', W / 2, 242, 34, '#ffd27a', 'center'); text('FASTEST LAP   AOKI   1:41.207', W / 2, 306, 24, '#ffffff', 'center');
  });
  return finish(c);
}

export class Screens {
  private readonly b = new MeshBuilder(); private n = 0;
  /** A picture facing +z in the frame `m`, centred at (x, y, z). */
  add(m: Matrix4, x: number, y: number, z: number, w: number, h: number): void {
    const b = this.b, n = [0, 0, 1] as const; b.matrix = m; b.colour('#ffffff', ((this.n++ * 0.37) % 1) * 0.98 + 0.01);
    const i0 = b.vertex([x - w / 2, y - h / 2, z], n, 0, 0), i1 = b.vertex([x + w / 2, y - h / 2, z], n, 1, 0), i2 = b.vertex([x + w / 2, y + h / 2, z], n, 1, 1), i3 = b.vertex([x - w / 2, y + h / 2, z], n, 0, 1);
    b.tri(i0, i1, i2); b.tri(i0, i2, i3); b.matrix = new Matrix4();
  }
  build(track: Track, gain: number): { mesh: Mesh; dispose(): void } {
    const map = drawPages(track), mat = patchMaterial(new MeshBasicMaterial({ map }), {
      sheltered: true, key: 'ring-screen', uniforms: { uT: crowdTime, uGain: { value: gain } }, vertexPars: 'attribute vec3 color; varying float vTurn;', vertex: [['begin_vertex', '#self\n vTurn = color.r;']],
      fragmentPars: 'uniform float uT, uGain; varying float vTurn;',
      fragment: [['map_fragment', /* glsl */ `{
        float clock = uT / 7.0 + vTurn * 4.0, now = floor(clock), roll = smoothstep(0.0, 0.06, fract(clock) - (1.0 - vMapUv.x) * 0.02), page = mod(roll > 0.5 ? now : now - 1.0, 4.0);
        vec2 at = (vMapUv * 0.994 + 0.003 + vec2(mod(page, 2.0), 1.0 - floor(page / 2.0))) * 0.5; vec3 lit = textureGrad(map, at, dFdx(vMapUv) * 0.5, dFdy(vMapUv) * 0.5).rgb;
        // Close up the picture falls apart into lamps, and the panels it is made of show as a faint grid.
        vec2 cell = vMapUv * vec2(256.0, 144.0), w = fwidth(cell), d = abs(fract(cell) - 0.5); float near = 1.0 - smoothstep(0.25, 0.6, max(w.x, w.y)); lit *= mix(1.0, 1.5 * smoothstep(0.5, 0.28, max(d.x, d.y)), near * 0.7);
        vec2 panel = abs(fract(vMapUv * vec2(16.0, 9.0)) - 0.5); lit *= 1.0 - 0.10 * smoothstep(0.485, 0.5, max(panel.x, panel.y));
        diffuseColor.rgb = lit * uGain; }`]],
    });
    const mesh = new Mesh(this.b.build(), mat); mesh.matrixAutoUpdate = false; return { mesh, dispose: () => map.dispose() };
  }
}
