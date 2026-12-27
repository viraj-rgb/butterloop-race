import { BufferAttribute, Matrix4, Mesh, ShaderMaterial } from 'three';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import { stripShow } from '../strip-show.ts';
import type { Halos } from './docks-lights.ts';
import { type Atlas, at, type Chunks, printed } from './ring-kit.ts';
import { ARCH, BOARDS, CLEARANCE, DECK, FINISH, MARKS, WALL } from './strip-plan.ts';
import { slice } from './strip-signs.ts';

/** What hangs over the strip or stands beside it to be read at speed: arch, finish truss, distance marks and the timing boards. */

const PANEL = { w: 8.2, h: 4.7, x: 4.75, y: CLEARANCE + 0.9 } as const;
const MS_TO_KMH = 3.6, MS_TO_MPH = 2.236936;

/** Box truss across the road on two towers. Local frame of (0, DECK, -s). */
function truss(chunks: Chunks, s: number, y: number, tall: number): void {
  const kit = chunks.kit(0, -s), leg = WALL + 1.55;
  kit.at(at(0, DECK, -s, 0), () => {
    const t = kit.get('metal').colour('#aab1b7'), c = kit.get('concrete').colour('#b4afa4'), top = y + tall;
    for (const e of [-1, 1]) {
      c.box(e * leg, -0.6, 0, 1.7, 1.3, 1.7);
      for (const a of [-0.42, 0.42]) for (const b of [-0.42, 0.42]) t.bar([e * leg + a, 0.6, b], [e * leg + a, top, b], 0.07, 6);
      const n = Math.ceil(top / 1.05); for (let i = 0; i < n; i++) { const y0 = 0.7 + (i * (top - 0.7)) / n, y1 = 0.7 + ((i + 1) * (top - 0.7)) / n, f = i % 2 ? 0.42 : -0.42; for (const b of [-0.42, 0.42]) t.bar([e * leg - f, y0, b], [e * leg + f, y1, b], 0.03, 4); t.bar([e * leg - 0.42, y0, -f], [e * leg - 0.42, y1, f], 0.03, 4).bar([e * leg + 0.42, y0, -f], [e * leg + 0.42, y1, f], 0.03, 4); }
    }
    for (const yy of [y, top]) for (const b of [-0.42, 0.42]) t.bar([-leg, yy, b], [leg, yy, b], 0.07, 6);
    const n = 18; for (let i = 0; i < n; i++) { const x0 = -leg + (2 * leg * i) / n, x1 = -leg + (2 * leg * (i + 1)) / n; t.bar([x0, i % 2 ? y : top, -0.42], [x1, i % 2 ? top : y, -0.42], 0.03, 4).bar([x0, top, i % 2 ? 0.42 : -0.42], [x1, top, i % 2 ? -0.42 : 0.42], 0.03, 4); }
  });
}

/** Arch behind the start, finish truss, and the frame that carries the timing boards. */
export function buildCrossings(chunks: Chunks, atlas: Atlas, halos: Halos): void {
  const sign = (s: number, fn: (b: MeshBuilder) => void, glow = true): void => { const b = glow ? chunks.screen(0, -s) : chunks.sign(0, -s); b.matrix = at(0, DECK, -s, 0); fn(b); b.matrix = new Matrix4(); };
  // The arch faces both ways: queueing cars read one side, the start line sees the other.
  truss(chunks, ARCH, CLEARANCE, 1.9);
  sign(ARCH, (b) => { printed(b, atlas.row('name'), 0, CLEARANCE + 0.95, 0.52, 19.6, 1.65); printed(b, atlas.row('name'), 0, CLEARANCE + 0.95, -0.52, 19.6, 1.65, true); });
  truss(chunks, FINISH, CLEARANCE + 0.6, 1.8);
  sign(FINISH, (b) => { printed(b, atlas.row('finish'), 0, CLEARANCE + 1.5, 0.52, 19.6, 1.55); printed(b, atlas.row('finish'), 0, CLEARANCE + 1.5, -0.52, 19.6, 1.55, true); });
  // A bar of light marks the line itself, down on the road and up on the truss.
  const f = chunks.kit(0, -FINISH); f.at(at(0, DECK, -FINISH, 0), () => {
    f.get('paint').colour('#16181d').box(0, CLEARANCE + 0.28, 0.1, 19.4, 0.2, 0.5); const g = f.get('glow');
    for (let i = 0; i < 12; i++) g.colour('#eaf3ff', 4).box(-8.8 + i * 1.6, CLEARANCE + 0.24, 0.1, 1.25, 0.04, 0.34);
    for (const e of [-1, 1]) { f.get('paint').colour('#f2b632').box(e * (WALL - 0.14), 0, 0, 0.18, 1.25, 0.18); g.colour('#ff3a1e', 3).box(e * (WALL - 0.25), 0.4, 0, 0.05, 0.12, 0.12); }
  });
  for (let i = 0; i < 6; i++) halos.add(-8 + i * 3.2, DECK + CLEARANCE + 0.2, -FINISH + 0.1, 2.6, '#dfeaff', 0.42);
  truss(chunks, BOARDS, CLEARANCE, PANEL.h + 1.3);
  const k = chunks.kit(0, -BOARDS); k.at(at(0, DECK, -BOARDS, 0), () => {
    for (const e of [-1, 1]) {
      const p = k.get('paint').colour('#0c0e12'); p.box(e * PANEL.x, PANEL.y - 0.55, 0.5, PANEL.w + 0.5, PANEL.h + 1.65, 0.42); p.colour('#2b2f36').box(e * PANEL.x, PANEL.y - 0.62, 0.52, PANEL.w + 0.7, 0.1, 0.6).box(e * PANEL.x, PANEL.y + PANEL.h + 1.08, 0.52, PANEL.w + 0.7, 0.1, 0.6);
      k.get('metal').colour('#8b9298').bar([e * PANEL.x - 2.6, PANEL.y - 0.7, 0.3], [e * PANEL.x - 2.6, PANEL.y + PANEL.h + 1, 0.3], 0.07, 5).bar([e * PANEL.x + 2.6, PANEL.y - 0.7, 0.3], [e * PANEL.x + 2.6, PANEL.y + PANEL.h + 1, 0.3], 0.07, 5);
    }
  });
  sign(BOARDS, (b) => { for (const [i, e] of [-1, 1].entries()) printed(b, slice(atlas, 'lanes', i, 2), e * PANEL.x, PANEL.y + PANEL.h + 0.5, 0.73, PANEL.w, 0.95); });
}

