/// <reference types="vite/client" />
declare module 'n8ao' {
  import type { Camera, Scene } from 'three';
  import { Pass } from 'postprocessing';
  export class N8AOPostPass extends Pass {
    autoDetectTransparency: boolean;
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: Record<string, number | boolean | string>;
    /** Its own dispose() forgets this one. */
    readonly depthMipAtlas?: { dispose(): void };
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
  }
}

declare module 'virtual:asset-sizes' {
  /** Bytes per file under public/assets, for an honest progress bar. */
  const sizes: Record<string, number>;
  export default sizes;
}
