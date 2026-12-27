import { DoubleSide, Group, type Matrix4, Mesh, MeshStandardMaterial, type Texture } from 'three';
import { crowdTime } from '../buildings.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { patchMaterial } from '../shader-chunks.ts';
import type { V3 } from './docks-chunks.ts';
import type { Extras } from './dragon-props.ts';
import { signSheet } from './dragon-signs.ts';

interface Sheets { readonly cloth: MeshStandardMaterial; readonly sign: MeshStandardMaterial; readonly print: MeshStandardMaterial }
let shared: Sheets | null = null;

/**
 * Curtains, washing and paper strips: `uv.y` says how far a point hangs below its line, and so how much it moves.
 * With a sheet: printed banners, where the red of the colour says how free a point is. One program serves both.
 */
function clothMaterial(sheet: Texture | null): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide }), {
    key: 'dragon-cloth', uniforms: { uT: crowdTime, uPrinted: { value: sheet ? 1 : 0 }, tPrint: { value: sheet } }, vertexPars: 'uniform float uT, uPrinted; varying vec2 vPrint;',
    vertex: [['begin_vertex', `#self
      vPrint = uv;
      if (uPrinted > 0.5) { float free = color.r, ph = uT * 4.2 + position.y * 1.9 + position.x * 0.7 + position.z * 0.9; transformed += normal * free * (0.10 * sin(ph) + 0.07 * sin(ph * 0.43 + 1.0) + 0.03 * sin(ph * 2.3)); }
      else { float hang = uv.y * uv.y, gust = 0.55 + 0.45 * sin(uT * 0.7 + position.x * 0.06 + position.z * 0.05), ph = uT * 2.6 + position.x * 1.7 + position.z * 1.9 - uv.y * 2.2;
        transformed += normal * hang * gust * (0.10 + 0.09 * sin(ph) + 0.03 * sin(ph * 2.7)); transformed.y += hang * 0.03 * gust; }`]],
    fragmentPars: 'uniform float uPrinted; uniform sampler2D tPrint; varying vec2 vPrint;',
    fragment: [['color_fragment', '#self\n vec3 printed = texture2D(tPrint, vPrint).rgb; if (uPrinted > 0.5) diffuseColor.rgb = printed;'],
      // Thin stuff: some light comes through from behind.
      ['lights_fragment_end', '#self\n#if NUM_DIR_LIGHTS > 0\n reflectedLight.directDiffuse += sunColour * sunShadow * material.diffuseColor * RECIPROCAL_PI * max(dot(-normal, sunDirView), 0.0) * 0.47;\n#endif']],
  });
}
export function extrasMaterials(): Sheets {
  if (!shared) { const sheet = signSheet(); shared = { cloth: clothMaterial(null), sign: new MeshStandardMaterial({ map: sheet, roughness: 0.6 }), print: clothMaterial(sheet) }; }
  return shared;
}

/** Flag on a pole at `p`, flying along +x; the free end moves most. */
export function flag(ex: Extras, p: V3, w: number, h: number, hue: string, turn: number): void {
  // Modelled folds, so it reads as cloth even when the wind drops: waves running out along the fly, the free corner sagging.
  const b = ex.cloth.colour(hue, 0.62), nu = 12, nv = 3, a = 0.35 * Math.sin(turn * 2.3), dx = Math.cos(a), dz = Math.sin(a), id: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, ph = u * 8.5 + turn * 1.9 + v * 1.1, fold = Math.sin(ph) * 0.13 * h * Math.min(1, u * 2.2), tilt = Math.cos(ph) * 1.1 * h / w * Math.min(1, u * 2.2), l = Math.hypot(1, tilt);
    id.push(b.vertex([p[0] + dx * u * w * 0.94 - dz * fold, p[1] - v * h - u * u * h * 0.3, p[2] + dz * u * w * 0.94 + dx * fold], [(-dz - dx * tilt) / l, 0, (dx - dz * tilt) / l], v, u * 1.3, 0.9 + 0.12 * Math.sin(ph + 0.6)));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; b.tri(id[k]!, id[k + nu + 1]!, id[k + 1]!); b.tri(id[k + 1]!, id[k + nu + 1]!, id[k + nu + 2]!); }
}

/** Tall festival banner on its pole, held along the pole and the top bar. Local frame: pole at the origin, cloth along +x. */
export function banner(ex: ExtraParts, metal: MeshBuilder, cell: readonly [number, number, number, number]): void {
  const w = 0.78, h = 2.75, top = 4.35, nu = 3, nv = 10, b = ex.print, id: number[] = []; metal.colour('#cfcac0').cylinder(0, -0.4, 0, 0.026, 0.02, 4.85, 6).bar([-0.04, top + 0.02, 0], [w + 0.04, top + 0.02, 0], 0.012, 4);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; b.colour('#ffffff', u * Math.min(1, v * 4)); id.push(b.vertex([0.03 + u * w, top - v * h, 0], [0, 0, 1], cell[0] + (cell[2] - cell[0]) * u, cell[3] + (cell[1] - cell[3]) * v)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; b.tri(id[k]!, id[k + nu + 1]!, id[k + 1]!); b.tri(id[k + 1]!, id[k + nu + 1]!, id[k + nu + 2]!); } metal.colour('#e6e0d0'); for (let k = 1; k < 5; k++) metal.bar([-0.03, top - (h * k) / 5, 0], [0.05, top - (h * k) / 5, 0], 0.014, 3);
}
export function forgetExtras(): void { shared?.sign.map?.dispose(); shared = null; }

/** Cloth and boards of one stretch, built in the same local frame as the kit next to them. */
export class ExtraParts implements Extras {
  readonly cloth = new MeshBuilder(); readonly sign = new MeshBuilder(); readonly print = new MeshBuilder();
  at(m: Matrix4, fn: () => void): void { const none = this.cloth.matrix; this.cloth.matrix = m; this.sign.matrix = m; this.print.matrix = m; fn(); this.cloth.matrix = none; this.sign.matrix = none; this.print.matrix = none; }
  build(): Group {
    const g = new Group(), mats = extrasMaterials();
    for (const [b, mat, cast] of [[this.cloth, mats.cloth, true], [this.sign, mats.sign, false], [this.print, mats.print, true]] as const) { if (b.empty) continue; const geo = b.build(); if (!cast) geo.deleteAttribute('color'); const m = new Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; g.add(m); }
    return g;
  }
}
