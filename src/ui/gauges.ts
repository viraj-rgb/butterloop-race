export abstract class HiDpiCanvas {
  readonly el: HTMLCanvasElement;
  protected readonly ctx: CanvasRenderingContext2D;
  protected w = 0;
  protected h = 0;
  protected dpr = 1;
  private readonly ro: ResizeObserver | null;

  constructor(cls: string) {
    this.el = document.createElement('canvas');
    this.el.className = cls;
    this.el.setAttribute('aria-hidden', 'true');
    this.ctx = this.el.getContext('2d')!;
    this.ro = typeof ResizeObserver === 'function' ? new ResizeObserver((e) => this.resize(e[0]?.contentRect)) : null;
    this.ro?.observe(this.el);
  }

  /** Sizes come from the observer, so the per-frame path never measures layout. */
  private resize(r: DOMRectReadOnly | undefined): void {
    if (!r) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(r.width), hh = Math.round(r.height);
    if (w === this.w && hh === this.h && dpr === this.dpr) return;
    this.w = w; this.h = hh; this.dpr = dpr;
    this.el.width = Math.max(1, Math.round(w * dpr));
    this.el.height = Math.max(1, Math.round(hh * dpr));
    this.onResize();
  }

  protected abstract onResize(): void;

  dispose(): void { this.ro?.disconnect(); }
}

/** Anything with a sampled centreline: the real Track, or a stand-in in the harness. */
export interface MapTrack {
  readonly px: Float32Array; readonly pz: Float32Array;
  /** Height and half width of the road, where the course knows them. */
  readonly py?: Float32Array; readonly half?: Float32Array;
  readonly count: number; readonly length: number;
}
