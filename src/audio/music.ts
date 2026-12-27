/** Music: lazy decode, gapless loops, equal-power crossfades, at most two decoded tracks in memory. */
import type { MusicTrack } from './manifest.ts';
import type { AssetLoader } from './loader.ts';
import { disconnect, fadeCurve, loopSource, ramp, stopSource } from './nodes.ts';

interface Playing { id: string; src: AudioBufferSourceNode; gain: GainNode }

export const MUSIC_FADE = 2.2;
const MAX_CACHED = 2;
const MAX_FADING = 2;

export class MusicPlayer {
  private current: Playing | null = null;
  private fading: Playing[] = [];
  private desired: string | null = null;
  private readonly cache = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<AudioBuffer | null>>();

  constructor(private readonly ctx: BaseAudioContext, private readonly dest: AudioNode, private readonly loader: AssetLoader) {}

  get currentId(): string | null { return this.current?.id ?? null; }
  get voices(): number { return (this.current ? 1 : 0) + this.fading.length; }

  play(track: MusicTrack | null, fade = MUSIC_FADE): void {
    this.desired = track?.id ?? null;
    if (!track) { this.fadeOutCurrent(fade); return; }
    if (this.current?.id === track.id) return;
    void this.load(track).then((buf) => {
      if (!buf || this.desired !== track.id || this.current?.id === track.id) return;
      this.start(track, buf, fade);
    });
  }

  private load(track: MusicTrack): Promise<AudioBuffer | null> {
    const have = this.cache.get(track.id);
    if (have) return Promise.resolve(have);
    const pending = this.loading.get(track.id);
    if (pending) return pending;
    const p = this.loader.decode(this.ctx, track.file).then((buf) => {
      this.loading.delete(track.id);
      if (buf) {
        this.cache.set(track.id, buf);
        this.evict();
      }
      return buf;
    });
    this.loading.set(track.id, p);
    return p;
  }

  private evict(): void {
    for (const id of [...this.cache.keys()]) {
      if (this.cache.size <= MAX_CACHED) break;
      if (id !== this.current?.id && id !== this.desired) this.cache.delete(id);
    }
  }

  private start(track: MusicTrack, buf: AudioBuffer, fade: number): void {
    const now = this.ctx.currentTime;
    this.fadeOutCurrent(fade);
    try {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.dest);
      const src = loopSource(this.ctx, buf, gain, track.loop, 0);
      if (!src) { disconnect(gain); return; }
      fadeCurve(gain.gain, 0, 1, now, fade);
      this.current = { id: track.id, src, gain };
      this.evict();
    } catch {
      /* no music is better than a crash */
    }
  }

  private fadeOutCurrent(fade: number): void {
    const cur = this.current;
    if (!cur) return;
    this.current = null;
    const now = this.ctx.currentTime;
    fadeCurve(cur.gain.gain, cur.gain.gain.value, 0, now, fade);
    stopSource(cur.src, now + fade + 0.05);
    cur.src.onended = (): void => {
      disconnect(cur.src); disconnect(cur.gain);
      this.fading = this.fading.filter((f) => f !== cur);
    };
    this.fading.push(cur);
    while (this.fading.length > MAX_FADING) {
      const old = this.fading.shift()!;
      ramp(old.gain.gain, 0, now, 0.02);
      stopSource(old.src, now + 0.1);
    }
  }

  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const p of [this.current, ...this.fading]) {
      if (!p) continue;
      ramp(p.gain.gain, 0, now, 0.02);
      stopSource(p.src, now + 0.08);
    }
    this.current = null;
    this.desired = null;
  }

  dispose(): void {
    for (const p of [this.current, ...this.fading]) {
      if (!p) continue;
      stopSource(p.src); disconnect(p.src); disconnect(p.gain);
    }
    this.current = null; this.fading = []; this.cache.clear();
  }
}
