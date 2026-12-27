import type { Scene } from 'three';
import { mood, MOOD_UNIFORMS } from './environment.ts';

/** Lightning behind the clouds, far off and now and then. Seconds between strikes, and until the thunder arrives. */
const EVERY = [24, 64] as const, DELAY = [2.4, 6.5] as const, LENGTH = 0.75;
const between = ([a, b]: readonly [number, number]): number => a + Math.random() * (b - a);

/** Brightness of one strike after `t` seconds: a flicker, a pause, then the main stroke dying away. At most two pulses, so nothing strobes. */
export const strikeLevel = (t: number): number => (t < 0 || t > LENGTH ? 0 : Math.max(0.55 * Math.exp(-Math.abs(t - 0.04) * 26), t > 0.2 ? Math.exp(-(t - 0.2) * 7.5) * Math.min(1, (t - 0.2) * 30) : 0) * Math.min(1, (LENGTH - t) * 8));

export class Storm {
  private next = 8 + Math.random() * 14; private t = LENGTH + 1; private power = 0;
  /** Called when a strike lights up: how long the sound takes and how strong it is, 0..1. */
  constructor(private readonly heard: (delay: number, power: number) => void, private readonly still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) {}

  update(dt: number, scene: Scene): void {
    const flash = MOOD_UNIFORMS.uFlash.value, lit = this.t <= LENGTH; this.t += dt; this.next -= dt;
    if (this.next <= 0) {
      this.next = between(EVERY); this.t = 0; this.power = 0.35 + 0.65 * Math.random(); const a = Math.random() * Math.PI * 2, y = 0.12 + Math.random() * 0.2;
      flash.set(Math.sin(a) * Math.sqrt(1 - y * y), y, Math.cos(a) * Math.sqrt(1 - y * y), 0); this.heard(between(DELAY), this.power);
    }
    if (!lit && this.t > 0) return;
    flash.w = this.still ? 0 : strikeLevel(this.t) * this.power; scene.environmentIntensity = mood.skyLight * (1 + (0.35 + 1.5 * mood.night) * flash.w);
  }
  dispose(scene: Scene): void { MOOD_UNIFORMS.uFlash.value.w = 0; scene.environmentIntensity = mood.skyLight; }
}
