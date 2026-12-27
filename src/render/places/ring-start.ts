import { Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { RaceView } from '../dragon/director.ts';
import type { Kit } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { patchMaterial } from '../shader-chunks.ts';
import type { Cast } from './ring-cast.ts';
import { at, type Atlas, type Chunks, printed, type V3 } from './ring-kit.ts';
import { disc } from './ring-props.ts';
import { sideFrame } from './ring-pits.ts';
import type { Screens } from './ring-screens.ts';

/** The start gantry with its five pairs of red lamps, the timing tower, the footbridge and the screens beside the track. */

const wallOf = (track: Track, s: number, side: number): number => track.sample(side < 0 ? track.wallL : track.wallR, s);

/** Square lattice mast from y0 to y1, `w` wide. */
export function lattice(kit: Kit, x: number, z: number, y0: number, y1: number, w: number, colour: string, bay = 1): void {
  const t = kit.get('metal').colour(colour), h = w / 2, n = Math.max(1, Math.round((y1 - y0) / bay)), d = (y1 - y0) / n;
  for (const a of [-h, h]) for (const b of [-h, h]) t.bar([x + a, y0, z + b], [x + a, y1, z + b], w * 0.07 + 0.012, 6);
  for (let i = 0; i < n; i++) { const a = y0 + i * d, b = a + d, f = i % 2 ? 1 : -1; for (const e of [-h, h]) { t.bar([x - h * f, a, z + e], [x + h * f, b, z + e], w * 0.035 + 0.008, 4).bar([x + e, a, z - h * f], [x + e, b, z + h * f], w * 0.035 + 0.008, 4); } }
}
/** Four chord beam between two points on the x axis. */
export function beam(kit: Kit, x0: number, x1: number, y: number, z: number, tall: number, deep: number, colour: string): void {
  const t = kit.get('metal').colour(colour), n = Math.round((x1 - x0) / (tall * 1.1)), d = (x1 - x0) / n;
  for (const a of [0, tall]) for (const b of [-deep / 2, deep / 2]) t.bar([x0, y + a, z + b], [x1, y + a, z + b], 0.075, 7);
  for (let i = 0; i < n; i++) { const a = x0 + i * d, b = a + d; for (const e of [-deep / 2, deep / 2]) t.bar([a, y + (i % 2 ? tall : 0), z + e], [b, y + (i % 2 ? 0 : tall), z + e], 0.04, 5); t.bar([a, y, z - deep / 2], [b, y, z + deep / 2], 0.03, 4).bar([a, y + tall, z + deep / 2], [b, y + tall, z - deep / 2], 0.03, 4); }
}

export class StartLights {
  readonly mesh: Mesh; private readonly lit = { value: 0 }; private since = -1;
  constructor(m: Matrix4, y: number) {
    const b = new MeshBuilder(); b.matrix = m;
    for (let i = 0; i < 5; i++) for (let r = 0; r < 2; r++) { b.colour('#ffffff', (i + 0.5) / 5); disc(b, -2.4 + i * 1.2, y - 0.42 - r * 0.62, 0.965, 'z', 1, 0.215, 18); }
    const mat = patchMaterial(new MeshBasicMaterial(), {
      sheltered: true, key: 'ring-start-lamps', uniforms: { uLit: this.lit }, vertexPars: 'attribute vec3 color; uniform float uLit; varying vec3 vLens;', vertex: [['begin_vertex', '#self\n vLens = vec3(uv.y, uv.x, step(color.r, uLit));']],
      fragmentPars: 'varying vec3 vLens;', fragment: [['color_fragment', '#self\n diffuseColor.rgb = mix(vec3(0.045, 0.008, 0.006), vec3(9.0, 0.55, 0.22), vLens.z) * (0.75 + 0.25 * step(0.5, fract(vLens.x * 5.0)));']],
    });
    this.mesh = new Mesh(b.build(), mat); this.mesh.matrixAutoUpdate = false;
  }
  /** One pair after another during the countdown, all out when the race starts. */
  update(race: RaceView | null, time: number): void {
    if (race?.phase !== 'countdown' || race.idle) { this.since = -1; this.lit.value = 0; return; }
    if (this.since < 0 || time < this.since) this.since = time;
    this.lit.value = Math.min(1, Math.floor((time - this.since) / 0.62) / 5 + 0.001);
  }
}

/** Start gantry over the grid, and the timing tower past the line. Returns the lamps. */
export function buildStart(track: Track, terrain: Terrain, chunks: Chunks, atlas: Atlas): StartLights {
  const s = 2, p = track.pointAt(s, 0), wl = -(wallOf(track, s, -1) + 1.75), wr = wallOf(track, s, 1) + 1.75, yaw = Math.atan2(-p.tx, -p.tz), m = at(p.x, p.y, p.z, yaw);
  const kit = chunks.kit(p.x, p.z), sign = chunks.sign(p.x, p.z), y = 7.4;
  // Local frame: +x to the driver's right, +z back towards the grid. `wl` is negative.
  kit.at(m, () => {
    const paint = kit.get('paint'), con = kit.get('concrete');
    for (const x of [wl, wr]) {
      con.colour('#a7a297').box(x, -0.8, 0, 1.9, 1.15, 1.9, 0.6, 1); kit.get('metal').colour('#7d8389').box(x, 0.35, 0, 1.3, 0.05, 1.3); for (const a of [-0.55, 0.55]) for (const b of [-0.55, 0.55]) kit.get('metal').cylinder(x + a, 0.36, b, 0.04, 0.04, 0.12, 6);
      lattice(kit, x, 0, 0.4, y + 1.9, 0.95, '#d3d7da', 0.95); paint.colour('#a3240f').box(x, y + 1.9, 0, 1.25, 0.16, 1.25); kit.get('metal').colour('#c3c8cc').bar([x, y + 2.05, 0], [x, y + 3.6, 0], 0.03, 5); kit.get('glow').colour('#ff3a20', 0.8).box(x, y + 3.55, 0, 0.1, 0.12, 0.1);
      // Ladder with hoops.
      const lx = x + Math.sign(x) * 0.62; kit.get('metal').colour('#b4babf').bar([lx, 0.4, -0.22], [lx, y + 1.9, -0.22], 0.022, 4).bar([lx, 0.4, 0.22], [lx, y + 1.9, 0.22], 0.022, 4); for (let q = 0; q < 28; q++) kit.get('metal').bar([lx, 0.6 + q * 0.31, -0.22], [lx, 0.6 + q * 0.31, 0.22], 0.014, 4);
    }
    beam(kit, wl, wr, y, 0, 1.75, 0.95, '#d3d7da');
    paint.colour('#1a1c20').box((wl + wr) / 2, y + 0.12, 0.52, wr - wl - 0.9, 1.52, 0.06).box((wl + wr) / 2, y + 0.12, -0.58, wr - wl - 0.9, 1.52, 0.06);
    // Walkway, cameras and speakers on top.
    kit.get('metal').colour('#868d93').box((wl + wr) / 2, y + 1.78, 0, wr - wl - 1, 0.04, 0.7); for (const e of [-0.35, 0.35]) kit.get('metal').bar([wl + 0.6, y + 2.85, e], [wr - 0.6, y + 2.85, e], 0.022, 4); for (let x = wl + 0.6; x < wr; x += 1.9) for (const e of [-0.35, 0.35]) kit.get('metal').bar([x, y + 1.8, e], [x, y + 2.85, e], 0.018, 4);
    for (const x of [-5.4, 5.4]) paint.colour('#17181b').box(x, y - 0.5, 0.2, 0.55, 0.5, 0.5).box(x + 1, y - 0.36, 0.3, 0.2, 0.2, 0.42);
    // The lamp panel: hooded lamps in five columns.
    paint.colour('#121316').box(0, y - 1.42, 0.72, 6.3, 1.42, 0.42, 0.8, 1); kit.get('metal').colour('#8d949a').bar([-2.9, y, 0.72], [-2.9, y + 0.2, 0.4], 0.05, 5).bar([2.9, y, 0.72], [2.9, y + 0.2, 0.4], 0.05, 5);
    for (let i = 0; i < 5; i++) { paint.colour('#1f2125').box(-2.4 + i * 1.2, y - 1.36, 0.94, 0.72, 1.3, 0.03); for (let r = 0; r < 2; r++) { const cx = -2.4 + i * 1.2, cy = y - 0.42 - r * 0.62; for (let q = 0; q < 8; q++) { const a = (q / 8) * Math.PI, b = ((q + 1) / 8) * Math.PI; paint.colour('#0a0b0c').quad([cx + Math.cos(a) * 0.25, cy + Math.sin(a) * 0.25, 0.95], [cx + Math.cos(a) * 0.25, cy + Math.sin(a) * 0.25, 1.22], [cx + Math.cos(b) * 0.25, cy + Math.sin(b) * 0.25, 1.22], [cx + Math.cos(b) * 0.25, cy + Math.sin(b) * 0.25, 0.95]).quad([cx + Math.cos(b) * 0.25, cy + Math.sin(b) * 0.25, 0.95], [cx + Math.cos(b) * 0.25, cy + Math.sin(b) * 0.25, 1.22], [cx + Math.cos(a) * 0.25, cy + Math.sin(a) * 0.25, 1.22], [cx + Math.cos(a) * 0.25, cy + Math.sin(a) * 0.25, 0.95]); } } }
  });
  sign.matrix = m; const sw = wr - wl - 1; printed(sign, atlas.row('gantry'), (wl + wr) / 2, y + 0.88, 0.56, sw, 1.44); printed(sign, atlas.row('gantry'), (wl + wr) / 2, y + 0.88, -0.62, sw, 1.44, true); sign.matrix = new Matrix4();
  timingTower(track, terrain, chunks, atlas, yaw);
  return new StartLights(m, y);
}

function timingTower(track: Track, terrain: Terrain, chunks: Chunks, atlas: Atlas, yaw: number): void {
  const s = 296, p = track.pointAt(s, wallOf(track, s, 1) + 9), y = terrain.height(p.x, p.z), m = at(p.x, y, p.z, yaw + Math.PI / 2), kit = chunks.kit(p.x, p.z), screen = chunks.screen(p.x, p.z), top = 27;
  kit.at(m, () => {
    const paint = kit.get('paint'), metal = kit.get('metal'); kit.get('concrete').colour('#ada89c').box(0, -1, 0, 5.4, 1.6, 4.0, 0.6, 1).box(0, 0.6, 0, 4.4, 0.35, 3.0, 0.8, 1);
    for (const e of [-1.85, 1.85]) lattice(kit, e, 0, 0.9, top + 1.4, 0.5, '#cfd4d7', 1.2);
    paint.colour('#17191d').box(0, 2.6, 0, 3.3, top - 3, 1.3, 0.85, 1); for (let q = 0; q < 12; q++) metal.colour('#3a3e44').box(0, 2.6 + (q * (top - 3)) / 12, 0, 3.36, 0.07, 1.36);
    paint.colour('#a3240f').box(0, top - 0.3, 0, 4.6, 1.5, 1.7, 0.85, 1); metal.colour('#cfd4d7').bar([0, top + 1.2, 0], [0, top + 5.5, 0], 0.05, 6); kit.get('glow').colour('#ff3a20', 1).box(0, top + 5.4, 0, 0.16, 0.2, 0.16);
  });
  // The list reads top to bottom; its picture was drawn sideways.
  screen.matrix = m; screen.colour('#ffffff'); const [u0, v0, u1, v1] = atlas.row('tower');
  for (const f of [1, -1]) { const n: V3 = [0, 0, f], q = (x: number, h: number, u: number, v: number): number => screen.vertex([x * f, h, 0.67 * f], n, u, v), a = q(-1.5, 2.9, u0, v1), b = q(1.5, 2.9, u0, v0), d = q(1.5, top - 0.7, u1, v0), e = q(-1.5, top - 0.7, u1, v1); screen.tri(a, b, d); screen.tri(a, d, e); }
  screen.matrix = new Matrix4(); const sign = chunks.sign(p.x, p.z); sign.matrix = m; printed(sign, atlas.row('fascia'), 0, top + 0.45, 0.87, 4.4, 0.6); printed(sign, atlas.row('fascia'), 0, top + 0.45, -0.87, 4.4, 0.6, true); sign.matrix = new Matrix4();
}

/** A glazed footbridge over the straight on steel legs, with open stairs down both sides and people crossing. */
export function buildFootbridge(track: Track, terrain: Terrain, s: number, chunks: Chunks, atlas: Atlas, cast: Cast): void {
  const p = track.pointAt(s, 0), yaw = Math.atan2(-p.tx, -p.tz), m = at(p.x, p.y, p.z, yaw), wl = -(wallOf(track, s, -1) + 2.2), wr = wallOf(track, s, 1) + 2.2, kit = chunks.kit(p.x, p.z), sign = chunks.sign(p.x, p.z), deck = 7.3, cx = (wl + wr) / 2, v = new Vector3();
  const ground = (x: number, z: number): number => { v.set(x, 0, z).applyMatrix4(m); return terrain.height(v.x, v.z) - p.y; };
  const x0 = wl - 3.4, x1 = wr + 3.4, span = x1 - x0, tall = 3.0;
  kit.at(m, () => {
    const st = kit.get('metal'), con = kit.get('concrete'), paint = kit.get('paint'), glass = kit.get('glass');
    for (const x of [wl - 0.4, wr + 0.4]) { // V shaped legs on pads
      const e = Math.sign(x), g = ground(x, 0); con.colour('#aaa598').box(x + e * 0.4, g - 1, 0, 2.6, 1.35, 4.2, 0.6, 1); st.colour('#a3240f');
      for (const z of [-1.4, 1.4]) st.bar([x + e * 0.2, g + 0.3, z * 0.8], [x - e * 0.1, deck - 0.4, z], 0.2, 9).bar([x + e * 0.6, g + 0.3, z * 0.8], [x + e * 3.2, deck - 0.4, z], 0.16, 8); st.bar([x, deck - 1.6, -1.3], [x, deck - 1.6, 1.3], 0.11, 7);
    }
    con.colour('#bab5a9').box(cx, deck - 0.34, 0, span, 0.34, 3.3, 0.7, 1); st.colour('#8d2413').box(cx, deck - 0.62, 1.55, span, 0.62, 0.16).box(cx, deck - 0.62, -1.55, span, 0.62, 0.16); for (let x = x0 + 1; x < x1; x += 2) st.colour('#7b8086').box(x, deck - 0.56, 0, 0.12, 0.24, 3.0);
    // Arched roof ribs, panes between them, truss diagonals outside.
    const n = Math.round(span / 2.1), d = span / n, rib = (z: number): number => deck + tall + 0.55 * (1 - (z / 1.6) ** 2);
    for (let i = 0; i <= n; i++) { const x = x0 + i * d; st.colour('#dfe2e4'); for (const z of [-1.6, 1.6]) st.bar([x, deck, z], [x, deck + tall, z], 0.05, 5); for (let q = 0; q < 6; q++) { const a = -1.6 + (q * 3.2) / 6, b = a + 3.2 / 6; st.bar([x, rib(a), a], [x, rib(b), b], 0.05, 5); if (i < n) { paint.colour(q === 2 || q === 3 ? '#cfdadf' : '#e2dfd7').quad([x, rib(a), a], [x, rib(b), b], [x + d, rib(b), b], [x + d, rib(a), a]).colour('#c2c6c8').quad([x, rib(b) - 0.04, b], [x, rib(a) - 0.04, a], [x + d, rib(a) - 0.04, a], [x + d, rib(b) - 0.04, b]); } } if (i < n) for (const z of [-1.66, 1.66]) st.colour('#a3240f').bar([x, i % 2 ? deck : deck + tall, z], [x + d, i % 2 ? deck + tall : deck, z], 0.06, 5); }
    for (const z of [-1.6, 1.6]) { st.colour('#a3240f').bar([x0, deck, z], [x1, deck, z], 0.11, 7).bar([x0, deck + tall, z], [x1, deck + tall, z], 0.11, 7).colour('#c9cdd0').bar([x0, deck + 1.1, z * 0.95], [x1, deck + 1.1, z * 0.95], 0.03, 5); glass.colour('#93a6af').box(cx, deck + 0.05, z, span, 1.0, 0.02); }
    for (let x = x0 + 2; x < x1; x += 4.2) kit.get('glow').colour('#fff0d6', 0.9).box(x, deck + tall + 0.32, 0, 1.2, 0.05, 0.12);
    // Stairs run back along the fence, two flights and a landing.
    for (const e of [-1, 1]) {
      const x = e < 0 ? x0 - 1.1 : x1 + 1.1, g = ground(x, 9), rise = (deck - g) / 2; con.colour('#bab5a9').box(x, deck - 0.3, 0.2, 2.4, 0.3, 3.0); 
      for (const [z, y] of [[1.7, deck], [1.7 + 4.6 + 1.6, deck - rise]] as const) { const steps = 12, dy = rise / steps, dz = 4.6 / steps; for (let q = 0; q < steps; q++) con.colour(q % 2 ? '#b3aea2' : '#bdb8ac').box(x, y - (q + 1) * dy - 0.05, z + (q + 0.5) * dz, 1.9, 0.12, dz + 0.04); for (const f of [-1, 1]) st.colour('#8d2413').bar([x + f, y - 0.1, z], [x + f, y - rise - 0.1, z + 4.6], 0.1, 5).colour('#d0d4d7').bar([x + f, y + 0.95, z], [x + f, y - rise + 0.95, z + 4.6], 0.035, 5).bar([x + f, y + 0.45, z], [x + f, y - rise + 0.45, z + 4.6], 0.02, 4); }
      con.colour('#bab5a9').box(x, deck - rise - 0.25, 1.7 + 4.6 + 0.8, 2.3, 0.25, 1.7); for (const z of [6.4, 7.8]) for (const f of [-1, 1]) st.colour('#a3240f').bar([x + f, ground(x, z), z], [x + f, deck - rise, z], 0.09, 6); for (const f of [-1, 1]) st.colour('#a3240f').bar([x + f, ground(x, -1), -1], [x + f, deck, -1], 0.11, 6); con.colour('#a19c90').box(x, g - 0.5, 13, 3, 0.56, 2.4);
      cast.add(m, x, g + 0.06, 13.4, 0.4 * e, 'phone'); cast.add(m, x + 0.4, deck - rise, 7.1, 1.2, 'stand');
    }
  });
  for (let q = 0; q < 26; q++) { const r = (k: number): number => { const h = Math.sin(q * 12.9 + k * 78.2) * 43758.5; return h - Math.floor(h); }, z = r(1) > 0.5 ? 1.25 : -1.25; cast.add(m, x0 + 1 + r(2) * (span - 2), deck, z, (z > 0 ? 0 : Math.PI) + (r(3) - 0.5), (['lean', 'phone', 'wave', 'stand', 'cheer'] as const)[Math.floor(r(4) * 5)]!, { roof: [2, 1.2] }); }
  for (let q = 0; q < 5; q++) cast.add(m, x0 + 7 + q * 5, deck, (q % 2 ? 0.4 : -0.4), Math.PI / 2, 'walk', { roof: [2, 1.6] });
  sign.matrix = m; const w = (wr - wl) * 0.86; printed(sign, atlas.row('KAMOME AIR'), cx, deck - 0.02, 1.76, w, 1.15); printed(sign, atlas.row('HAYATE MOTOR OIL'), cx, deck - 0.02, -1.76, w, 1.15, true); sign.matrix = new Matrix4();
}

/** A screen on a braced steel frame, `off` metres behind the barrier on `side`, turned to face across the track. */
export function buildScreen(track: Track, terrain: Terrain, s: number, side: 1 | -1, off: number, chunks: Chunks, screens: Screens, w = 13): void {
  const p = track.pointAt(s, side * (wallOf(track, s, side) + off)), y = terrain.height(p.x, p.z), m = sideFrame(track, s, side, 0, 0).setPosition(p.x, y, p.z), kit = chunks.kit(p.x, p.z), h = w * 0.5625, b = 5.2;
  kit.at(m, () => {
    const metal = kit.get('metal'), paint = kit.get('paint');
    for (const e of [-w * 0.34, w * 0.34]) { kit.get('concrete').colour('#a8a397').box(e, -1.2, -1.2, 1.7, 1.5, 4.2, 0.6, 1); lattice(kit, e, -0.7, 0.3, b + h, 0.8, '#aab0b5', 0.95); metal.colour('#9aa1a7').bar([e, 0.3, -2.8], [e, b + h * 0.7, -1.1], 0.09, 6).bar([e, b * 0.5, -2.1], [e, b * 0.5, -1], 0.05, 5); }
    paint.colour('#1a1c20').box(0, b, -0.28, w + 0.7, h + 0.7, 0.5, 0.8, 1).colour('#a3240f').box(0, b + h + 0.7, -0.24, w + 0.7, 0.3, 0.6); metal.colour('#868d93').box(0, b - 0.12, 0.3, w + 0.7, 0.06, 0.8).bar([-w / 2, b + 0.8, 0.68], [w / 2, b + 0.8, 0.68], 0.02, 4);
    for (let q = 0; q < 6; q++) for (let r = 0; r < 3; r++) metal.colour('#5d6369').box(-w / 2 + (q + 0.5) * (w / 6), b + 0.5 + r * (h / 3), -0.58, w / 6 - 0.15, h / 3 - 0.15, 0.1); // cabinets on the back
    paint.colour('#3c4148').box(w * 0.34 + 2, 0, -1.8, 2.2, 1.5, 1.4, 0.75, 1); metal.colour('#1b1c1f').bar([w * 0.34 + 1, 0.8, -1.4], [w * 0.34, 1.6, -0.8], 0.05, 5);
  });
  screens.add(m, 0, b + 0.35 + h / 2, 0.02, w, h);
}
