import './hud-map.css';
import { CARS } from '../core/cars.ts';
import type { CarState, RaceState } from '../core/types.ts';
import { HiDpiCanvas, type MapTrack } from './gauges.ts';
import { approach, FACE, fillDigits, TONE, type HudEnv, type HudExtra, type HudPart } from './hud-kit.ts';
import { area, buildRibbon, resample, View, type Course, type Ribbon } from './hud-map-view.ts';

/**
 * The course map, bottom left: the whole course as a solid model seen from above and behind, the driven part of the lap lit,
 * the cars as discs and the player as an arrow. The ribbon is drawn twice once per size (plain and lit); a frame copies the plain one,
 * lights the driven part through a clip and puts the cars on top, at most HZ times a second and only when something moved.
 */

const HZ = 30, EASE = 14, SNAP = 40, TAU = Math.PI * 2;
/** Share of the canvas height kept free round the course. The css lets the canvas reach past its corner by as much. */
const PAD = 0.07;
const INK = TONE.ink, WHITE = TONE.white, ROAD = '#aaa59b', LIT = '#fbf8f1';
/** Soft ground shadow without a blur: wide faint strokes under narrower darker ones. Extra width in pixels, then opacity. */
const SHADOW: readonly (readonly [number, number])[] = [[9, 0.09], [5, 0.12], [1.5, 0.18]];
/** Faster than any car, metres a second: a lap position further on than this could have driven is the grid behind the line. */
const FASTEST = 120;
const LABELS = Array.from({ length: 40 }, (_, i) => String(i));

export class CourseMap extends HiDpiCanvas implements HudPart {
  private course: Course | null = null; private ribbon: Ribbon | null = null; private readonly view = new View();
  private base: HTMLCanvasElement | null = null; private lit: HTMLCanvasElement | null = null;
  private acc: string = TONE.red; private drag = false;
  /** Sizes for this size of the map, CSS pixels. */
  private roadPx = 3; private casePx = 1; private dot = 4; private big = 8; private arrow = 8; private type = 11; private font = '';
  /** Per car id: eased screen position, depth, last drawn position, colour. */
  private ex = new Float32Array(0); private ey = new Float32Array(0); private deep = new Float32Array(0);
  private dx = new Float32Array(0); private dy = new Float32Array(0); private seen = new Uint8Array(0);
  private fills: string[] = []; private dark = new Uint8Array(0); private light = new Uint8Array(0);
  private readonly sorted: number[] = []; private readonly tmp = new Float32Array(8);
  private heading = 0; private drawnHeading = 0; private driven = 0; private drawnDriven = -1;
  private gx = 0; private gy = 0; private gdx = 0; private gdy = 0; private ghostAt = -1; private ghostOn = false; private ghostDrawn = false;
  private wait = 1; private dirty = true;
  /** Set by a reset or a new size: the next update places everything at once instead of easing. */
  private fresh = true;

  constructor(private readonly env: HudEnv) {
    super('rh-map');
    this.el.hidden = true;
    document.fonts?.ready.then(() => { this.dirty = true; }, () => undefined);
  }

  setTrack(t: MapTrack | null): void {
    this.course = t && t.count > 2 && t.length > 0 ? resample(t) : null;
    this.show(); this.onResize();
  }

  configure(state: RaceState): void {
    this.drag = state.config.mode === 'drag';
    this.refresh(); this.paint(state.cars); this.show();
  }

  refresh(): void {
    this.el.classList.toggle('is-small', this.env.device === 'touch');
    const host = this.el.closest('.dp-ui'), acc = host ? getComputedStyle(host).getPropertyValue('--acc').trim() : '';
    this.acc = acc || TONE.red; this.dirty = true;
  }

  reset(): void { this.seen.fill(0); this.driven = 0; this.ghostAt = -1; this.dirty = true; this.fresh = true; }

