import { CylinderGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three';
import type { Terrain } from '../core/terrain.ts';
import { INK, Kit, type KitMaterials, place } from './kit.ts';
import type { Layout, Spot } from './layout.ts';
import { roadSpot } from './layout.ts';
import { MeshBuilder } from './mesh-builder.ts';
import { paperLantern } from './places/dragon-lantern.ts';
import { tweakShader } from './shader-chunks.ts';
import { gantryTexture } from './signs.ts';

const at = (p: { x: number; y: number; z: number }, yaw: number, scale = 1) => new Matrix4().makeRotationY(yaw).scale(new Vector3(scale, scale, scale)).setPosition(p.x, p.y, p.z);
type V3 = [number, number, number];

export function buildLandmarks(terrain: Terrain, layout: Layout, mats: KitMaterials): Group {
  const group = new Group(); group.add(wires(terrain, layout, mats), gantry(terrain, mats), flags(terrain, layout), markers(terrain, mats)); return group;
}

/** Utility poles with sagging lines, and lantern strings across the village street. */
function wires(terrain: Terrain, layout: Layout, mats: KitMaterials): Group {
  const kit = new Kit(), track = terrain.track, sag = (a: V3, b: V3, drop: number, r: number, n = 8, each?: (p: V3, i: number) => void) => {
    const q = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) { kit.get('paint').colour('#15161a').bar(q(i / n), q((i + 1) / n), r, 3); if (each && i > 0) each(q(i / n), i); }
  };
  const tops: V3[][] = layout.poles.map((p) => {
    const m = at(p, p.yaw), pts: V3[] = [];
    kit.at(m, () => {
      kit.get('concrete').colour('#a8a59c').cylinder(0, -1, 0, 0.19, 0.12, 10.2, 8); kit.get('metal').colour('#6d7175').box(0, 8.2, 0, 2.2, 0.12, 0.12).box(0, 7.3, 0, 1.6, 0.1, 0.1).cylinder(0.45, 6.0, 0, 0.26, 0.26, 0.85, 10);
      for (const x of [-1, 0, 1]) kit.get('paint').colour('#e8e6df').cylinder(x, 8.32, 0, 0.06, 0.05, 0.18, 6);
    });
    for (const x of [-1, 0, 1]) { const v = new Vector3(x, 8.5, 0).applyMatrix4(m); pts.push([v.x, v.y, v.z]); }
    return pts;
  });
  for (let i = 0; i + 1 < tops.length; i++) for (let k = 0; k < 3; k++) sag(tops[i]![k]!, tops[i + 1]![k]!, 0.7, 0.018);
  const from = track.zone.indexOf('village') * track.step, to = track.zone.lastIndexOf('village') * track.step;
  for (let s = from + 24; s < to - 14; s += 21) {
    const a = track.pointAt(s, -(track.sample(track.wallL, s) + 1.5)), b = track.pointAt(s + 5, track.sample(track.wallR, s) + 1.5);
    for (const p of [a, b]) kit.get('wood').colour(INK.timberDark).cylinder(p.x, p.y - 0.5, p.z, 0.11, 0.08, 7.0, 7);
    sag([a.x, a.y + 6.3, a.z], [b.x, b.y + 6.3, b.z], 0.75, 0.015, 9, (p, i) => paperLantern(kit, p[0], p[1], p[2], 0.25, i % 3 === 1 ? '#ffd08e' : '#ff6a32', 1.8));
  }
  // Lanterns between the cherry trees by the stalls.
  for (let s = 2986; s < 3070; s += 14) { const o = track.sample(track.wallL, s) + 5, a = roadSpot(track, terrain, s, -o), b = roadSpot(track, terrain, s + 14, -o); kit.get('wood').colour(INK.timberDark).cylinder(a.x, a.y - 0.5, a.z, 0.08, 0.06, 4.6, 6); sag([a.x, a.y + 4, a.z], [b.x, b.y + 4, b.z], 0.6, 0.015, 7, (p) => paperLantern(kit, p[0], p[1], p[2], 0.2, '#ff8a48', 1.8)); }
  return kit.build(mats);
}