/** Distance boards on both walls. */
export function buildMarks(chunks: Chunks, atlas: Atlas): void {
  for (const m of MARKS) for (const e of [-1, 1]) {
    const x = e * (WALL + 0.42), z = -m.s, kit = chunks.kit(x, z), b = chunks.sign(x, z);
    kit.at(at(x, DECK, z, 0), () => { kit.get('metal').colour('#8b9298').bar([0, 0.6, 0], [0, 4.9, 0], 0.05, 6); kit.get('paint').colour('#16181d').box(0, 3.64, 0.04, 1.32, 1.32, 0.06); });
    b.matrix = at(x, DECK, z, 0); printed(b, atlas.cell('marks', m.cell), 0, 4.3, 0.09, 1.24, 1.24); b.matrix = new Matrix4();
  }
}

/** Seven-segment numbers drawn by a shader as rows of small lamps, so a running clock costs no upload. */
export class TimingBoards {
  readonly mesh: Mesh;
  private readonly time = { value: [0, 0] }; private readonly speed = { value: [0, 0] }; private readonly show = { value: [0, 0] }; private readonly win = { value: [0, 0] }; private readonly clock = { value: 0 };

  constructor() {
    const b = new MeshBuilder(), lane: number[] = [];
    [-1, 1].forEach((e, i) => { printed(b, [0, 0, 1, 1], e * PANEL.x, DECK + PANEL.y + PANEL.h / 2 - 0.1, -BOARDS + 0.73, PANEL.w, PANEL.h); while (lane.length < b.vertices) lane.push(i); });
    const g = b.build(); g.setAttribute('aLane', new BufferAttribute(Float32Array.from(lane), 1));
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uTime: this.time, uSpeed: this.speed, uShow: this.show, uWin: this.win, uT: this.clock, uGain: { value: 1.3 + 1.6 * mood.night } },
      vertexShader: 'attribute float aLane; varying vec2 vUv; varying float vLane; varying vec3 vRel; void main() { vUv = uv; vLane = aLane; vec4 w = modelMatrix * vec4(position, 1.0); vRel = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: BOARD_FRAGMENT,
    }));
    this.mesh.matrixAutoUpdate = false;
  }

  update(time: number): void {
    const s = stripShow.state, k = stripShow.mph ? MS_TO_MPH : MS_TO_KMH; this.clock.value = time % 600;
    for (let i = 0; i < 2; i++) {
      const slip = s?.slips.find((q) => (q.lane < 0 ? 0 : 1) === i), last = s?.history[s.history.length - 1], after = s?.stage === 'slip' || s?.stage === 'over';
      if (!s || !slip) { this.show.value[i] = 0; continue; }
      const running = s.stage === 'run' && slip.reaction !== null && slip.et === null, t = slip.et ?? (running ? Math.max(0, s.since - (slip.reaction ?? 0)) : 0);
      this.time.value[i] = Math.min(99.999, t); this.speed.value[i] = (slip.trap ?? 0) * k;
      this.show.value[i] = slip.red ? 3 : slip.trap !== null ? 2 : running ? 1 : 0;
      this.win.value[i] = after && last && last.winner === slip.car ? 1 : 0;
    }
  }
}

