import './hud-dial.css';
import { CARS, type CarId } from '../core/cars.ts';
import type { RaceState } from '../core/types.ts';
import { h, reducedMotion } from './dom.ts';
import { displaySpeed, gearLabel, unitLabel } from './format.ts';
import { HiDpiCanvas } from './gauges.ts';
import { approach, FACE, fillDigits, type HudEnv, type HudExtra, type HudPart, TEXT, TONE } from './hud-kit.ts';
import { BOOST_A, boostAngle, bolt, drawStill, FACES, type Face, type Geo, type LampSet, lampPaths, layout, REV_A, revAngle, slab, SLANT } from './hud-dial-faces.ts';
import { drawSideStill, quad, type Side, sideLayout, Sprites, tyre } from './hud-dial-parts.ts';

/**
 * The dial, bottom right: revs, speed, gear, boost, and at its side the pedals and tyres. Every car has its own face.
 * Two canvases: the still one is drawn on resize, a new car or new units; the live one only when something it shows moved.
 */

const TAU = Math.PI * 2, KEYS = 19, PEAK_HOLD = 1.4, SHIFT_MS = 0.12, BREATH = 0.9;
/** What the air of the cars ahead does to you: pulls you along, throws you past, or takes your front grip. */
const AIR = ['Slipstream', 'Slingshot', 'Dirty air'] as const;

/** The live canvas; tells the dial when its size changed. */
class Layer extends HiDpiCanvas {
  constructor(private readonly sized: () => void) { super('rh-dial__live'); }
  protected onResize(): void { this.sized(); }
  get g(): CanvasRenderingContext2D { return this.ctx; }
  get size(): readonly [number, number, number] { return [this.w, this.h, this.dpr]; }
}

const ease = (t: number): number => 1 - (1 - t) * (1 - t) * (1 - t);

const SWEEP = 1.3;
export class Dial implements HudPart {
  readonly el: HTMLDivElement;
  private readonly live: Layer;
  private readonly still = document.createElement('canvas');
  private readonly sprites = new Sprites();
  private car: CarId = 'sports'; private face: Face = FACES.sports; private geo: Geo | null = null; private lamps: LampSet | null = null; private side: Side | null = null;
  private rpm = 0; private needle = 0; private peak = 0; private peakHold = 0; private boost = 0; private draft = 0; private t = 0;
  private gear = 1; private gearT = 1; private gearText = '1'; private oldText = '1'; private speed = -1; private speedText = '0';
  private throttle = 0; private brake = 0; private burning = false; private shifting = false; private readonly airW = [0, 0, 0]; private air: 0 | 1 | 2 = 0; private pull = 0; private airHold = 0; private dpr = 1;
  private readonly slide = new Float32Array(4);
  private readonly key = new Float64Array(KEYS); private readonly last = new Float64Array(KEYS).fill(Number.NaN);
  private readonly calm = reducedMotion();

  constructor(private readonly env: HudEnv) {
    this.live = new Layer(() => this.rebuild());
    this.still.className = 'rh-dial__still'; this.still.setAttribute('aria-hidden', 'true');
    this.el = h('div', { class: 'rh-dial', 'aria-hidden': 'true' }, this.still, this.live.el);
    this.refresh();
    const fonts = document.fonts;
    if (fonts) void Promise.all([fonts.load(`800 40px ${FACE}`), fonts.load(`600 12px ${TEXT}`)]).then(() => this.rebuild(), () => undefined);
  }

  configure(state: RaceState): void {
    this.el.hidden = state.config.mode === 'drag';
    this.setCar(state.player.car); this.reset();
  }

  refresh(): void { this.el.classList.toggle('is-touch', this.env.device === 'touch'); this.rebuild(); }

  reset(): void {
    this.rpm = this.needle = this.peak = this.peakHold = this.boost = this.draft = this.t = 0; this.gearT = 1; this.speed = -1; this.last.fill(Number.NaN);
  }