function gantry(terrain: Terrain, mats: KitMaterials): Group {
  const track = terrain.track, s = 1.5, p = track.pointAt(s, 0), w = Math.max(track.sample(track.wallL, s), track.sample(track.wallR, s)) + 1.3, kit = new Kit(), m = at(p, Math.atan2(-p.tx, -p.tz)), y = 6.6;
  kit.at(m, () => {
    const t = kit.get('metal').colour('#c2c7cc');
    for (const x of [-1, 1]) { kit.get('concrete').colour('#b8b4aa').box(x * w, -0.6, 0, 1.7, 1.2, 1.7); for (const a of [-0.45, 0.45]) for (const b of [-0.45, 0.45]) t.bar([x * w + a, 0.5, b], [x * w + a, y + 1.7, b], 0.075, 8); for (let i = 0; i < 9; i++) for (const b of [-0.45, 0.45]) t.bar([x * w - 0.45, 0.6 + i * 0.86, b], [x * w + 0.45, 1.46 + i * 0.86, b], 0.035, 5).bar([x * w + (b > 0 ? 0.45 : -0.45), 0.6 + i * 0.86, -0.45], [x * w + (b > 0 ? 0.45 : -0.45), 1.46 + i * 0.86, 0.45], 0.035, 5); }
    for (const yy of [y, y + 1.6]) for (const z of [-0.45, 0.45]) t.bar([-w, yy, z], [w, yy, z], 0.075, 8);
    const n = 14; for (let i = 0; i < n; i++) { const x0 = -w + (2 * w * i) / n, x1 = -w + (2 * w * (i + 1)) / n; t.bar([x0, i % 2 ? y : y + 1.6, -0.45], [x1, i % 2 ? y + 1.6 : y, -0.45], 0.035, 5).bar([x0, y, i % 2 ? -0.45 : 0.45], [x1, y, i % 2 ? 0.45 : -0.45], 0.035, 5); }
    kit.get('paint').colour('#101114').box(0, y - 1.0, 0.45, 5.6, 0.95, 0.25);
  });
  const g = kit.build(mats), sign = place(new PlaneGeometry(w * 1.75, (w * 1.75 * 192) / 2048), new MeshStandardMaterial({ map: gantryTexture(), roughness: 0.5 }));
  sign.matrix.copy(m).multiply(new Matrix4().makeTranslation(0, y + 0.8, 0.58)); g.add(sign);
  const back = place(sign.geometry, sign.material as MeshStandardMaterial); back.matrix.copy(m).multiply(new Matrix4().makeTranslation(0, y + 0.8, -0.58)).multiply(new Matrix4().makeRotationY(Math.PI)); g.add(back);
  return g;
}