const BOARD_FRAGMENT = /* glsl */ `
uniform float fogDensity, uT, uGain; uniform float uTime[2], uSpeed[2], uShow[2], uWin[2]; varying vec2 vUv; varying float vLane; varying vec3 vRel; ${HAZE_GLSL}
const int SEG[11] = int[11](63, 6, 91, 79, 102, 109, 125, 7, 127, 111, 0);
float bar(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
/** One figure in a 1 x 2 cell, leaning a little. */
float figure(vec2 p, int n) {
  p.x -= (p.y - 1.0) * 0.10; int m = SEG[n]; float d = 9.0;
  if ((m & 1) != 0) d = min(d, bar(p, vec2(0.24, 1.84), vec2(0.76, 1.84))); if ((m & 2) != 0) d = min(d, bar(p, vec2(0.84, 1.74), vec2(0.84, 1.10)));
  if ((m & 4) != 0) d = min(d, bar(p, vec2(0.84, 0.90), vec2(0.84, 0.26))); if ((m & 8) != 0) d = min(d, bar(p, vec2(0.24, 0.16), vec2(0.76, 0.16)));
  if ((m & 16) != 0) d = min(d, bar(p, vec2(0.16, 0.90), vec2(0.16, 0.26))); if ((m & 32) != 0) d = min(d, bar(p, vec2(0.16, 1.74), vec2(0.16, 1.10)));
  if ((m & 64) != 0) d = min(d, bar(p, vec2(0.24, 1.0), vec2(0.76, 1.0)));
  return d;
}
/** A number with three figures before the point and \`places\` after it, right-aligned in cells of width 1.18. */
float number(vec2 p, float v, int places) {
  float unit = places == 3 ? 1000.0 : 10.0; int whole = int(floor(v * unit + 0.5)), cells = 6; float d = 9.0;
  int at = int(floor(p.x / 1.18)); if (at < 0 || at >= cells || p.y < -0.1 || p.y > 2.1) return d;
  int power = cells - 1 - at, tens = 1; for (int i = 0; i < power; i++) tens *= 10;
  bool shown = whole / tens > 0 || power <= places;
  if (shown) d = figure(vec2(p.x - float(at) * 1.18, p.y), (whole / tens) % 10);
  return min(d, length(p - vec2(float(cells - places) * 1.18 - 0.10, 0.14)) - 0.02);
}
void main() {
  int lane = int(vLane + 0.5); float show = uShow[lane]; vec2 m = vUv * vec2(${PANEL.w.toFixed(2)}, ${PANEL.h.toFixed(2)});
  // Lamps 7 cm apart up close, a smooth glow from afar.
  vec2 cell = m / 0.07, c = (floor(cell) + 0.5) * 0.07, f = fract(cell) - 0.5; float px = max(fwidth(cell.x), fwidth(cell.y)), dots = mix(smoothstep(0.46, 0.26, length(f)) * 1.7, 0.75, smoothstep(0.25, 0.7, px));
  vec2 q = px < 0.7 ? c : m; float soft = max(0.012, px * 0.045), a = 0.0, b = 0.0;
  if (show > 0.5) {
    a = 1.0 - smoothstep(0.105 - soft, 0.105 + soft, number((q - vec2(0.62, 2.42)) / 1.0, uTime[lane], 3));
    if (show > 1.5) b = 1.0 - smoothstep(0.105 - soft, 0.105 + soft, number((q - vec2(2.70, 0.28)) / 0.72, uSpeed[lane], 1));
  }
  vec3 amber = vec3(1.0, 0.50, 0.07), green = vec3(0.10, 1.0, 0.32), red = vec3(1.0, 0.07, 0.03);
  float blink = uWin[lane] > 0.5 ? 0.62 + 0.38 * step(0.5, fract(uT * 2.2)) : 1.0; vec3 tint = show > 2.5 ? red : uWin[lane] > 0.5 ? green : amber;
  vec3 col = (tint * a * blink + amber * b * 0.8) * uGain * dots + vec3(0.010, 0.011, 0.014) * (0.6 + dots);
  // The winner's lane gets a frame of running lamps; a dark board keeps one small lamp to show it is awake.
  vec2 e = min(m, vec2(${PANEL.w.toFixed(2)}, ${PANEL.h.toFixed(2)}) - m); float edge = step(min(e.x, e.y), 0.14);
  if (uWin[lane] > 0.5) col += green * edge * dots * uGain * 0.7 * step(0.5, fract((m.x + m.y) * 0.5 - uT * 1.6));
  col += amber * step(length(m - vec2(0.4, 0.4)), 0.07) * uGain * step(show, 0.5) * step(0.3, fract(uT * 0.5));
  gl_FragColor = vec4(mix(col, hazeColour(normalize(vRel)), hazeAmount(vRel, cameraPosition.y, fogDensity) * 0.7), 1.0);
}`;