  dispose(): void { this.live.dispose(); }

  update(state: RaceState, dt: number, _extra: HudExtra): void {
    const p = state.player;
    if (p.car !== this.car) this.setCar(p.car);
    if (this.el.hidden) return;
    this.t += dt;
    // Like a real car when the engine starts: the revs sweep the whole dial once while the lights count down.
    const wake = !this.calm && state.phase === 'countdown' && this.t < SWEEP ? Math.sin((this.t / SWEEP) * Math.PI) * CARS[p.car].redlineRpm : 0, rpm = Math.max(p.rpm, wake);
    this.rpm = dt > 0 ? approach(this.rpm, rpm, 38, dt) : rpm;
    this.needle = dt > 0 ? approach(this.needle, rpm, 26, dt) : rpm;
    if (this.needle >= this.peak) { this.peak = this.needle; this.peakHold = PEAK_HOLD; } else if ((this.peakHold -= dt) <= 0) this.peak = approach(this.peak, this.needle, 4, dt);
    this.boost = dt > 0 ? approach(this.boost, p.boost, 14, dt) : p.boost;
    this.feelAir(p, dt);
    if (p.gear !== this.gear) { this.oldText = this.gearText; this.gear = p.gear; this.gearText = gearLabel(p.gear, CARS[p.car].gears); this.gearT = this.calm || dt === 0 ? 1 : 0; }
    this.gearT = Math.min(1, this.gearT + dt / SHIFT_MS);
    const v = displaySpeed(p.speed, this.env.settings.units); if (v !== this.speed) { this.speed = v; this.speedText = String(v); }
    this.throttle = p.throttle; this.brake = p.brake; this.shifting = p.shifting; this.burning = p.boosting && p.boost > 0.001;
    for (let i = 0; i < 4; i++) this.slide[i] = p.wheels[i]!.slide;
    const geo = this.geo; if (!geo) return;
    const k = this.key, over = this.rpm >= geo.red * 0.975, full = this.boost > 0.995 && !this.burning;
    k[0] = Math.round(((this.rpm - geo.floor) / (geo.top - geo.floor)) * 1500); k[1] = Math.round(revAngle(geo, this.needle) * 500);
    k[2] = v; k[3] = this.gear; k[4] = Math.round(this.gearT * 30); k[5] = Math.round(this.boost * 400);
    k[6] = full && !this.calm ? Math.round(this.breath() * 40) : full ? 1 : 0; k[7] = this.burning ? 1 + Math.round(this.t * 30) % 4 : 0;
    k[8] = over && !this.calm ? (Math.floor(this.t * 16) % 2) + 2 : over ? 4 : 0;
    k[9] = Math.round(this.throttle * 40); k[10] = Math.round(this.brake * 40);
    for (let i = 0; i < 4; i++) k[11 + i] = Math.round(Math.min(1, this.slide[i]!) * 15);
    k[15] = Math.round(this.draft * 20); k[16] = this.draft > 0.01 ? this.air * 4 + this.pull : 0; k[17] = p.shifting ? 1 : 0;
    k[18] = this.face.peak ? Math.round(revAngle(geo, this.peak) * 300) : 0;
    let moved = false;
    for (let i = 0; i < KEYS; i++) if (k[i] !== this.last[i]) { moved = true; this.last[i] = k[i]!; }
    if (moved) this.draw(geo);
  }

  /** Which of the three words applies, held for a moment so it never flickers. */
  private feelAir(p: RaceState['player'], dt: number): void {
    const mess = p.dirtyAir ?? 0, turning = Math.abs(p.yawRate) * p.speed > 9, sling = p.sling ?? 0, now = sling > 0.25 && p.draft < 0.6 ? 1 : mess > 0.3 && turning ? 2 : 0, on = now > 0 || p.draft > 0.2;
    this.airHold -= dt;
    if (on && (now === this.air || this.airHold <= 0)) { if (now !== this.air) this.airHold = 0.6; this.air = now; const k = now === 1 ? sling : now === 2 ? mess : p.draft; this.pull = k > 0.7 ? 3 : k > 0.42 ? 2 : 1; }
    this.draft = dt > 0 ? approach(this.draft, on ? 1 : 0, on ? 22 : 7, dt) : on ? 1 : 0;
  }

