import { BufferAttribute, BufferGeometry, type Material, Mesh } from 'three';
import type { Track } from '../../core/track.ts';
import { archVertices } from './mesa-plan.ts';

/**
 * The great sandstone arch over the road. It is shaded by the land's own material, which turns
 * steep faces into banded rock exactly like the canyon walls.
 */
export function buildArch(track: Track, ground: Material): Mesh {
  const { pos, splat, N, M } = archVertices(track), idx: number[] = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * M + j, b = i * M + ((j + 1) % M), c = a + M, d = b + M;
    idx.push(a, b, c, b, d, c);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('splat', new BufferAttribute(Float32Array.from(splat), 4));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const m = new Mesh(g, ground); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
}