export const crowdTime = { value: 0 }, crowdCheer = { value: 0.25 };
export function crowd(at: Matrix4[], rnd: () => number): InstancedMesh {
  const b = new MeshBuilder().colour('#ffffff'); b.cylinder(0, 0.0, 0, 0.17, 0.2, 0.52, 6, false).cylinder(0, 0.52, 0, 0.2, 0.08, 0.1, 6, false); b.box(0, -0.02, 0.24, 0.32, 0.14, 0.46);
  b.bar([-0.22, 0.52, 0], [-0.3, 0.2, 0.14], 0.05, 4).bar([0.22, 0.52, 0], [0.3, 0.2, 0.14], 0.05, 4); b.colour('#c98f6b').sphere(0, 0.76, 0.02, 0.115, 7, 1.15); b.colour('#1c1512').sphere(0, 0.81, -0.02, 0.122, 7, 0.9);
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  tweakShader(mat, (s) => { s.uniforms.uT = crowdTime; s.uniforms.uC = crowdCheer; s.vertexShader = 'uniform float uT, uC;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float who = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
    float hop = max(0.0, sin(uT * (5.0 + who * 3.0) + who * 40.0)) * step(who, uC); transformed.y += hop * 0.22; transformed.x += sin(uT * 1.1 + who * 30.0) * 0.03 * position.y;
    if (abs(position.x) > 0.2 && position.y < 0.6) transformed.y += step(who, uC * 0.8) * (0.62 - position.y) * 1.7;`); }, true);
  const mesh = new InstancedMesh(b.build(), mat, at.length), tones = ['#b3260f', '#ece9e2', '#24486f', '#d79a34', '#2f6148', '#33363c', '#8a5a76', '#c7c2b6', '#5a86a8'];
  const c = new (MeshStandardMaterial.prototype.constructor as typeof MeshStandardMaterial)().color;
  at.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.set(tones[Math.floor(rnd() * tones.length)]!)); });
  mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
  return mesh;
}

/** Tall festival banners that ripple. */
function flags(terrain: Terrain, layout: Layout): Group {
  const track = terrain.track, spots: { p: Spot; c: number }[] = []; let k = 0;
  const line = (from: number, to: number, step: number, side: 1 | -1, off: number) => { for (let s = from; s < to; s += step) spots.push({ p: roadSpot(track, terrain, s, side * (track.sample(side < 0 ? track.wallL : track.wallR, s) + off)), c: k++ }); };
  line(170, 400, 12, 1, 2.2); line(-120, -84, 9, 1, 2.2); line(2478, 2530, 9, 1, 1.4); line(3010, 3075, 9, 1, 1.6); void layout;
  const cloth = new PlaneGeometry(0.78, 4.2, 4, 14).translate(0.42, 3.5, 0), pole = new CylinderGeometry(0.035, 0.045, 6.4, 6).translate(0, 2.7, 0), g = new Group();
  const mat = new MeshStandardMaterial({ side: 2, roughness: 0.85 }), tones = ['#b3260f', '#ece6d8', '#24486f', '#d79a34'];
  tweakShader(mat, (s) => { s.uniforms.uT = crowdTime; s.vertexShader = 'uniform float uT; varying vec2 vF;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vF = uv; float ph = uT * 5.0 + position.y * 1.6 + instanceMatrix[3].x; transformed.z += position.x * (sin(ph) * 0.24 + 0.18 * sin(ph * 0.43));'); s.fragmentShader = 'varying vec2 vF;\n' + s.fragmentShader.replace('#include <map_fragment>', `
    vec2 c1 = (vF - vec2(0.5, 0.80)) * vec2(0.78, 4.2); float ring = smoothstep(0.25, 0.24, length(c1)) - smoothstep(0.17, 0.16, length(c1)) + smoothstep(0.09, 0.08, length(c1));
    float bars = step(0.24, vF.x) * step(vF.x, 0.76) * step(0.12, vF.y) * step(vF.y, 0.62) * step(0.45, fract(vF.y * 11.0)) * step(0.12, abs(vF.x - 0.5) + step(0.5, fract(vF.y * 5.5)));
    vec3 inkC = dot(diffuseColor.rgb, vec3(0.33)) > 0.4 ? vec3(0.42, 0.02, 0.008) : vec3(0.86, 0.80, 0.68); diffuseColor.rgb = mix(diffuseColor.rgb, inkC, clamp(ring + bars, 0.0, 1.0));`); });
  const a = new InstancedMesh(cloth, mat, spots.length), b = new InstancedMesh(pole, new MeshStandardMaterial({ color: '#cfcac0', roughness: 0.5 }), spots.length), col = mat.color.clone();
  spots.forEach(({ p, c }, i) => { const m = at(p, p.yaw + Math.PI / 2); a.setMatrixAt(i, m); b.setMatrixAt(i, m); a.setColorAt(i, col.set(tones[c % tones.length]!)); });
  for (const x of [a, b]) { x.computeBoundingSphere(); x.castShadow = true; x.matrixAutoUpdate = false; g.add(x); }
  return g;
}

/** Braking boards, corner chevrons and tyre stacks. */
function markers(terrain: Terrain, mats: KitMaterials): Group {
  const track = terrain.track, kit = new Kit(), corners: { s: number; side: number }[] = [];
  let i = 0; const n = track.count; // group consecutive tight samples into corners
  while (i < n) { if (Math.abs(track.curvature[i]!) > 1 / 75) { let j = i, best = i; while (j < n && Math.abs(track.curvature[j]!) > 1 / 90) { if (Math.abs(track.curvature[j]!) > Math.abs(track.curvature[best]!)) best = j; j++; } if (j - i > 6) corners.push({ s: best * track.step, side: track.curvature[best]! > 0 ? -1 : 1 }); i = j + 1; } else i++; }
  for (const c of corners) {
    if (track.zone[track.index(c.s)] === 'tunnel' || track.zone[track.index(c.s)] === 'bridge') continue;
    const wall = (s: number) => track.sample(c.side < 0 ? track.wallL : track.wallR, s);
    for (let k = -2; k <= 2; k++) {
      const s = c.s + k * 9, p = track.pointAt(s, c.side * (wall(s) + 0.7)), m = at(p, Math.atan2(-p.tx, -p.tz));
      kit.at(m, () => { // chevron board facing oncoming cars
        const q = kit.get('paint'), dir = -c.side; q.colour('#101114').box(0, 1.15, 0, 1.5, 1.05, 0.08); kit.get('metal').colour('#8d949a').box(0, -0.4, -0.08, 0.09, 1.7, 0.09); q.colour('#f3efe6');
        for (const o of [-0.38, 0.12]) { const x = o * dir, w2 = 0.26 * dir, A: V3 = [x, 1.28, 0.05], B: V3 = [x + w2, 1.28, 0.05], C: V3 = [x + w2 + 0.3 * dir, 1.675, 0.05], D: V3 = [x + 0.3 * dir, 1.675, 0.05], E: V3 = [x, 2.07, 0.05], F: V3 = [x + w2, 2.07, 0.05]; if (dir > 0) q.quad(A, B, C, D).quad(D, C, F, E); else q.quad(B, A, D, C).quad(C, D, E, F); }
      });
    }
    if (Math.abs(track.curvature[track.index(c.s)]!) > 1 / 55) for (let s = c.s - 16; s < c.s + 18; s += 0.72) { const p = track.pointAt(s, c.side * (wall(s) + 0.42)), red = Math.floor(s / 2.2) % 2 === 0; for (let h = 0; h < 3; h++) kit.get('paint').colour(h === 1 ? (red ? '#b3260f' : '#e9e5db') : '#191a1c').cylinder(p.x, p.y + 0.02 + h * 0.28, p.z, 0.34, 0.34, 0.26, 10); }
    [150, 100, 50].forEach((dist, q) => { const s = c.s - 24 - dist, z = track.zone[track.index(s)]; if (z === 'tunnel' || z === 'bridge') return; const p = track.pointAt(s, c.side * (wall(s) + 0.75)); kit.at(at(p, Math.atan2(-p.tx, -p.tz)), () => { kit.get('metal').colour('#8d949a').box(0, -0.4, -0.08, 0.08, 1.5, 0.08); kit.get('paint').colour('#f3efe6').box(0, 1.0, 0, 0.62, 1.15, 0.06).colour('#b3260f'); for (let b = 0; b <= 2 - q; b++) kit.get('paint').box(0, 1.14 + b * 0.32, 0.035, 0.44, 0.17, 0.02); }); });
  }
  return kit.build(mats);
}