  private breath(): number { return 0.5 - 0.5 * Math.cos((this.t / BREATH) * TAU); }

  private setCar(id: CarId): void { this.car = id; this.face = FACES[id] ?? FACES.sports; this.rebuild(); }

  /** Lays the dial out for the canvas size and draws the still layer and the sprites. */
  private rebuild(): void {
    const [w, hh, dpr] = this.live.size; this.dpr = dpr; this.last.fill(Number.NaN);
    if (w < 8 || hh < 8) { this.geo = null; return; }
    this.still.width = this.live.el.width; this.still.height = this.live.el.height;
    const g = this.still.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh);
    const touch = this.env.device === 'touch', face = this.face, geo = layout(g, w, hh, !touch, CARS[this.car], face);
    this.geo = geo; this.lamps = lampPaths(geo, face.lamps.length);
    drawStill(g, geo, face, unitLabel(this.env.settings.units), this.lamps.paths);
    this.side = geo.side ? sideLayout(geo) : null; if (geo.side) drawSideStill(g, geo);
    g.font = geo.capFont; for (let i = 0; i < 3; i++) this.airW[i] = g.measureText(AIR[i]!).width;
    this.sprites.build(geo, face, dpr, this.lamps.paths[0]);
  }

  private draw(geo: Geo): void {
    const g = this.live.g, d = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.live.el.width, this.live.el.height); g.setTransform(d, 0, 0, d, 0, 0);
    this.drawBoost(g, geo); this.drawRevs(g, geo); this.drawLamps(g, geo); this.drawMiddle(g, geo);
    if (this.side) this.drawSide(g, this.side, geo);
  }

  private stamp(g: CanvasRenderingContext2D, c: HTMLCanvasElement | null): void { const s = this.sprites; if (c) g.drawImage(c, s.ox, s.oy, s.size, s.size); }

  private drawRevs(g: CanvasRenderingContext2D, geo: Geo): void {
    const { cx, cy, R } = geo, f = this.face, s = this.sprites, a = revAngle(geo, this.rpm), mid = R * 0.86, half = R * f.band * 0.5;
    if (s.lit && a > REV_A + 0.004) {
      g.save(); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R * 1.3, REV_A - 0.02, a); g.closePath(); g.clip();
      // The lit blocks dip while the clutch is in, like the ignition cut of a real shift.
      g.globalAlpha = this.shifting ? 0.6 : 1; this.stamp(g, s.lit); g.restore();
      if (!f.needle) {
        const c = Math.cos(a), sn = Math.sin(a), e = s.edge!, z = R * 0.22, hot = this.rpm >= geo.red - 1;
        g.globalAlpha = 0.55; g.drawImage(e, cx + c * mid - z / 2, cy + sn * mid - z / 2, z, z); g.globalAlpha = 1;
        g.strokeStyle = hot ? '#ffd2c8' : '#ffffff'; g.lineWidth = Math.max(1.5, R * 0.016);
        g.beginPath(); g.moveTo(cx + c * (mid - half - R * 0.012), cy + sn * (mid - half - R * 0.012)); g.lineTo(cx + c * (mid + half + R * 0.012), cy + sn * (mid + half + R * 0.012)); g.stroke();
      }
    }
    if (f.peak && f.needle) {
      const pa = revAngle(geo, this.peak), c = Math.cos(pa), sn = Math.sin(pa), r0 = mid + half + R * 0.018, r1 = r0 + R * 0.05, w = R * 0.022;
      g.fillStyle = f.needle; g.beginPath(); g.moveTo(cx + c * r0, cy + sn * r0);
      g.lineTo(cx + c * r1 - sn * w, cy + sn * r1 + c * w); g.lineTo(cx + c * r1 + sn * w, cy + sn * r1 - c * w); g.closePath(); g.fill();
    }
    if (f.needle) this.drawNeedle(g, geo, revAngle(geo, this.needle), f.needle);
  }

  /** A floating needle from 0.5 R to 0.88 R, so it never crosses the speed. */
  private drawNeedle(g: CanvasRenderingContext2D, geo: Geo, a: number, colour: string): void {
    const { cx, cy, R } = geo, c = Math.cos(a), s = Math.sin(a), px = -s, py = c, r0 = R * 0.5, r1 = R * 0.89, w0 = R * 0.026, w1 = R * 0.009;
    for (let pass = 0; pass < 2; pass++) {
      const ox = pass ? 0 : R * 0.012, oy = pass ? 0 : R * 0.02;
      g.fillStyle = pass ? colour : 'rgba(0, 0, 0, 0.3)';
      g.beginPath(); g.moveTo(cx + ox + c * r0 + px * w0, cy + oy + s * r0 + py * w0); g.lineTo(cx + ox + c * r1 + px * w1, cy + oy + s * r1 + py * w1);
      g.lineTo(cx + ox + c * r1 - px * w1, cy + oy + s * r1 - py * w1); g.lineTo(cx + ox + c * r0 - px * w0, cy + oy + s * r0 - py * w0); g.closePath(); g.fill();
    }
    if (this.face.bloom > 0) { const z = R * 0.2, e = this.sprites.edge!; g.globalAlpha = 0.5; g.drawImage(e, cx + c * r1 - z / 2, cy + s * r1 - z / 2, z, z); g.globalAlpha = 1; }
  }

  private drawBoost(g: CanvasRenderingContext2D, geo: Geo): void {
    const { cx, cy, R } = geo, s = this.sprites, f = this.face, b = boostAngle(this.boost), full = this.boost > 0.995 && !this.burning;
    if (this.burning) { g.globalAlpha = 0.7 + 0.15 * Math.sin(this.t * 40); this.stamp(g, s.rim); }
    if (this.boost > 0.003) {
      g.save(); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R * 1.3, BOOST_A + 0.02, b, true); g.closePath(); g.clip();
      g.globalAlpha = full ? 0.35 + 0.65 * (this.calm ? 1 : this.breath()) : this.burning ? 0.9 : 0.4; this.stamp(g, s.boostGlow);
      g.globalAlpha = 1; this.stamp(g, s.boost); g.restore();
    }
    g.globalAlpha = 1;
    if (this.burning) { const z = R * 0.26, m = R * 0.86; g.drawImage(s.hot!, cx + Math.cos(b) * m - z / 2, cy + Math.sin(b) * m - z / 2, z, z); }
    if (full || this.burning) { g.fillStyle = f.boost; bolt(g, cx, cy + geo.boltY, R * 0.12); g.fill(); }
  }

  private drawLamps(g: CanvasRenderingContext2D, geo: Geo): void {
    const L = this.lamps, f = this.face, n = f.lamps.length; if (!L || !n) return;
    const red = geo.red, over = this.rpm >= red * 0.975, blink = this.calm || Math.floor(this.t * 16) % 2 === 0;
    for (let i = 0; i < n; i++) {
      const on = over ? blink : n === 1 ? this.rpm >= red * 0.93 : this.rpm >= red * (0.82 + (0.15 * i) / (n - 1));
      if (!on) continue;
      const z = this.sprites.lamps[i]!.width / this.dpr;
      if (n === 1) this.stamp(g, this.sprites.big); else g.drawImage(this.sprites.lamps[i]!, L.x[i]! - z / 2, L.y[i]! - z / 2, z, z);
      g.fillStyle = f.lamps[i]!; g.fill(L.paths[i]!);
    }
  }

  private drawMiddle(g: CanvasRenderingContext2D, geo: Geo): void {
    const { cx, cy } = geo, f = this.face;
    g.font = geo.speedFont; g.fillStyle = f.speed; g.textBaseline = 'alphabetic';
    fillDigits(g, this.speedText, cx, cy + geo.speedY + geo.speedCap / 2, geo.speedAdv);
    const y = cy + geo.gearY, pw = f.plate ? geo.plateW : geo.gearAdv * 1.6, ph = f.plate ? geo.plateH : geo.gearCap * 1.25;
    const rev = this.gear < 0, idle = this.gear === 0;
    if (f.plate) {
      // Neutral keeps a ghost of the plate in the face's own colour, so it reads on cream as on black.
      g.fillStyle = rev ? TONE.amber : f.plate; g.globalAlpha = idle ? 0.16 : 1; slab(g, cx, y, pw, ph); g.fill();
      if (this.gearT < 1) { g.globalAlpha = 0.85 * (1 - this.gearT); g.fillStyle = '#ffffff'; g.fill(); }
      g.globalAlpha = 1;
    }
    const ink = idle ? f.unit : f.plate ? (rev ? TONE.ink : f.plateInk) : rev ? TONE.amber : f.plateInk;
    g.save(); slab(g, cx, y, pw, ph); g.clip(); g.font = geo.gearFont; g.textAlign = 'center';
    const e = ease(this.gearT), base = geo.gearCap / 2;
    g.transform(1, 0, -SLANT, 1, SLANT * y, 0);
    g.fillStyle = ink; g.fillText(this.gearText, cx, y + base + (1 - e) * ph);
    if (e < 1) g.fillText(this.oldText, cx, y + base - e * ph);
    g.restore();
  }

  private drawSide(g: CanvasRenderingContext2D, s: Side, geo: Geo): void {
    const span = s.bottom - s.top;
    if (this.throttle > 0.01) { g.fillStyle = TONE.white; quad(g, s.x, s.bar, s.bottom, s.bottom - span * Math.min(1, this.throttle), s.bottom); g.fill(); }
    if (this.brake > 0.01) { g.fillStyle = TONE.red; quad(g, s.x + s.bar * 1.9, s.bar, s.bottom, s.bottom - span * Math.min(1, this.brake), s.bottom); g.fill(); }
    for (let i = 0; i < 4; i++) { g.fillStyle = this.sprites.tyre[Math.round(Math.min(1, this.slide[i]!) * 15)]!; tyre(g, s, i); g.fill(); }
    if (this.draft < 0.01) return;
    const e = geo.em, ch = e * 0.46, gap = e * 0.55, own = this.airW[this.air]!, w = own + gap + ch * 3 * 1.5, x0 = geo.cx - w / 2, y = geo.cy - geo.R * 1.2 - e * 0.9, tone = this.air === 1 ? this.face.boost : this.air === 2 ? TONE.amber : TONE.white;
    // A dark plate, so it reads on snow and pale gravel too.
    g.globalAlpha = this.draft * 0.5; g.fillStyle = TONE.ink; slab(g, geo.cx, y, w + e * 1.5, e * 1.75); g.fill();
    g.globalAlpha = this.draft; g.font = geo.capFont; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = tone; g.fillText(AIR[this.air]!, x0, y);
    g.strokeStyle = tone; g.lineWidth = Math.max(1.5, e * 0.15); g.lineJoin = 'miter';
    // One arrow for a light tow, three for a full one. Dirty air points down: grip is going, not speed coming.
    const turn = this.air === 2 ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const x = x0 + own + gap + ch * 1.5 * i + ch / 2;
      g.globalAlpha = this.draft * (i < this.pull ? 1 : 0.28);
      g.beginPath(); g.moveTo(x - ch / 2, y + ch * 0.35 * turn); g.lineTo(x, y - ch * 0.35 * turn); g.lineTo(x + ch / 2, y + ch * 0.35 * turn); g.stroke();
    }
    g.globalAlpha = 1;
  }
}
