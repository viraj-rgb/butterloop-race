import {
  type BufferGeometry, ClampToEdgeWrapping, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, type Material, type Matrix4, type Mesh, NoColorSpace,
  RepeatWrapping, SRGBColorSpace, Texture, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface MeshAsset { geometry: BufferGeometry; material: Material }
export interface ModelAsset { meshes: Map<string, MeshAsset>; info: Record<string, unknown> }

interface TextureOptions { srgb?: boolean; repeat?: boolean; mip?: boolean; flipY?: boolean }

const RETRIES = 2;
/** A download that delivers nothing for this long counts as failed. */
const STALL_MS = 15000;

/** Downloads with byte-accurate progress across every queued file. */
export class AssetLoader {
  private readonly base: string;
  private readonly sizes: Record<string, number>;
  private readonly loaded = new Map<string, number>();
  private readonly cache = new Map<string, Promise<unknown>>();
  /** Files asked for since the last begin(). */
  private wanted = new Set<string>();
  private onProgress: (fraction: number) => void = () => {};
  private anisotropy = 8;
  private readonly limit: number;
  private readonly filtered = new Set<Texture>();

  constructor(base: string, renderer: WebGLRenderer, sizes: Record<string, number>) {
    this.base = base; this.sizes = sizes;
    this.limit = renderer.capabilities.getMaxAnisotropy();
  }

  /** Sets the filtering of every shared picture, now and later. */
  setAnisotropy(level: number): void {
    const next = Math.min(level, this.limit);
    if (next === this.anisotropy) return;
    this.anisotropy = next;
    for (const t of this.filtered) { t.anisotropy = next; t.needsUpdate = true; }
  }

  /** Starts a batch: progress covers the files requested from now on. Files already here cost nothing. */
  begin(onProgress: (fraction: number) => void): void { this.wanted = new Set(); this.onProgress = onProgress; }

  /** Shares one download, and its decoded result, between everyone who asks. A failure can be tried again. */
  private once<T>(key: string, name: string, make: () => Promise<T>): Promise<T> {
    this.wanted.add(name);
    let job = this.cache.get(key) as Promise<T> | undefined;
    if (!job) { job = make(); this.cache.set(key, job); job.catch(() => this.cache.delete(key)); }
    return job;
  }

  private report(name: string, bytes: number): void {
    this.loaded.set(name, bytes);
    let have = 0, want = 0;
    for (const k of this.wanted) { const size = this.sizes[k] ?? 1; want += size; have += Math.min(size, this.loaded.get(k) ?? 0); }
    this.onProgress(want > 0 ? have / want : 0);
  }

  private async fetchBytes(name: string): Promise<ArrayBuffer> {
    let last: unknown;
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      const stop = new AbortController();
      let stall = 0;
      const alive = (): void => { clearTimeout(stall); stall = window.setTimeout(() => stop.abort(new Error(`${name}: stalled`)), STALL_MS); };
      try {
        alive();
        const res = await fetch(this.base + name, { signal: stop.signal });
        const type = res.headers.get('content-type') ?? '';
        if (!res.ok || type.includes('text/html')) throw new Error(`${name}: ${res.status} ${type}`);
        if (!res.body) return await res.arrayBuffer();
        const reader = res.body.getReader(), parts: Uint8Array[] = [];
        let n = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          alive(); parts.push(value); n += value.length; this.report(name, n);
        }
        const out = new Uint8Array(n);
        let o = 0;
        for (const p of parts) { out.set(p, o); o += p.length; }
        this.report(name, this.sizes[name] ?? n);
        return out.buffer;
      } catch (e) {
        last = e;
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      } finally { clearTimeout(stall); }
    }
    throw new Error(`Could not download ${name}`, { cause: last });
  }

  texture(name: string, opts: TextureOptions = {}): Promise<Texture> { return this.once(name + JSON.stringify(opts), name, () => this.decode(name, opts)); }
  private async decode(name: string, opts: TextureOptions): Promise<Texture> {
    const { srgb = true, repeat = true, mip = true, flipY = true } = opts;
    const blob = new Blob([await this.fetchBytes(name)], { type: 'image/webp' });
    const image = await createImageBitmap(blob, { imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new Texture(image);
    t.flipY = false; // already flipped while decoding, off the main thread
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.wrapS = t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
    t.generateMipmaps = mip;
    t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = mip ? Math.min(this.anisotropy, this.limit) : 1;
    if (mip) this.filtered.add(t);
    t.needsUpdate = true;
    return t;
  }

  /** Scanned surface: colour plus packed normal and roughness. */
  async surface(id: string): Promise<{ map: Texture; nr: Texture }> {
    const [map, nr] = await Promise.all([this.texture(`tex/${id}_c.webp`), this.texture(`tex/${id}_n.webp`, { srgb: false })]);
    return { map, nr };
  }

  meshes(name: string): Promise<Map<string, MeshAsset>> { return this.model(name).then((m) => m.meshes); }
  /** Meshes by node name plus the scene's extras (car files keep their measurements there). */
  model(name: string): Promise<ModelAsset> { return this.once(name, name, () => this.parse(name)); }
  private async parse(name: string): Promise<ModelAsset> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(await this.fetchBytes(name), '');
    const out = new Map<string, MeshAsset>(), done = new Map<BufferGeometry, Matrix4>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      // Quantised positions carry their scale on the node. Bake it so instances use plain matrices.
      // Identical parts can share one geometry: bake it once, and copy it for any other placement.
      const g = m.geometry, before = done.get(g);
      if (!before) { done.set(g, m.matrixWorld.clone()); out.set(m.name, { geometry: dequantise(g, m), material: m.material as Material }); return; }
      const same = before.equals(m.matrixWorld);
      out.set(m.name, { geometry: same ? g : g.clone().applyMatrix4(m.matrixWorld.clone().multiply(before.clone().invert())), material: m.material as Material });
    });
    return { meshes: out, info: { ...gltf.scene.userData } };
  }
}

function dequantise(g: BufferGeometry, m: Mesh): BufferGeometry {
  const p = g.attributes.position!;
  const arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { arr[i * 3] = p.getX(i); arr[i * 3 + 1] = p.getY(i); arr[i * 3 + 2] = p.getZ(i); }
  g.setAttribute('position', new Float32BufferAttribute(arr, 3));
  g.applyMatrix4(m.matrixWorld);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
