/** One-shot sounds with a voice cap: the oldest is faded out when the cap is reached. */
import { finite, finiteClamp, voiceToSteal } from './mix.ts';
import { disconnect, ramp, setNow, stopSource } from './nodes.ts';

interface Shot { src: AudioBufferSourceNode; nodes: AudioNode[]; started: number }

export interface ShotOptions {
  rate?: number; pan?: number; delay?: number;
  /** Optional low-pass cutoff (distance, muffling). */
  cutoff?: number;
  /** Also send to this node (an echo or reverb send) at this gain. */
  send?: { node: AudioNode; gain: number };
}

export class OneShots {
  private shots: Shot[] = [];

  constructor(private readonly ctx: BaseAudioContext, private readonly cap: number) {}

  get count(): number { return this.shots.length; }

  play(buf: AudioBuffer | undefined, dest: AudioNode, gain: number, o: ShotOptions = {}): void {
    const ctx = this.ctx;
    if (!buf) return;
    const level = finite(gain, 0);
    if (level <= 0.001) return;
    const now = ctx.currentTime;
    this.prune(now);
    const steal = voiceToSteal(this.shots.map((s) => s.started), this.cap);
    if (steal >= 0) this.kill(steal, now);
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      setNow(src.playbackRate, finiteClamp(o.rate, 0.25, 4, 1), now);
      const g = ctx.createGain();
      g.gain.value = Math.min(2.5, level);
      const nodes: AudioNode[] = [src, g];
      let head: AudioNode = src;
      const cut = finite(o.cutoff, 0);
      if (cut > 0 && cut < 18000) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.7;
        src.connect(f); head = f; nodes.push(f);
      }
      head.connect(g);
      let out: AudioNode = g;
      const p = finiteClamp(o.pan, -1, 1, 0);
      if (Math.abs(p) > 0.02 && typeof ctx.createStereoPanner === 'function') {
        const sp = ctx.createStereoPanner();
        sp.pan.value = p;
        g.connect(sp);
        nodes.push(sp);
        out = sp;
      }
      out.connect(dest);
      if (o.send && finite(o.send.gain, 0) > 0.001) {
        const sg = ctx.createGain();
        sg.gain.value = Math.min(2, finite(o.send.gain, 0));
        out.connect(sg); sg.connect(o.send.node);
        nodes.push(sg);
      }
      const shot: Shot = { src, nodes, started: now + Math.max(0, finite(o.delay, 0)) };
      src.onended = (): void => {
        for (const n of shot.nodes) disconnect(n);
        this.shots = this.shots.filter((s) => s !== shot);
      };
      src.start(now + Math.max(0, finite(o.delay, 0)));
      this.shots.push(shot);
    } catch { /* ignore */ }
  }

  private kill(i: number, now: number): void {
    const s = this.shots[i];
    if (!s) return;
    const g = s.nodes[1] as GainNode | undefined;
    if (g?.gain) ramp(g.gain, 0, now, 0.01);
    stopSource(s.src, now + 0.05);
    this.shots.splice(i, 1);
    setTimeout(() => { for (const n of s.nodes) disconnect(n); }, 120);
  }

  /** Safety net for browsers that drop onended: forget shots long past their length. */
  prune(now: number): void {
    if (this.shots.length === 0) return;
    this.shots = this.shots.filter((s) => {
      const dur = s.src.buffer ? s.src.buffer.duration / Math.max(0.25, s.src.playbackRate.value) : 0;
      if (now - s.started > dur + 2) { stopSource(s.src); for (const n of s.nodes) disconnect(n); return false; }
      return true;
    });
  }

  dispose(): void {
    for (const s of this.shots) { stopSource(s.src); for (const n of s.nodes) disconnect(n); }
    this.shots = [];
  }
}
