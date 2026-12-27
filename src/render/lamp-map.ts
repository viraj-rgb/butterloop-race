import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import type { Terrain } from '../core/terrain.ts';
import { MOOD_UNIFORMS } from './environment.ts';
import type { LightField } from './light-field.ts';

const TEXEL = 3;

/** Lamplight seen from above, for plants: they sway, fade and move in groups, so nothing can be baked into them. */
export class LampMap {
  private readonly texture: DataTexture;
  constructor(field: LightField, terrain: Terrain) {
    const { x0, x1, z0, z1 } = terrain.bounds, w = Math.ceil((x1 - x0) / TEXEL), h = Math.ceil((z1 - z0) / TEXEL), light = new Float32Array(w * h * 4);
    for (const l of field.lamps) {
      const power = Math.max(l.r, l.g, l.b);
      for (let j = Math.max(0, Math.floor((l.z - l.range - z0) / TEXEL)); j <= Math.min(h - 1, (l.z + l.range - z0) / TEXEL); j++) for (let i = Math.max(0, Math.floor((l.x - l.range - x0) / TEXEL)); i <= Math.min(w - 1, (l.x + l.range - x0) / TEXEL); i++) {
        const dx = x0 + (i + 0.5) * TEXEL - l.x, dz = z0 + (j + 0.5) * TEXEL - l.z, d2 = dx * dx + dz * dz; if (d2 > l.range * l.range) continue;
        const edge = 1 - (d2 / (l.range * l.range)) ** 2, k = (edge * edge) / (1 + (d2 + 9) * 0.03 + d2 * d2 * 0.00002), o = (j * w + i) * 4;
        light[o] += l.r * k; light[o + 1] += l.g * k; light[o + 2] += l.b * k; light[o + 3] += power * k * l.y;
      }
    }
    const data = new Uint16Array(light.length);
    for (let o = 0; o < light.length; o += 4) { const top = Math.max(light[o]!, light[o + 1]!, light[o + 2]!); for (let k = 0; k < 3; k++) data[o + k] = DataUtils.toHalfFloat(light[o + k]!); data[o + 3] = DataUtils.toHalfFloat(top > 1e-4 ? light[o + 3]! / top : 0); }
    this.texture = new DataTexture(data, w, h, RGBAFormat, HalfFloatType); this.texture.minFilter = this.texture.magFilter = LinearFilter; this.texture.needsUpdate = true;
    MOOD_UNIFORMS.uLampMap.value = this.texture; MOOD_UNIFORMS.uLampAt.value.set(x0, z0, 1 / (w * TEXEL), 1 / (h * TEXEL));
  }
  dispose(): void { if (MOOD_UNIFORMS.uLampMap.value === this.texture) MOOD_UNIFORMS.uLampMap.value = null; this.texture.dispose(); }
}