  update(state: RaceState, dt: number, extra: HudExtra): void {
    if (this.el.hidden || !this.ribbon || !this.base) return;
    const v = this.view, cars = state.cars, p = state.player;
    if (cars.length && this.fills.length <= maxId(cars)) this.paint(cars);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!, id = c.id, tx = v.sx(c.x, c.z), ty = v.sy(c.x, c.y, c.z);
      if (!this.seen[id] || Math.abs(tx - this.ex[id]!) + Math.abs(ty - this.ey[id]!) > SNAP) { this.ex[id] = tx; this.ey[id] = ty; this.seen[id] = 1; }
      else { this.ex[id] = approach(this.ex[id]!, tx, EASE, dt); this.ey[id] = approach(this.ey[id]!, ty, EASE, dt); }
      this.deep[id] = v.depth(c.x, c.y, c.z);
    }
    // The arrow points along the heading as it looks in the tilted view.
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const aim = Math.atan2(v.sy(p.x + fx, p.y, p.z + fz) - v.sy(p.x, p.y, p.z), v.sx(p.x + fx, p.z + fz) - v.sx(p.x, p.z));
    let turn = aim - this.heading; turn -= Math.round(turn / TAU) * TAU;
    this.heading = this.fresh || Math.abs(turn) > 2 ? aim : this.heading + turn * (1 - Math.exp(-EASE * 1.4 * dt));
    this.follow(p, dt); this.ghost(extra, dt); this.fresh = false;
    this.wait += dt;
    if (this.wait < 1 / HZ || !(this.dirty || this.moved(cars))) return;
    this.wait = 0; this.dirty = false; this.draw(state);
  }

  dispose(): void { super.dispose(); }

  protected onResize(): void {
    this.dirty = true; this.base = null; this.ribbon = null;
    const { w, h } = this, k = this.course;
    if (!k || w < 16 || h < 16) return;
    this.roadPx = Math.max(1.4, 0.9 + h * 0.011); this.casePx = Math.max(0.9, 0.5 + h * 0.0035);
    this.dot = Math.max(3, h * 0.021); this.type = Math.max(11, Math.round(h * 0.052)); this.big = Math.max(this.dot * 1.5, this.type * 0.62 + 1);
    this.arrow = Math.max(5.5, h * 0.034); this.font = `800 ${this.type}px ${FACE}`;
    this.view.fit(k, w, h, h * PAD);
    this.ribbon = buildRibbon(k, this.view, this.roadPx, this.casePx);
    this.base = this.layer(this.base, false); this.lit = this.layer(this.lit, true);
    this.seen.fill(0); this.ghostAt = -1; this.fresh = true; this.wait = 1;
  }

  private show(): void { this.el.hidden = this.drag || !this.course; }

  /** Colours of the cars, by id. Dark bodies get a light edge; light bodies take dark numbers. */
  private paint(cars: readonly CarState[]): void {
    const n = maxId(cars) + 1;
    if (this.ex.length < n) {
      this.ex = new Float32Array(n); this.ey = new Float32Array(n); this.deep = new Float32Array(n);
      this.dx = new Float32Array(n); this.dy = new Float32Array(n); this.seen = new Uint8Array(n); this.dark = new Uint8Array(n); this.light = new Uint8Array(n);
    }
    this.fills = new Array<string>(n).fill(WHITE);
    for (const c of cars) {
      const body = CARS[c.car]?.colours[c.colour]?.body ?? WHITE, l = luma(body);
      this.fills[c.id] = body; this.dark[c.id] = l < 0.2 ? 1 : 0; this.light[c.id] = l > 0.5 ? 1 : 0;
    }
  }

  /** The driven part of the lap, in segments, gliding forwards and jumping back at the line. */
  private follow(p: CarState, dt: number): void {
    const k = this.course!, ahead = p.s > p.lapTime * FASTEST + 30 ? 0 : (p.s / k.length) * k.segs;
    this.driven = this.fresh || ahead < this.driven - 1 ? ahead : approach(this.driven, ahead, EASE, dt);
  }

  private ghost(extra: HudExtra, dt: number): void {
    const g = extra.ghost, k = this.course!;
    this.ghostOn = !!g && g.x !== undefined && g.z !== undefined;
    if (!this.ghostOn) return;
    const x = g!.x!, z = g!.z!, i = nearest(k, x, z, this.ghostAt), tx = this.view.sx(x, z), ty = this.view.sy(x, k.y[i]!, z);
    if (this.ghostAt < 0 || Math.abs(tx - this.gx) + Math.abs(ty - this.gy) > SNAP) { this.gx = tx; this.gy = ty; }
    else { this.gx = approach(this.gx, tx, EASE, dt); this.gy = approach(this.gy, ty, EASE, dt); }
    this.ghostAt = i;
  }

  private moved(cars: readonly CarState[]): boolean {
    if (Math.abs(this.driven - this.drawnDriven) > 0.02 || Math.abs(this.heading - this.drawnHeading) > 0.01) return true;
    if (this.ghostOn !== this.ghostDrawn || (this.ghostOn && Math.abs(this.gx - this.gdx) + Math.abs(this.gy - this.gdy) > 0.05)) return true;
    for (let i = 0; i < cars.length; i++) {
      const id = cars[i]!.id;
      if (Math.abs(this.ex[id]! - this.dx[id]!) > 0.05 || Math.abs(this.ey[id]! - this.dy[id]!) > 0.05) return true;
    }
    return false;
  }

  /** One frame: the plain ribbon, the driven part lit through a clip, then the cars far to near and the player on top. */
  private draw(state: RaceState): void {
    const g = this.ctx, d = this.dpr, r = this.ribbon!, cars = state.cars, p = state.player;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.el.width, this.el.height); g.drawImage(this.base!, 0, 0);
    const k = Math.min(r.segs, this.driven), full = Math.floor(k);
    if (k > 0.01) {
      g.save(); g.setTransform(d, 0, 0, d, 0, 0); g.beginPath();
      for (let j = 0; j < full; j++) poly(g, r.casing, j * 8, 4);
      if (full < r.segs) this.cut(full, k - full);
      g.clip(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.lit!, 0, 0); g.restore();
      // Where a part still ahead hides a driven one, show it plain again.
      let any = false;
      for (let q = 0; q < r.over.length; q++) {
        const b = r.over[q]!; if (r.overFrom[q]! >= full || b <= full) continue;
        if (!any) { g.save(); g.setTransform(d, 0, 0, d, 0, 0); g.beginPath(); any = true; }
        poly(g, r.solid, r.solidAt[b]!, (r.solidAt[b + 1]! - r.solidAt[b]!) / 2); poly(g, r.casing, b * 8, 4);
      }
      if (any) { g.clip(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.base!, 0, 0); g.restore(); }
    }
    g.setTransform(d, 0, 0, d, 0, 0);
    if (this.ghostOn) this.hollow(this.gx, this.gy);
    const order = this.sorted; order.length = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!; if (c.isPlayer) continue;
      let at = order.length; order.push(i);
      while (at > 0 && this.deep[cars[order[at - 1]!]!.id]! < this.deep[c.id]!) { order[at] = order[at - 1]!; at--; }
      order[at] = i;
    }
    // Far to near, but the two numbered discs (ahead and behind) go over the rest so their numbers stay readable.
    for (let pass = 0; pass < 2; pass++) {
      for (let q = 0; q < order.length; q++) {
        const c = cars[order[q]!]!, near = c.place === p.place - 1 || c.place === p.place + 1;
        if (near === (pass === 1)) this.disc(c, near ? LABELS[c.place] ?? null : null, c.place === 1);
      }
    }
    this.dart(this.ex[p.id]!, this.ey[p.id]!, this.heading);
    for (let i = 0; i < cars.length; i++) { const id = cars[i]!.id; this.dx[id] = this.ex[id]!; this.dy[id] = this.ey[id]!; }
    this.drawnDriven = this.driven; this.drawnHeading = this.heading; this.ghostDrawn = this.ghostOn; this.gdx = this.gx; this.gdy = this.gy;
  }

  /** Adds the part of segment j up to fraction f to the path: a straight cut across the road at the player. */
  private cut(j: number, f: number): void {
    const r = this.ribbon!, n = this.course!.n, a = j * 4, b = ((j + 1) % n) * 4, t = this.tmp;
    t[0] = r.rim[a]!; t[1] = r.rim[a + 1]!; t[2] = r.rim[a + 2]!; t[3] = r.rim[a + 3]!;
    t[4] = r.rim[a + 2]! + (r.rim[b + 2]! - r.rim[a + 2]!) * f; t[5] = r.rim[a + 3]! + (r.rim[b + 3]! - r.rim[a + 3]!) * f;
    t[6] = r.rim[a]! + (r.rim[b]! - r.rim[a]!) * f; t[7] = r.rim[a + 1]! + (r.rim[b + 1]! - r.rim[a + 1]!) * f;
    if (area(t, 0, 4) < 0) { const x = t[2]!, y = t[3]!; t[2] = t[6]!; t[3] = t[7]!; t[6] = x; t[7] = y; }
    poly(this.ctx, t, 0, 4);
  }

  private disc(c: CarState, label: string | null, leader: boolean): void {
    const g = this.ctx, x = this.ex[c.id]!, y = this.ey[c.id]!, r = label ? this.big : this.dot;
    if (leader) {
      g.beginPath(); g.arc(x, y, r + 2.4, 0, TAU);
      g.lineWidth = 3.2; g.strokeStyle = INK; g.stroke(); g.lineWidth = 1.4; g.strokeStyle = WHITE; g.stroke();
    }
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = this.fills[c.id] ?? WHITE; g.fill();
    g.lineWidth = 1.3; g.strokeStyle = INK; g.stroke();
    if (this.dark[c.id]) { g.beginPath(); g.arc(x, y, r - 1.1, 0, TAU); g.lineWidth = 0.9; g.strokeStyle = 'rgba(246, 242, 233, 0.6)'; g.stroke(); }
    if (!label) return;
    g.font = this.font; g.textBaseline = 'alphabetic'; g.fillStyle = this.light[c.id] ? INK : WHITE;
    fillDigits(g, label, x, y + this.type * 0.36, this.type * 0.5, 'center');
  }

  private hollow(x: number, y: number): void {
    const g = this.ctx;
    g.beginPath(); g.arc(x, y, this.dot, 0, TAU);
    g.lineWidth = 3.4; g.strokeStyle = INK; g.stroke(); g.lineWidth = 1.6; g.strokeStyle = WHITE; g.stroke();
  }

  /** The player: an arrow in the colour of the place with a white edge and a dark one outside it. */
  private dart(x: number, y: number, a: number): void {
    const g = this.ctx, d = this.dpr, c = Math.cos(a), s = Math.sin(a), S = this.arrow;
    g.setTransform(d * c, d * s, -d * s, d * c, d * x, d * y);
    g.beginPath(); g.moveTo(S * 1.15, 0); g.lineTo(-S * 0.8, S * 0.8); g.lineTo(-S * 0.38, 0); g.lineTo(-S * 0.8, -S * 0.8); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 4.6; g.strokeStyle = INK; g.stroke();
    g.lineJoin = 'miter'; g.miterLimit = 4; g.lineWidth = 2.4; g.strokeStyle = WHITE; g.stroke();
    g.fillStyle = this.acc; g.fill();
  }

  /** Draws the whole ribbon, plain or lit, into an offscreen canvas of the map's size. */
  private layer(reuse: HTMLCanvasElement | null, lit: boolean): HTMLCanvasElement {
    const c = reuse ?? document.createElement('canvas'), r = this.ribbon!, k = this.course!;
    c.width = this.el.width; c.height = this.el.height;
    const g = c.getContext('2d')!;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [more, alpha] of SHADOW) {
      g.beginPath();
      for (let i = 0; i < k.n; i++) g.lineTo(r.floor[i * 2]! + 1, r.floor[i * 2 + 1]! + 1.5);
      if (k.closed) g.closePath();
      g.lineWidth = (this.roadPx + this.casePx) * 2 + more; g.strokeStyle = `rgba(0, 0, 0, ${alpha})`; g.stroke();
    }
    const marks = [0, k.n / 3, (k.n * 2) / 3], due = marks.map((m) => Math.max(r.rank[Math.floor(m) % r.segs]!, r.rank[(Math.floor(m) + r.segs - 1) % r.segs]!));
    for (let o = 0; o < r.segs; o++) {
      const j = r.order[o]!;
      g.fillStyle = this.wall(g, j); g.beginPath(); poly(g, r.solid, r.solidAt[j]!, (r.solidAt[j + 1]! - r.solidAt[j]!) / 2); g.fill();
      g.fillStyle = INK; g.beginPath(); poly(g, r.casing, j * 8, 4); g.fill();
      g.fillStyle = lit ? LIT : ROAD; g.beginPath(); poly(g, r.road, j * 8, 4); g.fill();
      for (let m = 0; m < marks.length; m++) if (due[m] === o) { if (m === 0) this.flag(g); else this.tick(g, marks[m]!); }
    }
    return c;
  }

  /** The near wall of segment j: lit at the top by how it faces the light, darker towards the ground. */
  private wall(g: CanvasRenderingContext2D, j: number): CanvasGradient {
    const r = this.ribbon!, i = j * 2, t = r.shade[j]!, y0 = r.mid[i + 1]!, y1 = Math.max(y0 + 1, r.floor[i + 1]!);
    const fill = g.createLinearGradient(0, y0, 0, y1);
    fill.addColorStop(0, mix(0x2c2f36, 0x60646e, t)); fill.addColorStop(1, mix(0x15161a, 0x26282e, t));
    return fill;
  }

  /** A short chequered strip across the line, four squares a little wider than the road and two deep, foreshortened with the road. */
  private flag(g: CanvasRenderingContext2D): void {
    const r = this.ribbon!, k = this.course!, lx = r.rim[0]!, ly = r.rim[1]!, xx = r.rim[2]! - lx, xy = r.rim[3]! - ly;
    const across = (2 * (this.roadPx * k.width[0]! + this.casePx)) / this.view.scale, step = (across * 1.44) / 4 / (k.length / k.n);
    const ax = (r.mid[2]! - r.mid[0]!) * step, ay = (r.mid[3]! - r.mid[1]!) * step;
    const cell = (u0: number, w0: number, u1: number, w1: number): void => {
      g.beginPath(); g.moveTo(lx + xx * u0 + ax * w0, ly + xy * u0 + ay * w0); g.lineTo(lx + xx * u1 + ax * w0, ly + xy * u1 + ay * w0);
      g.lineTo(lx + xx * u1 + ax * w1, ly + xy * u1 + ay * w1); g.lineTo(lx + xx * u0 + ax * w1, ly + xy * u0 + ay * w1); g.closePath(); g.fill();
    };
    g.fillStyle = INK; cell(-0.27, -1.15, 1.27, 1.15);
    g.fillStyle = WHITE;
    for (let u = 0; u < 4; u++) for (let w = 0; w < 2; w++) if ((u + w) % 2 === 0) cell(-0.22 + (u * 1.44) / 4, w - 1, -0.22 + ((u + 1) * 1.44) / 4, w);
  }

  /** A sector mark: a fine white line across the road and past its edges, cased in ink. */
  private tick(g: CanvasRenderingContext2D, m: number): void {
    const r = this.ribbon!, n = this.course!.n, i = Math.floor(m) % n, f = m - Math.floor(m), j = (i + 1) % n;
    const lx = r.rim[i * 4]! + (r.rim[j * 4]! - r.rim[i * 4]!) * f, ly = r.rim[i * 4 + 1]! + (r.rim[j * 4 + 1]! - r.rim[i * 4 + 1]!) * f;
    const rx = r.rim[i * 4 + 2]! + (r.rim[j * 4 + 2]! - r.rim[i * 4 + 2]!) * f, ry = r.rim[i * 4 + 3]! + (r.rim[j * 4 + 3]! - r.rim[i * 4 + 3]!) * f;
    const l = Math.hypot(rx - lx, ry - ly) || 1, out = this.casePx + 1.6, ux = ((rx - lx) / l) * out, uy = ((ry - ly) / l) * out;
    g.beginPath(); g.moveTo(lx - ux, ly - uy); g.lineTo(rx + ux, ry + uy); g.lineCap = 'butt';
    g.lineWidth = 2.6; g.strokeStyle = INK; g.stroke(); g.lineWidth = 1.1; g.strokeStyle = WHITE; g.stroke(); g.lineCap = 'round';
  }
}

