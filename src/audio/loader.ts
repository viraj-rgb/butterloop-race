/** Fetches and decodes audio files. A missing or broken file resolves to null; nothing here rejects. */

export type FetchFn = (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;

export function decodeCompat(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer | null> {
  return new Promise((resolve) => {
    let done = false;
    const ok = (b: AudioBuffer | null | undefined): void => { if (!done) { done = true; resolve(b ?? null); } };
    const fail = (): void => ok(null);
    try {
      // Old Safari only has the callback form; new browsers return a promise too.
      const p = ctx.decodeAudioData(data, ok, fail) as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === 'function') p.then(ok, fail);
    } catch {
      fail();
    }
  });
}

export class AssetLoader {
  private readonly base: string;
  private readonly fetchFn: FetchFn | null;
  private readonly bytes = new Map<string, ArrayBuffer>();
  private readonly inflight = new Map<string, Promise<ArrayBuffer | null>>();

  constructor(base: string, fetchFn?: FetchFn) {
    this.base = typeof base === 'string' ? (base.endsWith('/') || base === '' ? base : `${base}/`) : '';
    const f = fetchFn ?? (typeof fetch === 'function' ? (url: string) => fetch(url) : null);
    this.fetchFn = f;
  }

  url(file: string): string { return this.base + file; }

  fetchBytes(file: string): Promise<ArrayBuffer | null> {
    const have = this.bytes.get(file);
    if (have) return Promise.resolve(have);
    const pending = this.inflight.get(file);
    if (pending) return pending;
    const fetchFn = this.fetchFn;
    if (!fetchFn) return Promise.resolve(null);
    const p = (async (): Promise<ArrayBuffer | null> => {
      try {
        const res = await fetchFn(this.url(file));
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        if (buf.byteLength === 0) return null;
        this.bytes.set(file, buf);
        return buf;
      } catch {
        return null;
      } finally {
        this.inflight.delete(file);
      }
    })();
    this.inflight.set(file, p);
    return p;
  }

  /** Decode, then drop the compressed bytes unless asked to keep them. */
  async decode(ctx: BaseAudioContext, file: string, keepBytes = false): Promise<AudioBuffer | null> {
    const bytes = await this.fetchBytes(file);
    if (!bytes) return null;
    // decodeAudioData detaches its input, so give it a copy when keeping the bytes.
    const buf = await decodeCompat(ctx, keepBytes ? bytes.slice(0) : bytes);
    if (!keepBytes) this.bytes.delete(file);
    return buf;
  }

  forget(file: string): void { this.bytes.delete(file); }
}