function poly(g: CanvasRenderingContext2D, p: Float32Array, o: number, m: number): void {
  g.moveTo(p[o]!, p[o + 1]!);
  for (let i = 1; i < m; i++) g.lineTo(p[o + i * 2]!, p[o + i * 2 + 1]!);
  g.closePath();
}

function maxId(cars: readonly CarState[]): number { let m = 0; for (let i = 0; i < cars.length; i++) m = Math.max(m, cars[i]!.id); return m; }

/** Nearest sample to a point between samples a and b (wrapping), and its squared distance in `nearD`. */
let nearD = 0;
function scan(k: Course, x: number, z: number, a: number, b: number): number {
  let best = 0; nearD = Infinity;
  for (let q = a; q <= b; q++) { const i = ((q % k.n) + k.n) % k.n, d = (k.x[i]! - x) ** 2 + (k.z[i]! - z) ** 2; if (d < nearD) { nearD = d; best = i; } }
  return best;
}
/** Nearest sample to a point, looked for close to the last answer first. */
function nearest(k: Course, x: number, z: number, from: number): number {
  if (from >= 0) { const i = scan(k, x, z, from - 12, from + 12); if (nearD < 400) return i; }
  return scan(k, x, z, 0, k.n - 1);
}

/** Relative brightness of a #rrggbb colour, 0 to 1. */
function luma(hex: string): number {
  const v = Number.parseInt(hex.slice(1, 7), 16);
  if (!Number.isFinite(v)) return 1;
  return (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
}

function mix(a: number, b: number, t: number): string {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}
